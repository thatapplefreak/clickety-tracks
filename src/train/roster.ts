// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { newId } from '../layout/ids';
import type { Layout, TrainDef, TrainRouting, TrainState } from '../layout/types';
import { createTrainOnLayout, hasEngine } from './follower';

const DEFAULT_CARS = [
  { kind: 'engine' as const, lengthMm: 78 },
  { kind: 'car' as const, lengthMm: 62 },
];

export function addTrain(
  layout: Layout,
  trains: TrainState[],
  options: { speedMmS?: number; direction?: 1 | -1; name?: string } = {},
): { layout: Layout; trains: TrainState[] } {
  return placeTrain(layout, trains, {
    id: newId('train'),
    name: options.name ?? `Train ${layout.trains.length + 1}`,
    cars: DEFAULT_CARS,
    speedMmS: options.speedMmS ?? 90,
    direction: options.direction ?? 1,
  });
}

/** Add a train to a layout and put it on the track, as Add train does. */
export function placeTrain(
  layout: Layout,
  trains: TrainState[],
  def: TrainDef,
): { layout: Layout; trains: TrainState[] } {
  const nextLayout = {
    ...layout,
    revision: layout.revision + 1,
    trains: [...layout.trains, def],
  };
  const spawned = createTrainOnLayout(
    nextLayout,
    def.cars,
    Math.min(nextLayout.pieces.length - 1, trains.length * 2),
    nextLayout.trains.length - 1,
  );
  return {
    layout: nextLayout,
    trains: spawned ? [...trains, spawned] : trains,
  };
}

export function removeTrain(
  layout: Layout,
  trains: TrainState[],
  trainId: string,
): { layout: Layout; trains: TrainState[] } {
  return {
    layout: {
      ...layout,
      revision: layout.revision + 1,
      trains: layout.trains.filter((train) => train.id !== trainId),
    },
    trains: trains.filter((train) => train.id !== trainId),
  };
}

export function setTrainSpeed(
  trains: TrainState[],
  trainId: string,
  speedMmS: number,
): TrainState[] {
  const target = Math.max(0, speedMmS);
  return trains.map((train) =>
    train.id === trainId ? { ...train, targetSpeedMmS: target, parked: false } : train,
  );
}

export const TRAIN_SPEEDS = { slow: 45, normal: 90, fast: 150 } as const;
export type TrainSpeedName = keyof typeof TRAIN_SPEEDS;

/** The named speed this matches, or null for a speed set by slider. */
export function speedName(speedMmS: number): TrainSpeedName | null {
  const names = Object.keys(TRAIN_SPEEDS) as TrainSpeedName[];
  return names.find((name) => TRAIN_SPEEDS[name] === speedMmS) ?? null;
}

/** Change a train's saved options. */
export function setTrainOptions(
  layout: Layout,
  trainId: string,
  options: { speed?: TrainSpeedName | undefined; routing?: TrainRouting | undefined },
): Layout {
  if (!layout.trains.some((train) => train.id === trainId)) {
    throw new Error('That train was not found.');
  }
  return {
    ...layout,
    revision: layout.revision + 1,
    trains: layout.trains.map((train) => {
      if (train.id !== trainId) return train;
      const next = options.speed
        ? withSpeed(train, TRAIN_SPEEDS[options.speed])
        : { ...train };
      if (options.routing) next.routing = options.routing;
      return next;
    }),
  };
}

/** Save a speed set by slider on these trains. */
export function saveTrainSpeeds(
  layout: Layout,
  trainIds: string[],
  speedMmS: number,
): Layout {
  return {
    ...layout,
    revision: layout.revision + 1,
    trains: layout.trains.map((train) =>
      trainIds.includes(train.id) ? withSpeed(train, speedMmS) : train,
    ),
  };
}

/** Giving a parked engine a speed sets it going. */
function withSpeed(def: TrainDef, speedMmS: number): TrainDef {
  const next = { ...def, speedMmS };
  delete next.parked;
  return next;
}

export function setSafeRunning(layout: Layout, safeRunning: boolean): Layout {
  return { ...layout, revision: layout.revision + 1, safeRunning };
}

/** What a train is doing, in words for the train list. */
export function trainStatus(train: TrainState | undefined): string {
  const motion = train?.motion ?? 'running';
  if (!train || motion !== 'running') return motion;
  if (train.parked || !hasEngine(train)) return 'parked';
  if ((train.station?.dwellS ?? 0) > 0) return 'at station';
  return train.waiting ? 'waiting' : 'running';
}

/** True when safe running is holding every train that could be running. */
export function everyTrainWaiting(trains: TrainState[]): boolean {
  const running = trains.filter(
    (train) =>
      (train.motion ?? 'running') === 'running' && !train.parked && hasEngine(train),
  );
  return running.length > 0 && running.every((train) => trainStatus(train) === 'waiting');
}

export function setTrainDirection(
  trains: TrainState[],
  trainId: string,
  direction: 1 | -1,
): TrainState[] {
  return trains.map((train) => {
    if (train.id !== trainId) return train;
    const next: TrainState = { ...train, direction, parked: false };
    // A train turned round at a buffer can drive away again.
    if (train.motion === 'stopped' && train.direction !== direction) {
      next.motion = 'running';
    }
    return next;
  });
}

const ACCEL_MM_S2 = 70;
export const BRAKE_MM_S2 = 98;

export function approachSpeed(current: number, target: number, dt: number): number {
  if (current < target) return Math.min(target, current + ACCEL_MM_S2 * dt);
  if (current > target) return Math.max(target, current - BRAKE_MM_S2 * dt);
  return current;
}
