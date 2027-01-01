import { describe, expect, it } from 'vitest';
import { facingBranches, leadsOn } from '../src/layout/graph';
import type { Layout, TrainRouting } from '../src/layout/types';
import { createTrainOnLayout, hasEngine } from '../src/train/follower';
import {
  setTrainDirection,
  setTrainOptions,
  setTrainSpeed,
  speedName,
  trainStatus,
} from '../src/train/roster';
import { STATION_DWELL_S } from '../src/train/sim';
import { rerailTrain } from '../src/train/wreck';
import { FRAME_S, line, passingLoop, Table, trainAt } from './train-layouts';

const LONG = 'straight_long';

/** Speeds a train goes through, one for each frame. */
function speeds(table: Table, id: string, seconds: number): number[] {
  const seen: number[] = [];
  table.run(seconds, () => seen.push(table.train(id).speedMmS!));
  return seen;
}

describe('station stops', () => {
  it('slows to a stop at station track, waits, and carries on', () => {
    const track = line([LONG, LONG, 'station_track', LONG, LONG]);
    const table = new Table(track.layout(), [trainAt('a', 'p0', 10)]);
    table.until(() => trainStatus(table.train('a')) === 'at station');
    const stopped = table.train('a');
    expect(stopped.pieceId).toBe('p2');
    expect(stopped.speedMmS).toBe(0);
    expect(stopped.distanceMm).toBeGreaterThan(125);

    let frames = 0;
    table.until(() => {
      frames += 1;
      return table.train('a').speedMmS! > 0;
    });
    expect(frames * FRAME_S).toBeCloseTo(STATION_DWELL_S, 0);
    table.until(() => table.train('a').pieceId === 'p4');
    expect(table.events).toEqual([]);
  });

  it('brakes gradually on the way in', () => {
    const track = line([LONG, LONG, 'station_track', LONG]);
    const table = new Table(track.layout(), [trainAt('a', 'p0', 10, { speedMmS: 150 })]);
    const seen = speeds(table, 'a', 5);
    expect(seen).toContain(0);
    const drops = seen.slice(1).map((speed, i) => seen[i]! - speed);
    // The last drop is from a crawl to a stand.
    expect(Math.max(...drops)).toBeLessThan(13);
  });

  it('stops once at station pieces joined together, and again next time round', () => {
    const track = line([LONG, 'station_track', 'station_track', LONG]);
    track.join('p3.b', 'p0.a');
    const table = new Table(track.layout(), [trainAt('a', 'p0', 10)]);
    const stops: string[] = [];
    let before = 'running';
    table.run(30, () => {
      const train = table.train('a');
      const now = trainStatus(train);
      if (now === 'at station' && before !== now) stops.push(train.pieceId);
      before = now;
    });
    expect(stops.length).toBeGreaterThan(1);
    expect(new Set(stops)).toEqual(new Set(['p2']));
  });
});

describe('speed', () => {
  it('names the speeds and saves them on the train', () => {
    const layout = passingLoop().layout([{ id: 'a', name: 'A', cars: [] }]);
    const slow = setTrainOptions(layout, 'a', { speed: 'slow' });
    expect(speedName(slow.trains[0]!.speedMmS!)).toBe('slow');
    expect(speedName(101)).toBeNull();
    expect(createTrainOnLayout(slow)?.targetSpeedMmS).toBe(slow.trains[0]!.speedMmS);
    expect(() => setTrainOptions(layout, 'nobody', { speed: 'fast' })).toThrow(
      'not found',
    );
  });

  it('eases up and down to a new speed', () => {
    const table = new Table(passingLoop().layout(), [trainAt('a', 'r0', 10)]);
    table.trains = setTrainSpeed(table.trains, 'a', 150);
    const up = speeds(table, 'a', 2);
    expect(up[0]).toBeLessThan(95);
    expect(up.at(-1)).toBe(150);
    table.trains = setTrainSpeed(table.trains, 'a', 45);
    const down = speeds(table, 'a', 2);
    expect(down[0]).toBeGreaterThan(140);
    expect(down.at(-1)).toBe(45);
  });

  it('brakes for a buffer, and can be reversed away from it', () => {
    const track = line([LONG, LONG, 'buffer_stop']);
    const table = new Table(track.layout(), [
      trainAt('a', 'p1', 20, {
        cars: [{ kind: 'engine', lengthMm: 78 }],
      }),
    ]);
    const slowest: number[] = [];
    table.until(() => {
      const train = table.train('a');
      if (train.motion === 'running') slowest.push(train.speedMmS!);
      return train.motion === 'stopped';
    });
    expect(slowest.at(-1)).toBeLessThan(20);
    table.trains = setTrainDirection(table.trains, 'a', -1);
    table.until(() => table.train('a').pieceId === 'p0');
    expect(table.types()).toEqual([]);
  });

  it('keeps its speed setting when it is put back on the track', () => {
    const layout = passingLoop().layout();
    const train = trainAt('a', 'r0', 10, { targetSpeedMmS: 45, motion: 'toppled' });
    expect(rerailTrain(layout, train)?.targetSpeedMmS).toBe(45);
  });
});

describe('routing at switches', () => {
  /** Branches taken at the west switch, lap by lap. */
  function branches(
    layout: Layout,
    routing: TrainRouting,
    laps: number,
    random?: () => number,
  ): string[] {
    const table = new Table(
      { ...layout, trains: [{ id: 'a', name: 'A', cars: [], routing }] },
      [trainAt('a', 'r10', 10, { speedMmS: 240 })],
      random ? { random } : {},
    );
    const taken: string[] = [];
    let before = '';
    table.until(() => {
      const { pieceId, routeId } = table.train('a');
      if (pieceId === 'west' && before !== 'west') {
        taken.push(routeId);
        const set = table.layout.pieces.find((piece) => piece.id === 'west')!;
        expect(set.switchState ?? 'main').toBe(routeId);
      }
      before = pieceId;
      return taken.length === laps;
    }, 120);
    expect(table.events).toEqual([]);
    return taken;
  }

  it('follows the switch by default', () => {
    expect(branches(passingLoop().layout(), 'set', 3)).toEqual(['main', 'main', 'main']);
  });

  it('takes each branch in turn', () => {
    const taken = branches(passingLoop().layout(), 'alternate', 4);
    expect(taken).toEqual(['main', 'diverge', 'main', 'diverge']);
  });

  it('takes random branches', () => {
    const rolls = [0.9, 0.9, 0.1, 0.9];
    const taken = branches(passingLoop().layout(), 'random', 4, () => rolls.shift() ?? 0);
    expect(taken).toEqual(['diverge', 'diverge', 'main', 'diverge']);
  });

  it('keeps out of a siding that only reaches a buffer or an open end', () => {
    const track = passingLoop();
    const layout = track.layout();
    layout.connections = layout.connections.filter(
      (item) => item.bPieceId !== 's2' && item.aPieceId !== 's2',
    );
    expect(leadsOn(layout, 'west', 'main')).toBe(true);
    expect(leadsOn(layout, 'west', 'diverge')).toBe(false);
    expect(branches(layout, 'alternate', 3)).toEqual(['main', 'main', 'main']);
  });

  it('has a choice only from the single end of a switch', () => {
    const west = passingLoop().pieces.find((piece) => piece.id === 'west')!;
    expect(facingBranches(west, 'stem').map((item) => item.state)).toEqual([
      'main',
      'diverge',
    ]);
    expect(facingBranches(west, 'main')).toEqual([]);
  });
});

describe('cars with no engine', () => {
  it('stand still where they are put', () => {
    const cars = [{ kind: 'car' as const, lengthMm: 62 }];
    const layout = passingLoop().layout([{ id: 'a', name: 'Loose', cars }]);
    const train = createTrainOnLayout(layout)!;
    expect(hasEngine(train)).toBe(false);
    expect(trainStatus(train)).toBe('parked');
    const table = new Table(layout, [train]);
    table.run(1);
    expect(table.train('a')).toMatchObject({
      pieceId: train.pieceId,
      distanceMm: train.distanceMm,
    });
  });
});
