// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf, isTSwitch, isYSwitch } from '../catalog/geometry';
import type { RouteDef } from '../catalog/types';
import { reverseSegments, routeLength } from '../geometry/paths';
import { transformSegments } from '../geometry/pose';
import { findConnection, otherEnd } from './connections';
import type { Layout, PlacedPiece, SwitchState } from './types';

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
  const type = geometryOf(piece);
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
  if (isTSwitch(type.typeId)) {
    const chosen = tSwitchRoute(matches, state);
    return chosen ? [chosen] : [];
  }
  return matches.filter(({ route, reversed }) =>
    switchAllows(type.typeId, state, route, reversed, fromConnectorId),
  );
}

/**
 * A T-switch joins two of its three ends at a time. A train at one of them leaves by the
 * other. A train at the third end is sprung through: along the straight from the stem or
 * the main end, or round the curve to the stem from the branch end.
 */
function tSwitchRoute(
  matches: { route: RouteDef; reversed: boolean }[],
  state: SwitchState | undefined,
): { route: RouteDef; reversed: boolean } | undefined {
  return (
    matches.find(({ route }) => route.via === state) ??
    matches.find(({ route }) => route.via === 'main') ??
    matches.find(({ route }) => route.via === 'left')
  );
}

function switchAllows(
  typeId: string,
  state: SwitchState | undefined,
  route: RouteDef,
  reversed: boolean,
  fromConnectorId: string,
): boolean {
  if (typeId === 'turntable_4way' || typeId.startsWith('turntable_')) {
    return route.via === (state === 'diverge' ? 'diverge' : 'main');
  }
  if (reversed) {
    return true;
  }
  if (fromConnectorId !== 'stem') {
    return true;
  }
  if (isYSwitch(typeId)) {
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

/**
 * The state a switch springs to when a train enters it by a trailing move, or null on a
 * facing move. A T-switch is left set for the two ends the train runs between, taken
 * from `routeId` when it is given.
 */
export function trailingSwitchState(
  piece: PlacedPiece,
  fromConnectorId: string,
  routeId?: string,
): PlacedPiece['switchState'] | null {
  if (!piece.geometry.switchable) return null;
  if (isTSwitch(piece.typeId)) {
    const route = routeId
      ? geometryOf(piece).routes.find(({ id }) => id === routeId)
      : chooseRoute(piece, fromConnectorId)?.route;
    const via = route?.via;
    return via === 'main' || via === 'left' || via === 'right' ? via : null;
  }
  if (fromConnectorId === 'stem') return null;
  if (isYSwitch(piece.typeId)) {
    return fromConnectorId === 'right' ? 'right' : 'left';
  }
  return fromConnectorId === 'diverge' ? 'diverge' : 'main';
}

export function nextAlternateState(piece: PlacedPiece): SwitchState {
  if (isTSwitch(piece.typeId)) return nextTSwitchState(piece.switchState);
  if (isYSwitch(piece.typeId)) {
    return piece.switchState === 'right' ? 'left' : 'right';
  }
  return piece.switchState === 'diverge' ? 'main' : 'diverge';
}

/** T-switch states in turn: the straight, the stem's curve, then the main end's curve. */
export function nextTSwitchState(state: SwitchState | undefined): SwitchState {
  if (state === 'left') return 'right';
  if (state === 'right') return 'main';
  return 'left';
}

/**
 * Branches a train entering here can be sent down; empty unless this is a facing switch.
 * Routes count in either direction, so every end of a T-switch has two.
 */
export function facingBranches(
  piece: PlacedPiece,
  fromConnectorId: string,
): { state: SwitchState; exitConnectorId: string }[] {
  const type = geometryOf(piece);
  if (!type.switchable) return [];
  const branches = type.routes.flatMap((route) => {
    if (route.via === 'through') return [];
    if (route.from === fromConnectorId) {
      return [{ state: route.via, exitConnectorId: route.to }];
    }
    if (route.to === fromConnectorId) {
      return [{ state: route.via, exitConnectorId: route.from }];
    }
    return [];
  });
  return branches.length > 1 ? branches : [];
}

/**
 * True when a train leaving by this end can keep running for ever, given the right
 * switch settings. False when every way on ends at a buffer or an open end.
 */
export function leadsOn(
  layout: Layout,
  pieceId: string,
  leaveConnectorId: string,
): boolean {
  const open = new Set<string>();
  const dead = new Set<string>();
  const visit = (fromPieceId: string, leaveId: string): boolean => {
    const connection = findConnection(layout.connections, fromPieceId, leaveId);
    if (!connection) return false;
    const next = otherEnd(connection, fromPieceId, leaveId);
    const key = `${next.pieceId}:${next.connectorId}`;
    if (open.has(key)) return true;
    if (dead.has(key)) return false;
    const piece = layout.pieces.find((item) => item.id === next.pieceId);
    if (!piece) return false;
    open.add(key);
    const facing = facingBranches(piece, next.connectorId);
    const exits =
      facing.length > 0
        ? facing.map((branch) => branch.exitConnectorId)
        : routesForTravel(piece, next.connectorId).map(({ route, reversed }) =>
            exitConnector(route, reversed),
          );
    if (exits.some((exit) => visit(piece.id, exit))) return true;
    open.delete(key);
    dead.add(key);
    return false;
  };
  return visit(pieceId, leaveConnectorId);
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
  const route = geometryOf(piece).routes.find((item) => item.id === routeId);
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
    for (const connector of geometryOf(piece).connectors) {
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
