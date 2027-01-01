// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf } from '../catalog/geometry';
import { LIFTING_BRIDGE_SIGNS } from '../catalog/dimensions';
import { pieceLengthMm } from '../geometry/elevatedRoute';
import { deckBetween, isDeckEnd, isRaised, liftSpan } from '../layout/lifting';
import type { Layout, PlacedPiece, TrainCar } from '../layout/types';
import type { AheadStep } from './ahead';
import type { ConsistPose } from './follower';

/** Whether a bridge is open, so that a train cannot cross it. */
export type OpenTest = (piece: PlacedPiece) => boolean;

/** How far short of a stop sign a train waits. The arm is across the track. */
export const SIGN_STOP_MM = 6;
/** How far short of a raised span a train waits when it is already past the sign. */
export const BRIDGE_STOP_MM = 15;
/** A train this little past its mark is still waiting at the sign. */
const AT_SIGN_MM = 2;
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
  /** Distance to where a train waits for the bridge: at the sign, or else at the edge. */
  stopMm: number;
}

/** The first open bridge on the way ahead. */
export function gapAhead(
  steps: AheadStep[],
  isOpen: OpenTest = isRaised,
): GapAhead | null {
  for (const [step, { piece, entryConnectorId, entryMm }] of steps.entries()) {
    const span = liftSpan(piece);
    // The lower track runs under the span, so the gap is not in its way.
    if (!span || !isOpen(piece) || !isDeckEnd(piece, entryConnectorId)) continue;
    const half = pieceLengthMm(piece) / 2;
    const forward = geometryOf(piece).routes[0]!.from === entryConnectorId;
    const [near, far, sign] = forward
      ? [half + span.fromMm, half + span.toMm, half + LIFTING_BRIDGE_SIGNS[0].x]
      : [half - span.toMm, half - span.fromMm, half - LIFTING_BRIDGE_SIGNS[1].x];
    if (entryMm + far <= 0) continue;
    const edgeMm = Math.max(0, entryMm + near);
    const signMm = entryMm + sign - SIGN_STOP_MM;
    const markMm = signMm > -AT_SIGN_MM ? signMm : edgeMm - BRIDGE_STOP_MM;
    return { step, edgeMm, stopMm: Math.max(0, markMm) };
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
