// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { destinationPlan, onPlan } from '../catalog/destinations';
import { footprintOf, geometryOf } from '../catalog/geometry';
import { sampleElevatedRoute } from '../geometry/elevatedRoute';
import { toLocalPoint } from '../geometry/pose';
import { LEVEL_GAP_MM } from '../layout/connections';
import { objectAt } from '../layout/objects';
import type { Layout, PlacedPiece, SceneObject } from '../layout/types';

/** How far from its centreline a piece can be clicked, a little past the wood. */
const PIECE_REACH_MM = TRACK_WIDTH_MM * 0.7;
/**
 * How far above its base the 2D view draws an object. That is over track at the same
 * height with its pegs, and under the next level of track.
 */
export const OBJECT_LIFT_MM = 12;

/** Distance from a point to a piece's centreline, and the height of the track there. */
function nearestTrack(
  piece: PlacedPiece,
  x: number,
  y: number,
): { dist: number; z: number } {
  let best = { dist: Infinity, z: 0 };
  for (const route of geometryOf(piece).routes) {
    for (const point of sampleElevatedRoute(piece, route.segments, 8, route)) {
      const dist = Math.hypot(point.x - x, point.y - y);
      if (dist < best.dist) best = { dist, z: point.z };
    }
  }
  return best;
}

/** True when a point is on the ground that a piece's building covers. */
function onBuilding(piece: PlacedPiece, x: number, y: number): boolean {
  const at = toLocalPoint(piece, { x, y });
  const plan = destinationPlan(piece.typeId);
  if (plan && onPlan(plan, at.x, at.y)) return true;
  const footprint = footprintOf(piece);
  return Boolean(
    footprint &&
    Math.abs(at.x) <= footprint.widthMm / 2 &&
    Math.abs(at.y) <= footprint.depthMm / 2,
  );
}

/**
 * The piece nearest a point. Where track crosses over track, the one on top. Away from
 * any track, the highest piece whose building covers the point.
 */
export function pieceAt(pieces: PlacedPiece[], x: number, y: number): PlacedPiece | null {
  const hits = pieces
    .map((piece) => ({ piece, ...nearestTrack(piece, x, y) }))
    .filter((hit) => hit.dist < PIECE_REACH_MM)
    .sort((a, b) => a.dist - b.dist);
  const nearest = hits[0];
  if (!nearest) {
    const buildings = pieces.filter((piece) => onBuilding(piece, x, y));
    return buildings.sort((a, b) => b.z - a.z)[0] ?? null;
  }
  const over = hits
    .filter((hit) => hit.dist < TRACK_WIDTH_MM / 2 && hit.z - nearest.z >= LEVEL_GAP_MM)
    .sort((a, b) => b.z - a.z)[0];
  return (over ?? nearest).piece;
}

/**
 * What a click on the 2D view selects. An object is in front of track at its own height,
 * and higher track is in front of the object, as they are drawn.
 */
export function pickAt(
  layout: Layout,
  x: number,
  y: number,
): { piece: PlacedPiece } | { object: SceneObject } | null {
  const object = objectAt(layout, x, y);
  const inFront = object
    ? layout.pieces.filter((piece) => {
        const { dist, z } = nearestTrack(piece, x, y);
        return dist < TRACK_WIDTH_MM / 2 && z > object.z + OBJECT_LIFT_MM;
      })
    : layout.pieces;
  const piece = pieceAt(inFront, x, y);
  if (piece) return { piece };
  return object ? { object } : null;
}
