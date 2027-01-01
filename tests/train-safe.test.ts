import { describe, expect, it } from 'vitest';
import { buildFigureEightLayout, buildOvalLayout } from '../src/layout/samples';
import type { Layout, TrainState } from '../src/layout/types';
import { createTrainsOnLayout } from '../src/train/follower';
import { trainStatus } from '../src/train/roster';
import { bodiesTouch } from '../src/train/wreck';
import { CAR, ENGINE, line, passingLoop, Table, trainAt } from './train-layouts';

const safe = (layout: Layout): Layout => ({ ...layout, safeRunning: true });

/** Run a table, failing as soon as any vehicles of two trains touch. */
function runClear(table: Table, seconds: number): Record<string, number> {
  const moved: Record<string, number> = {};
  let frame = 0;
  table.run(seconds, () => {
    for (const train of table.trains) {
      moved[train.id] = (moved[train.id] ?? 0) + train.speedMmS! / 30;
    }
    frame += 1;
    if (frame % 5 !== 0) return;
    table.trains.forEach((left, i) =>
      table.trains.slice(i + 1).forEach((right) => {
        expect(bodiesTouch(table.layout, left, right)).toBe(false);
      }),
    );
  });
  expect(table.events).toEqual([]);
  return moved;
}

const headOn = (): TrainState[] => [
  trainAt('a', 'p0', 200),
  trainAt('b', 'p4', 100, { direction: -1 }),
];
const LONGS = Array<string>(5).fill('straight_long');

describe('safe running', () => {
  it('is off unless the layout turns it on, and trains still crash', () => {
    const table = new Table(line(LONGS).layout(), headOn());
    table.until(() => table.events.length > 0);
    expect(table.types()).toContain('crash');
  });

  it('holds two trains that meet on one track', () => {
    const table = new Table(safe(line(LONGS).layout()), headOn());
    runClear(table, 12);
    expect(table.trains.map(trainStatus)).toEqual(['waiting', 'waiting']);
  });

  it('keeps a fast train behind a slow one', () => {
    const layout = buildOvalLayout();
    const trains = createTrainsOnLayout(layout).map((train, i) => {
      const speedMmS = i === 0 ? 150 : 45;
      return { ...train, id: `t${i}`, speedMmS, targetSpeedMmS: speedMmS };
    });
    const table = new Table(safe(layout), trains);
    const moved = runClear(table, 60);
    expect(moved.t1).toBeGreaterThan(2600);
    expect(moved.t0).toBeLessThan(moved.t1! + 1500);
  });

  it('lets trains going opposite ways pass at a siding', () => {
    const layout = safe(
      passingLoop().layout([{ id: 'b', name: 'B', cars: [], routing: 'alternate' }]),
    );
    const table = new Table(layout, [
      trainAt('a', 'm0', 20),
      trainAt('b', 'r5', 20, { direction: -1, cars: [ENGINE, CAR, CAR] }),
    ]);
    const moved = runClear(table, 90);
    expect(moved.a).toBeGreaterThan(3000);
    expect(moved.b).toBeGreaterThan(3000);
  });

  it('does not enter a level crossing another train is on', () => {
    const layout = buildFigureEightLayout();
    const trains = createTrainsOnLayout(layout);
    trains[1] = { ...trains[1]!, speedMmS: 150, targetSpeedMmS: 150 };
    const moved = runClear(new Table(safe(layout), trains), 60);
    for (const distance of Object.values(moved)) expect(distance).toBeGreaterThan(4000);
  });

  it('stops behind loose cars instead of coupling to them', () => {
    const table = new Table(safe(line(LONGS).layout()), [
      trainAt('a', 'p0', 200, { speedMmS: 45 }),
      trainAt('loose', 'p3', 100, { cars: [CAR], speedMmS: 0 }),
    ]);
    runClear(table, 20);
    expect(trainStatus(table.train('a'))).toBe('waiting');
  });
});
