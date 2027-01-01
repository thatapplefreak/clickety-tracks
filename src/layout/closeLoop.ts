import {
  FLEX_DISTANCE_MM,
  FLEX_HEADING_RAD,
  FLEX_HEIGHT_MM,
} from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { worldConnectors, type WorldConnector } from '../geometry/pose';
import { angleDelta, distance } from '../geometry/vec';
import {
  connectorKey,
  gendersMate,
  occupiedConnectors,
  rebuildConnections,
} from './connections';
import type { Layout, PlacedPiece } from './types';

export function closeLoop(layout: Layout): {
  layout: Layout;
  closed: boolean;
  gapMm: number;
  reason?: string;
} {
  const occupied = occupiedConnectors(layout.connections);
  const open = layout.pieces.flatMap((piece) =>
    worldConnectors(piece, geometryOf(piece)).filter(
      (connector) => !occupied.has(connectorKey(piece.id, connector.connectorId)),
    ),
  );

  let best: { a: WorldConnector; b: WorldConnector; gap: number } | null = null;
  for (let i = 0; i < open.length; i += 1) {
    for (let j = i + 1; j < open.length; j += 1) {
      const a = open[i]!;
      const b = open[j]!;
      if (!compatibleEnds(a, b)) continue;
      const gap = distance(a.position, b.position);
      if (!best || gap < best.gap) best = { a, b, gap };
    }
  }
  if (!best) {
    return { layout, closed: false, gapMm: 0, reason: 'No compatible open ends' };
  }

  const chain = chainBetween(layout, best.a.pieceId, best.b.pieceId);
  const joints = Math.max(1, chain.length);
  const maxGap = FLEX_DISTANCE_MM * joints;
  if (best.gap > maxGap) {
    return {
      layout,
      closed: false,
      gapMm: best.gap,
      reason: `Gap ${best.gap.toFixed(1)} mm exceeds ${maxGap.toFixed(1)} mm of joint flex`,
    };
  }

  const dx = best.a.position.x - best.b.position.x;
  const dy = best.a.position.y - best.b.position.y;
  const pieces = layout.pieces.map((piece) => {
    const index = chain.indexOf(piece.id);
    if (index < 0) return piece;
    const t = (index + 1) / chain.length;
    return { ...piece, x: piece.x + dx * t, y: piece.y + dy * t };
  });
  const connections = rebuildConnections(pieces, layout.connections);
  const joined = connections.some(
    (connection) =>
      endsMatch(connection, best!.a, best!.b) || endsMatch(connection, best!.b, best!.a),
  );
  if (!joined) {
    return {
      layout,
      closed: false,
      gapMm: best.gap,
      reason: 'Ends still do not form a joint after flex',
    };
  }
  return {
    layout: { ...layout, pieces, connections },
    closed: true,
    gapMm: best.gap,
  };
}

function compatibleEnds(a: WorldConnector, b: WorldConnector): boolean {
  if (a.pieceId === b.pieceId) return false;
  if (!gendersMate(a, b)) return false;
  if (Math.abs(a.z - b.z) > FLEX_HEIGHT_MM) return false;
  const headingError = Math.abs(Math.abs(angleDelta(a.heading, b.heading)) - Math.PI);
  return headingError <= FLEX_HEADING_RAD * 2;
}

function endsMatch(
  connection: {
    aPieceId: string;
    aConnectorId: string;
    bPieceId: string;
    bConnectorId: string;
  },
  a: WorldConnector,
  b: WorldConnector,
): boolean {
  return (
    connection.aPieceId === a.pieceId &&
    connection.aConnectorId === a.connectorId &&
    connection.bPieceId === b.pieceId &&
    connection.bConnectorId === b.connectorId
  );
}

/** Pieces from the moving end back toward the fixed end, excluding the fixed piece. */
function chainBetween(layout: Layout, fixedId: string, movingId: string): string[] {
  const neighbors = new Map<string, string[]>();
  for (const piece of layout.pieces) neighbors.set(piece.id, []);
  for (const connection of layout.connections) {
    neighbors.get(connection.aPieceId)?.push(connection.bPieceId);
    neighbors.get(connection.bPieceId)?.push(connection.aPieceId);
  }
  const prev = new Map<string, string | null>([[movingId, null]]);
  const queue = [movingId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (id === fixedId) break;
    for (const next of neighbors.get(id) ?? []) {
      if (prev.has(next)) continue;
      prev.set(next, id);
      queue.push(next);
    }
  }
  if (!prev.has(fixedId)) return [movingId];
  const chain: string[] = [];
  let cursor: string | null = fixedId;
  while (cursor && cursor !== movingId) {
    const parent: string | null = prev.get(cursor) ?? null;
    if (parent) chain.push(parent);
    cursor = parent;
  }
  return chain.length > 0 ? chain : [movingId];
}

export function closeLoopPieces(pieces: PlacedPiece[]): PlacedPiece[] {
  return pieces;
}
