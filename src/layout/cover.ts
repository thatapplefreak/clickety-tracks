// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { sampleCenterline } from '../geometry/paths';
import { transformSegments, worldConnectors } from '../geometry/pose';
import { gradeSeparated } from './elevation';
import type { Layout, PlacedPiece } from './types';

function isTunnel(piece: PlacedPiece): boolean {
  return geometryOf(piece).category === 'tunnel';
}

/**
 * Ids of tunnels that stand over other track rather than being part of the line: both
 * ends and the middle are over track at the same height, and no end is joined to it.
 * Tunnels joined to each other can cover a longer stretch.
 */
export function tunnelsOverTrack(layout: Layout): Set<string> {
  const tunnels = layout.pieces.filter(isTunnel);
  const found = new Set<string>();
  if (tunnels.length === 0) return found;
  const tunnelIds = new Set(tunnels.map((piece) => piece.id));
  const inLine = new Set<string>();
  for (const { aPieceId, bPieceId } of layout.connections) {
    if (!tunnelIds.has(bPieceId)) inLine.add(aPieceId);
    if (!tunnelIds.has(aPieceId)) inLine.add(bPieceId);
  }
  const lines = layout.pieces
    .filter((piece) => !tunnelIds.has(piece.id))
    .map((piece) => ({
      piece,
      points: geometryOf(piece).routes.flatMap((route) =>
        sampleCenterline(transformSegments(piece, route.segments), 8),
      ),
    }));

  for (const tunnel of tunnels) {
    if (inLine.has(tunnel.id)) continue;
    const below = lines
      .filter(({ piece }) => !gradeSeparated(tunnel, piece))
      .flatMap(({ points }) => points);
    const spots = [
      { x: tunnel.x, y: tunnel.y },
      ...worldConnectors(tunnel, geometryOf(tunnel)).map((end) => end.position),
    ];
    const covers = spots.every((spot) =>
      below.some(
        (point) => Math.hypot(point.x - spot.x, point.y - spot.y) < TRACK_WIDTH_MM / 2,
      ),
    );
    if (covers) found.add(tunnel.id);
  }
  return found;
}
