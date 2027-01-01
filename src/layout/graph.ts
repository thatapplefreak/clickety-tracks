import { getPieceType } from '../catalog/catalog';
import type { RouteDef } from '../catalog/types';
import { reverseSegments, routeLength } from '../geometry/paths';
import { transformSegments } from '../geometry/pose';
import { findConnection, otherEnd } from './connections';
import type { Connection, Layout, PlacedPiece, SwitchState } from './types';

export interface GraphHop {
  pieceId: string;
  routeId: string;
  fromConnectorId: string;
  toConnectorId: string;
  lengthMm: number;
}

export function routesForTravel(
  piece: PlacedPiece,
  fromConnectorId: string,
): { route: RouteDef; reversed: boolean }[] {
  const type = getPieceType(piece.typeId);
  const matches: { route: RouteDef; reversed: boolean }[] = [];

  for (const route of type.routes) {
    if (route.from === fromConnectorId) {
      matches.push({ route, reversed: false });
    } else if (route.to === fromConnectorId) {
      matches.push({ route, reversed: true });
    }
  }

  if (!type.switchable) {
    return matches;
  }

  const state = piece.switchState ?? type.defaultSwitch;
  return matches.filter(({ route, reversed }) =>
    switchAllows(type.id, state, route, reversed, fromConnectorId),
  );
}

/**
 * Facing-point: arriving on the stem takes the selected branch.
 * Trailing-point: arriving on either branch still returns to the stem, which
 * is how wooden switches behave when a train runs through them backwards.
 */
function switchAllows(
  typeId: string,
  state: SwitchState | undefined,
  route: RouteDef,
  reversed: boolean,
  fromConnectorId: string,
): boolean {
  if (reversed) {
    return true;
  }
  if (fromConnectorId !== 'stem') {
    return true;
  }
  if (typeId === 'switch_y') {
    return route.via === (state === 'right' ? 'right' : 'left');
  }
  return route.via === (state === 'diverge' ? 'diverge' : 'main');
}

export function chooseRoute(
  piece: PlacedPiece,
  fromConnectorId: string,
): { route: RouteDef; reversed: boolean } | null {
  const options = routesForTravel(piece, fromConnectorId);
  return options[0] ?? null;
}

export function routeWorldLength(piece: PlacedPiece, route: RouteDef): number {
  return routeLength(transformSegments(piece, route.segments));
}

export function exitConnector(route: RouteDef, reversed: boolean): string {
  return reversed ? route.from : route.to;
}

export function nextHop(
  layout: Layout,
  pieceId: string,
  arriveConnectorId: string,
): GraphHop | null {
  const connection = findConnection(layout.connections, pieceId, arriveConnectorId);
  if (!connection) return null;
  const next = otherEnd(connection, pieceId, arriveConnectorId);
  const piece = layout.pieces.find((item) => item.id === next.pieceId);
  if (!piece) return null;
  const chosen = chooseRoute(piece, next.connectorId);
  if (!chosen) return null;
  return {
    pieceId: piece.id,
    routeId: chosen.route.id,
    fromConnectorId: next.connectorId,
    toConnectorId: exitConnector(chosen.route, chosen.reversed),
    lengthMm: routeWorldLength(piece, chosen.route),
  };
}

export function orientedRouteSegments(
  piece: PlacedPiece,
  route: RouteDef,
  reversed: boolean,
) {
  const local = reversed ? reverseSegments(route.segments) : route.segments;
  return transformSegments(piece, local);
}

export function findRoute(piece: PlacedPiece, routeId: string): RouteDef {
  const route = getPieceType(piece.typeId).routes.find((item) => item.id === routeId);
  if (!route) {
    throw new Error(`Route ${routeId} not found on ${piece.typeId}`);
  }
  return route;
}

export function unusedConnectors(
  layout: Layout,
): { pieceId: string; connectorId: string }[] {
  const used = new Set<string>();
  for (const connection of layout.connections) {
    used.add(`${connection.aPieceId}:${connection.aConnectorId}`);
    used.add(`${connection.bPieceId}:${connection.bConnectorId}`);
  }
  const open: { pieceId: string; connectorId: string }[] = [];
  for (const piece of layout.pieces) {
    for (const connector of getPieceType(piece.typeId).connectors) {
      const key = `${piece.id}:${connector.id}`;
      if (!used.has(key)) {
        open.push({ pieceId: piece.id, connectorId: connector.id });
      }
    }
  }
  return open;
}

export function isClosedLoop(layout: Layout): boolean {
  return layout.pieces.length > 0 && unusedConnectors(layout).length === 0;
}

export function connectionsOf(layout: Layout): Connection[] {
  return layout.connections;
}
