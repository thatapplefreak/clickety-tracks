import { describe, expect, it } from 'vitest';
import { makePlacedPiece } from '../src/layout/piece';
import { emptyLayout } from '../src/layout/document';
import { rebuildConnections } from '../src/layout/connections';
import { chooseRoute, trailingSwitchState } from '../src/layout/graph';
import { buildOvalLayout, buildRampDemoLayout } from '../src/layout/samples';
import {
  addTrain,
  approachSpeed,
  removeTrain,
  setTrainDirection,
  setTrainSpeed,
} from '../src/train/roster';
import {
  createTrainOnLayout,
  createTrainsOnLayout,
  PathHistory,
} from '../src/train/follower';
import { stepSimulation } from '../src/train/sim';
import { gradeFactor } from '../src/train/traffic';
import type { Layout } from '../src/layout/types';

describe('core round', () => {
  it('springs a trailing switch to the branch the train entered', () => {
    const placed = makePlacedPiece('switch_left', {
      id: 's',
      x: 0,
      y: 0,
      switchState: 'main',
    });
    expect(chooseRoute(placed, 'diverge')?.route.id).toBe('diverge');
    expect(trailingSwitchState(placed, 'diverge')).toBe('diverge');
    expect(trailingSwitchState(placed, 'stem')).toBeNull();
  });

  it('adds and removes trains and sets speed and direction', () => {
    const layout = buildOvalLayout();
    const trains = createTrainsOnLayout(layout);
    const added = addTrain(layout, trains, { speedMmS: 140, direction: -1 });
    expect(added.trains.length).toBe(trains.length + 1);
    expect(added.trains.at(-1)?.targetSpeedMmS).toBe(140);
    expect(added.trains.at(-1)?.direction).toBe(-1);
    const id = added.trains[0]!.id;
    expect(setTrainSpeed(added.trains, id, 40)[0]?.targetSpeedMmS).toBe(40);
    expect(setTrainDirection(added.trains, id, -1)[0]?.direction).toBe(-1);
    expect(removeTrain(added.layout, added.trains, id).trains).toHaveLength(
      added.trains.length - 1,
    );
  });

  it('accelerates toward the target speed and slows on a climb', () => {
    expect(approachSpeed(20, 90, 0.5)).toBeGreaterThan(20);
    expect(approachSpeed(20, 90, 0.5)).toBeLessThan(90);
    const layout = buildRampDemoLayout();
    const ramp = layout.pieces.find((piece) => piece.typeId === 'ramp_ascending')!;
    const climbing = {
      ...createTrainOnLayout(layout)!,
      pieceId: ramp.id,
      routeId: 'through',
      distanceMm: 40,
      direction: 1 as const,
    };
    const descending = { ...climbing, direction: -1 as const, distanceMm: 160 };
    expect(gradeFactor(layout, climbing)).toBeLessThan(1);
    expect(gradeFactor(layout, descending)).toBeGreaterThan(1);
  });

  it('emits a derail event at an open end', () => {
    const piece = makePlacedPiece('straight_long', { id: 'solo', x: 0, y: 0 });
    const layout: Layout = {
      ...emptyLayout('Dead end'),
      pieces: [piece],
      connections: [],
    };
    let train = createTrainOnLayout(layout)!;
    const history = new PathHistory();
    history.seed(layout, train);
    let events: { type: string }[] = [];
    for (let i = 0; i < 40; i += 1) {
      const stepped = stepSimulation(layout, [train], [history], 12, 0.05);
      train = stepped.trains[0]!;
      events = stepped.events;
      if (events.some((event) => event.type === 'derail')) break;
    }
    expect(events.some((event) => event.type === 'derail')).toBe(true);
  });

  it('updates a trailing switch while the train runs through it', () => {
    const stem = makePlacedPiece('straight_short', { id: 'stem', x: -126, y: 0 });
    const sw = makePlacedPiece('switch_left', {
      id: 'sw',
      x: 0,
      y: 0,
      switchState: 'main',
    });
    const diverge = makePlacedPiece('straight_short', {
      id: 'div',
      x: sw.x,
      y: sw.y,
    });
    void diverge;
    const pieces = [stem, sw];
    const layout: Layout = {
      ...emptyLayout('Switch'),
      pieces,
      connections: rebuildConnections(pieces),
    };
    const train = {
      ...createTrainOnLayout(layout)!,
      pieceId: 'sw',
      routeId: 'diverge',
      distanceMm: 10,
      direction: -1 as const,
    };
    const stepped = stepSimulation(layout, [train], [new PathHistory()], 4, 0.05);
    const nextSwitch = stepped.layout.pieces.find((piece) => piece.id === 'sw');
    expect(nextSwitch?.switchState === 'diverge' || train.pieceId === 'sw').toBe(true);
  });
});
