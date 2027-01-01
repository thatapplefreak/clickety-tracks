// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TRACK_WIDTH_MM } from '../src/catalog/dimensions';
import { geometryOf } from '../src/catalog/geometry';
import {
  createEmptyWorkspace,
  deletePiece,
  dropPiece,
  flipRamp,
  replaceLayout,
  updatePiece,
} from '../src/commands/workspace';
import { createEditor3D } from '../src/editor/editor3d';
import { EditorRuntime } from '../src/editor/runtime';
import { elevationAt } from '../src/geometry/elevatedRoute';
import { routeLength, sampleCenterline, sampleRoute } from '../src/geometry/paths';
import { transformSegments } from '../src/geometry/pose';
import {
  activeLayout,
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import {
  addScenery,
  coversTrack,
  detachObjectsForPiece,
  duplicateObject,
  findTrackSnapForObject,
  MAGNET_SNAP_MM,
  MAGNET_UNSNAP_MM,
  moveObject,
  OBJECT_PRESETS,
  placeObject,
  setObjectRotation,
  syncAttachedObjects,
} from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import type { Layout, PlacedPiece, SceneObject } from '../src/layout/types';
import { createSceneObject, objectHeightMm } from '../src/render3d/scenery';
import { DEFAULT_PREFS, savePrefs } from '../src/ui/prefs';

// WebGL is not available here. One screen pixel is one millimetre.
vi.mock('../src/editor/scene', () => ({
  TrackScene: class {
    fitLayout(): void {}
    refitOnResize(): void {}
    resize(): void {}
    render(): void {}
    panByPixels(): void {}
    zoomAt(): void {}
    screenToWorld(x: number, y: number) {
      return { x, y };
    }
  },
}));
vi.mock('../src/editor/scene3d', () => ({
  TrackScene3D: class {
    fitLayout(): void {}
    resize(): void {}
    render(): void {}
  },
}));

const TOWER = OBJECT_PRESETS.find((preset) => preset.id === 'water_tower_yellow')!;
/** From the middle of the track to the middle of a tower against its side. */
const FLUSH_MM = TRACK_WIDTH_MM / 2 + TOWER.depthMm / 2;

const layoutOf = (...pieces: PlacedPiece[]): Layout => ({
  ...emptyLayout('Test'),
  pieces,
});
const straight = (pose: Partial<PlacedPiece> = {}) =>
  makePlacedPiece('straight_long', { id: 'host', x: 0, y: 0, ...pose });
const towerOf = (layout: Layout): SceneObject => layout.objects.at(-1)!;
const withTower = (piece: PlacedPiece, x: number, y: number) =>
  placeObject(layoutOf(piece), 'water_tower_yellow', x, y);

/** Expect the front edge of the tower to be flat against the side of its track. */
function expectFlush(layout: Layout): void {
  const tower = towerOf(layout);
  const host = layout.pieces.find((piece) => piece.id === tower.attachedTo?.pieceId)!;
  expect(host).toBeDefined();
  const route = geometryOf(host).routes[0]!;
  const segments = transformSegments(host, route.segments);
  const along = tower.attachedTo!.alongMm!;
  const { position, heading } = sampleRoute(segments, along);
  // Local -Y is the front edge, so this is the way the tower faces.
  const face = { x: Math.sin(tower.rotation), y: -Math.cos(tower.rotation) };
  expect(tower.x + face.x * FLUSH_MM).toBeCloseTo(position.x, 5);
  expect(tower.y + face.y * FLUSH_MM).toBeCloseTo(position.y, 5);
  expect(Math.sin(tower.rotation - heading)).toBeCloseTo(0, 5);
  const deck = elevationAt(host, along / routeLength(segments), 0, route);
  expect(tower.z).toBeCloseTo(Math.max(0, deck), 5);
}

describe('snapping the yellow water tower', () => {
  it('has a base of its real size and is the only object with magnets', () => {
    expect(TOWER).toMatchObject({ widthMm: 80, depthMm: 68 });
    const magnetic = OBJECT_PRESETS.filter((preset) => preset.attachMode);
    expect(magnetic.map((preset) => preset.id)).toEqual(['water_tower_yellow']);
  });

  it.each([
    [1, 50, 0],
    [-1, -50, Math.PI],
  ] as const)('goes flush against side %i of straight track', (side, y, rotation) => {
    const layout = withTower(straight(), 20, y);
    const tower = towerOf(layout);
    expect(tower.attachedTo).toMatchObject({ pieceId: 'host', side });
    expect(tower.x).toBeCloseTo(20);
    expect(tower.y).toBeCloseTo(side * FLUSH_MM);
    expect(tower.z).toBe(0);
    expect(tower.rotation).toBeCloseTo(rotation);
    expectFlush(layout);
    expect(coversTrack(layout, tower)).toBe(false);
  });

  it.each(['curve_large', 'curve_small'])('follows the tangent of a %s', (typeId) => {
    const curve = makePlacedPiece(typeId, { id: 'host', x: 0, y: 0, rotation: 0.4 });
    const segments = transformSegments(curve, geometryOf(curve).routes[0]!.segments);
    const length = routeLength(segments);
    for (const part of [0.25, 0.5, 0.8]) {
      for (const side of [1, -1] as const) {
        const { position, heading } = sampleRoute(segments, length * part);
        const layout = withTower(
          curve,
          position.x - Math.sin(heading) * 50 * side,
          position.y + Math.cos(heading) * 50 * side,
        );
        const { attachedTo } = towerOf(layout);
        expect(attachedTo).toMatchObject({ pieceId: 'host', side });
        // The route is searched in steps of 4 mm.
        expect(Math.abs(attachedTo!.alongMm! - length * part)).toBeLessThan(2);
        expectFlush(layout);
      }
    }
  });

  it('takes the height of raised and sloping track', () => {
    expect(towerOf(withTower(straight({ z: 64 }), 0, 50)).z).toBeCloseTo(64);
    const ramp = makePlacedPiece('ramp_ascending', { id: 'host', x: 0, y: 0 });
    const points = sampleCenterline(
      transformSegments(ramp, geometryOf(ramp).routes[0]!.segments),
      8,
    );
    const middle = points[Math.floor(points.length / 2)]!;
    const layout = withTower(ramp, middle.x, middle.y + 50);
    expect(towerOf(layout).z).toBeGreaterThan(5);
    expectFlush(layout);
  });

  it('picks the nearest of several pieces', () => {
    const layout = placeObject(
      layoutOf(straight({ id: 'far', y: 100 }), straight({ id: 'near' })),
      'water_tower_yellow',
      0,
      45,
    );
    expect(towerOf(layout).attachedTo!.pieceId).toBe('near');
  });

  it('snaps only within the snap distance', () => {
    const layout = layoutOf(straight());
    expect(findTrackSnapForObject(layout, TOWER, 0, MAGNET_SNAP_MM - 0.1)).not.toBeNull();
    expect(findTrackSnapForObject(layout, TOWER, 0, MAGNET_SNAP_MM + 0.1)).toBeNull();
    expect(findTrackSnapForObject(layout, TOWER, 0, 50, 40)).toBeNull();
    const free = towerOf(withTower(straight(), 0, 200));
    expect(free).toMatchObject({ x: 0, y: 200, z: 0, rotation: 0 });
    expect(free).not.toHaveProperty('attachedTo');
  });

  it('does not snap to a side that is off the table', () => {
    // The table ends at y = 400.
    const layout = layoutOf(straight({ y: 360 }));
    expect(findTrackSnapForObject(layout, TOWER, 0, 390)).toBeNull();
    expect(findTrackSnapForObject(layout, TOWER, 0, 330)).not.toBeNull();
  });

  it.each([false, true])(
    'snaps only to the open side of a building with its own track, flipped %s',
    (flipped) => {
      const towerSide = flipped ? -1 : 1;
      for (const typeId of ['dest_water_tower', 'dest_signal_house']) {
        for (const rotation of [0, 2.3]) {
          const host = makePlacedPiece(typeId, {
            id: 'host',
            x: 0,
            y: 0,
            rotation,
            flipped,
          });
          const beside = (side: number) =>
            withTower(
              host,
              -Math.sin(rotation) * 50 * side,
              Math.cos(rotation) * 50 * side,
            );
          expect(towerOf(beside(towerSide))).not.toHaveProperty('attachedTo');
          expect(towerOf(beside(-towerSide)).attachedTo).toMatchObject({ side: -1 });
          expectFlush(beside(-towerSide));
        }
      }
      // The grain loader has wood on both sides.
      const loader = makePlacedPiece('dest_grain_mill', { x: 0, y: 0, flipped });
      for (const y of [-50, 50]) {
        expect(towerOf(withTower(loader, 0, y))).not.toHaveProperty('attachedTo');
      }
    },
  );

  it('does not reach into a building from the track joined to it', () => {
    const building = makePlacedPiece('dest_water_tower', { x: 0, y: 0 });
    const buildingEnd = geometryOf(building).connectors[1]!.x;
    const next = straight({ x: buildingEnd + 108 });
    const layout = layoutOf(building, next);
    const half = TOWER.widthMm / 2;
    const at = (x: number, y: number) => findTrackSnapForObject(layout, TOWER, x, y);
    expect(at(buildingEnd + half - 10, 50)).toBeNull();
    expect(at(buildingEnd + half + 1, 50)?.attachedTo.pieceId).toBe('host');
    expect(at(buildingEnd + half - 10, -50)?.attachedTo.pieceId).toBe('host');
  });

  it('leaves other objects and ready-made scenery where they are put', () => {
    const red = towerOf(placeObject(layoutOf(straight()), 'water_tower', 0, 50));
    expect(red).toMatchObject({ x: 0, y: 50 });
    expect(red).not.toHaveProperty('attachedTo');
    const ready = addScenery(layoutOf(straight()), [['water_tower_yellow', 0, 50]]);
    expect(towerOf(ready)).toMatchObject({ x: 0, y: 50 });
    expect(towerOf(ready)).not.toHaveProperty('attachedTo');
  });
});

describe('moving an attached tower', () => {
  const start = () => withTower(straight(), 0, 50);
  const move = (layout: Layout, x: number, y: number) =>
    moveObject(layout, towerOf(layout).id, x, y);

  it('slides along its track and changes side', () => {
    const slid = move(start(), 40, 60);
    expect(towerOf(slid).x).toBeCloseTo(40);
    expectFlush(slid);
    const across = move(slid, 40, -30);
    expect(towerOf(across).attachedTo!.side).toBe(-1);
    expectFlush(across);
  });

  it('holds on between the snap and unsnap distances, then comes off', () => {
    const held = move(start(), 0, MAGNET_UNSNAP_MM - 1);
    expect(towerOf(held).y).toBeCloseTo(FLUSH_MM);
    const off = towerOf(move(held, 0, MAGNET_UNSNAP_MM + 1));
    expect(off).toMatchObject({ x: 0, y: MAGNET_UNSNAP_MM + 1, z: 0 });
    expect(off).not.toHaveProperty('attachedTo');
    // A free one does not attach at the distance where an attached one holds on.
    const free = withTower(straight(), 0, 200);
    expect(towerOf(move(free, 0, MAGNET_UNSNAP_MM - 1)).attachedTo).toBeUndefined();
  });

  it('comes down to the table when pulled off raised track', () => {
    const raised = withTower(straight({ z: 64 }), 0, 50);
    expect(towerOf(move(raised, 0, 200))).toMatchObject({ y: 200, z: 0 });
  });

  it('comes off when it is turned, but not when set to the angle it has', () => {
    const layout = start();
    const { id, rotation } = towerOf(layout);
    expect(towerOf(setObjectRotation(layout, id, rotation)).attachedTo).toBeDefined();
    const turned = towerOf(setObjectRotation(layout, id, 1));
    expect(turned.attachedTo).toBeUndefined();
    expect(turned.rotation).toBeCloseTo(1);
  });

  it('attaches a copy to the same track', () => {
    const layout = start();
    const copied = duplicateObject(layout, towerOf(layout).id);
    expect(copied.objects).toHaveLength(2);
    expect(towerOf(copied).id).not.toBe(towerOf(layout).id);
    expect(towerOf(copied).attachedTo!.pieceId).toBe('host');
    expectFlush(copied);
  });
});

describe('editing the host track', () => {
  const docWith = (piece: PlacedPiece, x: number, y: number) =>
    createWorkspace(withTower(piece, x, y));

  it('moves and turns the tower with the piece', () => {
    const before = docWith(straight(), 30, 50);
    const moved = activeLayout(updatePiece(before, 'host', { x: 100, y: -80 }));
    expect(towerOf(moved).x).toBeCloseTo(130);
    expect(towerOf(moved).y).toBeCloseTo(FLUSH_MM - 80);
    expectFlush(moved);

    const turned = activeLayout(updatePiece(before, 'host', { rotation: Math.PI / 2 }));
    expect(towerOf(turned).x).toBeCloseTo(-FLUSH_MM);
    expect(towerOf(turned).y).toBeCloseTo(30);
    expect(towerOf(turned).rotation).toBeCloseTo(Math.PI / 2);
    expectFlush(turned);
  });

  it('raises the tower with the piece', () => {
    const raised = activeLayout(
      updatePiece(docWith(straight(), 0, 50), 'host', { z: 64 }),
    );
    expect(towerOf(raised).z).toBeCloseTo(64);
  });

  it('mirrors the tower with a flipped curve and back again', () => {
    const curve = makePlacedPiece('curve_large', { id: 'host', x: 0, y: 0 });
    const route = geometryOf(curve).routes[0]!;
    const { position, heading } = sampleRoute(route.segments, 60);
    const before = docWith(
      curve,
      position.x - Math.sin(heading) * 50,
      position.y + Math.cos(heading) * 50,
    );
    const flipped = updatePiece(before, 'host', { flipped: true });
    const from = towerOf(activeLayout(before));
    const to = towerOf(activeLayout(flipped));
    expect(to.attachedTo).toEqual(from.attachedTo);
    // A flip mirrors the piece across its own X axis, and the tower with it.
    expect(to.x).toBeCloseTo(from.x);
    expect(to.y).toBeCloseTo(-from.y);
    expectFlush(activeLayout(flipped));
    const back = towerOf(activeLayout(updatePiece(flipped, 'host', { flipped: false })));
    expect(back.x).toBeCloseTo(from.x);
    expect(back.y).toBeCloseTo(from.y);
    expect(back.rotation).toBeCloseTo(from.rotation);
  });

  it('follows the slope of a flipped ramp', () => {
    const ramp = makePlacedPiece('ramp_ascending', { id: 'host', x: 0, y: 0 });
    const { position } = sampleRoute(geometryOf(ramp).routes[0]!.segments, 30);
    const before = docWith(ramp, position.x, position.y + 50);
    const after = flipRamp(before, 'host');
    expect(towerOf(activeLayout(after)).z).not.toBeCloseTo(
      towerOf(activeLayout(before)).z,
      0,
    );
    expectFlush(activeLayout(after));
  });

  it('follows a dropped piece', () => {
    const layout = withTower(straight(), 0, 50);
    const pieces = layout.pieces.map((piece) => ({ ...piece, x: 90, y: 40 }));
    const dropped = activeLayout(dropPiece(createWorkspace(layout), 'host', pieces));
    expect(towerOf(dropped).x).toBeCloseTo(90);
    expectFlush(dropped);
  });

  it('stands the tower on the table when the piece is deleted', () => {
    const before = docWith(straight({ z: 64 }), 30, 50);
    const after = activeLayout(deletePiece(before, 'host'));
    expect(after.pieces).toHaveLength(0);
    expect(after.objects).toHaveLength(1);
    expect(towerOf(after)).toMatchObject({ x: 30, z: 0 });
    expect(towerOf(after).y).toBeCloseTo(FLUSH_MM);
    expect(towerOf(after)).not.toHaveProperty('attachedTo');
  });

  it('changes only what is attached to the named piece', () => {
    const layout = placeObject(
      layoutOf(straight(), straight({ id: 'other', y: 250 })),
      'water_tower_yellow',
      0,
      50,
    );
    expect(syncAttachedObjects(layout, 'other')).toBe(layout);
    expect(syncAttachedObjects(layout, 'missing')).toBe(layout);
    expect(detachObjectsForPiece(layout, 'other')).toBe(layout);
    const detached = detachObjectsForPiece(layout, 'host');
    expect(towerOf(detached)).not.toHaveProperty('attachedTo');
    const doc = deletePiece(createWorkspace(layout), 'other');
    expect(towerOf(activeLayout(doc)).attachedTo!.pieceId).toBe('host');
  });
});

describe('saves', () => {
  const reload = (layout: Layout): Layout =>
    activeLayout(parseWorkspace(JSON.parse(serializeWorkspace(createWorkspace(layout)))));

  it('loads an old save unchanged, with the tower standing over track', () => {
    const old: SceneObject = {
      id: 'old',
      kind: 'building',
      name: 'Yellow water tower',
      x: 3,
      y: 40,
      z: 0,
      rotation: 0.5,
    };
    const loaded = reload({ ...layoutOf(straight()), objects: [old] });
    expect(loaded.objects).toStrictEqual([old]);
    // Editing the track leaves it alone too.
    const moved = updatePiece(createWorkspace(loaded), 'host', { x: 90 });
    expect(activeLayout(moved).objects).toStrictEqual([old]);
  });

  it('keeps an attachment', () => {
    const layout = withTower(straight(), 20, 50);
    expect(reload(layout).objects).toStrictEqual(layout.objects);
  });

  it('uses the middle of the piece when the distance along it is missing', () => {
    const layout = withTower(straight(), 40, 50);
    const objects = layout.objects.map((object) => ({
      ...object,
      attachedTo: { pieceId: 'host', side: 1 as const },
    }));
    const loaded = reload({ ...layout, objects });
    expect(towerOf(syncAttachedObjects(loaded, 'host')).x).toBeCloseTo(0);
  });

  it('detaches a tower whose track is missing and refuses a bad side', () => {
    const layout = withTower(straight(), 0, 50);
    const loaded = towerOf(reload({ ...layout, pieces: [] }));
    expect(loaded).not.toHaveProperty('attachedTo');
    const bad = JSON.parse(serializeWorkspace(createWorkspace(layout)));
    bad.layouts[0].objects[0].attachedTo.side = 2;
    expect(() => parseWorkspace(bad)).toThrow();
  });
});

describe('the yellow water tower model', () => {
  it('stands on the table at its real size with two magnets facing the track', () => {
    const tower = towerOf(withTower(straight(), 0, 50));
    const group = createSceneObject(tower);
    group.updateMatrixWorld(true);
    const body = group.children[0]!;
    const box = new THREE.Box3().setFromObject(body);
    expect(box.min.y).toBeGreaterThanOrEqual(0);
    expect(objectHeightMm(tower)).toBeGreaterThan(134);
    expect(objectHeightMm(tower)).toBeLessThan(142);
    expect(box.max.x - box.min.x).toBeCloseTo(80, 0);

    // Only the magnets reach past the front edge of the base, by less than a millimetre.
    const position = (body as THREE.Mesh).geometry.getAttribute('position');
    const magnets = Array.from({ length: position.count }, (_, i) => ({
      x: position.getX(i),
      y: position.getY(i),
      z: position.getZ(i),
    })).filter((point) => point.z > TOWER.depthMm / 2 + 0.05);
    expect(magnets.some((point) => point.x < 0)).toBe(true);
    expect(magnets.some((point) => point.x > 0)).toBe(true);
    for (const point of magnets) {
      expect(Math.abs(Math.abs(point.x) - 20)).toBeLessThan(5);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(12);
      expect(point.z).toBeLessThan(TOWER.depthMm / 2 + 1);
    }
  });
});

describe('the editor', () => {
  let app: EditorRuntime;
  const tower = () => towerOf(app.layout());
  const pointer = (type: string, x: number, y: number, pointerId = 1) =>
    app.ui.canvas.dispatchEvent(
      new PointerEvent(type, { pointerId, clientX: x, clientY: y, bubbles: true }),
    );
  const click = (x: number, y: number) => {
    pointer('pointerdown', x, y);
    pointer('pointerup', x, y);
  };
  const press = (key: string) =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key }));

  beforeEach(async () => {
    localStorage.clear();
    savePrefs({ ...DEFAULT_PREFS, dismissedOnboarding: true });
    const root = document.createElement('div');
    document.body.replaceChildren(root);
    app = await EditorRuntime.create(root);
    app.start();
    app.ui.canvas.setPointerCapture = () => undefined;
    const layout = withTower(straight(), 0, 50);
    await app.commit(replaceLayout(createEmptyWorkspace(), layout), true);
    app.selectedId = null;
    app.drawUi();
  });

  it('attaches a tower placed with a click', () => {
    app.placingObjectId = 'water_tower_yellow';
    click(0, -60);
    expect(app.layout().objects).toHaveLength(2);
    expect(tower().attachedTo).toMatchObject({ pieceId: 'host', side: -1 });
    expectFlush(app.layout());
  });

  it('pulls the tower off with a drag, puts it back, and undoes each in one step', async () => {
    const before = tower();
    pointer('pointerdown', 0, FLUSH_MM);
    pointer('pointermove', 0, 80);
    expect(tower().attachedTo).toBeDefined();
    pointer('pointermove', 0, 200);
    pointer('pointerup', 0, 200);
    expect(tower()).toMatchObject({ y: 200, z: 0 });
    expect(tower().attachedTo).toBeUndefined();

    pointer('pointerdown', 0, 200);
    pointer('pointermove', 30, 120);
    pointer('pointermove', 30, 60);
    pointer('pointerup', 30, 60);
    expect(tower().attachedTo).toBeDefined();
    expectFlush(app.layout());
    await app.applyUndo();
    expect(tower().attachedTo).toBeUndefined();
    await app.applyUndo();
    expect(tower()).toEqual(before);
  });

  it('carries the tower while its track is dragged in 2D', async () => {
    const before = tower();
    pointer('pointerdown', 70, 0);
    pointer('pointermove', 100, -60);
    pointer('pointermove', 170, -100);
    expect(tower().x).toBeCloseTo(100);
    expectFlush(app.layout());
    pointer('pointerup', 170, -100);
    expectFlush(app.layout());
    await app.applyUndo();
    expect(tower()).toEqual(before);
  });

  it('carries and releases the tower in 3D', () => {
    const editor = createEditor3D(app);
    editor.beginDrag('host', 0, 0);
    editor.dragTo('host', 60, -90);
    expect(tower().x).toBeCloseTo(60);
    expectFlush(app.layout());
    editor.endDrag();
    const { id, x, y } = tower();
    editor.beginDrag(id, x, y);
    editor.dragTo(id, 60, 150);
    editor.endDrag();
    expect(tower()).toMatchObject({ x: 60, y: 150 });
    expect(tower().attachedTo).toBeUndefined();
  });

  it('turns the tower with its track by key and by two fingers', () => {
    click(70, 0);
    expect(app.selectedId).toBe('host');
    press('r');
    expect(app.layout().pieces[0]!.rotation).not.toBe(0);
    expectFlush(app.layout());
    const keyed = tower().rotation;

    pointer('pointerdown', 0, 300, 1);
    pointer('pointerdown', 100, 300, 2);
    for (const y of [320, 350, 390]) {
      pointer('pointermove', 100, y, 2);
      expectFlush(app.layout());
    }
    pointer('pointerup', 100, 390, 2);
    pointer('pointerup', 0, 300, 1);
    expect(tower().rotation).not.toBeCloseTo(keyed);
    expectFlush(app.layout());
  });

  it('flips and deletes the track under the tower by key', async () => {
    click(70, 0);
    press('f');
    await Promise.resolve();
    expect(app.layout().pieces[0]!.flipped).toBe(true);
    expect(tower().y).toBeCloseTo(-FLUSH_MM);
    expectFlush(app.layout());
    press('Delete');
    expect(app.layout().pieces).toHaveLength(0);
    expect(app.layout().objects).toHaveLength(1);
    expect(tower().attachedTo).toBeUndefined();
    await app.applyUndo();
    expect(tower().attachedTo).toBeDefined();
  });
});
