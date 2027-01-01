// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { isRaised, liftSpan } from '../layout/lifting';
import type { Layout, PlacedPiece } from '../layout/types';

/** How long a bridge takes to go all the way up or down. */
export const LIFT_SECONDS = 1.4;

/**
 * Where each lifting bridge is on its way up or down. The layout only says where it is
 * going. Both views draw from this, and trains wait for it, so nothing crosses a span
 * that is still coming down.
 */
export class BridgeLifts {
  private moved = new Map<string, number>();

  /** Move every bridge on. One seen for the first time is already where it belongs. */
  step(layout: Layout, dt: number, instant = false): void {
    const next = new Map<string, number>();
    for (const piece of layout.pieces) {
      if (!liftSpan(piece)) continue;
      const target = isRaised(piece) ? 1 : 0;
      const from = this.moved.get(piece.id) ?? target;
      const reach = dt / LIFT_SECONDS;
      next.set(
        piece.id,
        instant ? target : Math.min(from + reach, Math.max(from - reach, target)),
      );
    }
    this.moved = next;
  }

  /** 0 when the bridge is down, 1 when it is up, gently starting and stopping between. */
  readonly share = (piece: PlacedPiece): number => {
    const t = this.moved.get(piece.id) ?? (isRaised(piece) ? 1 : 0);
    return t * t * (3 - 2 * t);
  };

  /** A bridge is open from when it starts to rise until it is all the way down. */
  readonly isOpen = (piece: PlacedPiece): boolean =>
    isRaised(piece) || (this.moved.get(piece.id) ?? 0) > 0;
}
