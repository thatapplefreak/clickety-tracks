import type { Layout, TrainState } from '../layout/types';
import { advanceTrain, poseOnTrain, type PathHistory } from './follower';
import { gradeFactor } from './traffic';
import {
  atOpenEnd,
  beginCrash,
  beginDerail,
  detectCrash,
  isBufferStop,
  rerailAll,
  stepWreck,
} from './wreck';

export function stepTrains(
  layout: Layout,
  trains: TrainState[],
  histories: PathHistory[],
  deltaMm: number,
  dt: number,
): TrainState[] {
  let next = trains.map((train) =>
    train.motion === 'derailing' || train.motion === 'crashing'
      ? stepWreck(train, dt)
      : train,
  );

  const crash = detectCrash(layout, next);
  if (crash) {
    next = next.map((train, index) => {
      if (train.id === crash[0].id) {
        return beginCrash(layout, train, crash[1], histories[index]);
      }
      if (train.id === crash[1].id) {
        return beginCrash(layout, train, crash[0], histories[index]);
      }
      return train;
    });
  }

  return next.map((train, index) => {
    const motion = train.motion ?? 'running';
    if (motion !== 'running') return train;
    if (!layout.pieces.some((piece) => piece.id === train.pieceId)) {
      return beginDerail(layout, train, histories[index]);
    }
    const step = deltaMm * gradeFactor(layout, train);
    const advanced = advanceTrain(layout, train, step);
    if (!poseOnTrain(layout, advanced)) {
      return beginDerail(layout, advanced, histories[index]);
    }
    if (atOpenEnd(layout, advanced)) {
      if (isBufferStop(layout, advanced)) {
        return { ...advanced, motion: 'stopped' };
      }
      const pose = poseOnTrain(layout, advanced);
      if (pose) histories[index]?.push(pose);
      return beginDerail(layout, advanced, histories[index]);
    }
    const pose = poseOnTrain(layout, advanced);
    if (pose) histories[index]?.push(pose);
    return { ...advanced, motion: 'running' };
  });
}

export function resetTrains(layout: Layout, trains: TrainState[]): TrainState[] {
  return rerailAll(layout, trains);
}
