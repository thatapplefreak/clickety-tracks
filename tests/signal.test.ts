import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { setSignal, toggleSignal } from '../src/commands/signal';
import { drawSignal } from '../src/editor/signal-plan';
import {
  activeLayout,
  createWorkspace,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { isRaised } from '../src/layout/lifting';
import { isSignalStop, signalState, type SignalState } from '../src/layout/signal';
import type { Layout, PlacedPiece } from '../src/layout/types';
import { paintMaterial } from '../src/render3d/materials';
import { LiftSpans } from '../src/render3d/liftSpan';
import { createSignalArms, SIGNAL_TURN_RAD } from '../src/render3d/signalArms';
import { BridgeLifts, SIGNAL_SECONDS } from '../src/train/lifts';
import { SIGNAL_STOP_MM } from '../src/train/signal-stop';
import { everyTrainWaiting } from '../src/train/roster';
import { EditorHistory } from '../src/ui/history';
import { allWaitingText, ALL_WAITING_AT_SIGNAL } from '../src/ui/wreck-alerts';
import { FRAME_S, line, Table, trainAt } from './train-layouts';

const LONG_MM = 216;

/** Level track with the Stop & Go station third in the row, as `p2`, joined a to b. */
function row(state: SignalState = 'go'): Layout {
  const layout = line([
    'straight_long',
    'straight_long',
    'dest_signal_house',
    'straight_long',
    'straight_long',
  ]).layout();
  return state === 'stop' ? withSignal(layout, 'stop') : layout;
}

const withSignal = (layout: Layout, state: SignalState): Layout =>
  activeLayout(setSignal(createWorkspace(layout), 'p2', state));

describe('setting the signal', () => {
  const doc = createWorkspace(row());
  const signalIn = (from: typeof doc) => activeLayout(from).pieces[2]!;

  it('is at go when new, and toggles to stop and back', () => {
    expect(signalState(signalIn(doc))).toBe('go');
    const stop = toggleSignal(doc, 'p2');
    expect(signalState(signalIn(stop))).toBe('stop');
    expect(signalIn(stop).raised).toBe(true);
    expect(activeLayout(stop).revision).toBe(activeLayout(doc).revision + 1);
    const go = toggleSignal(stop, 'p2');
    expect(signalIn(go)).toEqual(signalIn(doc));
    expect(signalIn(go)).not.toHaveProperty('raised');
    expect(signalIn(setSignal(stop, 'p2', 'stop'))).toEqual(signalIn(stop));
  });

  it('refuses other pieces, and is not a raised bridge', () => {
    expect(() => toggleSignal(doc, 'p0')).toThrow('not a Stop & Go signal');
    expect(() => setSignal(doc, 'gone', 'stop')).toThrow('not a Stop & Go signal');
    const stop = signalIn(toggleSignal(doc, 'p2'));
    expect(isRaised(stop)).toBe(false);
    expect(signalState(activeLayout(doc).pieces[0]!)).toBeNull();
    // A stray `raised` on plain track is neither a bridge nor a signal.
    const plain = { ...activeLayout(doc).pieces[0]!, raised: true };
    expect(isSignalStop(plain)).toBe(false);
    expect(isRaised(plain)).toBe(false);
  });

  it('keeps stop through save and load, and loads older saves at go', () => {
    const old = serializeWorkspace(doc);
    expect(old).not.toContain('raised');
    expect(signalState(signalIn(parseWorkspace(JSON.parse(old))))).toBe('go');
    const saved = serializeWorkspace(toggleSignal(doc, 'p2'));
    expect(signalState(signalIn(parseWorkspace(JSON.parse(saved))))).toBe('stop');
  });

  it('is undone and redone', () => {
    const history = new EditorHistory();
    history.pushLayout(activeLayout(doc));
    const undone = history.undo(toggleSignal(doc, 'p2'))!;
    expect(signalState(signalIn(undone))).toBe('go');
    expect(signalState(signalIn(history.redo(undone)!))).toBe('stop');
  });
});

describe('trains at the signal', () => {
  // From p1 a train runs in direction 1 into the signal's `a` end; from p3, -1 into `b`.
  it.each([
    ['a', 'p1', 1, LONG_MM - SIGNAL_STOP_MM, 'p4'],
    ['b', 'p3', -1, SIGNAL_STOP_MM, 'p0'],
  ] as const)(
    'stop short of it at stop from end %s, and go on at go',
    (_end, from, direction, stopMm, to) => {
      const start = direction > 0 ? 20 : LONG_MM - 20;
      const table = new Table(row('stop'), [trainAt('t', from, start, { direction })]);
      table.until(() => table.train('t').waiting === true);
      table.run(2);
      expect(table.train('t')).toMatchObject({
        pieceId: from,
        motion: 'running',
        speedMmS: 0,
      });
      expect(table.train('t').distanceMm).toBeCloseTo(stopMm, 0);
      expect(table.events).toEqual([]);
      expect(everyTrainWaiting(table.trains)).toBe(true);
      expect(allWaitingText(table.trains, table.layout)).toBe(ALL_WAITING_AT_SIGNAL);

      table.layout = withSignal(table.layout, 'go');
      table.until(() => table.train('t').pieceId === to);
      expect(table.events).toEqual([]);
    },
  );

  it('slow down before they stop', () => {
    const table = new Table(row('stop'), [trainAt('t', 'p0', 20)]);
    const speeds: number[] = [];
    table.until(() => {
      speeds.push(table.train('t').speedMmS ?? 0);
      return table.train('t').waiting === true;
    });
    const moving = speeds.filter((speed) => speed > 0);
    // Several frames between full speed and standing, not a sudden stop.
    expect(moving.filter((speed) => speed < 80).length).toBeGreaterThan(5);
  });

  it.each([
    ['a', 'p1', 1, 'p4'],
    ['b', 'p3', -1, 'p0'],
  ] as const)('pass it at go from end %s', (_end, from, direction, to) => {
    const table = new Table(row(), [trainAt('t', from, 100, { direction })]);
    table.until(() => table.train('t').pieceId === to);
    expect(table.events).toEqual([]);
    expect(table.train('t').waiting).toBeUndefined();
  });

  it('go on when they are already on it', () => {
    const table = new Table(row('stop'), [trainAt('t', 'p2', 30)]);
    table.until(() => table.train('t').pieceId === 'p4');
    expect(table.events).toEqual([]);
  });

  it('queue behind a train held at it with safe running', () => {
    const safe = { ...row('stop'), safeRunning: true };
    const table = new Table(safe, [
      trainAt('front', 'p1', 60),
      trainAt('back', 'p0', 20),
    ]);
    table.until(() => table.trains.every((train) => train.waiting === true));
    table.run(2);
    expect(table.events).toEqual([]);
    expect(table.train('front').pieceId).toBe('p1');
    table.layout = withSignal(table.layout, 'go');
    table.until(() => table.train('back').pieceId === 'p3');
    expect(table.events.filter((event) => event.type === 'crash')).toEqual([]);
  });
});

/** The parts of the arms between two heights, as world points in the piece's frame. */
function armPoints(mesh: THREE.Mesh, fromY: number, toY: number): THREE.Vector3[] {
  mesh.updateMatrixWorld(true);
  const position = mesh.geometry.getAttribute('position');
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < position.count; i += 1) {
    const point = new THREE.Vector3().fromBufferAttribute(position, i);
    point.applyMatrix4(mesh.matrixWorld);
    if (point.y >= fromY && point.y <= toY) points.push(point);
  }
  return points;
}

describe('the moving arms', () => {
  const signal = row().pieces[2]!;
  const stopped = row('stop').pieces[2]!;
  const posed = (piece: PlacedPiece, share: number) => {
    const mesh = createSignalArms(piece, paintMaterial)!;
    const spans = new LiftSpans();
    const root = new THREE.Group().add(mesh);
    root.updateMatrixWorld(true);
    spans.adopt(root, [piece]);
    spans.turn(() => share);
    return mesh;
  };
  // The track is at z 0, and the house on the -Z side. Red is the low arm, green the high.
  const reach = (points: THREE.Vector3[]) => Math.max(...points.map((p) => p.z));
  const RED = [20, 46] as const;
  const GREEN = [54, 84] as const;

  it('hold green out over the track at go, and red back along the house', () => {
    const mesh = posed(signal, 0);
    expect(reach(armPoints(mesh, ...GREEN))).toBeGreaterThan(5);
    expect(reach(armPoints(mesh, ...RED))).toBeLessThan(-18);
  });

  it('swing red out across the track at stop, a quarter turn later', () => {
    const mesh = posed(stopped, 1);
    expect(mesh.rotation.y).toBeCloseTo(SIGNAL_TURN_RAD);
    expect(Math.abs(SIGNAL_TURN_RAD)).toBeCloseTo(Math.PI / 2);
    expect(reach(armPoints(mesh, ...RED))).toBeGreaterThan(5);
    expect(reach(armPoints(mesh, ...GREEN))).toBeLessThan(-18);
  });

  it('turn toward the track on a flipped piece too', () => {
    const flipped = { ...stopped, flipped: true };
    const mesh = posed(flipped, 1);
    // The house is now on the +Z side, so the red arm reaches toward -Z.
    expect(Math.min(...armPoints(mesh, ...RED).map((p) => p.z))).toBeLessThan(-5);
  });

  it('are not made for other pieces', () => {
    expect(createSignalArms(row().pieces[0]!, paintMaterial)).toBeNull();
  });

  it('turn smoothly, and the turning never opens a bridge', () => {
    const lifts = new BridgeLifts();
    lifts.step(row(), FRAME_S);
    expect(lifts.share(signal)).toBe(0);
    const shares: number[] = [];
    for (let t = 0; t < SIGNAL_SECONDS + FRAME_S; t += FRAME_S) {
      lifts.step(row('stop'), FRAME_S);
      shares.push(lifts.share(stopped));
      expect(lifts.isOpen(stopped)).toBe(false);
    }
    expect(shares.at(-1)).toBe(1);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(shares.filter((share) => share > 0 && share < 1).length).toBeGreaterThan(5);
  });

  it('are drawn in 2D a quarter turn apart', () => {
    const go = drawSignal(signal, 0).getObjectByName('signal-post')!;
    const stop = drawSignal(stopped, 1).getObjectByName('signal-post')!;
    expect(go.rotation.z).toBeCloseTo(0);
    expect(stop.rotation.z).toBeCloseTo(-Math.PI / 2);
  });
});
