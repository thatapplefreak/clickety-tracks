import { describe, expect, it } from 'vitest';
import { RAMP_LENGTH_MM, RAMP_RISE_MM, TRACK_HEIGHT_MM } from '../src/catalog/dimensions';
import { makePlacedPiece } from '../src/layout/piece';
import {
  consistCenterHeight,
  headingToYaw,
  layoutToThree,
  pieceToMesh,
  poseToMesh,
  threeToLayout,
} from '../src/render3d/coords';
import {
  deckHeightMm,
  elevationAt,
  localHeightAt,
  localRiseAt,
  rampPitch,
  sampleElevatedRoute,
} from '../src/render3d/elevation';
import {
  applyImpactToRoll,
  impactRollScale,
  rememberImpacts,
} from '../src/render3d/events';
import { GROOVE_DEPTH_MM, trackProfile } from '../src/render3d/profile';
import { geometryOf } from '../src/catalog/geometry';

describe('pose to mesh transforms', () => {
  it('maps layout millimetres onto the Three.js Y-up table', () => {
    expect(layoutToThree(10, 20, 30)).toEqual({ x: 10, y: 30, z: -20 });
    expect(threeToLayout(10, 30, -20)).toEqual({ x: 10, y: 20, z: 30 });
  });

  it('uses layout heading as Three.js yaw so +Y maps to -Z', () => {
    expect(headingToYaw(0)).toBeCloseTo(0);
    expect(headingToYaw(Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    const mesh = poseToMesh({ x: 4, y: -8, z: 12, heading: Math.PI / 4, pitch: 0.1 });
    expect(mesh.position).toEqual({ x: 4, y: 12, z: 8 });
    expect(mesh.yaw).toBeCloseTo(Math.PI / 4);
    expect(mesh.pitch).toBeCloseTo(0.1);
    const yaw = headingToYaw(Math.PI / 2);
    const fx = Math.cos(yaw);
    const fz = -Math.sin(yaw);
    expect(fx).toBeCloseTo(0);
    expect(fz).toBeCloseTo(-1);
  });

  it('places a piece mesh from its stored pose and records flip', () => {
    const piece = makePlacedPiece('straight_long', {
      x: 50,
      y: -25,
      z: 16,
      rotation: Math.PI / 2,
      pitch: 0.05,
      flipped: true,
    });
    const mesh = pieceToMesh(piece);
    expect(mesh.position).toEqual({ x: 50, y: 16, z: 25 });
    expect(mesh.yaw).toBeCloseTo(Math.PI / 2);
    expect(mesh.pitch).toBeCloseTo(0.05);
    expect(mesh.scaleZ).toBe(-1);
  });

  it('rolls a toppled engine onto its side', async () => {
    const { applyConsistPose, createEngineMesh } =
      await import('../src/render3d/trainMesh');
    const group = createEngineMesh(0x3d6ea8);
    applyConsistPose(group, {
      kind: 'engine',
      x: 0,
      y: 0,
      z: 0,
      heading: 0,
      roll: Math.PI / 2,
      squash: 0.58,
    });
    expect(group.rotation.x).toBeCloseTo(Math.PI / 2);
    expect(group.scale.y).toBeGreaterThan(0.9);
  });

  it('drops a toppled consist toward half its width', () => {
    const upright = consistCenterHeight(0, 28, 32, 0);
    const side = consistCenterHeight(0, 28, 32, Math.PI / 2);
    expect(upright).toBe(14);
    expect(side).toBe(16);
  });
});

describe('elevation and ramp pitch', () => {
  it('raises an unflipped ramp from 0 to the catalog rise', () => {
    const ramp = makePlacedPiece('ramp_ascending', { x: 0, y: 0, z: 0 });
    expect(localRiseAt(ramp, 0)).toBe(0);
    expect(localRiseAt(ramp, 1)).toBe(RAMP_RISE_MM);
    expect(elevationAt(ramp, 0)).toBe(0);
    expect(elevationAt(ramp, 1)).toBe(RAMP_RISE_MM);
    expect(elevationAt(ramp, 0.5)).toBeCloseTo(RAMP_RISE_MM / 2);
  });

  it('swaps ramp ends when the piece is flipped', () => {
    const ramp = makePlacedPiece('ramp_ascending', {
      x: 0,
      y: 0,
      z: 10,
      flipped: true,
    });
    expect(localRiseAt(ramp, 0)).toBe(RAMP_RISE_MM);
    expect(localRiseAt(ramp, 1)).toBe(0);
    expect(elevationAt(ramp, 0)).toBe(10 + RAMP_RISE_MM);
    expect(elevationAt(ramp, 1)).toBe(10);
  });

  it('samples world elevation along the ramp centreline', () => {
    const ramp = makePlacedPiece('ramp_ascending', {
      x: 100,
      y: 40,
      z: 0,
      rotation: 0,
    });
    const samples = sampleElevatedRoute(ramp, geometryOf(ramp).routes[0]!.segments, 24);
    expect(samples[0]?.z).toBeCloseTo(0);
    expect(samples[samples.length - 1]?.z).toBeCloseTo(RAMP_RISE_MM);
    expect(samples[0]?.x).toBeCloseTo(100 - RAMP_LENGTH_MM / 2);
    expect(rampPitch(ramp)).toBeCloseTo(Math.atan2(RAMP_RISE_MM, RAMP_LENGTH_MM));
  });

  it('adds piece.z to a flat straight sitting on a riser', () => {
    const piece = makePlacedPiece('straight_medium', { x: 0, y: 0, z: 64 });
    expect(elevationAt(piece, 0)).toBe(64);
    expect(elevationAt(piece, 1)).toBe(64);
    expect(rampPitch(piece)).toBe(0);
  });

  it('holds a catalog riser deck at the connector height', () => {
    const riser = makePlacedPiece('riser_64', { x: 0, y: 0, z: 0 });
    expect(localHeightAt(riser, 0)).toBe(64);
    expect(localHeightAt(riser, 1)).toBe(64);
    expect(elevationAt(riser, 0.5)).toBe(64);
    expect(deckHeightMm(riser)).toBe(64);
  });
});

describe('sim impact events', () => {
  it('remembers derail speed and scales the topple roll', () => {
    const memory = rememberImpacts(new Map(), [
      {
        type: 'derail',
        trainId: 't1',
        speedMmS: 120,
        direction: 1,
        impact: { x: 0, y: 0, z: 0, heading: 0 },
      },
    ]);
    expect(memory.get('t1')?.speedMmS).toBe(120);
    expect(impactRollScale(120)).toBeGreaterThan(1);
    expect(applyImpactToRoll(1.2, memory.get('t1'))).toBeGreaterThan(1.2);
    expect(applyImpactToRoll(Math.PI / 2, memory.get('t1'))).toBeCloseTo(Math.PI / 2);
  });
});

describe('40 mm track profile', () => {
  it('cuts two grooves into a 40 mm by 12 mm wooden section', () => {
    const profile = trackProfile();
    const xs = profile.map((point) => point.s);
    const hs = profile.map((point) => point.h);
    expect(Math.min(...xs)).toBe(-20);
    expect(Math.max(...xs)).toBe(20);
    expect(Math.min(...hs)).toBe(0);
    expect(Math.max(...hs)).toBe(TRACK_HEIGHT_MM);
    expect(profile.some((point) => point.groove)).toBe(true);
    const grooveFloor = profile.filter(
      (point) => point.groove && point.h < TRACK_HEIGHT_MM,
    );
    expect(
      grooveFloor.every((point) => point.h === TRACK_HEIGHT_MM - GROOVE_DEPTH_MM),
    ).toBe(true);
  });
});
