import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LIFTING_BRIDGE_LOWER_X_MM, TRACK_HEIGHT_MM } from '../src/catalog/dimensions';
import { emptyLayout } from '../src/layout/document';
import { OBJECT_PRESETS, placeObject, presetOf } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import type { PlacedPiece } from '../src/layout/types';
import { batchMeshes, clearBatches } from '../src/render3d/batch';
import { deckHeightMm, pieceLengthMm } from '../src/geometry/elevatedRoute';
import { paintMaterial } from '../src/render3d/materials';
import { createSceneObject, objectHeightMm } from '../src/render3d/scenery';
import { createStructure } from '../src/render3d/structures';
import { createSupports, sharedTrackGeometry } from '../src/render3d/trackMesh';
import { grainAt } from '../src/render3d/woodTexture';

describe('table objects', () => {
  it.each(OBJECT_PRESETS.map((preset) => preset.id))(
    'stands the %s model on the table inside its footprint',
    (id) => {
      const layout = placeObject(emptyLayout('Test'), id, 0, 0);
      const object = layout.objects[0]!;
      const preset = presetOf(object);
      expect(preset.id).toBe(id);
      const body = createSceneObject(object).children[0]!;
      const box = new THREE.Box3().setFromObject(body);
      const size = box.getSize(new THREE.Vector3());
      expect(objectHeightMm(object)).toBeCloseTo(box.max.y);
      expect(box.min.y).toBeGreaterThan(-0.01);
      expect(box.min.y).toBeLessThan(0.5);
      expect(size.y).toBeGreaterThan(40);
      // Roof edges may reach a few millimetres past the walls.
      expect(size.x).toBeLessThan(preset.widthMm + 8);
      expect(size.z).toBeLessThan(preset.depthMm + 8);
    },
  );

  it('places and turns the model with the object', () => {
    const layout = placeObject(emptyLayout('Test'), 'shed', 120, 80);
    const group = createSceneObject({ ...layout.objects[0]!, rotation: 0.7 });
    expect(group.position.toArray()).toEqual([120, 0, -80]);
    expect(group.rotation.y).toBeCloseTo(0.7);
  });
});

/** First thing each of several lines along the track meets, as local X. */
function trainPathHits(piece: PlacedPiece, fromX: number): number[] {
  const mesh = createStructure(piece)!;
  mesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const hits: number[] = [];
  // An engine is 32 mm wide and reaches from the grooves to 46 mm.
  for (const y of [13, 25, 36, 46]) {
    for (const z of [-16, -8, 0, 8, 16]) {
      ray.set(new THREE.Vector3(fromX, y, z), new THREE.Vector3(1, 0, 0));
      const hit = ray.intersectObject(mesh)[0];
      if (hit) hits.push(hit.point.x);
    }
  }
  return hits;
}

describe('track structures', () => {
  it.each([
    'tunnel_portal',
    'tunnel_straight',
    'bridge_tied_arch',
    'bridge_arch',
    'bridge_double_suspension',
    'bridge_suspension',
    'bridge_grey',
    'station_track',
  ])('lets a train run through %s', (typeId) => {
    expect(trainPathHits(makePlacedPiece(typeId), -400)).toEqual([]);
  });

  it('lets an engine into the shed as far as the buffer', () => {
    const hits = trainPathHits(makePlacedPiece('engine_shed_track'), -400);
    expect(hits.length).toBeGreaterThan(0);
    expect(Math.min(...hits)).toBeGreaterThan(40);
  });

  it('leaves plain track without a structure', () => {
    expect(createStructure(makePlacedPiece('straight_long'))).toBeNull();
    expect(createStructure(makePlacedPiece('curve_large'))).toBeNull();
  });

  it('puts the platform on the other side of a flipped station track', () => {
    const middleOf = (flipped: boolean) =>
      new THREE.Box3()
        .setFromObject(
          createStructure(makePlacedPiece('station_track', { x: 0, y: 0, flipped }))!,
        )
        .getCenter(new THREE.Vector3()).z;
    expect(middleOf(false)).toBeLessThan(-20);
    expect(middleOf(true)).toBeCloseTo(-middleOf(false));
  });

  it('holds up a ramp that starts on the table, but not flat track', () => {
    const piers = createSupports(makePlacedPiece('ramp_ascending'))!.children;
    const tops = piers.map((pier) => new THREE.Box3().setFromObject(pier).max.y);
    // Only its high end is off the table.
    expect(tops).toHaveLength(1);
    expect(tops[0]!).toBeGreaterThan(60);
    expect(createSupports(makePlacedPiece('ramp_end'))).toBeNull();
    expect(createSupports(makePlacedPiece('straight_long'))).toBeNull();
  });

  it('stands a riser on its own block, with piers only below that', () => {
    expect(createSupports(makePlacedPiece('riser_64', { x: 0, y: 0 }))).toBeNull();
    const raised = createSupports(makePlacedPiece('riser_64', { x: 0, y: 0, z: 64 }))!;
    expect(new THREE.Box3().setFromObject(raised).max.y).toBeCloseTo(64);
  });
});

describe('solid hills and raised bridges', () => {
  /** True when a straight line across the piece at this height meets no wood. */
  const openAcross = (typeId: string, x: number, y: number): boolean => {
    const mesh = createStructure(makePlacedPiece(typeId))!;
    mesh.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(
      new THREE.Vector3(x, y, 300),
      new THREE.Vector3(0, 0, -1),
    );
    return ray.intersectObject(mesh).length === 0;
  };

  it.each(['bridge_stone', 'bridge_lifting'])('lets a train pass under %s', (typeId) => {
    // The lower track of the lifting bridge is a little off the middle.
    const middle = typeId === 'bridge_lifting' ? LIFTING_BRIDGE_LOWER_X_MM : 0;
    for (const x of [-19, -8, 0, 8, 19]) {
      for (const y of [6, 20, 40]) expect(openAcross(typeId, middle + x, y)).toBe(true);
    }
    expect(openAcross(typeId, 90, 20)).toBe(false);
  });

  it.each(['ramp_hill_arch', 'ramp_hill_end'])(
    'cuts the ends of %s straight down',
    (id) => {
      const wood = sharedTrackGeometry(makePlacedPiece(id)).boundingBox!;
      const half = pieceLengthMm(makePlacedPiece(id)) / 2;
      expect(wood.min.x).toBeCloseTo(-half);
      expect(wood.max.x).toBeCloseTo(half);
    },
  );

  it.each(['ramp_hill_arch', 'ramp_hill_end', 'ramp_hill_end_female', 'ramp_hill'])(
    'puts %s on the table and its wood up to the track',
    (typeId) => {
      const piece = makePlacedPiece(typeId);
      const top = deckHeightMm(piece);
      const box = new THREE.Box3().setFromObject(createStructure(piece)!);
      expect(box.min.y).toBeCloseTo(0);
      expect(box.max.y).toBeGreaterThan(top);
      expect(box.max.y).toBeLessThan(top + TRACK_HEIGHT_MM);
      expect(createSupports(piece)).toBeNull();
    },
  );
});

describe('instanced drawing', () => {
  it('draws equal meshes once, each at its own place', () => {
    const root = new THREE.Group();
    for (const x of [0, 50, 100]) {
      const layout = placeObject(emptyLayout('Test'), 'tree', x, 20);
      root.add(createSceneObject(layout.objects[0]!));
    }
    const batches = batchMeshes(root);
    expect(batches).toHaveLength(2); // Trees, and the shade under them.
    const trees = batches.find((batch) => batch.material === paintMaterial)!;
    expect(trees.count).toBe(3);
    const at = [0, 1, 2].map((index) => {
      const matrix = new THREE.Matrix4();
      trees.getMatrixAt(index, matrix);
      return new THREE.Vector3().setFromMatrixPosition(matrix).toArray();
    });
    expect(at).toEqual([
      [0, 0, -20],
      [50, 0, -20],
      [100, 0, -20],
    ]);
  });

  it('frees the instance buffers but not the shared model', () => {
    const object = placeObject(emptyLayout('Test'), 'pine', 0, 0).objects[0]!;
    const group = new THREE.Group().add(...batchMeshes(createSceneObject(object)));
    const [batch] = group.children as [THREE.InstancedMesh];
    const freed: string[] = [];
    batch.addEventListener('dispose', () => freed.push('instances'));
    batch.geometry.addEventListener('dispose', () => freed.push('model'));
    clearBatches(group);
    expect(group.children).toHaveLength(0);
    expect(freed).toEqual(['instances']);
  });
});

it('repeats the wood grain without a seam', () => {
  for (const t of [0, 0.13, 0.5, 0.82]) {
    expect(grainAt(1, t)).toBeCloseTo(grainAt(0, t));
    expect(grainAt(t, 1)).toBeCloseTo(grainAt(t, 0));
  }
});
