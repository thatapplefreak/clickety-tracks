// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { isSignalStop } from '../layout/signal';
import type { AheadStep } from './ahead';

/** How far short of a Stop & Go station at stop a train waits. */
export const SIGNAL_STOP_MM = 6;
/** A train this little past its mark is still waiting at the signal. */
const AT_SIGNAL_MM = 2;

/**
 * Distance to where a train waits for the first signal at stop on the way ahead, from
 * either end, or Infinity when there is none. A train already past the mark, on the
 * piece itself, goes on.
 */
export function signalStopAhead(steps: AheadStep[]): number {
  for (const { piece, entryMm } of steps) {
    if (!isSignalStop(piece)) continue;
    const markMm = entryMm - SIGNAL_STOP_MM;
    if (markMm < -AT_SIGNAL_MM) continue;
    return Math.max(0, markMm);
  }
  return Infinity;
}
