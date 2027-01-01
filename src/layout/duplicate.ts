// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { distanceToFootprint, footprintCorners, geometryOf } from '../catalog/geometry';
import { sampleCenterline } from '../geometry/paths';
import { transformSegments } from '../geometry/pose';
import { rotate, vec, type Vec2 } from '../geometry/vec';
import { rebuildConnections } from './connections';
import { newId } from './ids';
import { coversBuilding, coversTrack, insideTable } from './objects';
import type { Layout, PlacedPiece } from './types';

/** Gap left between track and its copy. Wide enough that no loose end is joined. */
const COPY_GAP_MM = 30;
/** How many copies away to look for a free spot. */
const REACH = 3;
/** Beside the track first, as more track is often joined to its ends. */
const DIRECTIONS = [
  [0, -1],
  [0, 1],
  [1, 0],
  [-1, 0],
  [1, -1],
  [-1, -1],
  [1, 1],
  [-1, 1],
] as const;

/** Points along the middle of the track. */
function trackPoints(pieces: PlacedPiece[]): Vec2[] {
  return pieces.flatMap((piece) =>
    geometryOf(piece).routes.flatMap((route) =>
      sampleCenterline(transformSegments(piece, route.segments), 8),
    ),
  );
}

/** Corners of the ground under the buildings that are part of these pieces. */
function buildingPoints(pieces: PlacedPiece[]): Vec2[] {
  return pieces.flatMap(footprintCorners);
}

/** Whether any of these points is on or close to the building of any piece. */
function nearBuilding(points: Vec2[], pieces: PlacedPiece[]): boolean {
  const reach = TRACK_WIDTH_MM / 2 + COPY_GAP_MM / 2;
  return pieces.some((piece) =>
    points.some((point) => distanceToFootprint(piece, point.x, point.y) < reach),
  );
}

function span(values: number[]): number {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return max - min;
}

function moved(pieces: PlacedPiece[], by: Vec2, drop: number): PlacedPiece[] {
  return pieces.map((piece) => ({
    ...piece,
    x: piece.x + by.x,
    y: piece.y + by.y,
    z: piece.z - drop,
  }));
}

/**
 * How far to move a copy of `pieces`. The first free spot beside them wins, then the
 * first that is on the table, then a short step that leaves both in sight.
 */
function copyOffset(layout: Layout, pieces: PlacedPiece[]): Vec2 {
  const points = trackPoints(pieces);
  const outline = [...points, ...buildingPoints(pieces)];
  // A single piece is copied along its own sides, and a group along the table's.
  const angle = pieces.length === 1 ? pieces[0]!.rotation : 0;
  const turned = outline.map((point) => rotate(point, -angle));
  const along = span(turned.map((point) => point.x)) + TRACK_WIDTH_MM + COPY_GAP_MM;
  const across = span(turned.map((point) => point.y)) + TRACK_WIDTH_MM + COPY_GAP_MM;
  const spots = Array.from({ length: REACH }, (_, index) => index + 1).flatMap((step) =>
    DIRECTIONS.map(([x, y]) => rotate(vec(x * along * step, y * across * step), angle)),
  );
  const onTable = spots.filter((by) =>
    outline.every((point) => insideTable(layout, point.x + by.x, point.y + by.y)),
  );
  const track = trackPoints(layout.pieces);
  const placed = [...track, ...buildingPoints(layout.pieces)];
  const clear = TRACK_WIDTH_MM + COPY_GAP_MM / 2;
  const free = onTable.find((by) => {
    const hitsTrack = points.some((point) =>
      track.some(
        (other) => Math.hypot(point.x + by.x - other.x, point.y + by.y - other.y) < clear,
      ),
    );
    if (hitsTrack) return false;
    const copy = { ...layout, pieces: moved(pieces, by, 0) };
    const copyOutline = outline.map((point) => vec(point.x + by.x, point.y + by.y));
    if (nearBuilding(copyOutline, layout.pieces)) return false;
    if (nearBuilding(placed, copy.pieces)) return false;
    return !layout.objects.some(
      (object) => coversTrack(copy, object) || coversBuilding(copy, object),
    );
  });
  return free ?? onTable[0] ?? vec(COPY_GAP_MM, -COPY_GAP_MM);
}

/**
 * Copy pieces of track, with the joints between them, to a free spot beside them. The
 * copy stands on the table, so raised track copied without its risers comes down. The
 * copies are the last pieces of the returned layout, in the order of the originals.
 */
export function duplicateTrack(layout: Layout, pieceIds: readonly string[]): Layout {
  const wanted = new Set(pieceIds);
  const sources = layout.pieces.filter((piece) => wanted.has(piece.id));
  if (sources.length === 0 || sources.length < wanted.size) {
    throw new Error('Piece not found');
  }
  const ids = new Map(sources.map((piece) => [piece.id, newId('p')]));
  const copies = moved(
    sources,
    copyOffset(layout, sources),
    Math.min(...sources.map((piece) => piece.z)),
  ).map((piece) => ({ ...structuredClone(piece), id: ids.get(piece.id)! }));
  const joints = layout.connections.flatMap((joint) => {
    const aPieceId = ids.get(joint.aPieceId);
    const bPieceId = ids.get(joint.bPieceId);
    return aPieceId && bPieceId ? [{ ...joint, id: newId('c'), aPieceId, bPieceId }] : [];
  });
  const pieces = [...layout.pieces, ...copies];
  return {
    ...layout,
    revision: layout.revision + 1,
    pieces,
    connections: rebuildConnections(pieces, [...layout.connections, ...joints]),
  };
}
