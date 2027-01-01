// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { getPieceType } from '../src/catalog/catalog';
import { footprintCorners, geometryOf } from '../src/catalog/geometry';
import { DEAD_END } from '../src/catalog/types';
import { fitView } from '../src/editor/fit';
import { pieceAt } from '../src/editor/pick';
import { withRebuiltConnections } from '../src/layout/connections';
import {
  activeLayout,
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { duplicateTrack } from '../src/layout/duplicate';
import {
  coversBuilding,
  duplicateObject,
  OBJECT_PRESETS,
  placeObject,
  presetOf,
} from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import { applySnap, findSnap } from '../src/layout/snap';
import type { Layout, PlacedPiece } from '../src/layout/types';
import { validateLayout } from '../src/layout/validate';
import { BUILDING_MODELS } from '../src/render3d/buildings';
import { layoutPoints } from '../src/render3d/camera';
import { createSceneObject } from '../src/render3d/scenery';
import { paintMaterial } from '../src/render3d/materials';
import { createStructure } from '../src/render3d/structures';
import { createTrackMesh } from '../src/render3d/trackMesh';
import { poseOnTrain } from '../src/train/follower';
import { Table, TrackLayer, trainAt } from './train-layouts';

/** Top of the wood above the foot of the track. */
const WOOD_MM = 12;

const at = (typeId: string, options: Partial<PlacedPiece> = {}): PlacedPiece =>
  makePlacedPiece(typeId, { id: typeId, x: 0, y: 0, ...options });

const boxOf = (object: THREE.Object3D): THREE.Box3 =>
  new THREE.Box3().setFromObject(object, true);

const trackBox = (piece: PlacedPiece): THREE.Box3 =>
  boxOf(createTrackMesh(piece, paintMaterial));

/** The whole toy: its track and its building. */
function toyBox(piece: PlacedPiece): THREE.Box3 {
  return trackBox(piece).union(boxOf(createStructure(piece)!));
}

/** No part of the building or its track may reach into the table. */
function expectOnTable(piece: PlacedPiece): void {
  expect(boxOf(createStructure(piece)!).min.y).toBeGreaterThanOrEqual(0);
  expect(trackBox(piece).min.y).toBeGreaterThanOrEqual(0);
}

/** Local X of whatever is in the way of a train `tall` above the wood of a track. */
function inTheWay(piece: PlacedPiece, y: number, z: number, tall: number): number[] {
  const structure = createStructure(piece)!;
  structure.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const hits: number[] = [];
  for (let up = z + WOOD_MM + 1; up < z + WOOD_MM + tall; up += 3) {
    for (const side of [-20, -16, -8, 0, 8, 16, 20]) {
      ray.set(new THREE.Vector3(-400, up, -y + side), new THREE.Vector3(1, 0, 0));
      hits.push(...ray.intersectObject(structure).map(({ point }) => point.x));
    }
  }
  return hits;
}

/** Runs a train from one piece to another, and gives the heights it was at. */
function heightsOnTheWay(
  layout: Layout,
  from: string,
  over: { pieceId: string; routeId: string },
  to: string,
  events: string[] = [],
): number[] {
  const table = new Table(layout, [trainAt('a', from, 90)]);
  const heights: number[] = [];
  const routes = new Set<string>();
  table.until(() => {
    const train = table.train('a');
    expect(train.motion).toBe('running');
    if (train.pieceId === over.pieceId) routes.add(train.routeId);
    heights.push(poseOnTrain(table.layout, train)!.z);
    return train.pieceId === to;
  }, 60);
  expect([...routes]).toEqual([over.routeId]);
  expect(table.types()).toEqual(events);
  return heights;
}

const biggestStep = (heights: number[]): number =>
  Math.max(...heights.slice(1).map((height, i) => Math.abs(height - heights[i]!)));

const ends = (typeId: string) =>
  getPieceType(typeId).connectors.map(({ id, x, y, z, heading, gender }) => ({
    id,
    x,
    y,
    z: z ?? 0,
    heading,
    gender,
  }));

describe('cargo crane', () => {
  /** A straight at both ends of both lanes. */
  function craneLayout(): TrackLayer {
    const track = new TrackLayer();
    track.first('crane', 'dest_crane');
    for (const lane of [1, 2]) {
      track.add(`west${lane}`, 'straight_long', `crane.a${lane}`, 'b');
      track.add(`east${lane}`, 'straight_long', `crane.b${lane}`, 'a');
    }
    return track;
  }

  it('has four sockets on two parallel lanes', () => {
    const west = { x: -54, z: 0, heading: Math.PI, gender: 'female' };
    const east = { x: 54, z: 0, heading: 0, gender: 'female' };
    expect(ends('dest_crane')).toEqual([
      { id: 'a1', y: -22, ...west },
      { id: 'b1', y: -22, ...east },
      { id: 'a2', y: 22, ...west },
      { id: 'b2', y: 22, ...east },
    ]);
    const { routes, switchable, category } = getPieceType('dest_crane');
    expect(routes.map(({ id, from, to, via }) => [id, from, to, via])).toEqual([
      ['lane1', 'a1', 'b1', 'through'],
      ['lane2', 'a2', 'b2', 'through'],
    ]);
    expect(switchable).toBe(false);
    expect(category).toBe('station');
  });

  it('snaps straight track to all four sockets', () => {
    const crane = at('dest_crane');
    for (const { id, x, y } of ends('dest_crane')) {
      const out = Math.sign(x);
      const straight = at('straight_long', {
        id: 's',
        x: x + out * 114,
        y: y + 4,
        rotation: out < 0 ? 0 : Math.PI,
      });
      const snap = findSnap(straight, [crane], [])!;
      expect(snap.target.connectorId).toBe(id);
      expect(snap.pose.z).toBe(0);
      expect(snap.pose.y).toBeCloseTo(y);
    }
  });

  it.each([1, 2])('lets a train run through lane %i', (lane) => {
    const heights = heightsOnTheWay(
      craneLayout().layout(),
      `west${lane}`,
      { pieceId: 'crane', routeId: `lane${lane}` },
      `east${lane}`,
    );
    expect(Math.max(...heights.map(Math.abs))).toBeLessThan(0.01);
  });

  it('lets trains pass each other on the two lanes, with safe running on', () => {
    const layout = { ...craneLayout().layout(), safeRunning: true };
    const table = new Table(layout, [
      trainAt('a', 'west1', 150),
      trainAt('b', 'east2', 66, { direction: -1 }),
    ]);
    let together = false;
    table.until(() => {
      const [a, b] = [table.train('a').pieceId, table.train('b').pieceId];
      together ||= a === 'crane' && b === 'crane';
      return a === 'east1' && b === 'west2';
    }, 60);
    expect(together).toBe(true);
    expect(table.events).toEqual([]);
  });

  it.each([false, true])('stands on the table at full size, flipped: %s', (flipped) => {
    const piece = at('dest_crane', { flipped });
    const box = toyBox(piece);
    expectOnTable(piece);
    expect(box.max.y).toBeGreaterThan(165);
    expect(box.max.y).toBeLessThan(180);
    const size = box.getSize(new THREE.Vector3());
    expect(Math.abs(size.x - 108)).toBeLessThan(1);
    expect(Math.abs(size.z - 116)).toBeLessThan(3);
  });

  it.each([false, true])('leaves 64 mm over both lanes, flipped: %s', (flipped) => {
    for (const y of [-22, 22]) {
      expect(inTheWay(at('dest_crane', { flipped }), y, 0, 64)).toEqual([]);
    }
  });

  it('draws wood for both lanes', () => {
    const box = trackBox(at('dest_crane'));
    expect(box.min.z).toBeCloseTo(-42, 0);
    expect(box.max.z).toBeCloseTo(42, 0);
  });
});

describe('sawmill', () => {
  /** Ramps up to the high track, and a straight at each of the two pegs on the table. */
  function millLayout(): TrackLayer {
    const track = new TrackLayer();
    track.first('mill', 'dest_sawmill');
    track.add('up', 'ramp_ascending', 'mill.a_upper', 'b');
    track.add('down', 'ramp_ascending', 'mill.b_upper', 'b');
    track.add('foot', 'straight_long', 'down.a', 'b');
    track.add('west', 'straight_long', 'mill.a_lower', 'a');
    track.add('inner', 'straight_long', 'mill.a2_lower', 'a');
    return track;
  }

  it('has both pegs on the left end, and nothing on the right end of the saw', () => {
    const peg = { x: -144, z: 0, heading: Math.PI, gender: 'male' };
    expect(ends('dest_sawmill')).toEqual([
      { id: 'a_upper', x: -90, y: 55, z: 64, heading: Math.PI, gender: 'female' },
      { id: 'b_upper', x: 90, y: 55, z: 64, heading: 0, gender: 'female' },
      { id: 'a_lower', y: -85, ...peg },
      { id: 'a2_lower', y: -41, ...peg },
    ]);
    const { routes, switchable } = getPieceType('dest_sawmill');
    expect(routes.map(({ id, from, to, via }) => [id, from, to, via])).toEqual([
      ['upper', 'a_upper', 'b_upper', 'through'],
      ['lower', 'a_lower', DEAD_END, 'through'],
      ['lower2', 'a2_lower', DEAD_END, 'through'],
    ]);
    expect(switchable).toBe(false);
  });

  it.each(['a_upper', 'b_upper'])('snaps an ascending ramp to %s', (id) => {
    const mill = at('dest_sawmill');
    const track = new TrackLayer();
    track.first('mill', 'dest_sawmill');
    track.add('ramp', 'ramp_ascending', `mill.${id}`, 'b');
    const exact = track.pieces[1]!;
    const dropped = { ...exact, x: exact.x + 6, y: exact.y - 5, z: 0 };
    const snap = findSnap(dropped, [mill], [])!;
    expect(snap.target.connectorId).toBe(id);
    const placed = applySnap(dropped, snap);
    expect(placed.z).toBeCloseTo(0);
    expect(placed.x).toBeCloseTo(exact.x);
    expect(placed.y).toBeCloseTo(exact.y);
    const joined = withRebuiltConnections({
      ...emptyLayout(),
      pieces: [mill, placed],
    });
    expect(joined.connections).toHaveLength(1);
    expect(validateLayout(joined).map(({ code }) => code)).not.toContain('overlap');
  });

  it.each([
    ['a_lower', -85],
    ['a2_lower', -41],
  ])('snaps a straight to %s', (id, y) => {
    const track = new TrackLayer();
    track.first('mill', 'dest_sawmill');
    track.add('straight', 'straight_long', `mill.${id}`, 'a');
    const exact = track.pieces[1]!;
    const dropped = { ...exact, x: exact.x - 6, y: exact.y + 5 };
    const snap = findSnap(dropped, [track.pieces[0]!], [])!;
    expect(snap.target.connectorId).toBe(id);
    expect(snap.pose.z).toBe(0);
    expect(snap.pose.y).toBeCloseTo(y);
  });

  it.each([
    ['west', 'lower'],
    ['inner', 'lower2'],
  ])('stops a train from %s at the saw, without harm', (from, routeId) => {
    // The peg of the mill meets the socket end, so the straight runs b to a.
    const start = trainAt('a', from, 200, { direction: -1, speedMmS: 150 });
    const table = new Table(millLayout().layout(), [start]);
    table.until(() => table.train('a').motion === 'stopped', 20);
    table.run(5);
    expect(table.train('a')).toMatchObject({
      pieceId: 'mill',
      routeId,
      motion: 'stopped',
    });
    const { x, z } = poseOnTrain(table.layout, table.train('a'))!;
    expect(x).toBeLessThanOrEqual(-134);
    expect(z).toBeCloseTo(0);
    expect(table.events).toEqual([]);
  });

  it('lets a train climb to the high track and come down again', () => {
    const heights = heightsOnTheWay(
      millLayout().layout(),
      'up',
      { pieceId: 'mill', routeId: 'upper' },
      'foot',
      ['dump'],
    );
    expect(Math.max(...heights)).toBeCloseTo(64, 0);
    expect(heights.at(-1)!).toBeLessThan(5);
    expect(biggestStep(heights)).toBeLessThan(5);
  });

  it('keeps trains on the two levels apart', () => {
    const table = new Table({ ...millLayout().layout(), safeRunning: true }, [
      trainAt('low', 'west', 60, { direction: -1 }),
      trainAt('high', 'up', 130),
    ]);
    const done = new Set<string>();
    table.until(() => {
      if (table.train('low').motion === 'stopped') done.add('low');
      if (table.train('high').pieceId === 'down') done.add('high');
      return done.size === 2;
    }, 60);
    expect(table.types()).not.toContain('crash');
  });

  it.each([false, true])('stands on the table at full size, flipped: %s', (flipped) => {
    const piece = at('dest_sawmill', { flipped });
    const box = toyBox(piece);
    expectOnTable(piece);
    expect(box.max.y).toBeGreaterThan(145);
    expect(box.max.y).toBeLessThan(160);
    // The saw reaches the right end, and stops short of the left one for the pegs.
    const building = boxOf(createStructure(piece)!);
    expect(building.max.x).toBeCloseTo(144, 0);
    expect(building.min.x).toBeCloseTo(-134, 0);
    expect(Math.abs(box.getSize(new THREE.Vector3()).z - 210)).toBeLessThan(2);
  });

  it.each([false, true])(
    'leaves room for trains on all its tracks, flipped: %s',
    (flip) => {
      const piece = at('dest_sawmill', { flipped: flip });
      const side = flip ? -1 : 1;
      // The high line is clear far past its ends, where the ramps are.
      expect(inTheWay(piece, 55 * side, 64, 56)).toEqual([]);
      // Nothing of the building reaches over the pegs, where the cars wait for the halves.
      for (const y of [-85, -41]) {
        expect(Math.min(...inTheWay(piece, y * side, 0, 64))).toBeGreaterThan(-134.5);
      }
    },
  );

  it('keeps the hut clear of a train on the ramp', () => {
    const piece = at('dest_sawmill');
    const structure = createStructure(piece)!;
    structure.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    // Straight down beside the end of the high track, over the width of the wood.
    for (let x = -140; x < -91; x += 4) {
      for (const z of [-75, -65, -55, -45, -35]) {
        ray.set(new THREE.Vector3(x, 300, z), new THREE.Vector3(0, -1, 0));
        const top = ray.intersectObject(structure)[0]?.point.y ?? 0;
        expect(top).toBeLessThan(10);
      }
    }
  });

  it('draws the wood of each track at its own height', () => {
    const mesh = createTrackMesh(at('dest_sawmill'), paintMaterial);
    mesh.updateMatrixWorld(true);
    const topAt = (x: number, y: number): number => {
      const ray = new THREE.Raycaster(
        new THREE.Vector3(x, 300, -y),
        new THREE.Vector3(0, -1, 0),
      );
      return ray.intersectObject(mesh, true)[0]!.point.y;
    };
    expect(topAt(-139, -85)).toBeCloseTo(WOOD_MM, 0);
    expect(topAt(-139, -41)).toBeCloseTo(WOOD_MM, 0);
    expect(topAt(-60, 55)).toBeCloseTo(64 + WOOD_MM, 0);
  });
});

describe('ground under a building', () => {
  it('picks the sawmill between its tracks, turned or flipped, but not beside it', () => {
    const mill = at('dest_sawmill', { x: 40, y: 20, rotation: Math.PI / 2 });
    expect(pieceAt([mill], 40, 20)?.id).toBe(mill.id);
    expect(pieceAt([mill], 40, 20 + 140)?.id).toBe(mill.id);
    expect(pieceAt([mill], 40 + 140, 20)).toBeNull();
  });

  it('still picks the track of another piece that lies there', () => {
    const mill = at('dest_sawmill');
    const other = at('straight_mini', { id: 'other', y: -20 });
    expect(pieceAt([mill, other], 0, -20)?.id).toBe('other');
  });

  it('frames the whole building in both views', () => {
    const layout = { ...emptyLayout(), pieces: [at('dest_sawmill')] };
    const view = fitView(layout, 1);
    expect(view.centerX).toBeCloseTo(0);
    expect(view.centerY).toBeCloseTo(0);
    expect(view.viewHeight).toBeGreaterThanOrEqual(288);
    const box = new THREE.Box3().setFromPoints(layoutPoints(layout));
    expect(box.containsBox(boxOf(createStructure(layout.pieces[0]!)!))).toBe(true);
  });
});

const TYPES = ['dest_crane', 'dest_sawmill'] as const;
const layoutOf = (...pieces: PlacedPiece[]): Layout => ({ ...emptyLayout(), pieces });

describe('copies', () => {
  it.each(TYPES)('puts a copy of %s clear of the first, on the table', (typeId) => {
    for (const rotation of [0, Math.PI / 4]) {
      const layout = layoutOf(at(typeId, { rotation }));
      const after = duplicateTrack(layout, [typeId]);
      const [source, copy] = after.pieces;
      expect({ ...copy, id: typeId, x: 0, y: 0 }).toEqual(source);
      const gap = Math.hypot(copy!.x, copy!.y);
      // Beside it, along the depth of the building.
      expect(gap).toBeGreaterThan(getPieceType(typeId).footprint!.depthMm + 20);
      for (const { x, y } of footprintCorners(copy!)) {
        expect(Math.abs(x)).toBeLessThanOrEqual(layout.table.widthMm / 2);
        expect(Math.abs(y)).toBeLessThanOrEqual(layout.table.depthMm / 2);
      }
      expect(after.connections).toEqual([]);
    }
  });

  it('keeps the copy of a building off other track and objects', () => {
    const layout = placeObject(
      layoutOf(at('dest_crane'), at('straight_long', { y: -125 })),
      'tree',
      0,
      125,
    );
    const copy = duplicateTrack(layout, ['dest_crane']).pieces.at(-1)!;
    const alone = layoutOf(copy);
    expect(coversBuilding(alone, layout.objects[0]!)).toBe(false);
    for (let x = -108; x <= 108; x += 9) {
      expect(pieceAt([copy], x, -125)).toBeNull();
    }
  });

  it('copies plain track and objects to spots outside a building', () => {
    const mill = at('dest_sawmill');
    const plain = at('straight_mini', { y: -170 });
    const copy = duplicateTrack(layoutOf(mill, plain), [plain.id]).pieces.at(-1)!;
    expect(pieceAt([mill], copy.x, copy.y)).toBeNull();

    const before = placeObject(layoutOf(mill), 'tree', 0, 120);
    const trees = duplicateObject(before, before.objects[0]!.id);
    expect(coversBuilding(trees, trees.objects.at(-1)!)).toBe(false);
  });
});

describe('yellow water tower', () => {
  const tower = (piece: PlacedPiece, x: number, y: number) =>
    placeObject(layoutOf(piece), 'water_tower_yellow', x, y);

  it.each([
    [0, 50],
    [0, -50],
    [30, 0],
  ])('does not take hold inside the crane, at %i, %i', (x, y) => {
    expect(tower(at('dest_crane'), x, y).objects[0]!.attachedTo).toBeUndefined();
  });

  it.each([
    [0, -40],
    [20, -130],
    [20, 130],
  ])('does not take hold of the sawmill, which has no open track, at %i, %i', (x, y) => {
    expect(tower(at('dest_sawmill'), x, y).objects[0]!.attachedTo).toBeUndefined();
  });
});

describe('saves', () => {
  it('opens a save with the old crane and sawmill objects as they were', () => {
    const before = placeObject(
      placeObject(emptyLayout('Old'), 'crane', -200, 50),
      'sawmill',
      150,
      -10,
    );
    const saved = serializeWorkspace(createWorkspace(before));
    const layout = activeLayout(parseWorkspace(JSON.parse(saved)));
    expect(layout.objects).toEqual(before.objects);
    expect(layout.objects.map((object) => presetOf(object).id)).toEqual([
      'crane',
      'sawmill',
    ]);
    for (const object of layout.objects) {
      const box = boxOf(createSceneObject(object));
      expect(box.isEmpty()).toBe(false);
      expect(box.min.y).toBeGreaterThanOrEqual(0);
    }
  });

  it('keeps both as table objects that are not offered', () => {
    for (const id of ['crane', 'sawmill'] as const) {
      expect(OBJECT_PRESETS.find((preset) => preset.id === id)?.retired).toBe(true);
      expect(BUILDING_MODELS[id]().length).toBeGreaterThan(0);
    }
  });

  it.each([
    ['dest_crane', 2],
    ['dest_sawmill', 3],
  ])('saves and opens %s', (typeId, routes) => {
    const layout = { ...emptyLayout(), pieces: [at(typeId, { rotation: 0.5 })] };
    const saved = serializeWorkspace(createWorkspace(layout));
    const [piece] = activeLayout(parseWorkspace(JSON.parse(saved))).pieces;
    expect(piece).toEqual(layout.pieces[0]);
    expect(geometryOf(piece!).routes).toHaveLength(routes);
  });
});
