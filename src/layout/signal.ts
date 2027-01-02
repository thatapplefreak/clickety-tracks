// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf } from '../catalog/geometry';
import type { PlacedPiece } from './types';

/**
 * The Stop & Go station. Its signal turns on a post: at go, the green arm is out over the
 * track, high above trains, and the red arm lies back along the house. At stop, the red
 * arm is out in front of trains and they wait short of the piece.
 *
 * The state is kept in `raised`, which means a raised span only on a lifting bridge. A
 * signal with `raised` true is at stop; without it, it is at go, as older saves are.
 */
export type SignalState = 'stop' | 'go';

export const SIGNAL_TYPE_ID = 'dest_signal_house';

/** True when the piece is a Stop & Go station. */
export function isSignal(piece: PlacedPiece): boolean {
  return geometryOf(piece).typeId === SIGNAL_TYPE_ID;
}

/** True when the piece is a signal that is set to stop. */
export function isSignalStop(piece: PlacedPiece): boolean {
  return piece.raised === true && isSignal(piece);
}

/** The state of a signal, or null for other pieces. */
export function signalState(piece: PlacedPiece): SignalState | null {
  if (!isSignal(piece)) return null;
  return piece.raised === true ? 'stop' : 'go';
}
