// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { geometryOf, hasSeparateTracks } from '../catalog/geometry';
import type { RouteDef } from '../catalog/types';
import { routeLength, sampleCenterline, sampleRoute } from '../geometry/paths';
import { connectorLift, transformSegments, worldConnectors } from '../geometry/pose';
import { profileHeight, type SideProfile } from '../geometry/profile';
import type { Vec2 } from '../geometry/vec';
import type { Layout, PlacedPiece } from './types';

const SUPPORT_RADIUS_MM = 48;
export const TABLE_HEIGHT_MM = 8;

/** Side profile of a route above the piece's own `z`, in its stored direction. */
export function routeProfile(piece: PlacedPiece, route: RouteDef): SideProfile {
  const geometry = geometryOf(piece);
  const lift = (id: string): number | null => {
    const end = geometry.connectors.find((item) => item.id === id);
    return end ? connectorLift(piece, end) : null;
  };
  const from = lift(route.from);
  const to = lift(route.to);
  // A dead end has no connector, so its track stays level.
  const startMm = from ?? to ?? 0;
  const profile = { startMm, endMm: to ?? startMm, peakMm: geometry.peakMm ?? 0 };
  return geometry.steepJoint ? { ...profile, steepJoint: true } : profile;
}

/**
 * Middle of each separate track of a piece, in the world. Most pieces have one track, or
 * several that meet, and give their own middle.
 */
export function trackMiddles(piece: PlacedPiece): (Vec2 & { z: number })[] {
  const geometry = geometryOf(piece);
  if (!hasSeparateTracks(geometry)) {
    return [{ x: piece.x, y: piece.y, z: pieceHeightMm(piece) }];
  }
  return geometry.routes.map((route) => {
    const track = transformSegments(piece, route.segments);
    const { x, y } = sampleRoute(track, routeLength(track) / 2).position;
    return { x, y, z: piece.z + profileHeight(routeProfile(piece, route), 0.5) };
  });
}

/**
 * Deck height in the middle of the piece. A building with tracks on several levels
 * stands on its lowest one.
 */
export function pieceHeightMm(piece: PlacedPiece): number {
  if (hasSeparateTracks(geometryOf(piece))) {
    return Math.min(...trackMiddles(piece).map(({ z }) => z));
  }
  const ends = worldConnectors(piece, geometryOf(piece));
  if (ends.length === 0) return piece.z;
  const level = ends.reduce((sum, connector) => sum + connector.z, 0) / ends.length;
  return level + (geometryOf(piece).peakMm ?? 0);
}

export function isElevated(piece: PlacedPiece): boolean {
  return pieceHeightMm(piece) > TABLE_HEIGHT_MM;
}

export function gradeSeparated(a: PlacedPiece, b: PlacedPiece): boolean {
  const levels = trackMiddles(b);
  return trackMiddles(a).every((one) =>
    levels.every((other) => Math.abs(one.z - other.z) >= TABLE_HEIGHT_MM),
  );
}

/** True when two pieces have track on one level with middles closer than `reachMm`. */
export function stackedTracks(a: PlacedPiece, b: PlacedPiece, reachMm: number): boolean {
  const middles = trackMiddles(b);
  return trackMiddles(a).some((one) =>
    middles.some(
      (other) =>
        Math.abs(one.z - other.z) < TABLE_HEIGHT_MM &&
        Math.hypot(one.x - other.x, one.y - other.y) < reachMm,
    ),
  );
}

export function supportingRisers(layout: Layout, piece: PlacedPiece): PlacedPiece[] {
  if (!isElevated(piece)) return [];
  const height = pieceHeightMm(piece);
  return layout.pieces.filter((other) => {
    if (other.id === piece.id) return false;
    if (geometryOf(other).category !== 'riser') return false;
    if (Math.abs(pieceHeightMm(other) - height) > 8) return false;
    return Math.hypot(other.x - piece.x, other.y - piece.y) <= SUPPORT_RADIUS_MM + 80;
  });
}

function centerline(piece: PlacedPiece): Vec2[] {
  return geometryOf(piece).routes.flatMap((route) =>
    sampleCenterline(transformSegments(piece, route.segments)),
  );
}

/**
 * True when a riser's deck is directly under the piece. Stricter than
 * `supportingRisers`, which also counts risers standing beside the track.
 */
export function restsOnRiser(piece: PlacedPiece, others: PlacedPiece[]): boolean {
  const risers = others.filter(
    (other) =>
      other.id !== piece.id &&
      geometryOf(other).category === 'riser' &&
      Math.abs(pieceHeightMm(other) - piece.z) <= TABLE_HEIGHT_MM,
  );
  if (risers.length === 0) return false;
  const line = centerline(piece);
  return risers.some((riser) =>
    centerline(riser).some((a) =>
      line.some((b) => Math.hypot(a.x - b.x, a.y - b.y) < TRACK_WIDTH_MM / 2),
    ),
  );
}

export function isSupported(layout: Layout, piece: PlacedPiece): boolean {
  if (!isElevated(piece)) return true;
  const category = geometryOf(piece).category;
  if (category === 'riser' || category === 'bridge' || category === 'ramp') return true;
  return supportingRisers(layout, piece).length > 0;
}

export function isDescendingRamp(piece: PlacedPiece): boolean {
  return geometryOf(piece).category === 'ramp' && piece.flipped;
}

export interface LevelMark {
  pieceId: string;
  heightMm: number;
  elevated: boolean;
  supported: boolean;
  riserIds: string[];
}

/** Per-piece height and riser support for the 2D level helper. */
export function levelMarks(layout: Layout): LevelMark[] {
  return layout.pieces.map((piece) => {
    const risers = supportingRisers(layout, piece);
    return {
      pieceId: piece.id,
      heightMm: pieceHeightMm(piece),
      elevated: isElevated(piece),
      supported: isSupported(layout, piece),
      riserIds: risers.map((riser) => riser.id),
    };
  });
}
