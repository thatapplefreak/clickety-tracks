import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { pickAt } from '../src/editor/pick';
import { emptyLayout } from '../src/layout/document';
import {
  OBJECT_PRESETS,
  clampToTable,
  duplicateObject,
  insideTable,
  moveObject,
  objectAt,
  objectsOverlap,
  placeObject,
  presetOf,
  removeObject,
  setObjectRotation,
} from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import type { Layout } from '../src/layout/types';
import { hitItem } from '../src/render3d/picking';
import { createSceneObject } from '../src/render3d/scenery';

const withObjects = (...rows: [string, number, number][]): Layout =>
  rows.reduce((layout, row) => placeObject(layout, ...row), emptyLayout('Test'));

describe('editing a table object', () => {
  const layout = withObjects(['station', 0, 0], ['tree', 200, 0]);
  const [station, tree] = layout.objects.map((item) => item.id) as [string, string];

  it('moves one object and refuses a spot off the table', () => {
    const moved = moveObject(layout, station, 50, -60);
    expect(moved.objects).toMatchObject([
      { id: station, x: 50, y: -60 },
      { id: tree, x: 200 },
    ]);
    expect(moved.revision).toBe(layout.revision + 1);
    expect(() => moveObject(layout, station, 5000, 0)).toThrow(
      'Object is outside the table.',
    );
    expect(() => moveObject(layout, 'gone', 0, 0)).toThrow('Object not found.');
    expect(clampToTable(layout, 5000, -5000)).toEqual({ x: 600, y: -400 });
  });

  it('turns within one circle and removes', () => {
    const turned = setObjectRotation(layout, station, -Math.PI / 2);
    expect(turned.objects[0]!.rotation).toBeCloseTo(Math.PI * 1.5);
    expect(removeObject(layout, station).objects.map((item) => item.id)).toEqual([tree]);
    expect(() => removeObject(layout, 'gone')).toThrow('Object not found.');
  });

  it('puts a copy beside the object, off track and other objects', () => {
    const turned = setObjectRotation(layout, station, Math.PI / 4);
    const copy = duplicateObject(turned, station).objects.at(-1)!;
    expect(copy).toMatchObject({ name: 'Station', rotation: Math.PI / 4 });
    expect(copy.id).not.toBe(station);
    expect(objectsOverlap(copy, turned.objects[0]!)).toBe(false);

    const crowded = {
      ...withObjects(['tree', 0, 0], ['tree', -50, 0]),
      pieces: [makePlacedPiece('straight_long', { x: 60, y: 0, rotation: Math.PI / 2 })],
    };
    const beside = duplicateObject(crowded, crowded.objects[0]!.id).objects.at(-1)!;
    expect(beside.x).toBeCloseTo(0);
    expect(beside.y).toBeCloseTo(-56);
  });

  it('keeps a copy on the table in a corner', () => {
    const corner = withObjects(['hill', 590, -390]);
    const copy = duplicateObject(corner, corner.objects[0]!.id).objects.at(-1)!;
    expect(insideTable(corner, copy.x, copy.y)).toBe(true);
    expect(copy).not.toMatchObject({ x: 590, y: -390 });
  });

  it('hits the turned footprint, and a small object in front of a large one', () => {
    const turned = setObjectRotation(layout, station, Math.PI / 2);
    expect(objectAt(layout, 40, 0)?.id).toBe(station);
    expect(objectAt(turned, 40, 0)).toBeNull();
    expect(objectAt(turned, 0, 40)?.id).toBe(station);
    const wooded = withObjects(['tree', 0, 0], ['hill', 0, 0]);
    expect(objectAt(wooded, 0, 0)?.name).toBe('Tree');
    expect(objectAt(wooded, 60, 0)?.name).toBe('Hill');
  });
});

describe.each(OBJECT_PRESETS.map((preset) => [preset.name, preset] as const))(
  'every edit works on: %s',
  (name, { id: presetId, widthMm }) => {
    const layout = withObjects([presetId, 0, 0]);
    const { id } = layout.objects[0]!;

    it('is picked by its footprint in 2D', () => {
      const picked = { object: { id, name } };
      expect(pickAt(layout, widthMm / 2 - 1, 0)).toMatchObject(picked);
      expect(pickAt(layout, widthMm / 2 + 1, 0)).toBeNull();
    });

    it('is picked by its model in 3D', () => {
      const root = new THREE.Group().add(createSceneObject(layout.objects[0]!));
      root.updateMatrixWorld(true);
      const camera = new THREE.PerspectiveCamera(40, 1, 1, 3000);
      const body = new THREE.Box3().setFromObject(root.children[0]!.children[0]!);
      camera.position.set(300, 400, 500);
      camera.lookAt(body.getCenter(new THREE.Vector3()));
      camera.updateMatrixWorld(true);
      const hits = new Set<string | undefined>();
      for (let x = -0.3; x <= 0.3; x += 0.02) {
        for (let y = -0.3; y <= 0.3; y += 0.02) {
          hits.add(hitItem(camera, new THREE.Vector2(x, y), root)?.id);
        }
      }
      expect(hits).toContain(id);
    });

    it('moves, turns, copies, and goes', () => {
      const moved = setObjectRotation(moveObject(layout, id, 40, 30), id, 1);
      expect(moved.objects).toMatchObject([{ id, name, x: 40, y: 30, rotation: 1 }]);
      const copied = duplicateObject(moved, id);
      expect(copied.objects.map(presetOf).map((item) => item.id)).toEqual([
        presetId,
        presetId,
      ]);
      expect(objectsOverlap(copied.objects[0]!, copied.objects[1]!)).toBe(false);
      expect(removeObject(copied, id).objects).toEqual([copied.objects[1]]);
    });
  },
);

describe('picking in 2D', () => {
  const pick = (z: number, x: number, y: number) => {
    const layout = {
      ...withObjects(['station', 0, 0]),
      pieces: [makePlacedPiece('straight_long', { id: 'track', x: 0, y: 0, z })],
    };
    const hit = pickAt(layout, x, y);
    if (!hit) return null;
    return 'object' in hit ? hit.object.name : hit.piece.id;
  };

  it('takes an object before track on the table, but not before a bridge', () => {
    expect(pick(0, 0, 0)).toBe('Station');
    expect(pick(64, 0, 0)).toBe('track');
    // Beside the wood of the raised track, where the station shows.
    expect(pick(64, 0, 24)).toBe('Station');
    expect(pick(0, 90, 0)).toBe('track');
    expect(pick(0, 0, 200)).toBeNull();
  });
});
