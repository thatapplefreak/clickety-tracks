import { describe, expect, it } from 'vitest';
import { carryPiece, dragPiece, withMovedPiece } from '../src/editor/drag';
import { rebuildConnections } from '../src/layout/connections';
import { emptyLayout } from '../src/layout/document';
import { placeObject } from '../src/layout/objects';
import type { Layout, PlacedPiece } from '../src/layout/types';
import { piece } from './helpers';

const layoutOf = (pieces: PlacedPiece[]): Layout => ({
  ...emptyLayout('Test'),
  pieces,
  connections: rebuildConnections(pieces),
});

describe('carryPiece and dragPiece', () => {
  it('carryPiece keeps startZ in an empty spot while dragPiece drops to the table', () => {
    const layout = layoutOf([
      piece({ id: 'a', typeId: 'straight_short', x: 0, y: 0, z: 64 }),
    ]);

    const carried = carryPiece(layout, 'a', 200, 150, 64);
    const dropped = dragPiece(layout, 'a', 200, 150, 64);

    expect(carried[0]).toMatchObject({ id: 'a', x: 200, y: 150, z: 64 });
    expect(dropped[0]).toMatchObject({ id: 'a', x: 200, y: 150, z: 0 });
  });

  it('carryPiece uses startZ even when the piece currently sits at a different height', () => {
    const layout = layoutOf([
      piece({ id: 'a', typeId: 'straight_short', x: 0, y: 0, z: 0 }),
    ]);

    const carried = carryPiece(layout, 'a', 180, -90, 64);
    const dropped = dragPiece(layout, 'a', 180, -90, 64);

    expect(carried[0]).toMatchObject({ id: 'a', x: 180, y: -90, z: 64 });
    expect(dropped[0]).toMatchObject({ id: 'a', x: 180, y: -90, z: 0 });
  });

  it('returns the pieces unchanged when pieceId is not in the layout', () => {
    const layout = layoutOf([
      piece({ id: 'a', typeId: 'straight_short', x: 10, y: 20, z: 64 }),
    ]);

    expect(carryPiece(layout, 'missing', 200, 150, 64)).toBe(layout.pieces);
    expect(dragPiece(layout, 'missing', 200, 150, 64)).toBe(layout.pieces);
  });

  it('snaps a carried piece moved next to a neighbour', () => {
    const layout = layoutOf([
      piece({ id: 'anchor', typeId: 'straight_short', x: 0, y: 0, z: 0 }),
      piece({ id: 'mover', typeId: 'straight_short', x: 300, y: 200, z: 64 }),
    ]);

    const carried = carryPiece(layout, 'mover', 112, 4, 64);
    const moved = carried.find((item) => item.id === 'mover')!;
    const anchor = carried.find((item) => item.id === 'anchor')!;

    expect(moved.x).toBeCloseTo(108, 5);
    expect(moved.y).toBeCloseTo(0, 5);
    expect(moved.z).toBe(0);
    expect(anchor).toBe(layout.pieces[0]);
  });

  it('keeps an elevated piece at startZ when carried clear of a riser, unlike dragPiece', () => {
    const layout = layoutOf([
      piece({ id: 'riser', typeId: 'riser_64', x: 0, y: 0 }),
      piece({ id: 'top', typeId: 'straight_short', x: 108, y: 0, z: 64 }),
    ]);

    const carriedNear = carryPiece(layout, 'top', 112, 5, 64);
    const carriedClear = carryPiece(layout, 'top', 108, 120, 64);
    const droppedClear = dragPiece(layout, 'top', 108, 120, 64);

    expect(carriedNear[1]).toMatchObject({ x: 108, y: 0, z: 64 });
    expect(carriedClear[1]).toMatchObject({ x: 108, y: 120, z: 64 });
    expect(droppedClear[1]).toMatchObject({ x: 108, y: 120, z: 0 });
  });
});

describe('withMovedPiece', () => {
  it('returns a layout whose pieces are the given list', () => {
    const layout = layoutOf([
      piece({ id: 'a', typeId: 'straight_short', x: 0, y: 0 }),
      piece({ id: 'b', typeId: 'straight_short', x: 250, y: 0 }),
    ]);
    const nextPieces = carryPiece(layout, 'a', 40, 60, 0);

    const next = withMovedPiece(layout, 'a', nextPieces);

    expect(next.pieces).toBe(nextPieces);
    expect(next.id).toBe(layout.id);
    expect(next.revision).toBe(layout.revision);
    expect(layout.pieces[0]).toMatchObject({ x: 0, y: 0 });
  });

  it('moves objects attached to the moved piece and leaves other objects alone', () => {
    const base = layoutOf([piece({ id: 'host', typeId: 'straight_long', x: 0, y: 0 })]);
    const withTower = placeObject(base, 'water_tower_yellow', 0, 50);
    const layout = placeObject(withTower, 'tree', -200, -200);
    const towerBefore = layout.objects[0]!;
    const treeBefore = layout.objects[1]!;
    expect(towerBefore.attachedTo?.pieceId).toBe('host');

    const movedPieces = carryPiece(layout, 'host', 100, 80, 0);
    const next = withMovedPiece(layout, 'host', movedPieces);

    expect(next.pieces).toBe(movedPieces);
    expect(next.objects[0]!.x).toBeCloseTo(towerBefore.x + 100, 5);
    expect(next.objects[0]!.y).toBeCloseTo(towerBefore.y + 80, 5);
    expect(next.objects[0]!.attachedTo).toEqual(towerBefore.attachedTo);
    expect(next.objects[1]).toBe(treeBefore);
  });

  it('still replaces pieces when pieceId is not in the layout', () => {
    const layout = layoutOf([piece({ id: 'a', typeId: 'straight_short', x: 0, y: 0 })]);
    const replacement = [piece({ id: 'a', typeId: 'straight_short', x: 50, y: 25 })];

    const next = withMovedPiece(layout, 'missing', replacement);

    expect(next.pieces).toBe(replacement);
    expect(next.objects).toBe(layout.objects);
  });
});
