import { newId } from '../layout/ids';
import type { Layout, TrainDef, TrainState } from '../layout/types';
import { createTrainOnLayout } from './follower';

const DEFAULT_CARS = [
  { kind: 'engine' as const, lengthMm: 78 },
  { kind: 'car' as const, lengthMm: 62 },
];

export function addTrain(
  layout: Layout,
  trains: TrainState[],
  options: { speedMmS?: number; direction?: 1 | -1; name?: string } = {},
): { layout: Layout; trains: TrainState[] } {
  const def: TrainDef = {
    id: newId('train'),
    name: options.name ?? `Train ${layout.trains.length + 1}`,
    cars: DEFAULT_CARS,
    speedMmS: options.speedMmS ?? 90,
    direction: options.direction ?? 1,
  };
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
    train.id === trainId ? { ...train, targetSpeedMmS: target } : train,
  );
}

export function setTrainDirection(
  trains: TrainState[],
  trainId: string,
  direction: 1 | -1,
): TrainState[] {
  return trains.map((train) => (train.id === trainId ? { ...train, direction } : train));
}

export function approachSpeed(current: number, target: number, dt: number): number {
  const accel = 70;
  if (current < target) return Math.min(target, current + accel * dt);
  if (current > target) return Math.max(target, current - accel * 1.4 * dt);
  return current;
}
