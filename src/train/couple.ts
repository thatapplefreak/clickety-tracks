// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { newId } from '../layout/ids';
import type { Layout, TrackSpot, TrainDef, TrainState } from '../layout/types';
import {
  consistLength,
  COUPLER_GAP_MM,
  hasEngine,
  opposite,
  PathHistory,
  poseAt,
  poseOnTrain,
  spotBehind,
} from './follower';

/** A train at or below this speed couples to a standing one instead of crashing. */
export const COUPLE_SPEED_MM_S = 60;
const SAME_HEIGHT_MM = 8;
const TOUCH_MM = COUPLER_GAP_MM + 2;
const TOUCH_OVERLAP_MM = 20;
/** A slow train this close behind a standing one is about to couple. */
const APPROACH_MM = 90;

export interface Contact {
  moverId: string;
  standingId: string;
  /** Which end of the standing train is met. Only loose cars can be met at the front. */
  end: 'back' | 'front';
  result: 'approach' | 'couple' | 'crash';
}

export function isStanding(train: TrainState): boolean {
  return train.motion === 'stopped' || train.speedMmS === 0;
}

function onTrack(train: TrainState): boolean {
  return (train.motion ?? 'running') === 'running' || train.motion === 'stopped';
}

function tailSpot(layout: Layout, train: TrainState, history?: PathHistory): TrackSpot {
  const length = consistLength(train.cars);
  return history?.spotBehind(layout, length) ?? spotBehind(layout, train, length);
}

/** Moving trains whose nose has reached, or is about to reach, a standing train. */
export function findContacts(
  layout: Layout,
  trains: TrainState[],
  histories: PathHistory[],
): Contact[] {
  const contacts: Contact[] = [];
  trains.forEach((standing, index) => {
    if (!onTrack(standing) || !isStanding(standing)) return;
    if (!layout.pieces.some((piece) => piece.id === standing.pieceId)) return;
    const tail = tailSpot(layout, standing, histories[index]);
    const ends: { end: Contact['end']; spot: TrackSpot }[] = [
      { end: 'back', spot: tail },
    ];
    if (!hasEngine(standing)) {
      const { pieceId, routeId, distanceMm } = standing;
      const direction = opposite(standing.direction);
      ends.push({ end: 'front', spot: { pieceId, routeId, distanceMm, direction } });
    }
    for (const mover of trains) {
      if (mover.id === standing.id || !onTrack(mover) || isStanding(mover)) continue;
      const gentle = (mover.speedMmS ?? Infinity) <= COUPLE_SPEED_MM_S;
      for (const { end, spot } of ends) {
        const gap = gapTo(layout, mover, spot);
        if (gap === null || gap > APPROACH_MM) continue;
        const touching = gap <= TOUCH_MM;
        if (!touching && !gentle) continue;
        contacts.push({
          moverId: mover.id,
          standingId: standing.id,
          end,
          result: !touching ? 'approach' : gentle ? 'couple' : 'crash',
        });
        break;
      }
    }
  });
  return contacts;
}

/** Distance from a train's nose to a spot in line with it, or null. */
function gapTo(layout: Layout, mover: TrainState, spot: TrackSpot): number | null {
  const nose = poseOnTrain(layout, mover);
  const target = poseAt(layout, spot);
  if (!nose || !target || Math.abs(nose.z - target.z) > SAME_HEIGHT_MM) return null;
  if (Math.cos(nose.heading - target.heading) < 0.55) return null;
  const dx = target.x - nose.x;
  const dy = target.y - nose.y;
  const along = dx * Math.cos(nose.heading) + dy * Math.sin(nose.heading);
  const aside = Math.abs(dy * Math.cos(nose.heading) - dx * Math.sin(nose.heading));
  // Further off, a curve may still lie between them.
  const reach = 12 + Math.max(0, along) ** 2 / 200;
  return aside < reach && along > -TOUCH_OVERLAP_MM ? along : null;
}

/** Pairs that are close together but cannot run into each other. */
export function cannotCrash(
  layout: Layout,
  left: TrainState,
  right: TrainState,
): boolean {
  const loose = (train: TrainState) => train.parked || !hasEngine(train);
  if (loose(left) && loose(right)) return true;
  if (isStanding(left) && isStanding(right)) return true;
  if (!isStanding(left) && !isStanding(right)) return false;
  const [mover, standing] = isStanding(left) ? [right, left] : [left, right];
  const nose = poseOnTrain(layout, mover);
  const other = poseOnTrain(layout, standing);
  if (!nose || !other) return false;
  const ahead =
    (other.x - nose.x) * Math.cos(nose.heading) +
    (other.y - nose.y) * Math.sin(nose.heading);
  return ahead < 0;
}

/**
 * Join two trains that have touched. The standing train is in front, so its nose leads.
 * A train with an engine keeps its name and settings; the standing one wins if both do.
 * `histories` lines up with `trains` and is changed in place.
 */
export function coupleTrains(
  layout: Layout,
  trains: TrainState[],
  histories: PathHistory[],
  contact: Contact,
): { layout: Layout; trains: TrainState[]; trainId: string; joinedId: string } {
  const moverIndex = trains.findIndex((train) => train.id === contact.moverId);
  const standingIndex = trains.findIndex((train) => train.id === contact.standingId);
  const mover = trains[moverIndex]!;
  let front = trains[standingIndex]!;
  let frontPath = pathOf(layout, front, histories[standingIndex]);
  if (contact.end === 'front') {
    const length = consistLength(front.cars);
    const path = frontPath.turned(layout, length);
    const tail = tailSpot(layout, front, frontPath);
    front = {
      ...front,
      ...tail,
      direction: opposite(tail.direction),
      cars: [...front.cars].reverse(),
    };
    frontPath = path;
  }
  const cars = [...front.cars, ...mover.cars];
  const path = frontPath.joined(
    layout,
    consistLength(front.cars),
    pathOf(layout, mover, histories[moverIndex]),
  );
  const keepFront = hasEngine(front) || !hasEngine(mover);
  let joined: TrainState;
  if (keepFront) {
    joined = { ...front, cars, parked: Boolean(front.parked && mover.parked) };
  } else {
    const { pieceId, routeId, distanceMm, direction } = front;
    joined = { ...mover, pieceId, routeId, distanceMm, direction, cars };
    delete joined.station;
    delete joined.plannedBranches;
  }
  const gone = keepFront ? mover.id : front.id;
  const keptIndex = keepFront ? standingIndex : moverIndex;
  const goneIndex = keepFront ? moverIndex : standingIndex;
  histories[keptIndex] = path;
  histories.splice(goneIndex, 1);
  return {
    layout: {
      ...layout,
      trains: layout.trains
        .filter((def) => def.id !== gone)
        .map((def) => (def.id === joined.id ? joinedDef(def, joined) : def)),
    },
    trains: trains
      .map((train) => (train.id === joined.id ? joined : train))
      .filter((train) => train.id !== gone),
    trainId: joined.id,
    joinedId: gone,
  };
}

function joinedDef(def: TrainDef, joined: TrainState): TrainDef {
  const next = { ...def, cars: joined.cars };
  if (!joined.parked) delete next.parked;
  return next;
}

/** A recorded path that is sure to reach the back of the train. */
function pathOf(layout: Layout, train: TrainState, history?: PathHistory): PathHistory {
  const length = consistLength(train.cars);
  if (history?.spotBehind(layout, length)) return history;
  const seeded = new PathHistory();
  seeded.seed(layout, train);
  return seeded;
}

/** Split the last vehicle off a saved train. */
export function uncoupleDef(
  layout: Layout,
  trainId: string,
): { layout: Layout; split: TrainDef } {
  const def = layout.trains.find((train) => train.id === trainId);
  if (!def) throw new Error(`Train not found: ${trainId}`);
  const last = def.cars[def.cars.length - 1];
  if (!last || def.cars.length < 2) {
    throw new Error(`${def.name} has nothing to uncouple`);
  }
  const split: TrainDef = {
    id: newId('train'),
    name: `${def.name} ${last.kind}`,
    cars: [last],
    ...(last.kind === 'engine' ? { parked: true } : {}),
  };
  // Added last, as trains are coloured by their place in the list.
  const trains = layout.trains.map((train) =>
    train.id === trainId ? { ...train, cars: train.cars.slice(0, -1) } : train,
  );
  trains.push(split);
  return { layout: { ...layout, revision: layout.revision + 1, trains }, split };
}

/**
 * Split the last vehicle off a running train where it stands. It rolls to a stop, and
 * stays there until a train couples to it.
 */
export function uncoupleTrain(
  layout: Layout,
  trains: TrainState[],
  histories: PathHistory[],
  trainId: string,
): { layout: Layout; trains: TrainState[]; histories: PathHistory[] } {
  const index = trains.findIndex((train) => train.id === trainId);
  const train = trains[index];
  if (!train) throw new Error('That train is not on the track');
  if (!onTrack(train)) throw new Error('Re-rail the train before uncoupling a car');
  const next = uncoupleDef(layout, trainId);
  const cars = train.cars.slice(0, -1);
  const path = pathOf(layout, train, histories[index]);
  const back = consistLength(cars) + COUPLER_GAP_MM;
  const spot = path.spotBehind(layout, back) ?? spotBehind(layout, train, back);
  const split: TrainState = {
    id: next.split.id,
    ...spot,
    cars: next.split.cars,
    motion: 'running',
    wreckT: 0,
    speedMmS: train.motion === 'stopped' ? 0 : (train.speedMmS ?? 0),
    targetSpeedMmS: train.targetSpeedMmS ?? 90,
    parked: true,
  };
  return {
    layout: next.layout,
    trains: [
      ...trains.map((item) => (item.id === trainId ? { ...item, cars } : item)),
      split,
    ],
    histories: [
      ...histories.map((item, at) => (at === index ? path : item)),
      path.behind(layout, back),
    ],
  };
}
