// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  FLEX_DISTANCE_MM,
  FLEX_HEADING_RAD,
  FLEX_HEIGHT_MM,
} from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { worldConnectors, type WorldConnector } from '../geometry/pose';
import { angleDelta, distance } from '../geometry/vec';
import { newId } from './ids';
import type { Connection, Layout, PlacedPiece } from './types';

const CELL_MM = 40;
/** Ends at least this far apart in height are on different levels. */
export const LEVEL_GAP_MM = 8;

export function gendersMate(a: WorldConnector, b: WorldConnector): boolean {
  return a.gender !== b.gender;
}

export function likeGenderClash(a: WorldConnector, b: WorldConnector): boolean {
  return a.gender === b.gender && a.pieceId !== b.pieceId;
}

export function connectorGap(
  a: WorldConnector,
  b: WorldConnector,
): {
  distanceMm: number;
  headingRad: number;
  heightMm: number;
} {
  return {
    distanceMm: distance(a.position, b.position),
    headingRad: Math.abs(Math.abs(angleDelta(a.heading, b.heading)) - Math.PI),
    heightMm: Math.abs(a.z - b.z),
  };
}

export function connectorsMate(
  a: WorldConnector,
  b: WorldConnector,
  distanceMm = FLEX_DISTANCE_MM,
  headingRad = FLEX_HEADING_RAD,
): boolean {
  if (a.pieceId === b.pieceId) return false;
  if (!gendersMate(a, b)) return false;
  const gap = connectorGap(a, b);
  return (
    gap.distanceMm <= distanceMm &&
    gap.headingRad <= headingRad &&
    gap.heightMm <= FLEX_HEIGHT_MM
  );
}

export function allWorldConnectors(pieces: PlacedPiece[]): WorldConnector[] {
  return pieces.flatMap((piece) => worldConnectors(piece, geometryOf(piece)));
}

export function connectorKey(pieceId: string, connectorId: string): string {
  return `${pieceId}:${connectorId}`;
}

function cellKey(x: number, y: number): string {
  return `${Math.floor(x / CELL_MM)}:${Math.floor(y / CELL_MM)}`;
}

/** Spatial hash so connection search is not a full O(n²) scan of every end. */
export function indexConnectors(
  connectors: WorldConnector[],
): Map<string, WorldConnector[]> {
  const index = new Map<string, WorldConnector[]>();
  for (const connector of connectors) {
    const key = cellKey(connector.position.x, connector.position.y);
    const bucket = index.get(key);
    if (bucket) bucket.push(connector);
    else index.set(key, [connector]);
  }
  return index;
}

function nearby(
  index: Map<string, WorldConnector[]>,
  connector: WorldConnector,
): WorldConnector[] {
  const cx = Math.floor(connector.position.x / CELL_MM);
  const cy = Math.floor(connector.position.y / CELL_MM);
  const found: WorldConnector[] = [];
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      const bucket = index.get(`${cx + dx}:${cy + dy}`);
      if (bucket) found.push(...bucket);
    }
  }
  return found;
}

/**
 * Join every pair of ends that meet. Joints in `keep` that still hold are kept first, so
 * a piece laid over joined track, such as a tunnel, cannot take one end of a joint and
 * leave the other open.
 */
export function rebuildConnections(
  pieces: PlacedPiece[],
  keep: Connection[] = [],
): Connection[] {
  const connectors = allWorldConnectors(pieces);
  const index = indexConnectors(connectors);
  const used = new Set<string>();
  const connections: Connection[] = [];

  if (keep.length > 0) {
    const byKey = new Map(
      connectors.map((item) => [connectorKey(item.pieceId, item.connectorId), item]),
    );
    for (const joint of keep) {
      const aKey = connectorKey(joint.aPieceId, joint.aConnectorId);
      const bKey = connectorKey(joint.bPieceId, joint.bConnectorId);
      const a = byKey.get(aKey);
      const b = byKey.get(bKey);
      if (!a || !b || used.has(aKey) || used.has(bKey) || !connectorsMate(a, b)) continue;
      const gap = connectorGap(a, b);
      connections.push({ ...joint, flexMm: gap.distanceMm, flexRad: gap.headingRad });
      used.add(aKey);
      used.add(bKey);
    }
  }

  for (const a of connectors) {
    const aKey = connectorKey(a.pieceId, a.connectorId);
    if (used.has(aKey)) continue;
    for (const b of nearby(index, a)) {
      const bKey = connectorKey(b.pieceId, b.connectorId);
      if (used.has(bKey) || aKey === bKey) continue;
      if (!connectorsMate(a, b)) continue;
      const gap = connectorGap(a, b);
      connections.push({
        id: newId('c'),
        aPieceId: a.pieceId,
        aConnectorId: a.connectorId,
        bPieceId: b.pieceId,
        bConnectorId: b.connectorId,
        flexMm: gap.distanceMm,
        flexRad: gap.headingRad,
      });
      used.add(aKey);
      used.add(bKey);
      break;
    }
  }

  return connections;
}

export function validateConnections(layout: Layout): string[] {
  const errors: string[] = [];
  const pieces = new Map(layout.pieces.map((piece) => [piece.id, piece]));
  const used = new Set<string>();

  for (const connection of layout.connections) {
    const aPiece = pieces.get(connection.aPieceId);
    const bPiece = pieces.get(connection.bPieceId);
    if (!aPiece || !bPiece) {
      errors.push(`Connection ${connection.id} refers to a missing piece`);
      continue;
    }
    const a = worldConnectors(aPiece, geometryOf(aPiece)).find(
      (connector) => connector.connectorId === connection.aConnectorId,
    );
    const b = worldConnectors(bPiece, geometryOf(bPiece)).find(
      (connector) => connector.connectorId === connection.bConnectorId,
    );
    if (!a || !b) {
      errors.push(`Connection ${connection.id} refers to a missing connector`);
      continue;
    }
    if (!gendersMate(a, b)) {
      errors.push(
        `Connection ${connection.id} joins ${a.gender} to ${b.gender}; use an adapter`,
      );
    }
    if (!connectorsMate(a, b)) {
      errors.push(`Connection ${connection.id} is outside joint flex`);
    }
    const aKey = connectorKey(a.pieceId, a.connectorId);
    const bKey = connectorKey(b.pieceId, b.connectorId);
    if (used.has(aKey) || used.has(bKey)) {
      errors.push(`Connection ${connection.id} reuses an occupied connector`);
    }
    used.add(aKey);
    used.add(bKey);
  }
  return errors;
}

export function withRebuiltConnections(layout: Layout): Layout {
  return {
    ...layout,
    connections: rebuildConnections(layout.pieces, layout.connections),
  };
}

export function findConnection(
  connections: Connection[],
  pieceId: string,
  connectorId: string,
): Connection | undefined {
  return connections.find(
    (connection) =>
      (connection.aPieceId === pieceId && connection.aConnectorId === connectorId) ||
      (connection.bPieceId === pieceId && connection.bConnectorId === connectorId),
  );
}

export function otherEnd(
  connection: Connection,
  pieceId: string,
  connectorId: string,
): { pieceId: string; connectorId: string } {
  if (connection.aPieceId === pieceId && connection.aConnectorId === connectorId) {
    return { pieceId: connection.bPieceId, connectorId: connection.bConnectorId };
  }
  return { pieceId: connection.aPieceId, connectorId: connection.aConnectorId };
}

export function occupiedConnectors(connections: Connection[]): Set<string> {
  const occupied = new Set<string>();
  for (const connection of connections) {
    occupied.add(connectorKey(connection.aPieceId, connection.aConnectorId));
    occupied.add(connectorKey(connection.bPieceId, connection.bConnectorId));
  }
  return occupied;
}

export function nearbyLikeGenderPairs(pieces: PlacedPiece[]): {
  a: WorldConnector;
  b: WorldConnector;
}[] {
  const connectors = allWorldConnectors(pieces);
  const index = indexConnectors(connectors);
  const pairs: { a: WorldConnector; b: WorldConnector }[] = [];
  const seen = new Set<string>();
  for (const a of connectors) {
    for (const b of nearby(index, a)) {
      if (a.pieceId === b.pieceId) continue;
      if (!likeGenderClash(a, b)) continue;
      if (distance(a.position, b.position) > 22) continue;
      if (Math.abs(a.z - b.z) >= LEVEL_GAP_MM) continue;
      const key = [
        connectorKey(a.pieceId, a.connectorId),
        connectorKey(b.pieceId, b.connectorId),
      ]
        .sort()
        .join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push({ a, b });
    }
  }
  return pairs;
}
