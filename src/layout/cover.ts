// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { routeLength, sampleRoute, type PathSample } from '../geometry/paths';
import { transformSegments, worldConnectors } from '../geometry/pose';
import type { Vec2 } from '../geometry/vec';
import { gradeSeparated } from './elevation';
import type { Layout, PlacedPiece } from './types';

/** Half the width of a tunnel's body, walls included. Its bore is 48 mm wide. */
const TUNNEL_HALF_WIDTH_MM = 30;
/**
 * How far the track under a tunnel's middle may turn away from the tunnel. A tunnel
 * turns in 45° steps, so over a 45° curve it lies 22.5° off the track at best.
 */
const ALONG_RAD = Math.PI / 6;
const STEP_MM = 8;

function isTunnel(piece: PlacedPiece): boolean {
  return geometryOf(piece).category === 'tunnel';
}

function trackSamples(piece: PlacedPiece): PathSample[] {
  return geometryOf(piece).routes.flatMap((route) => {
    const segments = transformSegments(piece, route.segments);
    const length = routeLength(segments);
    const count = Math.max(2, Math.ceil(length / STEP_MM) + 1);
    return Array.from({ length: count }, (_, i) =>
      sampleRoute(segments, (length * i) / (count - 1)),
    );
  });
}

/** Angle between two headings, ignoring which way along the line each points. */
function lineAngle(a: number, b: number): number {
  const turn = Math.abs(((a - b) % Math.PI) + Math.PI) % Math.PI;
  return Math.min(turn, Math.PI - turn);
}

/**
 * Ids of tunnels that stand over other track rather than being part of the line, as a
 * toy tunnel is set down over track that is already laid, straight or curved. The
 * middle of the tunnel is on that track and runs along it, both ends of the tunnel
 * stand on it, all at the same height, and no end is joined to it. Tunnels joined to
 * each other can cover a longer stretch.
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
    .map((piece) => ({ piece, samples: trackSamples(piece) }));

  for (const tunnel of tunnels) {
    if (inLine.has(tunnel.id)) continue;
    const below = lines
      .filter(({ piece }) => !gradeSeparated(tunnel, piece))
      .flatMap(({ samples }) => samples);
    const near = (spot: Vec2, reachMm: number, along?: number) =>
      below.some(
        ({ position, heading }) =>
          Math.hypot(position.x - spot.x, position.y - spot.y) < reachMm &&
          (along === undefined || lineAngle(heading, along) <= ALONG_RAD),
      );
    // The track runs through the middle of the tunnel, along it rather than across.
    const middle = near(tunnel, TRACK_WIDTH_MM / 2, tunnel.rotation);
    // Each end of the tunnel stands on that track. Over a curve the track leaves a
    // straight tunnel a little to one side, so an end need only overlap it.
    const ends = worldConnectors(tunnel, geometryOf(tunnel)).every((end) =>
      near(end.position, TRACK_WIDTH_MM / 2 + TUNNEL_HALF_WIDTH_MM),
    );
    if (middle && ends) found.add(tunnel.id);
  }
  return found;
}
