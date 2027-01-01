import { describe, expect, it } from 'vitest';
import { deletePiece } from '../src/commands/workspace';
import { createWorkspace } from '../src/layout/document';
import { defaultCollection } from '../src/layout/collection';
import { makePlacedPiece } from '../src/layout/piece';
import { rebuildConnections } from '../src/layout/connections';
import { emptyLayout } from '../src/layout/document';
import { buildOvalLayout } from '../src/layout/samples';
import {
  advanceTrain,
  createTrainOnLayout,
  createTrainsOnLayout,
  PathHistory,
} from '../src/train/follower';
import { stepTrains } from '../src/train/sim';
import {
  atOpenEnd,
  beginDerail,
  crossingBodiesOverlap,
  detectCrash,
  rerailAll,
  rerailTrain,
} from '../src/train/wreck';
import type { Layout } from '../src/layout/types';

function deadEndLayout(): Layout {
  const piece = makePlacedPiece('straight_long', { id: 'solo', x: 0, y: 0 });
  return {
    ...emptyLayout('Dead end'),
    pieces: [piece],
    connections: [],
  };
}

function bufferLayout(): Layout {
  const track = makePlacedPiece('straight_long', { id: 'track', x: 0, y: 0 });
  const buffer = makePlacedPiece('buffer_stop', { id: 'buffer', x: 135, y: 0 });
  const pieces = [track, buffer];
  return {
    ...emptyLayout('Buffer'),
    pieces,
    connections: rebuildConnections(pieces),
  };
}

describe('derail and crash', () => {
  it('derails at an open end without reversing', () => {
    const layout = deadEndLayout();
    let train = createTrainOnLayout(layout)!;
    const startDir = train.direction;
    const history = new PathHistory();
    history.seed(layout, train);
    for (let i = 0; i < 40; i += 1) {
      train = advanceTrain(layout, train, 12);
    }
    expect(train.direction).toBe(startDir);
    expect(atOpenEnd(layout, train)).toBe(true);
    expect(train.motion ?? 'running').toBe('running');
    const [next] = stepTrains(layout, [train], [history], 12, 0.05);
    expect(next?.motion).toBe('derailing');
    expect(next?.direction).toBe(startDir);
  });

  it('derails when the piece under the train is removed', () => {
    const layout = buildOvalLayout();
    const train = createTrainOnLayout(layout)!;
    const history = new PathHistory();
    history.seed(layout, train);
    const doc = createWorkspace(layout, defaultCollection());
    const nextDoc = deletePiece(doc, train.pieceId);
    const nextLayout = nextDoc.layouts[0]!;
    const wrecked = beginDerail(nextLayout, train, history);
    expect(wrecked.motion).toBe('derailing');
    expect(wrecked.wreck?.length).toBeGreaterThan(0);
  });

  it('stops cleanly at a buffer stop', () => {
    const layout = bufferLayout();
    expect(layout.connections.length).toBeGreaterThan(0);
    let train = createTrainOnLayout(layout)!;
    train = {
      ...train,
      pieceId: 'buffer',
      routeId: 'through',
      distanceMm: 0,
      direction: 1,
    };
    const history = new PathHistory();
    for (let i = 0; i < 20; i += 1) {
      train = stepTrains(layout, [train], [history], 10, 0.05)[0]!;
    }
    expect(train.motion).toBe('stopped');
    expect(train.direction).toBe(1);
  });

  it('derails after the piece ahead is removed and the train reaches the new open end', () => {
    const layout = buildOvalLayout();
    let train = createTrainOnLayout(layout)!;
    const history = new PathHistory();
    history.seed(layout, train);
    const piece = layout.pieces.find((item) => item.id === train.pieceId)!;
    const leaveId = train.direction > 0 ? 'b' : 'a';
    const connection = layout.connections.find(
      (item) =>
        (item.aPieceId === piece.id && item.aConnectorId === leaveId) ||
        (item.bPieceId === piece.id && item.bConnectorId === leaveId),
    )!;
    const aheadId =
      connection.aPieceId === piece.id ? connection.bPieceId : connection.aPieceId;
    const cut: Layout = {
      ...layout,
      pieces: layout.pieces.filter((item) => item.id !== aheadId),
      connections: [],
    };
    cut.connections = rebuildConnections(cut.pieces);
    for (let i = 0; i < 40; i += 1) {
      train = stepTrains(cut, [train], [history], 12, 0.05)[0]!;
      if (train.motion === 'derailing' || train.motion === 'toppled') break;
    }
    expect(train.direction).toBe(1);
    expect(train.motion === 'derailing' || train.motion === 'toppled').toBe(true);
  });

  it('crashes head-on when two engines meet facing each other', () => {
    const layout = buildOvalLayout();
    const [a, b] = createTrainsOnLayout(layout);
    const oncoming = {
      ...b!,
      pieceId: a!.pieceId,
      routeId: a!.routeId,
      distanceMm: a!.distanceMm + 30,
      direction: (a!.direction > 0 ? -1 : 1) as 1 | -1,
    };
    expect(detectCrash(layout, [a!, oncoming])).toBeTruthy();
    const stepped = stepTrains(
      layout,
      [a!, oncoming],
      [new PathHistory(), new PathHistory()],
      8,
      0.05,
    );
    expect(
      stepped.every((train) => train.motion === 'crashing' || train.motion === 'toppled'),
    ).toBe(true);
  });

  it('crashes when a trailing train rear-ends the engine ahead', () => {
    const layout = buildOvalLayout();
    const [a, b] = createTrainsOnLayout(layout);
    const leader = {
      ...b!,
      pieceId: a!.pieceId,
      routeId: a!.routeId,
      distanceMm: a!.distanceMm + 30,
      direction: a!.direction,
    };
    expect(detectCrash(layout, [a!, leader])).toBeTruthy();
    const stepped = stepTrains(
      layout,
      [a!, leader],
      [new PathHistory(), new PathHistory()],
      8,
      0.05,
    );
    expect(
      stepped.every((train) => train.motion === 'crashing' || train.motion === 'toppled'),
    ).toBe(true);
  });

  it('detects a crash when two engines meet', () => {
    const layout = buildOvalLayout();
    const [a, b] = createTrainsOnLayout(layout);
    const blocker = {
      ...b!,
      pieceId: a!.pieceId,
      routeId: a!.routeId,
      distanceMm: a!.distanceMm + 30,
      direction: a!.direction,
    };
    expect(detectCrash(layout, [a!, blocker])).toBeTruthy();
    const stepped = stepTrains(
      layout,
      [a!, blocker],
      [new PathHistory(), new PathHistory()],
      8,
      0.05,
    );
    expect(
      stepped.every((train) => train.motion === 'crashing' || train.motion === 'toppled'),
    ).toBe(true);
  });

  it('crashes when two trains overlap on a level crossing', () => {
    const west = makePlacedPiece('straight_long', { id: 'west', x: -162, y: 0 });
    const crossing = makePlacedPiece('crossing', { id: 'x', x: 0, y: 0, z: 0 });
    const east = makePlacedPiece('straight_long', { id: 'east', x: 162, y: 0 });
    const pieces = [west, crossing, east];
    const layout: Layout = {
      ...emptyLayout('Level crossing'),
      pieces,
      connections: rebuildConnections(pieces),
    };
    const eastbound = {
      ...createTrainOnLayout(layout)!,
      id: 'eastbound',
      pieceId: 'east',
      routeId: 'through',
      distanceMm: 80,
      direction: 1 as const,
    };
    const northbound = {
      ...createTrainOnLayout(layout)!,
      id: 'north',
      pieceId: 'x',
      routeId: 'sn',
      distanceMm: 54,
      direction: 1 as const,
    };
    expect(crossingBodiesOverlap(layout, eastbound, northbound)).toBe(true);
    expect(detectCrash(layout, [eastbound, northbound])).toBeTruthy();
    const stepped = stepTrains(
      layout,
      [eastbound, northbound],
      [new PathHistory(), new PathHistory()],
      4,
      0.05,
    );
    expect(
      stepped.every((train) => train.motion === 'crashing' || train.motion === 'toppled'),
    ).toBe(true);
  });

  it('does not crash when trains pass on a grade-separated crossing', () => {
    const lower = makePlacedPiece('crossing', { id: 'low', x: 0, y: 0, z: 0 });
    const upper = makePlacedPiece('crossing', { id: 'high', x: 0, y: 0, z: 64 });
    const layout: Layout = {
      ...emptyLayout('Bridge'),
      pieces: [lower, upper],
      connections: [],
    };
    const eastbound = {
      ...createTrainOnLayout(layout)!,
      id: 'east',
      pieceId: 'low',
      routeId: 'we',
      distanceMm: 54,
      direction: 1 as const,
    };
    const northbound = {
      ...createTrainOnLayout(layout)!,
      id: 'north',
      pieceId: 'high',
      routeId: 'sn',
      distanceMm: 54,
      direction: 1 as const,
    };
    expect(detectCrash(layout, [eastbound, northbound])).toBeNull();
    const stepped = stepTrains(
      layout,
      [eastbound, northbound],
      [new PathHistory(), new PathHistory()],
      4,
      0.05,
    );
    expect(stepped.every((train) => (train.motion ?? 'running') === 'running')).toBe(
      true,
    );
  });

  it('re-rails a toppled train onto the nearest track', () => {
    const layout = buildOvalLayout();
    const train = createTrainOnLayout(layout)!;
    const history = new PathHistory();
    history.seed(layout, train);
    let wrecked = beginDerail(layout, train, history);
    for (let i = 0; i < 30; i += 1) {
      wrecked = stepTrains(layout, [wrecked], [history], 0, 0.05)[0]!;
    }
    expect(wrecked.motion).toBe('toppled');
    const restored = rerailTrain(layout, wrecked)!;
    expect(restored.motion).toBe('running');
    expect(layout.pieces.some((piece) => piece.id === restored.pieceId)).toBe(true);
  });
});

describe('re-rail all', () => {
  it('spreads trains out and keeps each train’s own settings', () => {
    const layout = buildOvalLayout();
    const trains = createTrainsOnLayout(layout).map((train, index) => ({
      ...beginDerail(layout, train),
      direction: index === 0 ? (-1 as const) : (1 as const),
      speedMmS: 40 + index,
      targetSpeedMmS: 60 + index,
    }));
    expect(trains.length).toBeGreaterThan(1);
    const restored = rerailAll(layout, trains);
    expect(new Set(restored.map((train) => train.pieceId)).size).toBe(trains.length);
    restored.forEach((train, index) => {
      const before = trains[index]!;
      expect(train.motion).toBe('running');
      expect(train.wreck).toBeUndefined();
      expect(train.id).toBe(before.id);
      expect(train.cars).toBe(before.cars);
      expect(train.direction).toBe(before.direction);
      expect(train.speedMmS).toBe(before.speedMmS);
      expect(train.targetSpeedMmS).toBe(before.targetSpeedMmS);
    });
  });

  it('keeps a parked train parked, re-railed alone or with the rest', () => {
    const layout = buildOvalLayout();
    const trains = createTrainsOnLayout(layout).map((train, index) => ({
      ...beginDerail(layout, train),
      parked: index === 1,
    }));
    const [running, parked] = rerailAll(layout, trains);
    expect(running!.parked).toBeFalsy();
    for (const train of [parked!, rerailTrain(layout, trains[1]!)!]) {
      expect(train).toMatchObject({ motion: 'running', parked: true, speedMmS: 0 });
      const history = new PathHistory();
      history.seed(layout, train);
      const [after] = stepTrains(layout, [train], [history], 4.5, 0.05);
      expect(after).toMatchObject({
        pieceId: train.pieceId,
        distanceMm: train.distanceMm,
      });
    }
  });

  it('leaves trains alone when there is no track', () => {
    const layout = buildOvalLayout();
    const trains = createTrainsOnLayout(layout);
    expect(rerailAll({ ...layout, pieces: [], connections: [] }, trains)).toEqual(trains);
  });
});
