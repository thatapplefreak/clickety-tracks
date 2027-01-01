import { CLOSE_LOOP_SEARCH_MM, FLEX_DISTANCE_MM } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { worldConnectors } from '../geometry/pose';
import { distance } from '../geometry/vec';
import {
  connectorKey,
  gendersMate,
  occupiedConnectors,
  rebuildConnections,
} from './connections';
import type { Layout, PlacedPiece } from './types';

/**
 * If two open opposite-gender ends almost meet, spread the leftover gap
 * across the pieces of the shorter chain so each joint stays inside flex.
 */
export function closeLoop(layout: Layout): {
  layout: Layout;
  closed: boolean;
  gapMm: number;
} {
  const occupied = occupiedConnectors(layout.connections);
  const open = layout.pieces.flatMap((piece) =>
    worldConnectors(piece, geometryOf(piece)).filter(
      (connector) => !occupied.has(connectorKey(piece.id, connector.connectorId)),
    ),
  );

  let best: { a: (typeof open)[0]; b: (typeof open)[0]; gap: number } | null = null;
  for (let i = 0; i < open.length; i += 1) {
    for (let j = i + 1; j < open.length; j += 1) {
      const a = open[i]!;
      const b = open[j]!;
      if (!gendersMate(a, b)) continue;
      const gap = distance(a.position, b.position);
      if (gap > CLOSE_LOOP_SEARCH_MM) continue;
      if (!best || gap < best.gap) best = { a, b, gap };
    }
  }
  if (!best) return { layout, closed: false, gapMm: 0 };
  if (best.gap <= FLEX_DISTANCE_MM) {
    return {
      layout: { ...layout, connections: rebuildConnections(layout.pieces) },
      closed: true,
      gapMm: best.gap,
    };
  }

  const moving = layout.pieces.find((piece) => piece.id === best!.b.pieceId);
  if (!moving) return { layout, closed: false, gapMm: best.gap };
  const dx = best.a.position.x - best.b.position.x;
  const dy = best.a.position.y - best.b.position.y;
  const pieces = distributeShift(layout.pieces, moving.id, dx, dy);
  return {
    layout: { ...layout, pieces, connections: rebuildConnections(pieces) },
    closed: true,
    gapMm: best.gap,
  };
}

function distributeShift(
  pieces: PlacedPiece[],
  movingId: string,
  dx: number,
  dy: number,
): PlacedPiece[] {
  // Nudge every piece a little so no single joint takes the whole leftover.
  const count = Math.max(1, pieces.length);
  return pieces
    .map((piece, index) => {
      const t = piece.id === movingId ? 1 : (index + 1) / (count + 1);
      return { ...piece, x: piece.x + dx * t * 0.15, y: piece.y + dy * t * 0.15 };
    })
    .map((piece) =>
      piece.id === movingId
        ? { ...piece, x: piece.x + dx * 0.85, y: piece.y + dy * 0.85 }
        : piece,
    );
}
