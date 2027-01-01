// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf } from '../catalog/geometry';
import { pieceLengthMm } from '../geometry/elevatedRoute';
import { deckBetween, isRaised, liftSpan } from '../layout/lifting';
import type { Layout, PlacedPiece, TrainCar } from '../layout/types';
import type { AheadStep } from './ahead';
import type { ConsistPose } from './follower';

/** Whether a bridge is open, so that a train cannot cross it. */
export type OpenTest = (piece: PlacedPiece) => boolean;

/** How far short of a raised span a train waits. */
export const BRIDGE_STOP_MM = 15;
/** A vehicle may reach this far over the edge and still stand on the deck. */
const EDGE_SLACK_MM = 2;
const SAME_HEIGHT_MM = 8;
/** Half the width of the track. Anything farther out is on another line. */
const ON_DECK_MM = 20;

export interface GapAhead {
  /** Index of the step with the gap. */
  step: number;
  /** Distance from the train's nose to the edge, or 0 when it is past the edge. */
  edgeMm: number;
}

/** The first open bridge on the way ahead. */
export function gapAhead(
  steps: AheadStep[],
  isOpen: OpenTest = isRaised,
): GapAhead | null {
  for (const [step, { piece, entryConnectorId, entryMm }] of steps.entries()) {
    const span = liftSpan(piece);
    if (!span || !isOpen(piece)) continue;
    const half = pieceLengthMm(piece) / 2;
    const forward = geometryOf(piece).routes[0]!.from === entryConnectorId;
    const [near, far] = forward
      ? [half + span.fromMm, half + span.toMm]
      : [half - span.toMm, half - span.fromMm];
    if (entryMm + far > 0) return { step, edgeMm: Math.max(0, entryMm + near) };
  }
  return null;
}

/** For each vehicle, whether any part of it is over the gap of an open bridge. */
export function overGap(
  layout: Layout,
  cars: TrainCar[],
  poses: ConsistPose[],
  isOpen: OpenTest = isRaised,
): boolean[] {
  return overlaps(layout, poses, isOpen, (index) => (cars[index]?.lengthMm ?? 0) / 2);
}

/** For each vehicle, whether its middle is over a gap, so that it falls through. */
export function fallsThrough(
  layout: Layout,
  poses: ConsistPose[],
  isOpen: OpenTest = isRaised,
): boolean[] {
  return overlaps(layout, poses, isOpen, () => EDGE_SLACK_MM);
}

function overlaps(
  layout: Layout,
  poses: ConsistPose[],
  isOpen: OpenTest,
  halfLengthOf: (index: number) => number,
): boolean[] {
  const gaps = layout.pieces.flatMap((piece) => {
    const span = liftSpan(piece);
    return span && isOpen(piece) ? [deckBetween(piece, span.fromMm, span.toMm)] : [];
  });
  return poses.map((pose, index) =>
    gaps.some(([from, to]) => {
      if (Math.abs(pose.z - from.z) > SAME_HEIGHT_MM) return false;
      const cos = Math.cos(from.heading);
      const sin = Math.sin(from.heading);
      const dx = pose.x - from.x;
      const dy = pose.y - from.y;
      const along = dx * cos + dy * sin;
      if (Math.abs(dy * cos - dx * sin) > ON_DECK_MM) return false;
      const reach = halfLengthOf(index) - EDGE_SLACK_MM;
      return along + reach > 0 && along - reach < to.distanceMm - from.distanceMm;
    }),
  );
}
