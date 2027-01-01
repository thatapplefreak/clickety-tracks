// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { SimEvent } from '../train/events';
import type { TrainState } from '../layout/types';

export const ALL_WAITING =
  'Every train is waiting for track that another one holds. Remove or reverse a train to free them.';

export function wreckAlert(events: SimEvent[]): string | null {
  const crash = events.find((event) => event.type === 'crash');
  if (crash && crash.type === 'crash') {
    return 'Two trains crashed. Click a toppled train, or use Re-rail all.';
  }
  const derail = events.find((event) => event.type === 'derail');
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
