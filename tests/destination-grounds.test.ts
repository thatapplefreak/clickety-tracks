// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { listPieceTypes } from '../src/catalog/catalog';
import { buildingGrounds } from '../src/catalog/geometry';
import { fitView } from '../src/editor/fit';
import { pieceAt } from '../src/editor/pick';
import {
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { duplicateTrack } from '../src/layout/duplicate';
import {
  coversBuilding,
  findTrackSnapForObject,
  OBJECT_PRESETS,
} from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import type { Layout, PlacedPiece, SceneObject } from '../src/layout/types';
import { createStructure } from '../src/render3d/structures';

const TYPES = listPieceTypes()
  .map(({ id }) => id)
  .filter((id) => id.startsWith('dest_'));
const TOWER = OBJECT_PRESETS.find(({ id }) => id === 'water_tower_yellow')!;

function layoutOf(...pieces: PlacedPiece[]): Layout {
  return { ...emptyLayout(), pieces };
}

/** Every place where the yellow tower takes hold of track, from a grid of points. */
function towers(layout: Layout): SceneObject[] {
  const found: SceneObject[] = [];
  for (let x = -260; x <= 260; x += 20) {
    for (let y = -260; y <= 260; y += 20) {
      const snap = findTrackSnapForObject(layout, TOWER, x, y);
      if (snap) found.push({ id: 't', kind: TOWER.kind, name: TOWER.name, ...snap });
    }
  }
  return found;
}

it('has all five buildings with their own track', () => {
  expect([...TYPES].sort()).toEqual([
    'dest_crane',
    'dest_grain_mill',
    'dest_sawmill',
    'dest_signal_house',
    'dest_water_tower',
  ]);
});

describe.each(TYPES)('ground of %s', (typeId) => {
  const poses = [false, true].flatMap((flipped) =>
    [0, Math.PI / 4].map((rotation) =>
      makePlacedPiece(typeId, { id: 'building', x: 0, y: 0, rotation, flipped }),
    ),
  );

  it('has a building that a click on its ground picks', () => {
    for (const piece of poses) {
      expect(createStructure(piece)).not.toBeNull();
      const grounds = buildingGrounds(piece);
      expect(grounds.length).toBeGreaterThan(0);
      for (const corners of grounds) {
        const x = corners.reduce((sum, corner) => sum + corner.x, 0) / 4;
        const y = corners.reduce((sum, corner) => sum + corner.y, 0) / 4;
        expect(pieceAt([piece], x, y)).toBe(piece);
      }
    }
  });

  it('keeps the yellow tower out, on its own track and on track beside it', () => {
    for (const piece of poses) {
      const beside = [-1, 1].map((side) =>
        makePlacedPiece('straight_long', { id: `s${side}`, x: 0, y: side * 150 }),
      );
      for (const layout of [layoutOf(piece), layoutOf(piece, ...beside)]) {
        const inside = towers(layout).filter((tower) => coversBuilding(layout, tower));
        expect(inside).toEqual([]);
      }
      expect(towers(layoutOf(...beside)).length).toBeGreaterThan(0);
    }
  });

  it('copies it clear of every other building', () => {
    for (const piece of poses) {
      for (const other of TYPES) {
        const near = makePlacedPiece(other, { id: 'near', x: 0, y: 230 });
        const layout = layoutOf(piece, near);
        const copy = duplicateTrack(layout, [piece.id]).pieces.at(-1)!;
        expect(copy.typeId).toBe(typeId);
        for (const corners of buildingGrounds(copy)) {
          for (const { x, y } of corners) expect(pieceAt([piece, near], x, y)).toBeNull();
        }
      }
    }
  });

  it('fits its whole ground in the 2D view', () => {
    for (const piece of poses) {
      const view = fitView(layoutOf(piece), 1);
      for (const { x, y } of buildingGrounds(piece).flat()) {
        expect(Math.abs(x - view.centerX)).toBeLessThanOrEqual(view.viewHeight / 2);
        expect(Math.abs(y - view.centerY)).toBeLessThanOrEqual(view.viewHeight / 2);
      }
    }
  });
});

it('saves and opens a layout with all five', () => {
  const pieces = TYPES.map((id, i) => makePlacedPiece(id, { x: 0, y: i * 250 }));
  const saved = serializeWorkspace(createWorkspace(layoutOf(...pieces)));
  expect(parseWorkspace(JSON.parse(saved)).layouts[0]!.pieces).toEqual(pieces);
});
