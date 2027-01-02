// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { isRaised, liftSpan } from '../layout/lifting';
import { isSignal, isSignalStop } from '../layout/signal';
import type { Layout, PlacedPiece } from '../layout/types';

/** How long a bridge takes to go all the way up or down. */
export const LIFT_SECONDS = 1.4;
/** How long a Stop & Go signal takes to turn its quarter turn. */
export const SIGNAL_SECONDS = 0.6;

/** Where a moving piece is going: 1 for a raised bridge or a signal at stop. */
function targetOf(piece: PlacedPiece): number {
  return isRaised(piece) || isSignalStop(piece) ? 1 : 0;
}

/**
 * Where each lifting bridge is on its way up or down, and each Stop & Go signal on its
 * way round. The layout only says where it is going. Both views draw from this, and
 * trains wait for bridges, so nothing crosses a span that is still coming down.
 */
export class BridgeLifts {
  private moved = new Map<string, number>();

  /** Move every bridge on. One seen for the first time is already where it belongs. */
  step(layout: Layout, dt: number, instant = false): void {
    const next = new Map<string, number>();
    for (const piece of layout.pieces) {
      const bridge = liftSpan(piece) !== null;
      if (!bridge && !isSignal(piece)) continue;
      const target = targetOf(piece);
      const from = this.moved.get(piece.id) ?? target;
      const reach = dt / (bridge ? LIFT_SECONDS : SIGNAL_SECONDS);
      next.set(
        piece.id,
        instant ? target : Math.min(from + reach, Math.max(from - reach, target)),
      );
    }
    this.moved = next;
  }

  /**
   * 0 when the bridge is down or the signal at go, 1 when the bridge is up or the signal
   * at stop, gently starting and stopping between.
   */
  readonly share = (piece: PlacedPiece): number => {
    const t = this.moved.get(piece.id) ?? targetOf(piece);
    return t * t * (3 - 2 * t);
  };

  /** A bridge is open from when it starts to rise until it is all the way down. */
  readonly isOpen = (piece: PlacedPiece): boolean =>
    isRaised(piece) || (liftSpan(piece) !== null && (this.moved.get(piece.id) ?? 0) > 0);
}
