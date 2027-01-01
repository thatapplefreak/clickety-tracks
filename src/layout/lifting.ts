// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { LIFTING_BRIDGE_OPENING_MM } from '../catalog/dimensions';
import { geometryOf, underpassOf } from '../catalog/geometry';
import type { Underpass } from '../catalog/types';
import {
  pieceLengthMm,
  sampleElevatedRoute,
  type ElevatedSample,
} from '../geometry/elevatedRoute';
import type { PlacedPiece } from './types';

/**
 * The lifting bridge. Its span is the part of the deck over the opening, hinged at the
 * `fromMm` edge. Track on a lifting bridge is straight and level.
 */

/** The part of a piece's deck that lifts, along its local X, or null for other pieces. */
export function liftSpan(piece: PlacedPiece): Underpass | null {
  if (geometryOf(piece).typeId !== 'bridge_lifting') return null;
  return underpassOf(piece) ?? LIFTING_BRIDGE_OPENING_MM;
}

/** True when this end belongs to the deck, and not to the lower track of the bridge. */
export function isDeckEnd(piece: PlacedPiece, connectorId: string): boolean {
  const { from, to } = geometryOf(piece).routes[0]!;
  return connectorId === from || connectorId === to;
}

/** True when the piece is a lifting bridge that is set to be up. */
export function isRaised(piece: PlacedPiece): boolean {
  return piece.raised === true && liftSpan(piece) !== null;
}

/** Both ends of the track between two places along a straight piece's local X. */
export function deckBetween(
  piece: PlacedPiece,
  fromMm: number,
  toMm: number,
): [ElevatedSample, ElevatedSample] {
  const route = geometryOf(piece).routes[0]!;
  const length = pieceLengthMm(piece);
  const start = sampleElevatedRoute(piece, route.segments, length, route)[0]!;
  const at = (x: number): ElevatedSample => {
    const distanceMm = x + length / 2;
    return {
      ...start,
      x: start.x + Math.cos(start.heading) * distanceMm,
      y: start.y + Math.sin(start.heading) * distanceMm,
      distanceMm,
    };
  };
  return [at(fromMm), at(toMm)];
}
