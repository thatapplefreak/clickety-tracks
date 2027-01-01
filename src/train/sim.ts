import { nextAlternateState, trailingSwitchState } from '../layout/graph';
import type { Layout, TrainState } from '../layout/types';
import { impactFromTrain, type SimEvent } from './events';
import { advanceTrain, poseOnTrain, type PathHistory } from './follower';
import { approachSpeed } from './roster';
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

export interface StepResult {
  layout: Layout;
  trains: TrainState[];
  events: SimEvent[];
}

export function stepTrains(
  layout: Layout,
  trains: TrainState[],
  histories: PathHistory[],
  deltaMm: number,
  dt: number,
): TrainState[] {
  return stepSimulation(layout, trains, histories, deltaMm, dt).trains;
}

export function stepSimulation(
  layout: Layout,
  trains: TrainState[],
  histories: PathHistory[],
  deltaMm: number,
  dt: number,
): StepResult {
  const events: SimEvent[] = [];
  let nextLayout = layout;
  let next = trains.map((train) => {
    if (train.motion === 'derailing' || train.motion === 'crashing') {
      const stepped = stepWreck(train, dt);
      if (stepped.motion === 'toppled') {
        events.push({ type: 'topple', trainId: train.id, poses: stepped.wreck ?? [] });
      }
      return stepped;
    }
    return train;
  });

  const crash = detectCrash(nextLayout, next);
  if (crash) {
    const leftPose = poseOnTrain(nextLayout, crash[0]);
    const rightPose = poseOnTrain(nextLayout, crash[1]);
    events.push({
      type: 'crash',
      trainIds: [crash[0].id, crash[1].id],
      speedMmS: Math.max(crash[0].speedMmS ?? 0, crash[1].speedMmS ?? 0),
      impact: impactFromTrain(crash[0], leftPose),
      trains: [
        {
          id: crash[0].id,
          speedMmS: crash[0].speedMmS ?? 0,
          pose: impactFromTrain(crash[0], leftPose),
        },
        {
          id: crash[1].id,
          speedMmS: crash[1].speedMmS ?? 0,
          pose: impactFromTrain(crash[1], rightPose),
        },
      ],
    });
    next = next.map((train, index) => {
      if (train.id === crash[0].id) {
        return beginCrash(nextLayout, train, crash[1], histories[index]);
      }
      if (train.id === crash[1].id) {
        return beginCrash(nextLayout, train, crash[0], histories[index]);
      }
      return train;
    });
  }

  next = next.map((train, index) => {
    const motion = train.motion ?? 'running';
    if (motion !== 'running') return train;
    if (!nextLayout.pieces.some((piece) => piece.id === train.pieceId)) {
      const wrecked = beginDerail(nextLayout, train, histories[index]);
      events.push(derailEvent(train, poseOnTrain(nextLayout, train)));
      return wrecked;
    }
    const current = train.speedMmS ?? deltaMm / Math.max(dt, 1e-3);
    const target = train.targetSpeedMmS ?? current;
    const speed = approachSpeed(current, target, dt);
    const step = speed * dt * gradeFactor(nextLayout, train);
    const beforePiece = train.pieceId;
    const advanced = { ...advanceTrain(nextLayout, train, step), speedMmS: speed };
    nextLayout = applySwitchMotion(nextLayout, beforePiece, advanced);
    if (!poseOnTrain(nextLayout, advanced)) {
      events.push(derailEvent(advanced, poseOnTrain(nextLayout, train)));
      return beginDerail(nextLayout, advanced, histories[index]);
    }
    if (atOpenEnd(nextLayout, advanced)) {
      if (isBufferStop(nextLayout, advanced)) {
        return { ...advanced, motion: 'stopped', speedMmS: 0 };
      }
      const pose = poseOnTrain(nextLayout, advanced);
      if (pose) histories[index]?.push(pose);
      events.push(derailEvent(advanced, pose));
      return beginDerail(nextLayout, advanced, histories[index]);
    }
    const pose = poseOnTrain(nextLayout, advanced);
    if (pose) histories[index]?.push(pose);
    return { ...advanced, motion: 'running' };
  });

  return { layout: nextLayout, trains: next, events };
}

export function resetTrains(layout: Layout, trains: TrainState[]): TrainState[] {
  return rerailAll(layout, trains);
}

function derailEvent(train: TrainState, pose: ReturnType<typeof poseOnTrain>): SimEvent {
  return {
    type: 'derail',
    trainId: train.id,
    speedMmS: train.speedMmS ?? 0,
    direction: train.direction,
    impact: impactFromTrain(train, pose),
  };
}

function applySwitchMotion(
  layout: Layout,
  previousPieceId: string,
  train: TrainState,
): Layout {
  if (train.pieceId === previousPieceId) return layout;
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  if (!piece?.geometry.switchable) {
    return maybeAlternate(layout, previousPieceId);
  }
  const enteredFrom =
    train.direction > 0
      ? piece.geometry.routes.find((route) => route.id === train.routeId)?.from
      : piece.geometry.routes.find((route) => route.id === train.routeId)?.to;
  const sprung = enteredFrom ? trailingSwitchState(piece, enteredFrom) : null;
  let next = layout;
  if (sprung && piece.switchState !== sprung) {
    next = setSwitch(next, piece.id, sprung);
  }
  return maybeAlternate(next, previousPieceId);
}

function maybeAlternate(layout: Layout, pieceId: string): Layout {
  const piece = layout.pieces.find((item) => item.id === pieceId);
  if (!piece?.geometry.switchable || piece.switchMode !== 'alternate') return layout;
  const nextState = nextAlternateState(piece);
  return nextState ? setSwitch(layout, piece.id, nextState) : layout;
}

function setSwitch(
  layout: Layout,
  pieceId: string,
  switchState: NonNullable<Layout['pieces'][0]['switchState']>,
): Layout {
  return {
    ...layout,
    pieces: layout.pieces.map((piece) =>
      piece.id === pieceId ? { ...piece, switchState } : piece,
    ),
  };
}
