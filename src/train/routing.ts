// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { facingBranches, leadsOn } from '../layout/graph';
import { findConnection } from '../layout/connections';
import type {
  Layout,
  PlacedPiece,
  SwitchState,
  TrainRouting,
  TrainState,
} from '../layout/types';

export function routingOf(layout: Layout, trainId: string): TrainRouting {
  return layout.trains.find((train) => train.id === trainId)?.routing ?? 'set';
}

/**
 * Branches worth choosing at a facing switch. Branches that only reach a buffer or an
 * open end are left out, so a train running by itself is not stranded in a siding.
 */
export function usableBranches(
  layout: Layout,
  piece: PlacedPiece,
  entryConnectorId: string,
): SwitchState[] {
  const all = facingBranches(piece, entryConnectorId);
  const through = all.filter((item) => leadsOn(layout, piece.id, item.exitConnectorId));
  if (through.length > 0) return through.map((item) => item.state);
  return all
    .filter((item) => findConnection(layout.connections, piece.id, item.exitConnectorId))
    .map((item) => item.state);
}

/** Pick a branch, or undefined to follow the switch as it is set. */
export function pickBranch(
  layout: Layout,
  train: TrainState,
  piece: PlacedPiece,
  entryConnectorId: string,
  random: () => number,
): SwitchState | undefined {
  const routing = routingOf(layout, train.id);
  if (routing === 'set') return undefined;
  const branches = usableBranches(layout, piece, entryConnectorId);
  if (branches.length === 0) return undefined;
  if (routing === 'random') {
    return branches[
      Math.min(branches.length - 1, Math.floor(random() * branches.length))
    ];
  }
  const last = train.lastBranches?.[piece.id];
  const set = piece.switchState ?? piece.geometry.defaultSwitch;
  // The first time round the train goes the way the switch is set.
  if (!last) return branches.find((state) => state === set) ?? branches[0];
  return branches[(branches.indexOf(last) + 1) % branches.length];
}
