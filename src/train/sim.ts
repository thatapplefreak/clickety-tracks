// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { nextAlternateState, trailingSwitchState } from '../layout/graph';
import { isRaised } from '../layout/lifting';
import type { Layout, PlacedPiece, SwitchState, TrainState } from '../layout/types';
import {
  onStation,
  stationStop,
  walkAhead,
  type Ahead,
  type BranchChooser,
} from './ahead';
import { cannotCrash, coupleTrains, findContacts } from './couple';
import { impactFromTrain, type SimEvent } from './events';
import {
  advanceTrain,
  consistPoses,
  hasEngine,
  poseOnTrain,
  type PathHistory,
} from './follower';
import { gapAhead, overGap, type OpenTest } from './gap';
import { approachSpeed, BRAKE_MM_S2 } from './roster';
import { signalStopAhead } from './signal-stop';
import { pickBranch, routingOf, usableBranches } from './routing';
import { clearAhead, occupancyOf, WAIT_GAP_MM, type Clearance } from './safe';
import { gradeFactor } from './traffic';
import {
  inTray,
  trayEdgeAhead,
  trayStops,
  TRAY_STOP_NEAR_MM,
  type TrayTest,
} from './tray';
import {
  atOpenEnd,
  beginCrash,
  beginDerail,
  bodiesTouch,
  detectCrash,
  dropThroughGaps,
  isBufferStop,
  stopsAtEnd,
  stepWreck,
} from './wreck';

/** How long a train stands at a station. */
export const STATION_DWELL_S = 3;
/** Firm enough to stop inside a buffer piece. */
const BUFFER_BRAKE_MM_S2 = 180;
/** Keeps a braking train moving until it reaches its mark. */
const CREEP_MM_S = 8;
/** Share of the full braking rate that stopping distances are worked out from. */
const PLANNED_BRAKING = 0.85;
/** Track looked at beyond the braking distance, enough to see past a switch. */
const LOOK_PAST_MM = 600;

export interface SimOptions {
  /** Source of random branches, 0 up to 1. */
  random?: () => number;
  /** Which lifting bridges are open. Left out, it is those the layout has raised. */
  isOpen?: OpenTest;
  /** Which sawmills have their tray tipped. Trains wait for it to come down. */
  isTipping?: TrayTest;
}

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

/**
 * Move every train on by one frame. `histories` lines up with `trains`; when two trains
 * couple, the entry of the one that is gone is removed from the array in place.
 */
export function stepSimulation(
  layout: Layout,
  trains: TrainState[],
  histories: PathHistory[],
  deltaMm: number,
  dt: number,
  options: SimOptions = {},
): StepResult {
  const random = options.random ?? Math.random;
  const isOpen = options.isOpen ?? isRaised;
  const anyOpen = layout.pieces.some(isOpen);
  const tipping = layout.pieces.filter(options.isTipping ?? (() => false));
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

  const contacts = findContacts(nextLayout, next, histories);
  for (const contact of contacts.filter((item) => item.result === 'couple')) {
    const ids = new Set(next.map((train) => train.id));
    if (!ids.has(contact.moverId) || !ids.has(contact.standingId)) continue;
    const coupled = coupleTrains(nextLayout, next, histories, contact);
    nextLayout = coupled.layout;
    next = coupled.trains;
    events.push({
      type: 'couple',
      trainId: coupled.trainId,
      joinedId: coupled.joinedId,
    });
  }

  const crash = findCrash(nextLayout, next, histories, contacts);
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

  const ready = next;
  const moved: TrainState[] = [];
  const moveTrain = (train: TrainState, index: number): TrainState => {
    const motion = train.motion ?? 'running';
    if (anyOpen && (motion === 'running' || motion === 'stopped')) {
      const poses = consistPoses(nextLayout, train, histories[index]);
      if (overGap(nextLayout, train.cars, poses, isOpen).includes(true)) {
        events.push({
          ...derailEvent(train, poseOnTrain(nextLayout, train)),
          atBridge: true,
        });
        return beginDerail(nextLayout, train, histories[index]);
      }
    }
    if (motion !== 'running') return train;
    if (!nextLayout.pieces.some((piece) => piece.id === train.pieceId)) {
      const wrecked = beginDerail(nextLayout, train, histories[index]);
      events.push(derailEvent(train, poseOnTrain(nextLayout, train)));
      return wrecked;
    }
    const current =
      train.speedMmS ?? (hasEngine(train) ? deltaMm / Math.max(dt, 1e-3) : 0);
    const others = nextLayout.safeRunning
      ? ready.flatMap((other, at) =>
          at === index
            ? []
            : [occupancyOf(nextLayout, moved[at] ?? other, histories[at])],
        )
      : null;
    // A train with a vehicle in a tipped tray stands still, and can be told to go on.
    const caught =
      tipping.length > 0 &&
      consistPoses(nextLayout, train, histories[index]).some((pose, at) =>
        tipping.some((piece) => inTray(piece, pose, train.cars[at]?.lengthMm ?? 0)),
      );
    const drive = driveTrain(nextLayout, train, current, dt, others, random, {
      isOpen,
      tipping,
    });
    if (caught) Object.assign(drive, { speed: 0, limitMm: 0 });
    if (drive.dumpAt) {
      events.push({ type: 'dump', trainId: train.id, pieceId: drive.dumpAt });
    }
    const reach = Math.min(
      drive.speed * dt * gradeFactor(nextLayout, train),
      drive.limitMm,
    );
    const edgeMm = anyOpen ? bridgeEdge(nextLayout, train, drive, reach, isOpen) : null;
    const runsOff = edgeMm !== null && reach > 0 && reach >= edgeMm;
    const step = runsOff ? edgeMm : reach;
    const beforePiece = train.pieceId;
    const thrown = throwSwitches(nextLayout, drive.train, drive.ahead, step);
    nextLayout = thrown.layout;
    const advanced = {
      ...advanceTrain(nextLayout, thrown.train, step),
      speedMmS: drive.speed,
    };
    nextLayout = applySwitchMotion(nextLayout, beforePiece, advanced);
    if (!poseOnTrain(nextLayout, advanced)) {
      events.push(derailEvent(advanced, poseOnTrain(nextLayout, train)));
      return beginDerail(nextLayout, advanced, histories[index]);
    }
    if (runsOff || atOpenEnd(nextLayout, advanced)) {
      if (!runsOff && isBufferStop(nextLayout, advanced)) {
        return { ...advanced, motion: 'stopped', speedMmS: 0 };
      }
      const pose = poseOnTrain(nextLayout, advanced);
      if (pose) histories[index]?.push(pose, undefined, advanced);
      events.push({
        ...derailEvent(advanced, pose),
        ...(runsOff ? { atBridge: true } : {}),
      });
      return beginDerail(nextLayout, advanced, histories[index]);
    }
    const pose = poseOnTrain(nextLayout, advanced);
    if (pose) histories[index]?.push(pose, undefined, advanced);
    return { ...advanced, motion: 'running' };
  };
  ready.forEach((train, index) => moved.push(moveTrain(train, index)));
  const settled = anyOpen
    ? moved.map((train) => dropThroughGaps(nextLayout, train, isOpen))
    : moved;

  return { layout: nextLayout, trains: settled, events };
}

/** Distance to the edge of an open bridge that is within reach in this frame, or null. */
function bridgeEdge(
  layout: Layout,
  train: TrainState,
  drive: Drive,
  reachMm: number,
  isOpen: OpenTest,
): number | null {
  // A train that is only rolling to a stop does not look ahead, and follows the switches.
  const steps =
    drive.ahead.steps.length > 0
      ? drive.ahead.steps
      : walkAhead(layout, train, reachMm, () => undefined).steps;
  return gapAhead(steps, isOpen)?.edgeMm ?? null;
}

function findCrash(
  layout: Layout,
  trains: TrainState[],
  histories: PathHistory[],
  contacts: ReturnType<typeof findContacts>,
): [TrainState, TrainState] | null {
  const byId = new Map(trains.map((train) => [train.id, train]));
  for (const contact of contacts) {
    const mover = byId.get(contact.moverId);
    const standing = byId.get(contact.standingId);
    if (contact.result === 'crash' && mover && standing) return [mover, standing];
  }
  const approaching = new Set(
    contacts.map((item) => [item.moverId, item.standingId].sort().join()),
  );
  const historyOf = (train: TrainState) => histories[trains.indexOf(train)];
  const skip = (left: TrainState, right: TrainState): boolean => {
    if (approaching.has([left.id, right.id].sort().join())) return true;
    if (cannotCrash(layout, left, right)) return true;
    // Trains waiting beside a switch are close to the ones passing, but not touching.
    return Boolean(
      layout.safeRunning &&
      !bodiesTouch(layout, left, right, historyOf(left), historyOf(right)),
    );
  };
  return detectCrash(layout, trains, skip, historyOf);
}

interface Drive {
  train: TrainState;
  speed: number;
  /** The train must not go further than this in this frame. */
  limitMm: number;
  ahead: Ahead;
  /** The sawmill where the train has just stopped with a car in the dumper. */
  dumpAt?: string;
}

/** Choose a train's speed from the track ahead: stations, other trains, and buffers. */
function driveTrain(
  layout: Layout,
  start: TrainState,
  current: number,
  dt: number,
  others: ReturnType<typeof occupancyOf>[] | null,
  random: () => number,
  { isOpen, tipping }: { isOpen: OpenTest; tipping: PlacedPiece[] },
): Drive {
  const train = { ...start };
  delete train.claims;
  delete train.waiting;
  delete train.waitingForBridge;
  const tips = hasEngine(train) && train.cars.some((car) => car.kind === 'car');
  const atTray = () =>
    tips &&
    trayStops(layout, train, []).some(
      ({ stopMm }) => Math.abs(stopMm) < TRAY_STOP_NEAR_MM,
    );
  if (train.station && !onStation(layout, train) && !atTray()) delete train.station;

  const dwell = train.station?.dwellS ?? 0;
  const idle = train.parked || !hasEngine(train);
  if (dwell > 0 || idle) {
    if (dwell > 0) train.station = { dwellS: Math.max(0, dwell - dt) };
    const speed = approachSpeed(current, 0, dt);
    const near = tipping.length > 0 && speed > 0;
    const steps = near ? walkAhead(layout, train, 100, () => undefined).steps : [];
    return {
      train,
      speed,
      limitMm: trayEdgeAhead(steps, tipping),
      ahead: { steps: [], endMm: null },
    };
  }

  const needMm = current ** 2 / (2 * BRAKE_MM_S2 * PLANNED_BRAKING) + WAIT_GAP_MM + 30;
  const planned: Record<string, SwitchState> = {};
  const choose: BranchChooser = (piece, entry) => {
    const branch =
      planned[piece.id] ??
      (routingOf(layout, train.id) === 'set'
        ? undefined
        : train.plannedBranches?.[piece.id]) ??
      pickBranch(layout, train, piece, entry, random);
    if (branch) planned[piece.id] = branch;
    return branch;
  };
  const look = () => walkAhead(layout, train, needMm + LOOK_PAST_MM, choose);
  let ahead = look();
  const served = train.station !== undefined;
  const tray = tips
    ? trayStops(layout, train, ahead.steps).find(
        ({ stopMm }) =>
          stopMm >= (served ? TRAY_STOP_NEAR_MM : -0.5) &&
          // The car cannot get there when the track ends first.
          (ahead.endMm === null || stopMm < ahead.endMm - 1),
      )
    : undefined;
  const platformMm = stationStop(ahead.steps, served, tips && tray !== undefined);
  const stationMm =
    tray && tray.stopMm < (platformMm ?? Infinity)
      ? Math.max(0, tray.stopMm)
      : platformMm;

  const check = (way: Ahead): Clearance =>
    clearAhead(
      layout,
      train,
      // Track past a raised bridge is no use yet, so leave it for other trains.
      way.steps.slice(0, (gapAhead(way.steps, isOpen)?.step ?? Infinity) + 1),
      Math.min(needMm, stationMm ?? Infinity),
      others!,
    );
  let clear: Clearance = { limitMm: Infinity, claims: [], blockedStep: null };
  if (others) {
    clear = check(ahead);
    const detour = clear.blockedStep === null ? null : findDetour(clear.blockedStep);
    if (detour) ({ ahead, clear } = detour);
    train.claims = clear.claims;
  }

  /** Try the other branches of the last switch before the held track. */
  function findDetour(blockedStep: number): { ahead: Ahead; clear: Clearance } | null {
    const step = ahead.steps
      .slice(1, blockedStep + 1)
      .reverse()
      .find((item) => item.branch);
    if (!step) return null;
    const first = planned[step.piece.id]!;
    for (const branch of usableBranches(layout, step.piece, step.entryConnectorId)) {
      if (branch === first) continue;
      planned[step.piece.id] = branch;
      const way = look();
      const next = check(way);
      if (next.blockedStep === null) return { ahead: way, clear: next };
    }
    planned[step.piece.id] = first;
    return null;
  }
  train.plannedBranches = planned;

  // Safe running also waits at a raised bridge. Without it, the train runs off the edge.
  const gap = others ? gapAhead(ahead.steps, isOpen) : null;
  const bridgeMm = gap?.stopMm ?? Infinity;
  const waitMm = Math.min(clear.limitMm, bridgeMm);
  // A Stop & Go station at stop holds a train short of it, with or without safe running.
  const signalMm = signalStopAhead(ahead.steps);
  const heldMm = Math.min(waitMm, signalMm, trayEdgeAhead(ahead.steps, tipping));
  const stop = Math.min(stationMm ?? Infinity, heldMm);
  const atBuffer = ahead.endMm !== null && endsAtBuffer(ahead);
  const bufferMm = atBuffer ? ahead.endMm! : Infinity;
  const target = Math.min(
    train.targetSpeedMmS ?? current,
    brakingSpeed(stop, BRAKE_MM_S2, dt),
    brakingSpeed(bufferMm, BUFFER_BRAKE_MM_S2, dt),
  );
  const speed =
    bufferMm < stop && target < current
      ? Math.max(target, current - BUFFER_BRAKE_MM_S2 * dt)
      : approachSpeed(current, target, dt);
  if (stationMm !== null && stationMm <= 0.5 && heldMm >= stationMm) {
    train.station = { dwellS: STATION_DWELL_S };
    const dumps = tray && tray.stopMm <= stationMm + 0.5;
    return {
      train,
      speed: 0,
      limitMm: 0,
      ahead,
      ...(dumps ? { dumpAt: tray.pieceId } : {}),
    };
  }
  if (heldMm <= 0.5) {
    if (waitMm <= 0.5 || signalMm <= 0.5) train.waiting = true;
    if (bridgeMm <= 0.5) train.waitingForBridge = true;
    return { train, speed: 0, limitMm: 0, ahead };
  }
  return { train, speed, limitMm: stop, ahead };
}

/**
 * The fastest a train can go in this frame and still stop in this distance. It plans on
 * a little less than full braking, so that the brakes can keep up.
 */
function brakingSpeed(distanceMm: number, brake: number, dt: number): number {
  if (distanceMm === Infinity) return Infinity;
  const gentle = brake * PLANNED_BRAKING;
  const lag = gentle * dt;
  const speed = Math.sqrt(lag ** 2 + 2 * gentle * Math.max(0, distanceMm)) - lag;
  return Math.max(CREEP_MM_S, speed);
}

function endsAtBuffer(ahead: Ahead): boolean {
  const last = ahead.steps[ahead.steps.length - 1];
  return Boolean(last && stopsAtEnd(last.piece, last.exitConnectorId));
}

/** Set the switches a train has chosen a branch for, as it reaches them. */
function throwSwitches(
  layout: Layout,
  train: TrainState,
  ahead: Ahead,
  stepMm: number,
): { layout: Layout; train: TrainState } {
  let nextLayout = layout;
  let next = train;
  for (const { piece, branch, entryMm } of ahead.steps) {
    if (!branch || entryMm >= stepMm) continue;
    if (piece.switchState !== branch)
      nextLayout = setSwitch(nextLayout, piece.id, branch);
    const planned = { ...next.plannedBranches };
    delete planned[piece.id];
    next = {
      ...next,
      plannedBranches: planned,
      lastBranches: { ...next.lastBranches, [piece.id]: branch },
    };
  }
  return { layout: nextLayout, train: next };
}

function derailEvent(
  train: TrainState,
  pose: ReturnType<typeof poseOnTrain>,
): Extract<SimEvent, { type: 'derail' }> {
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
