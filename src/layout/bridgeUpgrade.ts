// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  LIFTING_BRIDGE_LOWER_X_MM,
  LIFTING_BRIDGE_WIDTH_MM,
  RISER_HEIGHT_MM,
  SNAP_DISTANCE_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import { geometryFromTypeId, geometryOf, hasSeparateTracks } from '../catalog/geometry';
import { sampleElevatedRoute } from '../geometry/elevatedRoute';
import { toLocalPoint } from '../geometry/pose';
import { coversTrack } from './objects';
import type { ConnectorGender } from '../catalog/types';
import type { Layout, PieceGeometry, PlacedPiece } from './types';

/**
 * Lifting bridges saved before they had a lower track of their own. One with nothing in its
 * opening becomes the whole piece when it is loaded. One with other track there stays as it
 * was saved, so that track keeps its place, its joints, and its trains.
 *
 * Bridges placed before the deck had its peg at the hut's end have the socket there. Their
 * saved geometry keeps those ends, and an upgraded one keeps them too, so every joint holds.
 */

const BRIDGE = 'bridge_lifting';

type DeckEnds = Partial<Record<string, ConnectorGender>>;

/** Ends of the deck on bridges placed before it had its peg at the hut's end, `a`. */
const OLD_DECK_ENDS: DeckEnds = { a: 'female', b: 'male' };
/** Catalogs in which the lifting bridge had those ends. */
const OLD_DECK_REVISIONS = new Set([
  '40mm-wooden-2027-01',
  '40mm-wooden-2027-01-b',
  '40mm-wooden-2027-01-c',
  '40mm-wooden-2027-01-d',
  '40mm-wooden-2027-01-e',
  '40mm-wooden-2027-01-f',
]);

/** Whether a lifting bridge with no saved geometry, in a file of this catalog, is an old one. */
export function hadOldDeckEnds(catalogRevision: unknown): boolean {
  return typeof catalogRevision === 'string' && OLD_DECK_REVISIONS.has(catalogRevision);
}

/** The deck ends of a lifting bridge's geometry, by connector id. */
function deckEnds(geometry: PieceGeometry): DeckEnds {
  return Object.fromEntries(
    geometry.connectors
      .filter(({ id }) => id === 'a' || id === 'b')
      .map(({ id, gender }) => [id, gender]),
  );
}

/** A lifting bridge's geometry with these genders at the ends of its deck. */
function withDeckEnds(geometry: PieceGeometry, ends: DeckEnds): PieceGeometry {
  return {
    ...geometry,
    connectors: geometry.connectors.map((end) => {
      const gender = ends[end.id];
      return gender ? { ...end, gender } : end;
    }),
  };
}

/** Geometry for an old lifting bridge that was saved without any. */
export function oldBridgeGeometry(): PieceGeometry {
  return withDeckEnds(geometryFromTypeId(BRIDGE), OLD_DECK_ENDS);
}

const SAMPLE_MM = 5;
/** Track must be this far from the middle of the lower track, along the bridge. */
const ALONG_MM = TRACK_WIDTH_MM;
/** And this far across it, so that its ends are not taken for a bad joint. */
const ACROSS_MM = LIFTING_BRIDGE_WIDTH_MM / 2 + SNAP_DISTANCE_MM;

function isOldBridge(piece: PlacedPiece): boolean {
  const geometry = geometryOf(piece);
  return geometry.typeId === BRIDGE && !hasSeparateTracks(geometry);
}

/** Whether the saved deck has the same ends, so that all its joints still hold. */
function sameDeck(old: PlacedPiece, whole: PlacedPiece): boolean {
  const ends = geometryOf(whole).connectors;
  return geometryOf(old).connectors.every((was) =>
    ends.some(
      (end) =>
        end.id === was.id &&
        end.gender === was.gender &&
        Math.hypot(end.x - was.x, end.y - was.y, end.z - was.z) < 0.01,
    ),
  );
}

function inOpening(bridge: PlacedPiece, other: PlacedPiece): boolean {
  return geometryOf(other).routes.some((route) =>
    sampleElevatedRoute(other, route.segments, SAMPLE_MM, route).some((point) => {
      const at = toLocalPoint(bridge, point);
      return (
        point.z < bridge.z + RISER_HEIGHT_MM - 1 &&
        Math.abs(at.x - LIFTING_BRIDGE_LOWER_X_MM) < ALONG_MM &&
        Math.abs(at.y) < ACROSS_MM
      );
    }),
  );
}

export function upgradeLiftingBridges(layout: Layout): Layout {
  if (!layout.pieces.some(isOldBridge)) return layout;
  const pieces = layout.pieces.map((piece) => {
    if (!isOldBridge(piece)) return piece;
    // The whole piece, with the deck ends this bridge was saved with.
    const whole = {
      ...piece,
      geometry: withDeckEnds(geometryFromTypeId(BRIDGE), deckEnds(geometryOf(piece))),
    };
    const blocked =
      !sameDeck(piece, whole) ||
      layout.pieces.some((other) => other.id !== piece.id && inOpening(piece, other)) ||
      layout.objects.some(
        (object) =>
          object.z < piece.z + RISER_HEIGHT_MM - 1 &&
          coversTrack({ ...layout, pieces: [whole] }, object),
      );
    return blocked ? piece : whole;
  });
  return { ...layout, pieces };
}
