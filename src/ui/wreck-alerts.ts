// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { SimEvent } from '../train/events';
import { isSignalStop } from '../layout/signal';
import type { Layout, TrainState } from '../layout/types';

export const ALL_WAITING =
  'Every train is waiting for track that another one holds. Remove or reverse a train to free them.';

export const ALL_WAITING_AT_BRIDGE =
  'Every train is waiting, and a raised bridge is in the way. Lower the bridge to let them go.';

export const ALL_WAITING_AT_SIGNAL =
  'Every train is waiting, and a signal is set to stop. Set it to go to let them go.';

export function allWaitingText(trains: TrainState[], layout?: Layout): string {
  if (trains.some((train) => train.waitingForBridge)) return ALL_WAITING_AT_BRIDGE;
  return layout?.pieces.some(isSignalStop) ? ALL_WAITING_AT_SIGNAL : ALL_WAITING;
}

export function wreckAlert(events: SimEvent[]): string | null {
  const crash = events.find((event) => event.type === 'crash');
  if (crash && crash.type === 'crash') {
    return 'Two trains crashed. Click a toppled train, or use Re-rail all.';
  }
  const derail = events.find((event) => event.type === 'derail');
  if (derail?.type === 'derail' && derail.atBridge) {
    return 'A train came off at the raised bridge. Lower the bridge, then click the train to put it back.';
  }
  if (derail) {
    return 'A train derailed. Click it to put it back on the track.';
  }
  return null;
}

export function toppledCount(trains: TrainState[]): number {
  return trains.filter(
    (train) =>
      train.motion === 'toppled' ||
      train.motion === 'derailing' ||
      train.motion === 'crashing',
  ).length;
}
