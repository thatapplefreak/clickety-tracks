import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  LIFTING_BRIDGE_OPENING_MM,
  LIFTING_BRIDGE_SIGNS,
  TRACK_HEIGHT_MM,
} from '../src/catalog/dimensions';
import { setBridgeRaised, toggleBridge } from '../src/commands/bridge';
import { spawnTrains } from '../src/editor/session';
import {
  activeLayout,
  createWorkspace,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import type { Layout } from '../src/layout/types';
import { batchMeshes } from '../src/render3d/batch';
import { createLiftSpan, LIFT_ANGLE_RAD, LiftSpans } from '../src/render3d/liftSpan';
import { createStructure } from '../src/render3d/structures';
import { paintMaterial } from '../src/render3d/materials';
import { toppledVehiclePose } from '../src/render3d/topplePose';
import { consistPoses } from '../src/train/follower';
import { BRIDGE_STOP_MM, SIGN_STOP_MM } from '../src/train/gap';
import { BridgeLifts, LIFT_SECONDS } from '../src/train/lifts';
import { everyTrainWaiting } from '../src/train/roster';
import { EditorHistory } from '../src/ui/history';
import {
  allWaitingText,
  ALL_WAITING_AT_BRIDGE,
  wreckAlert,
} from '../src/ui/wreck-alerts';
import { CAR, ENGINE, FRAME_S, Table, TrackLayer, trainAt } from './train-layouts';

/** Distance along the bridge, from its `a` end, to each edge of the opening. */
const NEAR_MM = 108 + LIFTING_BRIDGE_OPENING_MM.fromMm;
const FAR_MM = 108 + LIFTING_BRIDGE_OPENING_MM.toMm;

const [NEAR_SIGN, FAR_SIGN] = LIFTING_BRIDGE_SIGNS;

/**
 * Level track with the bridge third in the row, as `p2`. The bridge has a peg at each end
 * of its deck, as the pegs of the straights point away from it: a train comes to the
 * bridge from `p1` in direction -1, and from `p3` in direction 1.
 */
function crossing(raised = true): Layout {
  const track = new TrackLayer();
  track.first('p2', 'bridge_lifting');
  track.add('p1', 'straight_long', 'p2.a', 'a');
  track.add('p0', 'straight_long', 'p1.b', 'a');
  track.add('p3', 'straight_long', 'p2.b', 'b');
  track.add('p4', 'straight_long', 'p3.a', 'b');
  const layout = track.layout();
  return {
    ...layout,
    pieces: ['p0', 'p1', 'p2', 'p3', 'p4'].map((id) => {
      const piece = layout.pieces.find((item) => item.id === id)!;
      return id === 'p2' && raised ? { ...piece, raised } : piece;
    }),
  };
}

const withRaised = (layout: Layout, raised: boolean): Layout =>
  activeLayout(setBridgeRaised(createWorkspace(layout), 'p2', raised));

describe('raising and lowering', () => {
  const doc = createWorkspace(crossing(false));
  const bridgeIn = (from: typeof doc) => activeLayout(from).pieces[2]!;

  it('toggles the bridge, and stores a lowered one as before', () => {
    const up = toggleBridge(doc, 'p2');
    expect(bridgeIn(up).raised).toBe(true);
    expect(activeLayout(up).revision).toBe(activeLayout(doc).revision + 1);
    expect(activeLayout(up).connections).toEqual(activeLayout(doc).connections);
    expect(bridgeIn(toggleBridge(up, 'p2'))).toEqual(bridgeIn(doc));
    expect(bridgeIn(toggleBridge(up, 'p2'))).not.toHaveProperty('raised');
  });

  it('refuses other pieces', () => {
    expect(() => toggleBridge(doc, 'p0')).toThrow('not a lifting bridge');
    expect(() => toggleBridge(doc, 'gone')).toThrow('not a lifting bridge');
  });

  it('keeps the state through save and load, and loads older saves', () => {
    const up = toggleBridge(doc, 'p2');
    const text = serializeWorkspace(up);
    expect(bridgeIn(parseWorkspace(JSON.parse(text))).raised).toBe(true);
    const old = serializeWorkspace(doc);
    expect(old).not.toContain('raised');
    expect(bridgeIn(parseWorkspace(JSON.parse(old)))).not.toHaveProperty('raised');
    const broken = JSON.parse(text) as { layouts: { pieces: { raised?: unknown }[] }[] };
    broken.layouts[0]!.pieces[2]!.raised = 'yes';
    expect(() => parseWorkspace(broken)).toThrow();
  });

  it('is undone and redone', () => {
    const history = new EditorHistory();
    history.pushLayout(activeLayout(doc));
    const undone = history.undo(toggleBridge(doc, 'p2'))!;
    expect(bridgeIn(undone).raised).toBeUndefined();
    expect(bridgeIn(history.redo(undone)!).raised).toBe(true);
  });
});

describe('trains at a raised bridge', () => {
  it.each([
    ['a', 'p1', -1, NEAR_MM],
    ['b', 'p3', 1, FAR_MM],
  ] as const)(
    'run off the edge when coming from end %s',
    (_end, from, direction, edgeMm) => {
      const table = new Table(crossing(), [trainAt('t', from, 108, { direction })]);
      table.until(() => table.types().includes('derail'));
      const train = table.train('t');
      expect(train).toMatchObject({ pieceId: 'p2', motion: 'derailing' });
      expect(train.distanceMm).toBeCloseTo(edgeMm);
      expect(wreckAlert(table.events)).toContain('Lower the bridge');
      table.until(() => table.types().includes('topple'));
    },
  );

  it('cannot jump the gap, however fast they are', () => {
    const table = new Table(crossing(), [
      trainAt('t', 'p1', 108, { direction: -1, speedMmS: 9000 }),
    ]);
    table.run(1);
    expect(table.train('t')).toMatchObject({ pieceId: 'p2', motion: 'toppled' });
    expect(table.train('t').distanceMm).toBeCloseTo(NEAR_MM);
  });

  it('run off when rolling to a stop after being parked', () => {
    const table = new Table(crossing(), [
      trainAt('t', 'p2', NEAR_MM - 10, { parked: true }),
    ]);
    table.run(1);
    expect(table.types()).toContain('derail');
  });

  it('cross normally when it is down', () => {
    const table = new Table(crossing(false), [
      trainAt('t', 'p1', 108, { direction: -1 }),
    ]);
    table.until(() => table.train('t').pieceId === 'p3');
    expect(table.events).toEqual([]);
  });

  it.each([
    ['a', 'p1', -1, 108 + NEAR_SIGN.x - SIGN_STOP_MM, 'p3'],
    ['b', 'p3', 1, 108 + FAR_SIGN.x + SIGN_STOP_MM, 'p1'],
  ] as const)(
    'wait at the stop sign with safe running at end %s, and go on when it is down',
    (_end, from, direction, stopMm, to) => {
      const safe = { ...crossing(), safeRunning: true };
      const table = new Table(safe, [trainAt('t', from, 108, { direction })]);
      table.until(() => table.train('t').waiting === true);
      table.run(2);
      expect(table.train('t')).toMatchObject({ pieceId: 'p2', speedMmS: 0 });
      expect(table.train('t').distanceMm).toBeCloseTo(stopMm, 0);
      expect(table.events).toEqual([]);
      expect(everyTrainWaiting(table.trains)).toBe(true);
      expect(allWaitingText(table.trains)).toBe(ALL_WAITING_AT_BRIDGE);

      table.layout = withRaised(table.layout, false);
      table.until(() => table.train('t').pieceId === to);
      expect(table.train('t').waitingForBridge).toBeUndefined();
      expect(table.events).toEqual([]);
    },
  );

  it('derail when the span goes up under any of their cars', () => {
    // The nose is past the bridge, and the last car is still on the span.
    const cars = [ENGINE, CAR, CAR];
    const table = new Table(crossing(false), [
      trainAt('t', 'p3', 216 - 60, { cars, direction: -1 }),
    ]);
    table.step();
    expect(table.events).toEqual([]);
    table.layout = withRaised(table.layout, true);
    table.step();
    expect(table.types()).toEqual(['derail']);
  });

  it('are left alone once they are clear of the span', () => {
    const table = new Table(crossing(), [
      trainAt('t', 'p3', 216 - 150, { direction: -1 }),
    ]);
    table.run(1);
    expect(table.events).toEqual([]);
  });

  it('start clear of the gap, so opening a layout wrecks nothing', () => {
    const layout = crossing();
    // The last piece would hold the first train's start if this were not moved on.
    const order = [3, 4, 0, 1, 2].map((i) => layout.pieces[i]!);
    const { trains, histories } = spawnTrains({ ...layout, pieces: order });
    const table = new Table(layout, trains);
    expect(histories).toHaveLength(trains.length);
    table.step();
    expect(table.events).toEqual([]);
  });

  it('drop to the table when they fall through, and stay there', () => {
    const table = new Table(crossing(), [trainAt('t', 'p2', NEAR_MM + 80)]);
    table.run(2);
    expect(table.train('t').motion).toBe('toppled');
    const heights = (layout: Layout) =>
      consistPoses(layout, table.train('t'))
        .filter((pose) => pose.fell)
        .map((pose) => toppledVehiclePose(layout, pose).position.y);
    expect(heights(table.layout).length).toBeGreaterThan(0);
    for (const y of heights(table.layout)) expect(y).toBeLessThan(30);
    expect(heights(withRaised(table.layout, false))).toEqual(heights(table.layout));
  });
});

describe('the moving span', () => {
  const down = crossing(false);
  const up = crossing();
  const bridge = up.pieces[2]!;

  it('rises and falls smoothly, and is open until it is all the way down', () => {
    const lifts = new BridgeLifts();
    lifts.step(down, FRAME_S);
    expect(lifts.share(bridge)).toBe(0);
    const shares: number[] = [];
    for (let t = 0; t < LIFT_SECONDS + FRAME_S; t += FRAME_S) {
      lifts.step(up, FRAME_S);
      shares.push(lifts.share(bridge));
      expect(lifts.isOpen(bridge)).toBe(true);
    }
    expect(shares.at(-1)).toBe(1);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(Math.max(...shares.map((s, i) => s - (shares[i - 1] ?? 0)))).toBeLessThan(
      0.05,
    );

    lifts.step(down, FRAME_S);
    expect(lifts.isOpen(down.pieces[2]!)).toBe(true);
    lifts.step(down, LIFT_SECONDS);
    expect(lifts.isOpen(down.pieces[2]!)).toBe(false);
  });

  it('is where it belongs at once in a layout just opened, or with reduced motion', () => {
    const lifts = new BridgeLifts();
    lifts.step(up, FRAME_S);
    expect(lifts.share(bridge)).toBe(1);
    lifts.step(down, FRAME_S, true);
    expect(lifts.share(down.pieces[2]!)).toBe(0);
  });

  it('holds a waiting train until it is down', () => {
    const lifts = new BridgeLifts();
    lifts.step(up, FRAME_S);
    const train = trainAt('t', 'p2', NEAR_MM - BRIDGE_STOP_MM, { speedMmS: 0 });
    const table = new Table(
      { ...up, safeRunning: true },
      [{ ...train, targetSpeedMmS: 90 }],
      { isOpen: lifts.isOpen },
    );
    table.layout = withRaised(table.layout, false);
    table.run(LIFT_SECONDS - 2 * FRAME_S, () => lifts.step(table.layout, FRAME_S));
    expect(table.train('t').distanceMm).toBeCloseTo(NEAR_MM - BRIDGE_STOP_MM);
    table.run(1, () => lifts.step(table.layout, FRAME_S));
    expect(table.train('t').distanceMm).toBeGreaterThan(NEAR_MM - BRIDGE_STOP_MM + 5);
    expect(table.events).toEqual([]);
  });

  it('turns in 3D about its hinge, apart from the batched parts', () => {
    const root = new THREE.Group();
    const piece = makePlacedPiece('bridge_lifting', { id: 'p2', x: 0, y: 0 });
    const span = createLiftSpan(piece, paintMaterial)!;
    root.add(createStructure(piece)!, span);
    expect(batchMeshes(root)).toHaveLength(1);
    const spans = new LiftSpans();
    spans.adopt(root, [piece]);

    const drawn = spans.root.children[0]!;
    const boxAt = (share: number) => {
      spans.turn(() => share);
      spans.root.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(drawn, true);
    };
    const flat = boxAt(0);
    // The lattice laps a little over both edges of the opening.
    for (const lap of [
      LIFTING_BRIDGE_OPENING_MM.fromMm - flat.min.x,
      flat.max.x - LIFTING_BRIDGE_OPENING_MM.toMm,
    ]) {
      expect(lap).toBeGreaterThan(3);
      expect(lap).toBeLessThan(6);
    }
    const raised = boxAt(1);
    const reach = LIFTING_BRIDGE_OPENING_MM.toMm - LIFTING_BRIDGE_OPENING_MM.fromMm;
    expect(raised.max.y).toBeGreaterThan(
      64 + TRACK_HEIGHT_MM + reach * Math.sin(LIFT_ANGLE_RAD) * 0.95,
    );
    // Clear of the far pier, which is the gap a train would fall into.
    expect(raised.max.x).toBeLessThan(LIFTING_BRIDGE_OPENING_MM.toMm - 15);
    expect(spans.turn(() => 1)).toBe(false);
    // Pointers pick the span where it is drawn.
    expect(new THREE.Box3().setFromObject(span, true).max.y).toBeCloseTo(raised.max.y, 3);
  });

  it('is only part of the lifting bridge', () => {
    expect(createLiftSpan(makePlacedPiece('bridge_arch'), paintMaterial)).toBeNull();
  });
});
