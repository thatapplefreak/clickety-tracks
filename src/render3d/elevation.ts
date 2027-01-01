import { geometryOf } from '../catalog/geometry';
import { routeLength, sampleRoute } from '../geometry/paths';
import { transformSegments, worldZ } from '../geometry/pose';
import type { PathSeg, RouteDef } from '../catalog/types';
import type { PlacedPiece } from '../layout/types';

export interface ElevatedSample {
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  /** Distance along the route, millimetres. */
  distanceMm: number;
}

function riseOf(piece: PlacedPiece): number {
  return geometryOf(piece).riseMm ?? 0;
}

function connectorZ(piece: PlacedPiece, connectorId: string): number {
  const connector = geometryOf(piece).connectors.find((item) => item.id === connectorId);
  const z = connector?.z ?? 0;
  const rise = riseOf(piece);
  if (piece.flipped && rise > 0) return rise - z;
  return z;
}

/**
 * Local elevation of a ramp (or flat piece) at parameter t along a→b.
 * Flip swaps the high and low ends.
 */
export function localRiseAt(piece: PlacedPiece, t: number): number {
  const rise = riseOf(piece);
  if (rise <= 0) return 0;
  const clamped = Math.min(1, Math.max(0, t));
  return piece.flipped ? rise * (1 - clamped) : rise * clamped;
}

/** Local deck height along a route, using connector z when the piece is a riser. */
export function localHeightAt(piece: PlacedPiece, t: number, route?: RouteDef): number {
  const rise = riseOf(piece);
  if (rise > 0) return localRiseAt(piece, t);
  const geometry = geometryOf(piece);
  const chosen = route ?? geometry.routes[0];
  if (!chosen) return 0;
  const z0 = connectorZ(piece, chosen.from);
  const z1 = connectorZ(piece, chosen.to);
  const clamped = Math.min(1, Math.max(0, t));
  return z0 + (z1 - z0) * clamped;
}

/** World elevation of the track surface centre at route parameter t. */
export function elevationAt(
  piece: PlacedPiece,
  t: number,
  localX = 0,
  route?: RouteDef,
): number {
  return worldZ(piece, localHeightAt(piece, t, route), localX);
}

export function rampPitch(piece: PlacedPiece, route?: RouteDef): number {
  const geometry = geometryOf(piece);
  const chosen = route ?? geometry.routes[0];
  const length = chosen ? routeLength(chosen.segments) || 1 : 1;
  const z0 = chosen ? connectorZ(piece, chosen.from) : 0;
  const z1 = chosen ? connectorZ(piece, chosen.to) : 0;
  const rise = riseOf(piece);
  if (rise <= 0 && Math.abs(z1 - z0) < 0.01) return piece.pitch;
  const sign = piece.flipped && rise > 0 ? -1 : 1;
  const delta = rise > 0 ? rise * sign : z1 - z0;
  return Math.atan2(delta, length) + piece.pitch;
}

function sampleCount(lengthMm: number, stepMm: number): number {
  return Math.max(2, Math.ceil(lengthMm / stepMm) + 1);
}

/** Sample a world-space route with elevation and pitch. */
export function sampleElevatedRoute(
  piece: PlacedPiece,
  segments: PathSeg[],
  stepMm = 8,
  route?: RouteDef,
): ElevatedSample[] {
  const world = transformSegments(piece, segments);
  const length = routeLength(world);
  const count = sampleCount(length, stepMm);
  const pitch = rampPitch(piece, route);
  const samples: ElevatedSample[] = [];
  for (let i = 0; i < count; i += 1) {
    const distanceMm = length === 0 ? 0 : (length * i) / (count - 1);
    const sample = sampleRoute(world, distanceMm);
    const t = length === 0 ? 0 : distanceMm / length;
    samples.push({
      x: sample.position.x,
      y: sample.position.y,
      z: elevationAt(piece, t, 0, route),
      heading: sample.heading,
      pitch,
      distanceMm,
    });
  }
  return samples;
}

/** Local-space samples used to build a shared piece mesh at the origin. */
export function sampleLocalRoute(
  piece: PlacedPiece,
  segments: PathSeg[],
  stepMm = 8,
  route?: RouteDef,
): ElevatedSample[] {
  const origin: PlacedPiece = {
    ...piece,
    x: 0,
    y: 0,
    z: 0,
    rotation: 0,
  };
  return sampleElevatedRoute(origin, segments, stepMm, route);
}

export function pieceLengthMm(piece: PlacedPiece): number {
  const route = geometryOf(piece).routes[0];
  if (!route) return 0;
  return routeLength(route.segments);
}

/** Highest connector or ramp deck, used to size riser posts. */
export function deckHeightMm(piece: PlacedPiece): number {
  const geometry = geometryOf(piece);
  let maxZ = piece.z;
  for (const connector of geometry.connectors) {
    maxZ = Math.max(maxZ, piece.z + connectorZ(piece, connector.id));
  }
  if (riseOf(piece) > 0) maxZ = Math.max(maxZ, piece.z + riseOf(piece));
  return maxZ;
}
