import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { sampleCenterline } from '../geometry/paths';
import { transformSegments } from '../geometry/pose';
import { isElevated } from '../layout/elevation';
import { objectAt } from '../layout/objects';
import type { Layout, PlacedPiece, SceneObject } from '../layout/types';

/** How far from its centreline a piece can be clicked, a little past the wood. */
const PIECE_REACH_MM = TRACK_WIDTH_MM * 0.7;

/** The piece whose centreline is nearest to a point seen from above. */
export function pieceAt(
  pieces: PlacedPiece[],
  x: number,
  y: number,
  reachMm = PIECE_REACH_MM,
): PlacedPiece | null {
  let best: PlacedPiece | null = null;
  let bestDist = reachMm;
  for (const piece of pieces) {
    for (const route of geometryOf(piece).routes) {
      const points = sampleCenterline(transformSegments(piece, route.segments), 8);
      for (const point of points) {
        const dist = Math.hypot(point.x - x, point.y - y);
        if (dist < bestDist) {
          best = piece;
          bestDist = dist;
        }
      }
    }
  }
  return best;
}

/**
 * What a click on the 2D view selects. An object is in front of track on the table, and
 * raised track is in front of an object, as they are drawn.
 */
export function pickAt(
  layout: Layout,
  x: number,
  y: number,
): { piece: PlacedPiece } | { object: SceneObject } | null {
  const object = objectAt(layout, x, y);
  const piece = object
    ? pieceAt(layout.pieces.filter(isElevated), x, y, TRACK_WIDTH_MM / 2)
    : pieceAt(layout.pieces, x, y);
  if (piece) return { piece };
  return object ? { object } : null;
}
