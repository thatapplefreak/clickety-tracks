// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { getPieceType, listPieceTypes } from '../src/catalog/catalog';
import { DESTINATION_PLANS } from '../src/catalog/destinations';
import { STRAIGHT_4IN_MM, STRAIGHT_MEDIUM_MM } from '../src/catalog/dimensions';
import { validateCatalog } from '../src/catalog/validate';
import { attachPiece, createEmptyWorkspace, placePiece } from '../src/commands/workspace';
import { pieceAt } from '../src/editor/pick';
import { defaultCollection } from '../src/layout/collection';
import {
  activeLayout,
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { OBJECT_PRESETS, placeObject, presetOf } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import { createSceneObject } from '../src/render3d/scenery';
import { createStructure, pieceHeadroomMm } from '../src/render3d/structures';
import { createTrackMesh } from '../src/render3d/trackMesh';
import { paintMaterial } from '../src/render3d/materials';
import { trainStatus } from '../src/train/roster';
import { paletteRows } from '../src/ui/palette-model';
import { line, Table, trainAt } from './train-layouts';

const PIECES = [
  { id: 'dest_water_tower', length: STRAIGHT_4IN_MM, b: 'male', depth: 112, height: 138 },
  { id: 'dest_signal_house', length: STRAIGHT_4IN_MM, b: 'male', depth: 88, height: 105 },
  {
    id: 'dest_grain_mill',
    length: STRAIGHT_MEDIUM_MM,
    b: 'female',
    depth: 96,
    height: 170,
  },
] as const;

function structureBox(id: string, flipped = false): THREE.Box3 {
  const mesh = createStructure(makePlacedPiece(id, { x: 0, y: 0, flipped }))!;
  return new THREE.Box3().setFromObject(mesh);
}

describe.each(PIECES)('$id', ({ id, length, b, depth, height }) => {
  it('is a straight with the right ends', () => {
    const type = getPieceType(id);
    expect(type.category).toBe('station');
    expect(type.connectors).toMatchObject([
      { id: 'a', x: -length / 2, y: 0, z: 0, heading: Math.PI, gender: 'female' },
      { id: 'b', x: length / 2, y: 0, z: 0, heading: 0, gender: b },
    ]);
    expect(type.routes).toHaveLength(1);
    expect(type.routes[0]).toMatchObject({ from: 'a', to: 'b', via: 'through' });
  });

  it('is in the stations palette', () => {
    const rows = paletteRows(emptyLayout('Test'), defaultCollection(), {
      search: '',
      category: 'station',
      ownedOnly: false,
    });
    expect(rows.map((row) => row.piece.id)).toContain(id);
  });

  it.each(['a', 'b'] as const)('takes straight track at end %s', (end) => {
    const gender = end === 'a' ? 'female' : b;
    const other = gender === 'female' ? 'b' : 'a';
    const placed = placePiece(createEmptyWorkspace(), id, 0, 0);
    const first = activeLayout(placed).pieces[0]!;
    const doc = attachPiece(placed, 'straight_medium', first.id, end, other);
    const { pieces, connections } = activeLayout(doc);
    expect(connections).toHaveLength(1);
    const reach = (length + STRAIGHT_MEDIUM_MM) / 2;
    expect(pieces[1]!.x).toBeCloseTo(end === 'a' ? -reach : reach);
    expect(pieces[1]!.y).toBeCloseTo(0);
  });

  it.each([1, -1] as const)('lets a train run through, direction %i', (direction) => {
    const long = 'straight_long';
    const table = new Table(line([long, long, id, long, long]).layout(), [
      trainAt('a', direction === 1 ? 'p0' : 'p4', 150, { direction }),
    ]);
    const visited = new Set<string>();
    let stopped = false;
    table.until(() => {
      visited.add(table.train('a').pieceId);
      stopped ||= trainStatus(table.train('a')) === 'at station';
      return table.train('a').pieceId === (direction === 1 ? 'p4' : 'p0');
    });
    expect(visited).toContain('p2');
    expect(stopped).toBe(true);
    expect(table.events).toEqual([]);
    expect(table.train('a').motion).toBe('running');
  });

  it.each([false, true])(
    'stands on the table at its real size, flipped %s',
    (flipped) => {
      const piece = makePlacedPiece(id, { x: 0, y: 0, flipped });
      const box = structureBox(id, flipped);
      const all = box
        .clone()
        .union(new THREE.Box3().setFromObject(createTrackMesh(piece, paintMaterial)));
      expect(all.min.y).toBeGreaterThanOrEqual(-0.05);
      expect(box.min.y).toBeCloseTo(0);
      expect(Math.abs(box.max.y - height)).toBeLessThan(3);
      expect(pieceHeadroomMm(piece)).toBeCloseTo(box.max.y);
      // Roof edges may reach a few millimetres past the base.
      const size = all.getSize(new THREE.Vector3());
      expect(size.z).toBeGreaterThanOrEqual(depth - 0.01);
      expect(size.z).toBeLessThan(depth + 8);
      expect(box.min.x).toBeCloseTo(-length / 2);
      expect(box.max.x).toBeCloseTo(length / 2);
    },
  );

  it.each([false, true])('keeps the way clear for trains, flipped %s', (flipped) => {
    const mesh = createStructure(makePlacedPiece(id, { x: 0, y: 0, flipped }))!;
    mesh.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    // Over the whole width of the track, and 56 mm up from its top.
    for (let y = 0.5; y <= 69; y += 4) {
      for (let z = -19.5; z <= 19.5; z += 3) {
        ray.set(new THREE.Vector3(-300, y, z), new THREE.Vector3(1, 0, 0));
        expect(ray.intersectObject(mesh), `y ${y}, z ${z}`).toEqual([]);
      }
    }
  });

  it('can be clicked on the wood beside its track', () => {
    const plan = DESTINATION_PLANS[id]!;
    const y = (plan.bases[0]!.fromY + plan.bases[0]!.toY) / 2 + 6;
    const piece = makePlacedPiece(id, { x: 100, y: 50, rotation: Math.PI / 2 });
    expect(pieceAt([piece], 100 - y, 50)).toBe(piece);
    expect(pieceAt([{ ...piece, flipped: true }], 100 + y, 50)?.id).toBe(piece.id);
    expect(pieceAt([piece], 100 - 150, 50)).toBeNull();
  });
});

it('opens the grain mill at least 44 mm wide', () => {
  const mesh = createStructure(makePlacedPiece('dest_grain_mill'))!;
  mesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  for (const y of [13, 40, 68]) {
    for (const z of [-22, 22]) {
      ray.set(new THREE.Vector3(-300, y, z), new THREE.Vector3(1, 0, 0));
      expect(ray.intersectObject(mesh), `y ${y}, z ${z}`).toEqual([]);
    }
  }
  // The roof does span the track.
  ray.set(new THREE.Vector3(40, 300, 0), new THREE.Vector3(0, -1, 0));
  expect(ray.intersectObject(mesh).length).toBeGreaterThan(0);
});

it.each(['dest_water_tower', 'dest_signal_house'])(
  'puts %s on the other side when flipped',
  (id) => {
    expect(structureBox(id).max.z).toBeLessThan(-18);
    expect(structureBox(id, true).min.z).toBeCloseTo(-structureBox(id).max.z);
  },
);

it('keeps the catalog valid, with a ground plan for each of these pieces', () => {
  expect(validateCatalog()).toEqual([]);
  const types = listPieceTypes().filter(({ id }) => id.startsWith('dest_'));
  // The crane and the sawmill, which have several tracks, give one footprint instead.
  const planned = types.filter(({ footprint }) => !footprint).map(({ id }) => id);
  expect(planned.sort()).toEqual(Object.keys(DESTINATION_PLANS).sort());
  const others = types.filter(({ footprint }) => footprint).map(({ id }) => id);
  expect(others.sort()).toEqual(['dest_crane', 'dest_sawmill']);
});

describe('saves from before these were track', () => {
  it.each([
    ['water_tower', 'Water tower'],
    ['signal_house', 'Signal house'],
    ['grain_mill', 'Grain mill'],
  ])('still loads and draws the %s object', (id, name) => {
    const layout = placeObject(emptyLayout('Old'), 'tree', 200, 0);
    const old = {
      id: 'obj-old',
      kind: 'building' as const,
      name,
      x: 30,
      y: -40,
      z: 0,
      rotation: 1,
    };
    const saved = serializeWorkspace(
      createWorkspace({ ...layout, objects: [old, ...layout.objects] }),
    );
    const object = parseWorkspace(JSON.parse(saved)).layouts[0]!.objects[0]!;
    expect(object).toEqual(old);
    expect(presetOf(object).id).toBe(id);
    const box = new THREE.Box3().setFromObject(createSceneObject(object).children[0]!);
    expect(box.min.y).toBeGreaterThan(-0.05);
    expect(box.max.y).toBeGreaterThan(40);
    expect(OBJECT_PRESETS.find((preset) => preset.id === id)?.retired).toBe(true);
  });

  it('round-trips a layout that uses the new pieces', () => {
    const pieces = PIECES.map(({ id }, i) => makePlacedPiece(id, { x: 0, y: i * 200 }));
    const layout = { ...emptyLayout('New'), pieces };
    const saved = serializeWorkspace(createWorkspace(layout));
    expect(parseWorkspace(JSON.parse(saved)).layouts[0]!.pieces).toEqual(pieces);
  });
});
