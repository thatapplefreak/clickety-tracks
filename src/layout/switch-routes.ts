// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf } from '../catalog/geometry';
import type { RouteDef } from '../catalog/types';
import { sampleElevatedRoute } from '../geometry/elevatedRoute';
import { chooseRoute, facingBranches } from './graph';
import type { Layout, PlacedPiece } from './types';

/**
 * Pieces that show a route when switch directions are on: every piece with a switch
 * state, which is every switch, the T-switch and the turntable. Crossings, the lifting
 * bridge and the stations with several tracks have more than one route too, but each
 * is always open, so none of them is the way a train is set to go.
 */
export function showsSwitchDirection(piece: PlacedPiece): boolean {
  return geometryOf(piece).switchable && geometryOf(piece).routes.length > 1;
}

/**
 * The route a train takes through the piece as it is set: the one the simulation picks
 * from both of its ends. Other routes are only reached by a train that springs a
 * trailing switch, or not at all.
 */
export function activeRoute(piece: PlacedPiece): RouteDef | null {
  if (!showsSwitchDirection(piece)) return null;
  const routes = geometryOf(piece).routes;
  return (
    routes.find(
      (route) =>
        chooseRoute(piece, route.from)?.route.id === route.id &&
        chooseRoute(piece, route.to)?.route.id === route.id,
    ) ?? null
  );
}

/**
 * The end a train chooses at, for a route that leaves from one. Null where the choice
 * is the same from either end, as on a turntable or a T-switch.
 */
export function facingEnd(piece: PlacedPiece, route: RouteDef): string | null {
  const ends = [route.from, route.to].filter(
    (end) => facingBranches(piece, end).length > 1,
  );
  return ends.length === 1 ? ends[0]! : null;
}

export interface RoutePoint {
  x: number;
  y: number;
  /** Height of the track's base above the table, millimetres. */
  z: number;
}

export interface SwitchDirectionMark {
  pieceId: string;
  /** The way the piece is set, in the direction of travel, or null if none is. */
  active: {
    routeId: string;
    points: RoutePoint[];
    /** True when trains only choose at the first end, so the arrow points one way. */
    oneWay: boolean;
  } | null;
  /** The routes it is not set for, each in its own stored direction. */
  inactive: { routeId: string; points: RoutePoint[] }[];
}

const STEP_MM = 5;

function pointsOf(piece: PlacedPiece, route: RouteDef, reversed: boolean): RoutePoint[] {
  const points = sampleElevatedRoute(piece, route.segments, STEP_MM, route).map(
    ({ x, y, z }) => ({ x, y, z }),
  );
  return reversed ? points.reverse() : points;
}

/** The marks for one piece, in world millimetres. Null for a piece that shows none. */
export function switchDirectionMark(piece: PlacedPiece): SwitchDirectionMark | null {
  if (!showsSwitchDirection(piece)) return null;
  const chosen = activeRoute(piece);
  const routes = geometryOf(piece).routes;
  const facing = chosen ? facingEnd(piece, chosen) : null;
  return {
    pieceId: piece.id,
    active: chosen
      ? {
          routeId: chosen.id,
          points: pointsOf(piece, chosen, facing === chosen.to),
          oneWay: facing !== null,
        }
      : null,
    inactive: routes
      .filter((route) => route.id !== chosen?.id)
      .map((route) => ({ routeId: route.id, points: pointsOf(piece, route, false) })),
  };
}

export function switchDirectionMarks(layout: Layout): SwitchDirectionMark[] {
  return layout.pieces.flatMap((piece) => switchDirectionMark(piece) ?? []);
}
