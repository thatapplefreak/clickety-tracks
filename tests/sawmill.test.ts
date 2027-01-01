// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { geometryFromTypeId } from '../src/catalog/geometry';
import { runSawmillAt } from '../src/editor/sawmill';
import { drawSawmill } from '../src/editor/sawmill-plan';
import type { EditorRuntime } from '../src/editor/runtime';
import {
  activeLayout,
  createWorkspace,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { placeObject } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import {
  BLADE,
  chuteTopAt,
  halfPose,
  isWhole,
  LANDED_S,
  LANE_YS_MM,
  logPose,
  pusherX,
  RESTING_S,
  RUN_S,
  SAW_Y_MM,
  SET_CAR_X_MM,
  TIP_ANGLE_RAD,
  TRAY,
  TRAY_LEVEL_S,
  TRAY_X_MM,
  trayShare,
} from '../src/layout/sawmill';
import type { Layout, PlacedPiece, TrainState } from '../src/layout/types';
import { batchMeshes } from '../src/render3d/batch';
import { paintMaterial } from '../src/render3d/materials';
import {
  createSawmillMoves,
  SawmillMoves,
  tipVehicle,
} from '../src/render3d/sawmillMoves';
import { createStructure } from '../src/render3d/structures';
import { consistPoses } from '../src/train/follower';
import { SawmillRuns, type LiveTrain } from '../src/train/sawmill';
import type { SimOptions } from '../src/train/sim';
import { CAR, ENGINE, FRAME_S, Table, TrackLayer, trainAt } from './train-layouts';

/** Ramps up to the dumper from both sides, and a straight at each peg. */
function millTrack(): TrackLayer {
  const track = new TrackLayer();
  track.first('mill', 'dest_sawmill');
  track.add('up', 'ramp_ascending', 'mill.a_upper', 'b');
  track.add('down', 'ramp_ascending', 'mill.b_upper', 'b');
  track.add('foot', 'straight_long', 'down.a', 'b');
  track.add('outer', 'straight_long', 'mill.a_lower', 'a');
  track.add('inner', 'straight_long', 'mill.a2_lower', 'a');
  return track;
}

const millIn = (layout: Layout) => layout.pieces.find(({ id }) => id === 'mill')!;
const loose = (
  id: string,
  pieceId: string,
  distanceMm: number,
  cars: TrainState['cars'] = [CAR],
) =>
  trainAt(id, pieceId, distanceMm, {
    direction: -1,
    cars,
    motion: 'stopped',
    speedMmS: 0,
  });

/** A table with a sawmill that runs as the editor runs it. */
class MillTable {
  readonly runs = new SawmillRuns();
  readonly table: Table;

  constructor(
    trains: TrainState[],
    options: SimOptions = {},
    layout = millTrack().layout(),
  ) {
    this.table = new Table(layout, trains, {
      isTipping: this.runs.isTipping,
      ...options,
    });
  }

  get mill() {
    return millIn(this.table.layout);
  }

  live(): LiveTrain[] {
    return this.table.trains.map((train, i) => ({
      train,
      history: this.table.histories[i]!,
    }));
  }

  start(options = {}) {
    return this.runs.start(this.table.layout, this.mill, this.live(), options);
  }

  step(): void {
    const seen = this.table.events.length;
    this.table.step();
    for (const event of this.table.events.slice(seen)) {
      if (event.type === 'dump') expect(this.start()).toBe('started');
    }
    this.runs.step(this.table.layout, this.live(), FRAME_S);
  }

  until(done: () => boolean, seconds = 30): void {
    for (let i = 0; i < seconds / FRAME_S; i += 1) {
      if (done()) return;
      this.step();
    }
    throw new Error(`Not reached in ${seconds} s`);
  }

  run() {
    return this.runs.runOf('mill');
  }
}

describe('a log on its way', () => {
  const landings = LANE_YS_MM.map((y) => ({ x: SET_CAR_X_MM, y, up: 13 }));
  const halves = (timeS: number) =>
    ([0, 1] as const).map((i) => halfPose(timeS, i, landings[i]!));

  it('tips the tray to the front and brings it level again', () => {
    expect(trayShare(0)).toBe(0);
    expect(trayShare(1.2)).toBeCloseTo(1);
    expect(trayShare(TRAY_LEVEL_S)).toBeCloseTo(0);
    const [start, tipped] = [logPose(0, 0, true), logPose(0.7, 0, true)];
    expect(tipped.y).toBeLessThan(start.y);
  });

  it.each([true, false])('moves without jumps, from a car: %s', (fromCar) => {
    let before = logPose(0, 0, fromCar);
    for (let t = 0.02; isWhole(t); t += 0.02) {
      const now = logPose(t, 0, fromCar);
      expect(Math.hypot(now.y - before.y, now.up - before.up)).toBeLessThan(6);
      // Never down through the chute.
      if (now.y > -27 && now.y < 24) {
        expect(now.up).toBeGreaterThan(chuteTopAt(now.y));
      }
      before = now;
    }
    // The halves take over where the log lies in the trough.
    for (const half of halves(2.3)) {
      expect(half.x).toBeCloseTo(before.x, 0);
      expect(half.y).toBeCloseTo(SAW_Y_MM, 0);
      expect(half.up).toBeCloseTo(before.up, 0);
    }
  });

  it('cuts it at the blade, and drops each half at its own peg', () => {
    for (let t = 2.3; t < LANDED_S; t += 0.02) {
      const [now, next] = [halves(t), halves(t + 0.02)];
      for (const i of [0, 1]) {
        const { x, y, up } = next[i]!;
        expect(Math.hypot(x - now[i]!.x, y - now[i]!.y, up - now[i]!.up)).toBeLessThan(8);
      }
      // Still together until the front of the log has reached the blade.
      if (now[0]!.x - 25 > BLADE.x + BLADE.radius) {
        expect(now[1]!.y - now[0]!.y).toBeLessThan(1);
      }
    }
    halves(LANDED_S).forEach((half, i) => {
      expect(half).toMatchObject(landings[i]!);
      expect(Math.abs(half.roll)).toBeCloseTo(Math.PI / 2);
    });
    // The pusher goes back for the next one.
    expect(pusherX(LANDED_S)).toBeLessThan(-80);
    expect(pusherX(RESTING_S)).toBeCloseTo(pusherX(0));
  });

  it('leaves a half in the trough when nothing can take it', () => {
    const { x, up } = halfPose(LANDED_S, 0, null);
    expect(x).toBeGreaterThan(-144);
    expect(up).toBeGreaterThan(40);
  });
});

describe('a train at the dumper', () => {
  it.each([
    ['up', 'down'],
    ['foot', 'up'],
  ])(
    'stops with its car in the tray, tips it, and goes on, from %s to %s',
    (from, to) => {
      const mill = new MillTable([trainAt('a', from, 90)]);
      mill.until(() => mill.run() !== null);
      const [, car] = consistPoses(
        mill.table.layout,
        mill.table.train('a'),
        mill.table.histories[0],
      );
      expect(Math.abs(car!.x - TRAY_X_MM)).toBeLessThan(1.5);
      expect(mill.run()!.cargo).toEqual({ trainId: 'a', index: 1 });
      let angle = 0;
      mill.until(() => {
        angle = Math.max(angle, mill.runs.cargoState('a', 1)!.angle);
        if (mill.runs.isTipping(mill.mill))
          expect(mill.table.train('a').speedMmS).toBe(0);
        return !mill.runs.isTipping(mill.mill);
      });
      expect(angle).toBeCloseTo(TIP_ANGLE_RAD, 1);
      expect(mill.runs.cargoState('a', 1)).toMatchObject({ angle: 0, empty: true });
      expect(mill.runs.cargoState('a', 0)).toBeNull();
      mill.until(() => mill.table.train('a').pieceId === to);
      mill.until(() => mill.run() === null);
      expect(mill.table.types().filter((type) => type === 'dump')).toHaveLength(1);
    },
  );

  it.each([45, 90, 150])('takes one car of a longer train at %i mm/s', (speedMmS) => {
    for (const from of ['before', 'foot']) {
      const track = millTrack();
      track.add('before', 'straight_long', 'up.a', 'b');
      const cars = [ENGINE, CAR, CAR];
      const train = trainAt('a', from, 200, { cars, speedMmS });
      const mill = new MillTable([train], {}, track.layout());
      mill.until(() => mill.run() !== null);
      expect(mill.run()!.cargo).toEqual({ trainId: 'a', index: 1 });
      mill.until(
        () => mill.table.train('a').pieceId === (from === 'foot' ? 'up' : 'down'),
      );
    }
  });

  it('runs an engine on its own through, as it has no log', () => {
    const mill = new MillTable([trainAt('a', 'up', 120, { cars: [ENGINE] })]);
    mill.until(() => mill.table.train('a').pieceId === 'down');
    expect(mill.table.types()).toEqual([]);
  });

  it('waits for a tipped tray to come down, then crosses', () => {
    const mill = new MillTable([trainAt('a', 'up', 150, { cars: [ENGINE] })]);
    expect(mill.start()).toBe('started');
    let held = false;
    mill.until(() => {
      const train = mill.table.train('a');
      const nose = train.pieceId === 'mill' ? train.distanceMm - 90 : -Infinity;
      if (mill.runs.isTipping(mill.mill)) {
        expect(nose).toBeLessThan(TRAY.fromMm);
        held ||= train.speedMmS === 0;
      }
      return train.pieceId === 'down';
    });
    expect(held).toBe(true);
    expect(mill.table.types()).toEqual([]);
  });
});

describe('a run started by hand', () => {
  it('uses a log and two cars of the sawmill when nothing is there', () => {
    const mill = new MillTable([]);
    expect(mill.start()).toBe('started');
    expect(mill.start()).toBe('running');
    const { cargo, lanes } = mill.run()!;
    expect(cargo).toBeNull();
    expect(lanes.map(({ kind, landing }) => [kind, landing!.y])).toEqual([
      ['set', -85],
      ['set', -41],
    ]);
    mill.until(() => mill.run() === null, RUN_S + 0.1);
  });

  it('stands its cars on the table when no track is joined to the pegs', () => {
    const track = new TrackLayer();
    track.first('mill', 'dest_sawmill');
    const mill = new MillTable([], {}, track.layout());
    mill.start();
    expect(mill.run()!.lanes).toMatchObject([{ standsAtMm: 0 }, { standsAtMm: 0 }]);
  });

  it('drops a half into a car of a train, and nothing onto an engine', () => {
    const mill = new MillTable([
      loose('car', 'outer', 20),
      loose('engine', 'inner', 20, [ENGINE]),
    ]);
    mill.start();
    mill.until(() => mill.run()!.timeS > LANDED_S + 0.5);
    const [outer, inner] = mill.run()!.lanes;
    expect(outer).toMatchObject({ kind: 'car', vehicle: { trainId: 'car', index: 0 } });
    expect(outer!.landing!.x).toBeCloseTo(-144 - 20 - 31);
    expect(outer!.landing!.y).toBeCloseTo(-85);
    expect(inner).toEqual({ kind: 'blocked', landing: null });
  });

  it('does not tip with an engine or a moving train in the tray', () => {
    const at = (cars: TrainState['cars'], options: Partial<TrainState>) =>
      new MillTable([trainAt('a', 'mill', 145, { routeId: 'upper', cars, ...options })]);
    const still = { motion: 'stopped', speedMmS: 0 } as const;
    expect(at([ENGINE], still).start()).toBe('busy');
    expect(at([CAR], {}).start()).toBe('busy');
    // Nothing moves while the table is paused.
    expect(
      at([{ ...CAR }], { distanceMm: 90 + TRAY_X_MM + 31 }).start({ paused: true }),
    ).toBe('started');
  });

  it('shows the end at once with reduced motion', () => {
    const mill = new MillTable([]);
    mill.start({ instant: true });
    expect(mill.run()!.timeS).toBe(RESTING_S);
    expect(mill.runs.isTipping(mill.mill)).toBe(false);
  });

  it('starts from the editor, with a message when something is in the way', () => {
    const layout = millTrack().layout();
    const show = vi.fn();
    const startSawmill = vi.fn<EditorRuntime['startSawmill']>(() => 'started');
    const app = { layout: () => layout, startSawmill, ui: { toast: { show } } };
    const tap = (id: string) =>
      runSawmillAt(app as unknown as Parameters<typeof runSawmillAt>[0], id);
    expect(tap('up')).toBe(false);
    expect(startSawmill).not.toHaveBeenCalled();
    expect(tap('mill')).toBe(true);
    expect(show).not.toHaveBeenCalled();
    startSawmill.mockReturnValue('busy');
    expect(tap('mill')).toBe(true);
    expect(show).toHaveBeenCalledOnce();
  });
});

describe('the moving parts in 3D', () => {
  const boxOf = (object: THREE.Object3D) => new THREE.Box3().setFromObject(object, true);

  it.each([false, true])(
    'tips to the saw and lands both halves, flipped: %s',
    (flipped) => {
      const piece = makePlacedPiece('dest_sawmill', { id: 'mill', x: 0, y: 0, flipped });
      const layout = { ...millTrack().layout(), pieces: [piece], connections: [] };
      const root = new THREE.Group();
      const moves = createSawmillMoves(piece, paintMaterial)!;
      root.add(createStructure(piece)!, moves);
      root.updateMatrixWorld(true);
      expect(batchMeshes(root)).toHaveLength(1);

      const runs = new SawmillRuns();
      const drawn = new SawmillMoves();
      drawn.adopt(root, [piece]);
      const show = () => {
        const moved = drawn.move((id) => runs.runOf(id));
        drawn.root.updateMatrixWorld(true);
        return moved;
      };
      const parts = (name: string) => {
        const found: THREE.Object3D[] = [];
        drawn.root.traverse((node) => {
          if (node.name === name && node.visible) found.push(node);
        });
        return found;
      };
      const until = (timeS: number) => {
        while (runs.runOf('mill')!.timeS < timeS) runs.step(layout, [], FRAME_S);
        show();
      };
      show();
      expect(parts('log')).toHaveLength(0);
      const level = boxOf(parts('tray')[0]!);
      runs.start(layout, piece, []);
      until(1.2);
      const tipped = boxOf(parts('tray')[0]!);
      expect(tipped.max.y).toBeGreaterThan(level.max.y);
      expect(tipped.min.y).toBeLessThan(level.min.y);
      // Pointers pick the tray where it is drawn.
      expect(boxOf(moves.getObjectByName('tray')!).max.y).toBeCloseTo(tipped.max.y, 3);
      expect([parts('log').length, parts('half').length]).toEqual([1, 0]);

      until(LANDED_S + 0.2);
      expect([parts('log').length, parts('half').length]).toEqual([0, 2]);
      const cars = parts('set-car').map(boxOf);
      const front = flipped ? -1 : 1;
      parts('half').forEach((half, i) => {
        const at = boxOf(half).getCenter(new THREE.Vector3());
        expect(at.z).toBeCloseTo(-front * LANE_YS_MM[i]!, 0);
        expect(cars[i]!.containsPoint(at)).toBe(true);
      });
      expect(Math.min(...cars.map(({ min }) => min.y))).toBeGreaterThanOrEqual(0);
      expect(show()).toBe(false);
    },
  );

  it.each([
    [0, false],
    [0.7, true],
  ])('tips a car to the saw side, turned %f, flipped: %s', (rotation, flipped) => {
    const piece = makePlacedPiece('dest_sawmill', { x: 30, y: 40, rotation, flipped });
    const toWorld = (y: number, up: number) => {
      const side = (flipped ? -1 : 1) * y;
      const x = TRAY_X_MM * Math.cos(rotation) - side * Math.sin(rotation) + 30;
      const z = TRAY_X_MM * Math.sin(rotation) + side * Math.cos(rotation) + 40;
      return new THREE.Vector3(x, up, -z);
    };
    const car = new THREE.Object3D();
    car.position.copy(toWorld(55, 95));
    tipVehicle(car, piece, TIP_ANGLE_RAD);
    const front = toWorld(-85, 0).sub(toWorld(55, 0)).normalize();
    expect(car.position.clone().sub(toWorld(55, 95)).dot(front)).toBeGreaterThan(15);
    expect(car.position.y).toBeLessThan(95);
  });
});

describe('the sawmill in 2D', () => {
  const draw = (timeS: number | null, flipped = false) => {
    const piece = makePlacedPiece('dest_sawmill', { id: 'mill', x: 0, y: 0, flipped });
    const layout = { ...millTrack().layout(), pieces: [piece], connections: [] };
    const runs = new SawmillRuns();
    if (timeS !== null) {
      runs.start(layout, piece, []);
      runs.step(layout, [], timeS);
    }
    const group = drawSawmill(piece, runs.runOf('mill'), 20);
    return (name: string) => group.children.filter((child) => child.name === name);
  };
  const heightOf = ([mesh]: THREE.Object3D[]) =>
    (mesh as THREE.Mesh<THREE.PlaneGeometry>).geometry.parameters.height;

  it('shows a level tray at rest, and a narrower one when tipped', () => {
    const rest = draw(null);
    expect(['log', 'half', 'set-car'].flatMap((name) => rest(name))).toEqual([]);
    expect(heightOf(draw(1.2)('tray'))).toBeLessThan(heightOf(rest('tray')) * 0.7);
  });

  it.each([false, true])(
    'shows the log, then a half in each car, flipped: %s',
    (flip) => {
      const side = flip ? -1 : 1;
      const early = draw(1.2, flip);
      expect([early('log').length, early('half').length]).toEqual([1, 0]);
      const late = draw(LANDED_S + 0.5, flip);
      expect([late('log').length, late('half').length]).toEqual([0, 2]);
      for (const name of ['half', 'set-car']) {
        late(name).forEach(({ position }, i) => {
          expect(position.x).toBeCloseTo(SET_CAR_X_MM);
          expect(position.y).toBeCloseTo(side * LANE_YS_MM[i]!);
        });
      }
    },
  );
});

describe('saves from before the saw had two pegs at one end', () => {
  /** The first sawmill: one low track along the whole front, with a peg at each end. */
  function oldGeometry(): PlacedPiece['geometry'] {
    const now = geometryFromTypeId('dest_sawmill');
    const [aUpper, bUpper, aLower] = now.connectors;
    return {
      ...now,
      connectors: [
        aLower!,
        { ...aLower!, id: 'b_lower', x: 144, heading: 0 },
        aUpper!,
        bUpper!,
      ],
      routes: [
        {
          id: 'lower',
          from: 'a_lower',
          to: 'b_lower',
          via: 'through',
          segments: [{ kind: 'line', x1: -144, y1: -85, x2: 144, y2: -85 }],
        },
        now.routes[0]!,
      ],
    };
  }

  function oldSave(): { layout: Layout; json: unknown } {
    const track = new TrackLayer();
    track.first('mill', 'dest_sawmill');
    track.pieces[0] = { ...track.pieces[0]!, geometry: oldGeometry() };
    track.add('west', 'straight_long', 'mill.a_lower', 'a');
    track.add('east', 'straight_long', 'mill.b_lower', 'a');
    track.add('up', 'ramp_ascending', 'mill.a_upper', 'b');
    const layout = placeObject(track.layout(), 'water_tower_yellow', 20, -130);
    return { layout, json: JSON.parse(serializeWorkspace(createWorkspace(layout))) };
  }

  it('opens, and drops only the joint at the peg that is gone', () => {
    const { layout: before, json } = oldSave();
    expect(JSON.stringify(json)).toContain('b_lower');
    const after = activeLayout(parseWorkspace(json));
    expect(millIn(after).geometry).toEqual(geometryFromTypeId('dest_sawmill'));
    expect(after.connections).toEqual(
      before.connections.filter(({ aConnectorId }) => aConnectorId !== 'b_lower'),
    );
    expect(after.connections).toHaveLength(2);
    // Every piece stays where it was, also the one that is no longer joined.
    const places = ({ pieces }: Layout) =>
      pieces.map(({ id, x, y, z, rotation }) => ({ id, x, y, z, rotation }));
    expect(places(after)).toEqual(places(before));
    // It opens the same way once saved again.
    const again = JSON.parse(serializeWorkspace(createWorkspace(after))) as unknown;
    expect(activeLayout(parseWorkspace(again))).toEqual(after);
  });

  it('leaves a tower that held on to the old front track where it stands', () => {
    const { layout: before, json } = oldSave();
    expect(before.objects[0]!.attachedTo).toMatchObject({ pieceId: 'mill' });
    const [tower] = activeLayout(parseWorkspace(json)).objects;
    expect(tower!.attachedTo).toBeUndefined();
    expect([tower!.x, tower!.y]).toEqual([before.objects[0]!.x, before.objects[0]!.y]);
  });
});
