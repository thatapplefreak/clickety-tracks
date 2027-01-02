// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { findRoute, nextHop } from '../layout/graph';
import type { Layout, TrainState } from '../layout/types';
import { createTrainsOnLayout, opposite } from '../train/follower';

/**
 * Send the default trains the same way round, so they follow each other instead of
 * meeting head-on, and let a train wait for the one ahead. A train that would run into
 * a buffer stop first is turned round to run the loop instead.
 */
export function followEachOther(layout: Layout): Layout {
  if (layout.trains.length < 2) return layout;
  const states = createTrainsOnLayout(layout);
  const [lead] = states;
  const way = lead && (wayRound(layout, lead) ?? wayRound(layout, turned(lead)));
  if (!way) return { ...layout, safeRunning: true };
  const directions = states.map((state) => {
    // Each train goes the way that keeps in step with the lead where their ways meet.
    const start = [state, turned(state)].find((candidate) => {
      const own = wayRound(layout, candidate);
      return own && [...own].every(([key, going]) => (way.get(key) ?? going) === going);
    });
    return start?.direction;
  });
  return {
    ...layout,
    safeRunning: true,
    trains: layout.trains.map((train, i) => {
      const direction = directions[i];
      return direction ? { ...train, direction } : train;
    }),
  };
}

function turned(train: TrainState): TrainState {
  return { ...train, direction: opposite(train.direction) };
}

/**
 * Follow a train round the track as the switches are set, and note which way it runs
 * along each piece. Null when it runs into a dead end before coming round.
 */
function wayRound(layout: Layout, train: TrainState): Map<string, 1 | -1> | null {
  const way = new Map<string, 1 | -1>([
    [`${train.pieceId}:${train.routeId}`, train.direction],
  ]);
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  if (!piece) return null;
  const route = findRoute(piece, train.routeId);
  let at = { pieceId: piece.id, leave: train.direction > 0 ? route.to : route.from };
  const left = new Set<string>();
  while (!left.has(`${at.pieceId}:${at.leave}`)) {
    left.add(`${at.pieceId}:${at.leave}`);
    const hop = nextHop(layout, at.pieceId, at.leave);
    if (!hop) return null;
    const next = layout.pieces.find((item) => item.id === hop.pieceId)!;
    const from = findRoute(next, hop.routeId).from;
    const key = `${hop.pieceId}:${hop.routeId}`;
    if (!way.has(key)) way.set(key, hop.fromConnectorId === from ? 1 : -1);
    at = { pieceId: hop.pieceId, leave: hop.toConnectorId };
  }
  return way;
}
