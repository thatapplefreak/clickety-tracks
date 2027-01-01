import { describe, expect, it } from 'vitest';
import { dragPiece } from '../src/editor/drag';
import { buildOvalLayout } from '../src/layout/samples';

describe('drag re-snap', () => {
  it('lets a dragged piece snap again by ignoring its own connections', () => {
    const layout = buildOvalLayout();
    const piece = layout.pieces[1]!;
    const moved = dragPiece(layout, piece.id, piece.x + 4, piece.y + 3);
    const next = moved.find((item) => item.id === piece.id)!;
    expect(Math.hypot(next.x - piece.x, next.y - piece.y)).toBeLessThan(8);
  });
});
