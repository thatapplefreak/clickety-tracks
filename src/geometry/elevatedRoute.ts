// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf } from '../catalog/geometry';
import { routeLength, sampleRoute } from './paths';
import { connectorLift, transformSegments, worldZ } from './pose';
import { profileHeight, profilePitch, type SideProfile } from './profile';
import { routeProfile } from '../layout/elevation';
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

function profileOf(piece: PlacedPiece, route?: RouteDef): SideProfile | null {
  const chosen = route ?? geometryOf(piece).routes[0];
  return chosen ? routeProfile(piece, chosen) : null;
}

/** Deck height above the piece's own `z` at route parameter t. */
export function localHeightAt(piece: PlacedPiece, t: number, route?: RouteDef): number {
  const profile = profileOf(piece, route);
  return profile ? profileHeight(profile, t) : 0;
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

/** Climb of the deck at route parameter t, radians. */
export function pitchAt(piece: PlacedPiece, t: number, route?: RouteDef): number {
  const chosen = route ?? geometryOf(piece).routes[0];
  if (!chosen) return piece.pitch;
  const profile = routeProfile(piece, chosen);
  return profilePitch(profile, t, routeLength(chosen.segments)) + piece.pitch;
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
      pitch: pitchAt(piece, t, route),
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

/** Highest point of the deck. */
export function deckHeightMm(piece: PlacedPiece): number {
  const geometry = geometryOf(piece);
  const ends = geometry.connectors.map((connector) => connectorLift(piece, connector));
  return piece.z + Math.max(0, ...ends) + (geometry.peakMm ?? 0);
}
