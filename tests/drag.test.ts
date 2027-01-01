import { describe, expect, it } from 'vitest';
import { dragPiece } from '../src/editor/drag';
import { rebuildConnections } from '../src/layout/connections';
import { emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import { buildOvalLayout } from '../src/layout/samples';
import type { Layout, PlacedPiece } from '../src/layout/types';

describe('drag re-snap', () => {
  it('lets a dragged piece snap again by ignoring its own connections', () => {
    const layout = buildOvalLayout();
    const piece = layout.pieces[1]!;
    const moved = dragPiece(layout, piece.id, piece.x + 4, piece.y + 3);
    const next = moved.find((item) => item.id === piece.id)!;
    expect(Math.hypot(next.x - piece.x, next.y - piece.y)).toBeLessThan(8);
  });
});

describe('dragging elevated pieces', () => {
  const layoutOf = (pieces: PlacedPiece[]): Layout => ({
    ...emptyLayout('Test'),
    pieces,
    connections: rebuildConnections(pieces),
  });
  // A riser deck at 64 mm with a straight joined to its b end.
  const joinedToRiser = () =>
    layoutOf([
      makePlacedPiece('riser_64', { id: 'riser', x: 0, y: 0 }),
      makePlacedPiece('straight_short', { id: 'top', x: 108, y: 0, z: 64 }),
    ]);
  const drag = (layout: Layout, x: number, y: number, startZ?: number): PlacedPiece =>
    dragPiece(layout, 'top', x, y, startZ).find((piece) => piece.id === 'top')!;

  it('drops to the table when pulled off its joint', () => {
    const layout = joinedToRiser();
    expect(layout.connections).toHaveLength(1);
    expect(drag(layout, 108, 60)).toMatchObject({ x: 108, y: 60, z: 0 });
    expect(drag(layout, 140, 0).z).toBe(0);
  });

  it('keeps its height while it still snaps', () => {
    expect(drag(joinedToRiser(), 112, 5)).toMatchObject({ x: 108, z: 64 });
  });

  it('keeps its height with a riser under it, but not with one beside it', () => {
    const layout = joinedToRiser();
    expect(drag(layout, 30, 10).z).toBe(64);
    expect(drag(layout, 0, 44).z).toBe(0);
  });

  it('ignores a riser at another height', () => {
    const layout = joinedToRiser();
    layout.pieces[1] = { ...layout.pieces[1]!, z: 128 };
    expect(drag({ ...layout, connections: [] }, 30, 10).z).toBe(0);
  });

  it('returns to the starting height over a riser later in the same drag', () => {
    const layout = joinedToRiser();
    const away = { ...layout, pieces: dragPiece(layout, 'top', 300, 200, 64) };
    expect(away.pieces[1]!.z).toBe(0);
    expect(drag(away, 30, 10, 64).z).toBe(64);
    expect(drag(away, 300, 210, 64).z).toBe(0);
  });
});
