// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { getPieceType, tryGetPieceType } from './catalog';
import { destinationPlan, type PlanRect } from './destinations';
import { LIFTING_BRIDGE_OPENING_MM } from './dimensions';
import type { PieceFootprint, PieceType, RouteDef, Underpass } from './types';
import { localPoint, toLocalPoint } from '../geometry/pose';
import type { Vec2 } from '../geometry/vec';
import type { PieceGeometry, PlacedPiece } from '../layout/types';

export const CATALOG_REVISION = '40mm-wooden-2027-01-h';

export function snapshotGeometry(type: PieceType): PieceGeometry {
  const geometry: PieceGeometry = {
    typeId: type.id,
    name: type.name,
    category: type.category,
    connectors: type.connectors.map((connector) => ({ ...connector })),
    routes: type.routes.map((route) => ({
      ...route,
      segments: route.segments.map((segment) => ({ ...segment })),
    })),
    switchable: type.switchable,
  };
  if (type.defaultSwitch) geometry.defaultSwitch = type.defaultSwitch;
  if (type.riseMm !== undefined) geometry.riseMm = type.riseMm;
  if (type.peakMm !== undefined) geometry.peakMm = type.peakMm;
  if (type.steepJoint) geometry.steepJoint = true;
  if (type.underpass !== undefined) {
    geometry.underpass = type.underpass && { ...type.underpass };
  }
  return geometry;
}

export function geometryFromTypeId(typeId: string): PieceGeometry {
  return snapshotGeometry(getPieceType(typeId));
}

/** Prefer the frozen snapshot stored on the piece. */
export function geometryOf(piece: PlacedPiece): PieceGeometry {
  return piece.geometry ?? geometryFromTypeId(piece.typeId);
}

/**
 * Opening in a piece's solid foot, null when it has none, or undefined when the piece is
 * open underneath. Layouts saved before openings were stored use the catalog's.
 */
export function underpassOf(piece: PlacedPiece): Underpass | null | undefined {
  const geometry = geometryOf(piece);
  if (geometry.underpass !== undefined) return geometry.underpass;
  // The first lifting bridges had no track of their own in the opening.
  if (geometry.typeId === 'bridge_lifting' && !hasSeparateTracks(geometry)) {
    return LIFTING_BRIDGE_OPENING_MM;
  }
  return tryGetPieceType(piece.typeId)?.underpass;
}

/** One rectangle of ground around a building with several tracks. Only such pieces have it. */
export function footprintOf(piece: PlacedPiece): PieceFootprint | undefined {
  return tryGetPieceType(piece.typeId)?.footprint;
}

/**
 * Ground a piece's building covers beyond a plain track, in the piece's own frame: the
 * wood beside the track of a `destinationPlan`, or the whole `footprint`.
 */
function groundRects(piece: PlacedPiece): PlanRect[] {
  const rects = [...(destinationPlan(piece.typeId)?.bases ?? [])];
  const footprint = footprintOf(piece);
  if (footprint) {
    const x = footprint.widthMm / 2;
    const y = footprint.depthMm / 2;
    rects.push({ fromX: -x, toX: x, fromY: -y, toY: y });
    if (footprint.annex) {
      const { fromX, toX, fromY, toY } = footprint.annex;
      // `localPoint` mirrors a flipped piece, but this part does not change sides.
      rects.push(
        piece.flipped
          ? { fromX, toX, fromY: -toY, toY: -fromY }
          : { fromX, toX, fromY, toY },
      );
    }
  }
  return rects;
}

/** Corners of each rectangle of ground a piece's building covers, in the world. */
export function buildingGrounds(piece: PlacedPiece): Vec2[][] {
  return groundRects(piece).map(({ fromX, toX, fromY, toY }) =>
    [
      { x: fromX, y: fromY },
      { x: toX, y: fromY },
      { x: toX, y: toY },
      { x: fromX, y: toY },
    ].map((corner) => localPoint(piece, corner)),
  );
}

/** All corners of `buildingGrounds`. */
export function footprintCorners(piece: PlacedPiece): Vec2[] {
  return buildingGrounds(piece).flat();
}

/**
 * Distance from a point to the ground that a piece's building covers: 0 when it is on it,
 * and Infinity when the piece has none.
 */
export function distanceToFootprint(piece: PlacedPiece, x: number, y: number): number {
  const at = toLocalPoint(piece, { x, y });
  return Math.min(
    ...groundRects(piece).map(({ fromX, toX, fromY, toY }) =>
      Math.hypot(
        Math.max(0, fromX - at.x, at.x - toX),
        Math.max(0, fromY - at.y, at.y - toY),
      ),
    ),
  );
}

/**
 * True when a piece has several tracks that never meet, like the lanes under a crane or
 * the two levels of the lifting bridge.
 * Trains on different ones are as far apart as on two pieces. The tracks of a switch,
 * crossing, or turntable share wood.
 */
export function hasSeparateTracks({
  category,
  routes,
}: Pick<PieceType, 'category' | 'routes'>): boolean {
  return (category === 'station' || category === 'bridge') && routes.length > 1;
}

/** The route that has this connector at one of its ends. */
export function routeAt(piece: PlacedPiece, connectorId: string): RouteDef | undefined {
  return geometryOf(piece).routes.find(
    ({ from, to }) => from === connectorId || to === connectorId,
  );
}

/** True when track stops at this end of a route inside the piece, with no connector. */
export function isDeadEnd(piece: PlacedPiece, connectorId: string): boolean {
  return !geometryOf(piece).connectors.some(({ id }) => id === connectorId);
}

/** True for a Y switch, whose states are left and right instead of main and diverge. */
export function isYSwitch(typeId: string): boolean {
  return typeId === 'switch_y' || typeId === 'switch_y_sockets';
}

/** True for the T-switch, whose states name which two of its three ends are joined. */
export function isTSwitch(typeId: string): boolean {
  return typeId === 'switch_t';
}

/** The first T-switches, which loading turns into `switch_t`. */
export const OLD_T_SWITCHES: readonly string[] = ['switch_t_left', 'switch_t_right'];

/** The type to use now for a piece type id, which differs only for retired ones. */
export function currentTypeId(typeId: string): string {
  return OLD_T_SWITCHES.includes(typeId) ? 'switch_t' : typeId;
}
