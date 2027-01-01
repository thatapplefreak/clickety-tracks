// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  FLEX_DISTANCE_MM,
  FLEX_HEADING_RAD,
  SNAP_DISTANCE_MM,
} from '../catalog/dimensions';
import type { WorldConnector } from '../geometry/pose';
import {
  allWorldConnectors,
  connectorGap,
  connectorKey,
  connectorsMate,
  occupiedConnectors,
  withRebuiltConnections,
} from './connections';
import type { Connection, Layout } from './types';

interface EndPair {
  a: WorldConnector;
  b: WorldConnector;
  gap: number;
}

/**
 * Join open ends that meet within the play in the joints, after `pieceId` was placed
 * or moved. Ends that already sit together are joined as they are. A gap in a loop is
 * shared out along its joints. Only track joined to `pieceId` is nudged.
 */
export function autoConnect(layout: Layout, pieceId: string): Layout {
  let current = withRebuiltConnections(layout);
  for (;;) {
    const reached = joinedTo(current, pieceId);
    const joined = firstJoin(
      current,
      openPairs(current, SNAP_DISTANCE_MM).filter(
        ({ a, b }) => reached.has(a.pieceId) || reached.has(b.pieceId),
      ),
      pieceId,
    );
    if (!joined) return current;
    // Each pass adds a joint and keeps the others, so this ends.
    current = joined;
  }
}

/** Close the nearest gap in the layout, for the MCP tool that asks for it by name. */
export function closeLoop(layout: Layout): {
  layout: Layout;
  closed: boolean;
  gapMm: number;
  reason?: string;
} {
  const pairs = openPairs(layout, Infinity);
  const best = pairs[0];
  if (!best) {
    return { layout, closed: false, gapMm: 0, reason: 'No compatible open ends' };
  }
  for (const pair of pairs) {
    const joined = joinEnds(layout, pair);
    if (joined) return { layout: joined, closed: true, gapMm: pair.gap };
  }
  const maxGap =
    FLEX_DISTANCE_MM * chainBetween(layout, best.a.pieceId, best.b.pieceId).length;
  return {
    layout,
    closed: false,
    gapMm: best.gap,
    reason:
      best.gap > maxGap
        ? `Gap ${best.gap.toFixed(1)} mm exceeds ${maxGap.toFixed(1)} mm of joint flex`
        : 'Ends still do not form a joint after flex',
  };
}

/** Open ends that could be joined, nearest first. */
function openPairs(layout: Layout, maxGap: number): EndPair[] {
  const occupied = occupiedConnectors(layout.connections);
  const open = allWorldConnectors(layout.pieces).filter(
    (end) => !occupied.has(connectorKey(end.pieceId, end.connectorId)),
  );
  return open
    .flatMap((a, index) =>
      open
        .slice(index + 1)
        .filter((b) => connectorsMate(a, b, maxGap, FLEX_HEADING_RAD))
        .map((b) => ({ a, b, gap: connectorGap(a, b).distanceMm })),
    )
    .sort((left, right) => left.gap - right.gap);
}

function firstJoin(layout: Layout, pairs: EndPair[], pieceId: string): Layout | null {
  for (const pair of pairs) {
    const joined = joinEnds(layout, pair) ?? joinBridging(layout, pair, pieceId);
    if (joined) return joined;
  }
  return null;
}

/** Share the gap between two ends of one run of track along the joints between them. */
function joinEnds(layout: Layout, { a, b, gap }: EndPair): Layout | null {
  const chain = chainBetween(layout, a.pieceId, b.pieceId);
  if (gap > FLEX_DISTANCE_MM * chain.length) return null;
  const share = new Map([[a.pieceId, 0]]);
  chain.forEach((id, index) => share.set(id, (index + 1) / chain.length));
  // Track branching off the run moves with the piece it hangs from.
  const neighbors = neighborsOf(layout);
  const queue = [...share.keys()];
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    for (const next of neighbors.get(id) ?? []) {
      if (share.has(next)) continue;
      share.set(next, share.get(id)!);
      queue.push(next);
    }
  }
  return shifted(layout, { a, b }, share);
}

/**
 * Join a piece that reaches between two separate runs of track by centring it, so the
 * joints at its two ends share the gap.
 */
function joinBridging(layout: Layout, pair: EndPair, pieceId: string): Layout | null {
  const [a, b] = pair.b.pieceId === pieceId ? [pair.a, pair.b] : [pair.b, pair.a];
  if (b.pieceId !== pieceId || joinedTo(layout, pieceId).has(a.pieceId)) return null;
  return shifted(layout, { a, b }, new Map([[pieceId, 0.5]]));
}

/**
 * Move each piece by its share of the gap from `b` to `a`. Null unless that joins the
 * two ends and keeps every joint there was.
 */
function shifted(
  layout: Layout,
  { a, b }: Pick<EndPair, 'a' | 'b'>,
  share: Map<string, number>,
): Layout | null {
  const dx = a.position.x - b.position.x;
  const dy = a.position.y - b.position.y;
  const next = withRebuiltConnections({
    ...layout,
    pieces: layout.pieces.map((piece) => {
      const part = share.get(piece.id) ?? 0;
      return part === 0
        ? piece
        : { ...piece, x: piece.x + dx * part, y: piece.y + dy * part };
    }),
  });
  const joints = new Set(next.connections.map(jointKey));
  const wanted = [...layout.connections.map(jointKey), endsKey(a, b)];
  return wanted.every((key) => joints.has(key)) ? next : null;
}

function jointKey(joint: Connection): string {
  return endsKey(
    { pieceId: joint.aPieceId, connectorId: joint.aConnectorId },
    { pieceId: joint.bPieceId, connectorId: joint.bConnectorId },
  );
}

function endsKey(
  a: Pick<WorldConnector, 'pieceId' | 'connectorId'>,
  b: Pick<WorldConnector, 'pieceId' | 'connectorId'>,
): string {
  return [connectorKey(a.pieceId, a.connectorId), connectorKey(b.pieceId, b.connectorId)]
    .sort()
    .join('|');
}

function neighborsOf(layout: Layout): Map<string, string[]> {
  const neighbors = new Map<string, string[]>();
  for (const piece of layout.pieces) neighbors.set(piece.id, []);
  for (const connection of layout.connections) {
    neighbors.get(connection.aPieceId)?.push(connection.bPieceId);
    neighbors.get(connection.bPieceId)?.push(connection.aPieceId);
  }
  return neighbors;
}

/** The piece and everything joined to it, directly or through other pieces. */
function joinedTo(layout: Layout, pieceId: string): Set<string> {
  const neighbors = neighborsOf(layout);
  const reached = new Set([pieceId]);
  // A set also visits what is added while it is being walked.
  for (const id of reached) {
    for (const next of neighbors.get(id) ?? []) reached.add(next);
  }
  return reached;
}

/** Pieces from the moving end back toward the fixed end, excluding the fixed piece. */
function chainBetween(layout: Layout, fixedId: string, movingId: string): string[] {
  const neighbors = neighborsOf(layout);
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
