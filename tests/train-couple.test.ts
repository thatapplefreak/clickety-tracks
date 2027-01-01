import { describe, expect, it } from 'vitest';
import { consistPoses } from '../src/train/follower';
import { uncoupleDef, uncoupleTrain } from '../src/train/couple';
import { setTrainSpeed, trainStatus } from '../src/train/roster';
import { CAR, ENGINE, line, passingLoop, Table, trainAt } from './train-layouts';
import type { TrainState } from '../src/layout/types';

const LONGS = Array<string>(6).fill('straight_long');
const loose = (options: Partial<TrainState> = {}) =>
  trainAt('loose', 'p2', 100, { cars: [CAR], speedMmS: 0, ...options });

/** Space between neighbouring vehicles of a train on straight track. */
function gaps(table: Table, id: string): number[] {
  const index = table.trains.findIndex((train) => train.id === id);
  const train = table.trains[index]!;
  const poses = consistPoses(table.layout, train, table.histories[index]);
  return poses.slice(1).map((pose, i) => {
    const apart = Math.hypot(pose.x - poses[i]!.x, pose.y - poses[i]!.y);
    return apart - (train.cars[i]!.lengthMm + train.cars[i + 1]!.lengthMm) / 2;
  });
}

function uncouple(table: Table, id: string): void {
  const next = uncoupleTrain(table.layout, table.trains, table.histories, id);
  table.layout = next.layout;
  table.trains = next.trains;
  table.histories.splice(0, Infinity, ...next.histories);
}

describe('coupling', () => {
  it('joins a slow train to a standing car and pushes it along', () => {
    const table = new Table(line(LONGS).layout(), [
      trainAt('a', 'p0', 200, { speedMmS: 45 }),
      loose(),
    ]);
    table.until(() => table.events.length > 0);
    expect(table.events).toEqual([{ type: 'couple', trainId: 'a', joinedId: 'loose' }]);
    expect(table.trains).toHaveLength(1);
    expect(table.histories).toHaveLength(1);
    expect(table.train('a').cars).toEqual([CAR, ENGINE, CAR]);
    expect(table.layout.trains.map((def) => [def.id, def.cars])).toEqual([
      ['a', [CAR, ENGINE, CAR]],
    ]);
    table.run(5);
    expect(table.train('a').pieceId).toBe('p3');
    for (const gap of gaps(table, 'a')) expect(Math.abs(gap - 6)).toBeLessThan(3);
  });

  it('joins loose cars met from their front end', () => {
    const table = new Table(line(LONGS).layout(), [
      trainAt('a', 'p0', 200, { speedMmS: 45 }),
      loose({ direction: -1, cars: [CAR, { kind: 'car', lengthMm: 50 }] }),
    ]);
    table.until(() => table.events.length > 0);
    expect(table.types()).toEqual(['couple']);
    const train = table.train('a');
    expect(train.direction).toBe(1);
    expect(train.cars.map((car) => car.lengthMm)).toEqual([50, 62, 78, 62]);
    table.run(3);
    for (const gap of gaps(table, 'a')) expect(Math.abs(gap - 6)).toBeLessThan(3);
  });

  it('joins a train standing at a station, which then leaves with both', () => {
    const track = line(['straight_long', 'straight_long', 'station_track', ...LONGS]);
    const table = new Table(track.layout(), [
      trainAt('slow', 'p0', 60, { speedMmS: 45 }),
      trainAt('lead', 'p1', 200, {
        station: { dwellS: 20 },
        speedMmS: 0,
        targetSpeedMmS: 90,
      }),
    ]);
    table.trains[1] = { ...table.train('lead'), pieceId: 'p2', distanceMm: 132 };
    table.histories[1]!.seed(table.layout, table.trains[1]);
    table.until(() => table.events.length > 0);
    expect(table.events).toEqual([{ type: 'couple', trainId: 'lead', joinedId: 'slow' }]);
    expect(table.train('lead').cars).toEqual([ENGINE, CAR, ENGINE, CAR]);
    table.until(() => table.train('lead').pieceId === 'p4');
  });

  it('crashes at normal speed', () => {
    const table = new Table(line(LONGS).layout(), [trainAt('a', 'p0', 200), loose()]);
    table.until(() => table.events.length > 0);
    expect(table.types()).toEqual(['crash']);
    expect(table.trains).toHaveLength(2);
  });

  it('crashes into an oncoming train even when slow', () => {
    const table = new Table(line(LONGS).layout(), [
      trainAt('a', 'p0', 200, { speedMmS: 45 }),
      trainAt('b', 'p3', 20, { speedMmS: 45, direction: -1 }),
    ]);
    table.until(() => table.events.length > 0);
    expect(table.types()).toEqual(['crash']);
  });
});

describe('uncoupling', () => {
  it('leaves the last car standing while the train drives on', () => {
    const table = new Table(passingLoop().layout(), [
      trainAt('a', 'r5', 100, { cars: [ENGINE, CAR, CAR] }),
    ]);
    table.run(1);
    uncouple(table, 'a');
    expect(table.trains.map((train) => train.cars)).toEqual([[ENGINE, CAR], [CAR]]);
    expect(table.layout.trains.map((def) => def.cars)).toEqual([[ENGINE, CAR], [CAR]]);
    const car = table.trains[1]!;
    table.run(2);
    expect(table.train(car.id).speedMmS).toBe(0);
    expect(trainStatus(table.train(car.id))).toBe('parked');
    const { pieceId } = table.train('a');
    table.run(2);
    expect(table.train('a').pieceId).not.toBe(pieceId);
    expect(table.events).toEqual([]);
  });

  it('comes back round slowly and picks the car up again', () => {
    const table = new Table(passingLoop().layout(), [
      trainAt('a', 'r5', 100, { cars: [ENGINE, CAR, CAR], speedMmS: 55 }),
    ]);
    uncouple(table, 'a');
    table.until(() => table.events.length > 0, 90);
    expect(table.types()).toEqual(['couple']);
    expect(table.train('a').cars).toEqual([CAR, ENGINE, CAR]);
  });

  it('parks a split-off engine until it is given a speed', () => {
    const table = new Table(line(LONGS).layout(), [
      trainAt('a', 'p2', 100, { cars: [CAR, ENGINE], speedMmS: 0 }),
    ]);
    uncouple(table, 'a');
    const engine = table.trains[1]!;
    table.run(2);
    expect(trainStatus(table.train(engine.id))).toBe('parked');
    expect(table.events).toEqual([]);
    table.trains = setTrainSpeed(table.trains, engine.id, 45);
    table.until(() => table.events.length > 0);
    expect(table.types()).toEqual(['couple']);
  });

  it('refuses a single vehicle and a train off the track', () => {
    const table = new Table(line(LONGS).layout(), [loose()]);
    expect(() => uncouple(table, 'loose')).toThrow('nothing to uncouple');
    expect(() => uncoupleDef(table.layout, 'nobody')).toThrow('not found');
    const wrecked = new Table(line(LONGS).layout(), [
      trainAt('a', 'p2', 100, { motion: 'toppled' }),
    ]);
    expect(() => uncouple(wrecked, 'a')).toThrow('Re-rail');
  });
});
