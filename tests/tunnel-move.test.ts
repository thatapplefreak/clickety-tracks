import { describe, expect, it } from 'vitest';
import { placePiece } from '../src/commands/workspace';
import { dragPiece } from '../src/editor/drag';
import { rebuildConnections } from '../src/layout/connections';
import { activeLayout, createWorkspace } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import { buildOvalLayout } from '../src/layout/samples';
import type { Layout, PlacedPiece } from '../src/layout/types';

describe('a tunnel moved over joined track', () => {
  const oval = buildOvalLayout();
  const target = oval.pieces.find((piece) => piece.typeId === 'straight_long')!;
  const joints = (layout: Pick<Layout, 'connections'>, id: string) =>
    layout.connections.filter((item) => [item.aPieceId, item.bPieceId].includes(id));

  it('leaves the loop closed wherever it lands and whatever the piece order', () => {
    for (let at = 0; at <= oval.pieces.length; at += 1) {
      for (const [dx, dy] of [
        [0, 0],
        [-2, 0],
        [1, 2],
        [-3, 0],
        [2, -2],
      ] as const) {
        const pieces: PlacedPiece[] = [...oval.pieces];
        const { rotation } = target;
        pieces.splice(
          at,
          0,
          makePlacedPiece('tunnel_straight', { id: 'tunnel', x: 0, y: 0, rotation }),
        );
        const before = { ...oval, pieces };
        const moved = dragPiece(before, 'tunnel', target.x + dx, target.y + dy);
        const connections = rebuildConnections(moved, before.connections);
        expect(joints({ connections }, target.id)).toHaveLength(2);
        expect(joints({ connections }, 'tunnel')).toHaveLength(0);
      }
    }
  });

  it('keeps the joints when a tunnel is placed there, and frees them on a move', () => {
    const doc = placePiece(
      createWorkspace(oval),
      'tunnel_straight',
      target.x + 1,
      target.y,
    );
    const layout = activeLayout(doc);
    expect(layout.connections.map((item) => item.id)).toEqual(
      oval.connections.map((item) => item.id),
    );
    const away = layout.pieces.map((piece) =>
      piece.id === target.id ? { ...piece, y: piece.y + 90 } : piece,
    );
    const connections = rebuildConnections(away, layout.connections);
    expect(joints({ connections }, target.id)).toHaveLength(0);
    expect(joints({ connections }, layout.pieces.at(-1)!.id)).toHaveLength(2);
  });
});
