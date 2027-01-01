// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { UndoStack } from '../commands/undo';
import { activeLayout } from '../layout/document';
import type { Layout, TrainState, WorkspaceDocument } from '../layout/types';
import type { WorkspaceStore } from '../persist/store';
import { createTrainsOnLayout, PathHistory } from '../train/follower';
import { beginDerail } from '../train/wreck';

export function seedHistories(layout: Layout, trains: TrainState[]): PathHistory[] {
  return trains.map((train) => {
    const history = new PathHistory();
    history.seed(layout, train);
    return history;
  });
}

export function spawnTrains(layout: Layout): {
  trains: TrainState[];
  histories: PathHistory[];
} {
  const trains = createTrainsOnLayout(layout);
  return { trains, histories: seedHistories(layout, trains) };
}

export function derailMissingPieces(
  layout: Layout,
  trains: TrainState[],
  histories: PathHistory[],
): TrainState[] {
  return trains.map((train, index) => {
    if (layout.pieces.some((piece) => piece.id === train.pieceId)) return train;
    if ((train.motion ?? 'running') !== 'running') return train;
    return beginDerail(layout, train, histories[index]);
  });
}

export async function saveIfEnabled(
  store: WorkspaceStore,
  workspace: WorkspaceDocument,
  enabled: boolean,
): Promise<void> {
  if (!enabled) return;
  await store.save(workspace);
}

export function undoWorkspace(
  undo: UndoStack,
  workspace: WorkspaceDocument,
): WorkspaceDocument | null {
  return undo.undo(workspace);
}

export function currentLayout(workspace: WorkspaceDocument): Layout {
  return activeLayout(workspace);
}
