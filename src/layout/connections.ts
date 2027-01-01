import { JOIN_DISTANCE_MM, JOIN_HEADING_RAD } from '../catalog/dimensions';
import { getPieceType } from '../catalog/catalog';
import { worldConnectors, type WorldConnector } from '../geometry/pose';
import { angleDelta, distance } from '../geometry/vec';
import type { Connection, Layout, PlacedPiece } from './types';

export function gendersMate(a: WorldConnector, b: WorldConnector): boolean {
  return a.gender !== b.gender;
}

export function connectorsMate(a: WorldConnector, b: WorldConnector): boolean {
  if (a.pieceId === b.pieceId) return false;
  if (!gendersMate(a, b)) return false;
  if (distance(a.position, b.position) > JOIN_DISTANCE_MM) return false;
  // Outward headings must face each other.
  return (
    Math.abs(Math.abs(angleDelta(a.heading, b.heading)) - Math.PI) <= JOIN_HEADING_RAD
  );
}

export function allWorldConnectors(pieces: PlacedPiece[]): WorldConnector[] {
  return pieces.flatMap((piece) => worldConnectors(piece, getPieceType(piece.typeId)));
}

export function connectorKey(pieceId: string, connectorId: string): string {
  return `${pieceId}:${connectorId}`;
}

/** Rebuild the connection list from current piece poses. */
export function rebuildConnections(pieces: PlacedPiece[]): Connection[] {
  const connectors = allWorldConnectors(pieces);
  const used = new Set<string>();
  const connections: Connection[] = [];

  for (let i = 0; i < connectors.length; i += 1) {
    const a = connectors[i]!;
    const aKey = connectorKey(a.pieceId, a.connectorId);
    if (used.has(aKey)) continue;

    for (let j = i + 1; j < connectors.length; j += 1) {
      const b = connectors[j]!;
      const bKey = connectorKey(b.pieceId, b.connectorId);
      if (used.has(bKey)) continue;
      if (!connectorsMate(a, b)) continue;
      connections.push({
        aPieceId: a.pieceId,
        aConnectorId: a.connectorId,
        bPieceId: b.pieceId,
        bConnectorId: b.connectorId,
      });
      used.add(aKey);
      used.add(bKey);
      break;
    }
  }

  return connections;
}

export function withRebuiltConnections(layout: Layout): Layout {
  return { ...layout, connections: rebuildConnections(layout.pieces) };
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
