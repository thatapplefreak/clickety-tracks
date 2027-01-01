// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { Layout, TrainState, WorkspaceDocument } from '../layout/types';
import type { SimEvent } from '../train/events';
import { PathHistory } from '../train/follower';
import { stepSimulation, type SimOptions } from '../train/sim';

export function playbackFrame(
  workspace: WorkspaceDocument,
  layout: Layout,
  trains: TrainState[],
  histories: PathHistory[],
  speedMmS: number,
  dt: number,
  options: SimOptions = {},
): {
  workspace: WorkspaceDocument;
  trains: TrainState[];
  events: SimEvent[];
} {
  const ready = trains.map((train) => ({
    ...train,
    targetSpeedMmS: train.targetSpeedMmS ?? speedMmS,
  }));
  const stepped = stepSimulation(layout, ready, histories, speedMmS * dt, dt, options);
  if (stepped.layout === layout) {
    return { workspace, trains: stepped.trains, events: stepped.events };
  }
  return {
    workspace: {
      ...workspace,
      layouts: workspace.layouts.map((item) =>
        item.id === workspace.activeLayoutId ? stepped.layout : item,
      ),
    },
    trains: stepped.trains,
    events: stepped.events,
  };
}
