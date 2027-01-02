// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { findRoute, nextHop } from '../layout/graph';
import { newId } from '../layout/ids';
import type { Layout, TrainState } from '../layout/types';
import { buildOfficialLayout, officialCredit } from '../suggest/official';
import { createTrainsOnLayout, opposite } from '../train/follower';
import { OFFICIAL_LAYOUTS, type OfficialLayout } from '../suggest/official-layouts';
import type { OfficialCredit, UnlockAdd } from '../suggest/types';
import { DESTINATION_LAYOUTS, PLAY_TABLE } from './destinations';

interface ReadyBase {
  id: string;
  name: string;
  description: string;
  build: () => Layout;
}

/** A layout the maker pictured for a boxed set. */
export interface ReadyOfficialLayout extends ReadyBase {
  group: 'official-set';
  official: OfficialCredit;
  /** Catalog sets that hold every piece. */
  setIds: string[];
  requiredPieces: UnlockAdd[];
}

export interface ReadyDestinationLayout extends ReadyBase {
  group: 'destination';
  piecesToAdd: UnlockAdd[];
}

export type ReadyLayout = ReadyOfficialLayout | ReadyDestinationLayout;

/** The groups in the order they are shown. */
export const READY_GROUPS: { id: ReadyLayout['group']; title: string }[] = [
  { id: 'official-set', title: 'Official set layouts' },
  { id: 'destination', title: 'Destination layouts' },
];

/** Every ready-made layout. Each opens on the same play table. */
export const READY_LAYOUTS: ReadyLayout[] = [
  ...OFFICIAL_LAYOUTS.map(readyOfficial),
  ...DESTINATION_LAYOUTS.map((item) => ({ group: 'destination' as const, ...item })),
];

function readyOfficial(entry: OfficialLayout): ReadyOfficialLayout {
  const { id, name, description, setIds, required, alternateFirst } = entry;
  return {
    group: 'official-set',
    id,
    name,
    description,
    official: officialCredit(id)!,
    setIds,
    requiredPieces: required,
    build: () => {
      const pieces = Object.fromEntries(
        required.map((item) => [item.typeId, item.quantity]),
      );
      const built = buildOfficialLayout(id, pieces, PLAY_TABLE, { next: newId });
      if (!built) throw new Error(`Could not build ${name}`);
      // Trains take each way round in turn where the first switch splits the loop.
      const [first, ...rest] = built.layout.pieces;
      const track =
        alternateFirst && first
          ? [{ ...first, switchMode: 'alternate' as const }, ...rest]
          : built.layout.pieces;
      return followEachOther({ ...built.layout, name, pieces: track });
    },
  };
}

/**
 * Send the default trains the same way round, so they follow each other instead of
 * meeting head-on, and let a train wait for the one ahead. A train that would run into
 * a buffer stop first is turned round to run the loop instead.
 */
function followEachOther(layout: Layout): Layout {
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
