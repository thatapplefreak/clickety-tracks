// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf, hasSeparateTracks, routeAt } from '../catalog/geometry';
import { nextHop } from '../layout/graph';
import type {
  Layout,
  PlacedPiece,
  TrackClaim,
  TrackSpot,
  TrainState,
} from '../layout/types';
import type { AheadStep } from './ahead';
import { consistLength, hasEngine, spotBehind, type PathHistory } from './follower';

/** How far short of a held piece a train waits, clear of a train crossing the switch. */
export const WAIT_GAP_MM = 40;
/** Track kept behind the last car, so it is clear of the joint before others use it. */
const TAIL_CLEARANCE_MM = 40;

/**
 * Names the track that one train at a time may hold: a whole piece, or one lane of a
 * piece whose tracks never meet.
 */
function trackKey(piece: PlacedPiece, routeId: string | undefined): string {
  return hasSeparateTracks(geometryOf(piece)) ? `${piece.id}:${routeId}` : piece.id;
}

/** What safe running needs to know about one other train. */
export interface Occupancy {
  train: TrainState;
  /** Keys from `trackKey` of the track it stands on. */
  tracks: Set<string>;
  /** Pieces its nose is on or cleared for, and the ends it will leave by. */
  heading: TrackClaim[];
}

export function occupancyOf(
  layout: Layout,
  train: TrainState,
  history?: PathHistory,
): Occupancy {
  const back = consistLength(train.cars) + TAIL_CLEARANCE_MM;
  const spots: Pick<TrackSpot, 'pieceId' | 'routeId'>[] = history?.covers(back)
    ? history.spotsBehind(back)
    : spotsBehind(layout, train, back);
  const byId = new Map(layout.pieces.map((piece) => [piece.id, piece]));
  const tracks = new Set(
    [...spots, train].map(({ pieceId, routeId }) => {
      const piece = byId.get(pieceId);
      return piece ? trackKey(piece, routeId) : pieceId;
    }),
  );
  const running = (train.motion ?? 'running') === 'running' && hasEngine(train);
  const claims = running ? (train.claims ?? []) : [];
  const exit = running ? exitOf(layout, train) : null;
  return {
    train,
    tracks,
    heading: exit ? [{ pieceId: train.pieceId, exitConnectorId: exit }, ...claims] : [],
  };
}

function exitOf(layout: Layout, train: TrainState): string | null {
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  const route = piece && geometryOf(piece).routes.find((r) => r.id === train.routeId);
  if (!route) return null;
  return train.direction > 0 ? route.to : route.from;
}

function spotsBehind(layout: Layout, train: TrainState, backMm: number): TrackSpot[] {
  const spots: TrackSpot[] = [];
  if (!layout.pieces.some((piece) => piece.id === train.pieceId)) return spots;
  for (let back = 0; back < backMm + 20; back += 20) {
    spots.push(spotBehind(layout, train, Math.min(back, backMm)));
  }
  return spots;
}

/** A switch or crossing: trains wait before it, never on it. */
function isNode(piece: PlacedPiece): boolean {
  const type = geometryOf(piece);
  return type.switchable || (type.connectors.length > 2 && !hasSeparateTracks(type));
}

/** True when a train is coming the other way along the track up to the next switch. */
function oncoming(
  layout: Layout,
  pieceId: string,
  exitConnectorId: string,
  others: Occupancy[],
): boolean {
  const seen = new Set<string>();
  let hop = nextHop(layout, pieceId, exitConnectorId);
  while (hop && !seen.has(`${hop.pieceId}:${hop.fromConnectorId}`)) {
    const { pieceId: id, fromConnectorId: entry, toConnectorId: exit } = hop;
    seen.add(`${id}:${entry}`);
    const piece = layout.pieces.find((item) => item.id === id);
    if (!piece || geometryOf(piece).switchable) return false;
    const facing = others.some((other) =>
      other.heading.some((item) => item.pieceId === id && item.exitConnectorId === entry),
    );
    if (facing) return true;
    hop = nextHop(layout, id, exit);
  }
  return false;
}

export interface Clearance {
  /** Distance the train may still travel. Infinity when nothing is in the way. */
  limitMm: number;
  claims: TrackClaim[];
  /** Index of the step the train must wait for, or null. */
  blockedStep: number | null;
}

/**
 * Work out how far a train may go. A train may not enter a piece that another train
 * stands on or has been cleared for, and may not pass a switch or crossing into a
 * stretch of track with a train coming the other way.
 */
export function clearAhead(
  layout: Layout,
  train: TrainState,
  steps: AheadStep[],
  needMm: number,
  others: Occupancy[],
): Clearance {
  const sharedGap = gapOnPiece(layout, train, others);
  if (sharedGap !== null && sharedGap <= needMm) {
    return {
      limitMm: Math.max(0, sharedGap - WAIT_GAP_MM),
      claims: [],
      blockedStep: 0,
    };
  }
  for (let i = 1; i < steps.length; i += 1) {
    const step = steps[i]!;
    const afterNode = i > 1 && isNode(steps[i - 1]!.piece);
    if (step.entryMm > needMm && !afterNode) return grant(steps, i);
    const keyAt = (connectorId: string) =>
      trackKey(step.piece, routeAt(step.piece, connectorId)?.id);
    const key = keyAt(step.exitConnectorId);
    const held = others.some(
      (other) =>
        other.tracks.has(key) ||
        other.heading.some(
          (item) => item.pieceId === step.piece.id && keyAt(item.exitConnectorId) === key,
        ),
    );
    if (
      held ||
      (isNode(step.piece) &&
        oncoming(layout, step.piece.id, step.exitConnectorId, others))
    ) {
      let stop = i;
      while (stop > 1 && isNode(steps[stop - 1]!.piece)) stop -= 1;
      return {
        ...grant(steps, stop),
        limitMm: Math.max(0, steps[stop]!.entryMm - WAIT_GAP_MM),
        blockedStep: i,
      };
    }
  }
  return grant(steps, steps.length);
}

function grant(steps: AheadStep[], count: number): Clearance {
  return {
    limitMm: Infinity,
    claims: steps.slice(1, count).map((step) => ({
      pieceId: step.piece.id,
      exitConnectorId: step.exitConnectorId,
    })),
    blockedStep: null,
  };
}

/** Distance to a train ahead on the piece this train's nose is already on. */
function gapOnPiece(
  layout: Layout,
  train: TrainState,
  others: Occupancy[],
): number | null {
  const gaps = others.flatMap(({ train: other }) => {
    const length = consistLength(other.cars);
    return [spotBehind(layout, other, length), other].flatMap((spot) => {
      if (spot.pieceId !== train.pieceId || spot.routeId !== train.routeId) return [];
      const gap = (spot.distanceMm - train.distanceMm) * train.direction;
      return gap > 0 ? [gap] : [];
    });
  });
  return gaps.length > 0 ? Math.min(...gaps) : null;
}
