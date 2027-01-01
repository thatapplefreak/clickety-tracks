import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TRACK_HEIGHT_MM, TRACK_WIDTH_MM } from '../src/catalog/dimensions';
import { geometryOf } from '../src/catalog/geometry';
import {
  buildBridgeLayout,
  buildFigureEightLayout,
  buildOvalLayout,
  buildOverUnderLayout,
  buildTunnelLayout,
} from '../src/layout/samples';
import { emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import type { Layout, PlacedPiece, TrainState } from '../src/layout/types';
import { sampleElevatedRoute, type ElevatedSample } from '../src/geometry/elevatedRoute';
import { applyImpactToRoll } from '../src/render3d/events';
import { toppledVehiclePose } from '../src/render3d/topplePose';
import {
  applyToppledPose,
  createCarMesh,
  createEngineMesh,
} from '../src/render3d/trainMesh';
import { VEHICLE_SIZE } from '../src/render3d/vehicleSize';
import { consistPoses, type ConsistPose } from '../src/train/follower';
import { beginCrash, beginDerail, stepWreck } from '../src/train/wreck';

const FLAT = Math.PI / 2;

function layoutOf(...pieces: PlacedPiece[]): Layout {
  return { ...emptyLayout('test'), pieces };
}

function bodyOf(layout: Layout, pose: ConsistPose): THREE.Group {
  const mesh = pose.kind === 'engine' ? createEngineMesh(0x3d6ea8) : createCarMesh();
  applyToppledPose(mesh, pose, layout);
  mesh.updateMatrixWorld(true);
  return mesh;
}

/** World points throughout every box and cylinder of the vehicle. */
function solidPoints(mesh: THREE.Group): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  const n = 6;
  for (const part of mesh.children as THREE.Mesh<THREE.BufferGeometry>[]) {
    part.geometry.computeBoundingBox();
    const { min, max } = part.geometry.boundingBox!;
    for (let i = 0; i <= n; i += 1)
      for (let j = 0; j <= n; j += 1)
        for (let k = 0; k <= n; k += 1)
          points.push(
            new THREE.Vector3(
              min.x + ((max.x - min.x) * i) / n,
              min.y + ((max.y - min.y) * j) / n,
              min.z + ((max.z - min.z) * k) / n,
            ).applyMatrix4(part.matrixWorld),
          );
  }
  return points;
}

const sampled = new Map<Layout, ElevatedSample[]>();

function samplesOf(layout: Layout): ElevatedSample[] {
  let samples = sampled.get(layout);
  if (!samples) {
    samples = layout.pieces.flatMap((piece) =>
      geometryOf(piece).routes.flatMap((route) =>
        sampleElevatedRoute(piece, route.segments, 4, route),
      ),
    );
    sampled.set(layout, samples);
  }
  return samples;
}

/** Deepest distance any vehicle point sinks into the wood, millimetres. */
function overlapMm(layout: Layout, points: THREE.Vector3[]): number {
  let worst = 0;
  const centre = new THREE.Box3()
    .setFromPoints(points)
    .getBoundingSphere(new THREE.Sphere());
  const samples = samplesOf(layout).filter(
    (sample) =>
      Math.hypot(sample.x - centre.center.x, sample.y + centre.center.z) <
      centre.radius + TRACK_WIDTH_MM,
  );
  for (const sample of samples) {
    for (const point of points) {
      const dx = point.x - sample.x;
      const dy = -point.z - sample.y;
      const along = dx * Math.cos(sample.heading) + dy * Math.sin(sample.heading);
      if (Math.abs(along) > 2) continue;
      const side = Math.abs(
        -dx * Math.sin(sample.heading) + dy * Math.cos(sample.heading),
      );
      const deck = sample.z + along * Math.tan(sample.pitch);
      const up = (point.y - deck) * Math.cos(sample.pitch);
      worst = Math.max(
        worst,
        Math.min(TRACK_WIDTH_MM / 2 - side, TRACK_HEIGHT_MM - up, up),
      );
    }
  }
  return worst;
}

function settle(train: TrainState): TrainState {
  let next = train;
  for (let i = 0; i < 40; i += 1) next = stepWreck(next, 0.05);
  expect(next.motion).toBe('toppled');
  return next;
}

function trainAt(piece: PlacedPiece, distanceMm: number, direction: 1 | -1): TrainState {
  return {
    id: 't',
    pieceId: piece.id,
    routeId: geometryOf(piece).routes[0]!.id,
    distanceMm,
    direction,
    cars: [
      { kind: 'engine', lengthMm: 78 },
      { kind: 'car', lengthMm: 62 },
      { kind: 'car', lengthMm: 62 },
    ],
  };
}

describe('toppled vehicle pose', () => {
  it('lies clear of the wood all along a curved ramp and a hill', () => {
    for (const typeId of ['ramp_ascending', 'bridge_stone']) {
      const piece = makePlacedPiece(typeId, { x: 0, y: 0 });
      const layout = layoutOf(piece);
      const route = geometryOf(piece).routes[0]!;
      for (const at of sampleElevatedRoute(piece, route.segments, 9, route)) {
        // Lower down, the vehicle falls to the table instead.
        if (at.z < 20) continue;
        const pose: ConsistPose = { kind: 'engine', ...at, roll: FLAT };
        const points = solidPoints(bodyOf(layout, pose));
        expect(overlapMm(layout, points), `${typeId} at ${at.x}`).toBeLessThan(1.1);
      }
    }
  });

  it('lays an engine on the table beside a straight', () => {
    const layout = layoutOf(makePlacedPiece('straight_long', { x: 0, y: 0 }));
    const pose: ConsistPose = {
      kind: 'engine',
      x: 0,
      y: 14,
      z: 0,
      heading: 0,
      roll: FLAT,
    };
    const points = solidPoints(bodyOf(layout, pose));
    expect(Math.min(...points.map((p) => p.y))).toBeCloseTo(0);
    expect(Math.max(...points.map((p) => p.y))).toBeCloseTo(VEHICLE_SIZE.engine.widthMm);
    const nearEdge = Math.min(...points.map((p) => -p.z));
    expect(nearEdge).toBeGreaterThanOrEqual(TRACK_WIDTH_MM / 2);
    expect(nearEdge).toBeLessThan(TRACK_WIDTH_MM / 2 + 3);
  });

  it('lays an engine on top of elevated track, balanced over the centreline', () => {
    const layout = layoutOf(makePlacedPiece('straight_long', { x: 0, y: 0, z: 64 }));
    const pose: ConsistPose = {
      kind: 'engine',
      x: 0,
      y: 14,
      z: 64,
      heading: 0,
      roll: FLAT,
    };
    const points = solidPoints(bodyOf(layout, pose));
    expect(Math.min(...points.map((p) => p.y))).toBeCloseTo(64 + TRACK_HEIGHT_MM);
    const sides = points.map((p) => -p.z);
    expect(Math.min(...sides) + Math.max(...sides)).toBeCloseTo(0);
  });

  it('drops to the table when the elevated track under it was removed', () => {
    const pose: ConsistPose = {
      kind: 'car',
      x: 0,
      y: 0,
      z: 64,
      heading: 0,
      roll: FLAT,
    };
    const points = solidPoints(bodyOf(layoutOf(), pose));
    expect(Math.min(...points.map((p) => p.y))).toBeCloseTo(0);
  });

  it('moves continuously and never cuts through the track while it tips', () => {
    const layout = layoutOf(makePlacedPiece('straight_long', { x: 0, y: 0 }));
    let previous: THREE.Vector3 | null = null;
    for (let i = 0; i <= 50; i += 1) {
      const tip = i / 50;
      const pose: ConsistPose = {
        kind: 'engine',
        x: 0,
        y: 14 * tip,
        z: 0,
        heading: 0,
        roll: FLAT * tip,
      };
      // Upright wheels sit in the grooves, so only check once the body has lifted out.
      if (tip > 0.3)
        expect(overlapMm(layout, solidPoints(bodyOf(layout, pose)))).toBeLessThan(0.1);
      const { position } = toppledVehiclePose(layout, pose);
      if (previous) expect(position.distanceTo(previous)).toBeLessThan(4);
      previous = position;
    }
  });

  it.each([
    ['oval', buildOvalLayout()],
    ['figure-8', buildFigureEightLayout()],
    ['ramp to bridge', buildBridgeLayout()],
    ['over and under', buildOverUnderLayout()],
    ['tunnel under bridge', buildTunnelLayout()],
  ])('never rests a wreck inside the track on the %s sample', (_name, layout) => {
    for (const piece of layout.pieces) {
      for (const direction of [1, -1] as const) {
        for (const distance of [10, 70]) {
          const train = trainAt(piece, distance, direction);
          const other = trainAt(
            piece,
            distance + direction * 78,
            direction === 1 ? -1 : 1,
          );
          for (const wreck of [
            beginDerail(layout, train),
            beginCrash(layout, train, other),
          ]) {
            for (const pose of consistPoses(layout, settle(wreck))) {
              const roll = applyImpactToRoll(pose.roll ?? 0, {
                speedMmS: 20,
                heading: 0,
                kind: 'derail',
              });
              const points = solidPoints(bodyOf(layout, { ...pose, roll }));
              const where = `${piece.typeId} ${pose.kind} at ${pose.x.toFixed(0)},${pose.y.toFixed(0)},${pose.z.toFixed(0)}`;
              // The check extends each ramp slab straight past its tilted end face, which
              // reads as up to 1 mm of overlap at a ramp joint that the mesh does not have.
              expect(overlapMm(layout, points), where).toBeLessThan(1.1);
              expect(Math.min(...points.map((p) => p.y)), where).toBeGreaterThan(-0.01);
            }
          }
        }
      }
    }
  });
});
