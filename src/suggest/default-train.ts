// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { findRoute, nextHop } from '../layout/graph';
import type { Layout, TrainState } from '../layout/types';
import { createTrainsOnLayout, opposite } from '../train/follower';

/**
 * Ready-made and suggested layouts start with one train. Keep the first, and send it the
 * way that runs round the loop as the switches are set, not into a buffer stop.
 */
export function oneDefaultTrain(layout: Layout): Layout {
  const [train] = layout.trains;
  if (!train) return layout;
  const one = { ...layout, trains: [train] };
  const [state] = createTrainsOnLayout(one);
  if (!state || runsRound(one, state)) return one;
  const back = turned(state);
  return runsRound(one, back)
    ? { ...one, trains: [{ ...train, direction: back.direction }] }
    : one;
}

function turned(train: TrainState): TrainState {
  return { ...train, direction: opposite(train.direction) };
}

/** Follow a train round the track as the switches are set. False at a dead end. */
function runsRound(layout: Layout, train: TrainState): boolean {
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  if (!piece) return false;
  const route = findRoute(piece, train.routeId);
  let at = { pieceId: piece.id, leave: train.direction > 0 ? route.to : route.from };
  const left = new Set<string>();
  while (!left.has(`${at.pieceId}:${at.leave}`)) {
    left.add(`${at.pieceId}:${at.leave}`);
    const hop = nextHop(layout, at.pieceId, at.leave);
    if (!hop) return false;
    at = { pieceId: hop.pieceId, leave: hop.toConnectorId };
  }
  return true;
}
