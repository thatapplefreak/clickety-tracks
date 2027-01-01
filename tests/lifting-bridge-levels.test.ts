// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { getPieceType } from '../src/catalog/catalog';
import {
  LIFTING_BRIDGE_HUT_MM,
  LIFTING_BRIDGE_LOWER_X_MM,
  LIFTING_BRIDGE_SIGNS,
  LIFTING_BRIDGE_WIDTH_MM,
} from '../src/catalog/dimensions';
import { buildingGrounds, geometryOf } from '../src/catalog/geometry';
import { drawLiftSpan } from '../src/editor/lift-span';
import { pieceAt } from '../src/editor/pick';
import { rebuildConnections } from '../src/layout/connections';
import {
  activeLayout,
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { placeObject } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import type { Layout, PlacedPiece } from '../src/layout/types';
import { validateLayout } from '../src/layout/validate';
import { createLiftSpan, createStopSigns, LiftSpans } from '../src/render3d/liftSpan';
import { paintMaterial } from '../src/render3d/materials';
import { createStructure } from '../src/render3d/structures';
import { createTrackMesh } from '../src/render3d/trackMesh';
import { consistPoses } from '../src/train/follower';
import { oldLiftingBridge, Table, TrackLayer, trainAt } from './train-layouts';

const ACROSS = Math.PI / 2;

/** Both tracks of a bridge, with level track at all four ends. */
function bothLevels(raised: boolean): Layout {
  const track = new TrackLayer();
  track.first('bridge', 'bridge_lifting');
  track.add('west', 'straight_long', 'bridge.a', 'a');
  track.add('east', 'straight_long', 'bridge.b', 'b');
  track.add('south', 'straight_long', 'bridge.a_lower', 'b');
  track.add('north', 'straight_long', 'bridge.b_lower', 'b');
  const layout = track.layout();
  return {
    ...layout,
    pieces: layout.pieces.map((piece) =>
      piece.id === 'bridge' && raised ? { ...piece, raised } : piece,
    ),
  };
}

const layoutOf = (...pieces: PlacedPiece[]): Layout => ({
  ...emptyLayout('Bridge'),
  trains: [],
  pieces,
  connections: rebuildConnections(pieces),
});

const reload = (layout: Layout): Layout =>
  activeLayout(parseWorkspace(JSON.parse(serializeWorkspace(createWorkspace(layout)))));

const ends = (piece: PlacedPiece) =>
  geometryOf(piece).connectors.map(({ id, x, y, z, gender }) => [id, x, y, z, gender]);

/** The deck has its peg at the hut's end, `a`, as on the real piece. */
const DECK_ENDS = [
  ['a', -108, 0, 64, 'male'],
  ['b', 108, 0, 64, 'female'],
];
/** Bridges placed before that had the socket there. */
const OLD_ENDS = [
  ['a', -108, 0, 64, 'female'],
  ['b', 108, 0, 64, 'male'],
];
const LOWER_ENDS = [
  ['a_lower', 27, -27, 0, 'female'],
  ['b_lower', 27, 27, 0, 'female'],
];
const ALL_ENDS = [...DECK_ENDS, ...LOWER_ENDS];

describe('the two levels of the lifting bridge', () => {
  it('has its peg at the hut, and sockets under it', () => {
    expect(ends(makePlacedPiece('bridge_lifting'))).toEqual(ALL_ENDS);
    expect(getPieceType('bridge_lifting').routes.map(({ id }) => id)).toEqual([
      'through',
      'lower',
    ]);
  });

  it('joins track at all four ends without a complaint', () => {
    const layout = bothLevels(false);
    expect(rebuildConnections(layout.pieces)).toHaveLength(4);
    const codes = validateLayout(layout).map(({ code }) => code);
    expect(codes).not.toContain('overlap');
    expect(codes).not.toContain('gender_mismatch');
  });

  it.each([false, true])(
    'lets a train through on the lower track, in both directions (raised: %s)',
    (raised) => {
      for (const safeRunning of [false, true]) {
        for (const [from, to] of [
          ['south', 'north'],
          ['north', 'south'],
        ] as const) {
          const table = new Table({ ...bothLevels(raised), safeRunning }, [
            trainAt('t', from, 100),
          ]);
          let under = false;
          table.until(() => {
            const train = table.train('t');
            under ||= train.pieceId === 'bridge' && train.routeId === 'lower';
            return train.pieceId === to;
          });
          expect(under).toBe(true);
          expect(table.events).toEqual([]);
          for (const pose of consistPoses(table.layout, table.train('t'))) {
            expect(pose.z).toBeCloseTo(0);
          }
        }
      }
    },
  );

  it('lets trains pass over and under at once', () => {
    for (const safeRunning of [false, true]) {
      const table = new Table({ ...bothLevels(false), safeRunning }, [
        // The peg of `west` points away from the bridge, so it runs a to b backwards.
        trainAt('over', 'west', 216 - 60, { direction: -1 }),
        trainAt('under', 'south', 90),
      ]);
      let together = false;
      table.until(() => {
        const on = (id: string) => table.train(id).pieceId === 'bridge';
        together ||= on('over') && on('under');
        return table.train('over').pieceId === 'east';
      });
      expect(together).toBe(true);
      expect(table.events).toEqual([]);
    }
  });

  it('picks the deck where it crosses the lower track, and the hut beside it', () => {
    const bridge = makePlacedPiece('bridge_lifting', { id: 'bridge', x: 0, y: 0 });
    const { fromX, toX, fromY, toY } = LIFTING_BRIDGE_HUT_MM;
    const x = (fromX + toX) / 2;
    const y = (fromY + toY) / 2;
    expect(pieceAt([bridge], x, y)?.id).toBe('bridge');
    expect(pieceAt([bridge], x, -y)).toBeNull();
    // A flip swaps the ends of the lower track, and the hut stays where it is drawn.
    const flipped = { ...bridge, flipped: true };
    expect(pieceAt([flipped], x, y)?.id).toBe('bridge');
    expect(pieceAt([flipped], x, -y)).toBeNull();
    expect(buildingGrounds(bridge)).toHaveLength(2);
  });
});

describe('the model', () => {
  const bridge = makePlacedPiece('bridge_lifting', { id: 'bridge', x: 0, y: 0 });
  const boxOf = (object: THREE.Object3D) => new THREE.Box3().setFromObject(object, true);

  /** Whether any wood or paint is at this height above a point of the table. */
  const hits = (object: THREE.Object3D, x: number, y: number, below: number) => {
    object.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(
      new THREE.Vector3(x, below, -y),
      new THREE.Vector3(0, -1, 0),
    );
    return ray.intersectObject(object, true).map(({ point }) => point.y);
  };

  it('has one base from end to end, with nothing below the table', () => {
    const whole = new THREE.Group().add(
      createTrackMesh(bridge, paintMaterial),
      createStructure(bridge)!,
    );
    expect(boxOf(whole).min.y).toBeGreaterThan(-0.01);
    for (let x = -106; x <= 106; x += 4) {
      // Just inside the front edge, clear of the sockets.
      if (Math.abs(x - LIFTING_BRIDGE_LOWER_X_MM) < 10) continue;
      const foot = hits(whole, x, -LIFTING_BRIDGE_WIDTH_MM / 2 + 0.7, 11.99 + 1);
      expect(foot.length, `x ${x}`).toBeGreaterThan(0);
    }
  });

  it('has a pitched roof with its ridge along the deck', () => {
    const body = createStructure(bridge)!;
    const { fromX, toX, fromY, toY } = LIFTING_BRIDGE_HUT_MM;
    const middle = (fromY + toY) / 2;
    const roofAt = (x: number, y: number) => hits(body, x, y, 300)[0]!;
    const ridge = roofAt((fromX + toX) / 2, middle);
    for (const x of [fromX + 2, toX - 2]) expect(roofAt(x, middle)).toBeCloseTo(ridge, 0);
    for (const y of [fromY + 2, toY - 2]) {
      expect(roofAt((fromX + toX) / 2, y)).toBeLessThan(ridge - 10);
    }
  });

  it('has a sign on the deck to the right of a train at each end', () => {
    const [near, far] = LIFTING_BRIDGE_SIGNS;
    // Coming from -X the right is -Y, and from +X it is +Y.
    expect(near.x).toBeLessThan(-80);
    expect(near.y).toBeLessThan(0);
    expect(far.x).toBeGreaterThan(70);
    expect(far.y).toBeGreaterThan(0);
    for (const { y } of [near, far]) {
      // On the deck, and clear of a train 32 mm wide.
      expect(Math.abs(y) + 4.4).toBeLessThanOrEqual(LIFTING_BRIDGE_WIDTH_MM / 2);
      expect(Math.abs(y) - 4.4).toBeGreaterThan(16);
    }
  });

  it('swings the signs across the track as the span goes up', () => {
    const root = new THREE.Group().add(
      createLiftSpan(bridge, paintMaterial)!,
      ...createStopSigns(bridge, paintMaterial),
    );
    const spans = new LiftSpans();
    spans.adopt(root, [bridge]);
    const signs = spans.root.children.slice(1);
    expect(signs).toHaveLength(2);
    const boxesAt = (share: number) => {
      spans.turn(() => share);
      spans.root.updateMatrixWorld(true);
      return signs.map(boxOf);
    };
    for (const box of boxesAt(0)) {
      expect(Math.min(Math.abs(box.min.z), Math.abs(box.max.z))).toBeGreaterThan(16);
    }
    for (const box of boxesAt(1)) {
      expect(box.min.z).toBeLessThan(-10);
      expect(box.max.z).toBeGreaterThan(10);
      expect(box.max.x - box.min.x).toBeLessThan(10);
    }
  });

  it('draws the 2D span and signs over the lower track', () => {
    const drawn = drawLiftSpan(bridge, 0, false)!;
    expect(drawn.position.z).toBeGreaterThan(60);
    expect(drawn.children.filter((part) => part.name === 'stop-sign')).toHaveLength(2);
  });
});

describe('layouts saved with the first lifting bridge', () => {
  const under = (x: number, typeId = 'straight_long') =>
    makePlacedPiece(typeId, { id: 'low', x, y: 0, rotation: ACROSS });

  it('gives a bridge its lower track when nothing is in the way', () => {
    const old = oldLiftingBridge({ id: 'bridge', raised: true });
    const east = makePlacedPiece('straight_long', { id: 'east', x: 216, y: 0, z: 64 });
    const before = { ...layoutOf({ ...old, raised: true }, east) };
    const after = reload(before);
    // It keeps the ends of its deck, so the joint at its peg still holds.
    expect(ends(after.pieces[0]!)).toEqual([...OLD_ENDS, ...LOWER_ENDS]);
    expect(after.pieces[0]).toMatchObject({ x: 0, y: 0, z: 0, raised: true });
    expect(after.connections).toEqual(before.connections);
    expect(after.pieces[1]).toEqual(before.pieces[1]);
    expect(reload(after)).toEqual(after);
  });

  it.each([-1, 1])('keeps separate track under it, and its joints (turn %s)', (turn) => {
    const bridge = oldLiftingBridge({ id: 'bridge', rotation: turn > 0 ? 0 : Math.PI });
    const low = under(21 * turn);
    const next = makePlacedPiece('straight_long', {
      id: 'next',
      x: low.x,
      y: 216,
      rotation: ACROSS,
    });
    const before = layoutOf(bridge, low, next);
    expect(before.connections).toHaveLength(1);
    const after = reload(before);
    expect(after).toEqual(before);
    expect(validateLayout(after).map(({ code }) => code)).not.toContain('overlap');

    const table = new Table(after, [trainAt('t', 'low', 80)]);
    table.until(() => table.train('t').pieceId === 'next');
    expect(table.events).toEqual([]);

    // The model leaves the opening free, so nothing is drawn twice.
    const body = createStructure(after.pieces[0]!)!;
    const ray = new THREE.Raycaster(
      new THREE.Vector3(21, 50, 0),
      new THREE.Vector3(0, -1, 0),
    );
    expect(ray.intersectObject(body)).toHaveLength(0);
  });

  it('keeps it as it was for an object, or a loose end close by', () => {
    const bridge = oldLiftingBridge({ id: 'bridge' });
    const withTree = placeObject(layoutOf(bridge), 'tree', 27, 0);
    expect(ends(reload(withTree).pieces[0]!)).toEqual(OLD_ENDS);
    const close = makePlacedPiece('straight_long', {
      id: 'close',
      x: 27,
      y: 27 + 10 + 108,
      rotation: ACROSS,
    });
    expect(ends(reload(layoutOf(bridge, close)).pieces[0]!)).toEqual(OLD_ENDS);
  });

  it('saves old and new bridges side by side, in either order', () => {
    const old = oldLiftingBridge({ id: 'old', x: 0, y: 0 });
    const low = under(21);
    const whole = makePlacedPiece('bridge_lifting', { id: 'whole', x: 0, y: 400 });
    const south = makePlacedPiece('straight_long', {
      id: 'south',
      x: 27,
      y: 400 - 27 - 108,
      rotation: ACROSS,
    });
    for (const pieces of [
      [old, low, whole, south],
      [whole, south, old, low],
    ]) {
      const before = layoutOf(...pieces);
      expect(before.connections).toHaveLength(1);
      expect(reload(before)).toEqual(before);
    }
  });
});
