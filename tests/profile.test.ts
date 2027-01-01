import { describe, expect, it } from 'vitest';
import {
  HILL_LENGTH_MM,
  HILL_RISE_MM,
  RAMP_RISE_MM,
  STONE_BRIDGE_RISE_MM,
} from '../src/catalog/dimensions';
import { geometryOf } from '../src/catalog/geometry';
import { worldConnectors } from '../src/geometry/pose';
import { profileHeight, profilePitch } from '../src/geometry/profile';
import { rebuildConnections } from '../src/layout/connections';
import {
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { isSupported, pieceHeightMm } from '../src/layout/elevation';
import { makePlacedPiece } from '../src/layout/piece';
import { validateLayout } from '../src/layout/validate';
import { pieceSamples } from '../src/suggest/validate';
import { createTrainOnLayout, poseOnTrain } from '../src/train/follower';

const ramp = { startMm: 0, endMm: 64 };
const hill = { startMm: 0, endMm: 0, peakMm: 36 };
const shares = Array.from({ length: 101 }, (_, i) => i / 100);

describe('side profiles', () => {
  it('climbs a ramp as an S-curve, level at both ends', () => {
    const heights = shares.map((t) => profileHeight(ramp, t));
    expect(heights[0]).toBe(0);
    expect(heights.at(-1)).toBe(64);
    heights.slice(1).forEach((z, i) => expect(z).toBeGreaterThan(heights[i]!));
    expect(profilePitch(ramp, 0, 216)).toBe(0);
    expect(profilePitch(ramp, 1, 216)).toBeCloseTo(0);
    // Below the straight line in the first half and above it in the second.
    expect(profileHeight(ramp, 0.25)).toBeLessThan(16);
    expect(profileHeight(ramp, 0.75)).toBeGreaterThan(48);
  });

  it('goes up and back down a hill, level at the ends and the top', () => {
    expect(profileHeight(hill, 0)).toBe(0);
    expect(profileHeight(hill, 0.5)).toBe(36);
    expect(profileHeight(hill, 1)).toBe(0);
    for (const t of [0, 0.5, 1]) expect(profilePitch(hill, t, 216)).toBeCloseTo(0);
    expect(profilePitch(hill, 0.25, 216)).toBeCloseTo(-profilePitch(hill, 0.75, 216));
  });

  it.each([
    ['ramp', ramp],
    ['hill', hill],
  ])('has a pitch that matches the heights of a %s', (_name, profile) => {
    for (const t of shares.slice(1, -1)) {
      const climb = profileHeight(profile, t + 1e-4) - profileHeight(profile, t - 1e-4);
      expect(Math.tan(profilePitch(profile, t, 216))).toBeCloseTo(
        climb / (2e-4 * 216),
        2,
      );
    }
  });
});

describe('hill pieces', () => {
  const placed = makePlacedPiece('ramp_hill', { id: 'hill', x: 0, y: 0 });

  it('has both ends at table height and its top in the middle', () => {
    expect(worldConnectors(placed, geometryOf(placed)).map((end) => end.z)).toEqual([
      0, 0,
    ]);
    expect(pieceHeightMm(placed)).toBe(HILL_RISE_MM);
    expect(Math.max(...pieceSamples(placed).map((at) => at.z))).toBeGreaterThan(
      HILL_RISE_MM - 1,
    );
    expect(isSupported({ ...emptyLayout('Hill'), pieces: [placed] }, placed)).toBe(true);
  });

  it('carries a train over the top', () => {
    const layout = { ...emptyLayout('Hill'), pieces: [placed] };
    const train = createTrainOnLayout(layout)!;
    const heightAt = (distanceMm: number) =>
      poseOnTrain(layout, { ...train, distanceMm })!.z;
    expect(heightAt(0)).toBe(0);
    expect(heightAt(HILL_LENGTH_MM / 2)).toBeCloseTo(HILL_RISE_MM);
    expect(heightAt(HILL_LENGTH_MM)).toBeCloseTo(0);
  });

  it('keeps its height through a save', () => {
    const doc = createWorkspace({ ...emptyLayout('Hill'), pieces: [placed] });
    const saved = parseWorkspace(JSON.parse(serializeWorkspace(doc)));
    expect(saved.layouts[0]!.pieces[0]!.geometry.peakMm).toBe(HILL_RISE_MM);
  });

  it('has room for track under a stone bridge', () => {
    const bridge = makePlacedPiece('bridge_stone', { id: 'bridge', x: 0, y: 0 });
    const under = makePlacedPiece('straight_long', { x: 0, y: 0, rotation: Math.PI / 2 });
    const pieces = [bridge, under];
    const issues = validateLayout({
      ...emptyLayout('Under'),
      pieces,
      connections: rebuildConnections(pieces),
    });
    expect(pieceHeightMm(bridge)).toBe(STONE_BRIDGE_RISE_MM);
    expect(issues.filter((issue) => issue.code === 'overlap')).toEqual([]);
  });
});

it('curves a saved ramp that recorded a straight climb', () => {
  const old = makePlacedPiece('ramp_ascending', { id: 'ramp', x: 0, y: 0 });
  for (const end of old.geometry.connectors) end.pitch = Math.atan2(64, 216);
  const layout = { ...emptyLayout('Old'), pieces: [old] };
  const train = { ...createTrainOnLayout(layout)!, distanceMm: 54 };
  expect(poseOnTrain(layout, train)!.z).toBeLessThan(RAMP_RISE_MM / 4);
  expect(worldConnectors(old, old.geometry).map((end) => end.z)).toEqual([
    0,
    RAMP_RISE_MM,
  ]);
});
