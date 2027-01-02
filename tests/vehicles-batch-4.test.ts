import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createVehicleMesh } from '../src/render3d/trainMesh';
import { GREY_FRONT, MAGNET } from '../src/paint';
import { BATCH_4_VEHICLES } from '../src/vehicles/batch-4';
import { getCatalogVehicle, VEHICLE_BATCHES } from '../src/vehicles/registry';

const IDS = [
  'playskool_red_battery',
  'sesame_ernie_engine',
  'red_diesel_24',
  'bullet_train_white_blue',
  'yellow_diesel_26',
  'green_engine_21',
  'blue_yellow_diesel_21',
  'lime_green_steam',
  'black_steam_engine',
  'dark_green_tank_14',
];

function meshColors(group: THREE.Group): Set<number> {
  const mesh = group.children[0] as THREE.Mesh;
  const colors = mesh.geometry.getAttribute('color');
  const found = new Set<number>();
  const color = new THREE.Color();
  for (let i = 0; i < colors.count; i += 1) {
    found.add(color.fromBufferAttribute(colors, i).getHex());
  }
  return found;
}

/** Whether a colour near `target` is in the mesh, allowing for the shade at the foot. */
function hasColor(found: Set<number>, target: number): boolean {
  const want = new THREE.Color(target);
  const got = new THREE.Color();
  for (const value of found) {
    got.setHex(value);
    const pairs: [number, number][] = [
      [got.r, want.r],
      [got.g, want.g],
      [got.b, want.b],
    ];
    const near = pairs.every(([g, w]) =>
      w < 0.02 ? g < 0.02 : g / w > 0.6 && g / w < 1.05,
    );
    if (near) return true;
  }
  return false;
}

describe('vehicle batch 4', () => {
  it('lists the ten vehicles of the batch, in the registry', () => {
    expect(BATCH_4_VEHICLES.map((item) => item.id)).toEqual(IDS);
    expect(VEHICLE_BATCHES[4]).toBe(BATCH_4_VEHICLES);
    for (const id of IDS) expect(getCatalogVehicle(id)).toBeDefined();
  });

  it('imports only the parts kit, the families, the types and the paint', () => {
    const source = readFileSync(
      new URL('../src/vehicles/batch-4.ts', import.meta.url),
      'utf8',
    );
    const imports = [...source.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
    for (const from of imports) expect(['./parts', './families', './types', '../paint']).toContain(from);
  });

  it.each(BATCH_4_VEHICLES.map((item) => [item.id, item] as const))(
    '%s keeps to the collection sheet and the scale',
    (_id, item) => {
      expect(item.role).toBe('engine');
      expect(item.ownedQuantity).toBe(1);
      expect(item.sourceItemIds).toHaveLength(1);
      expect(item.sourceItemIds[0]).toMatch(/^TWR-\d{4}$/);
      expect(item.lengthMm).toBeGreaterThanOrEqual(68);
      expect(item.lengthMm).toBeLessThanOrEqual(102);
      expect(item.widthMm).toBeGreaterThanOrEqual(32);
      expect(item.widthMm).toBeLessThanOrEqual(34);
      expect(item.heightMm).toBeGreaterThanOrEqual(26);
      expect(item.heightMm).toBeLessThanOrEqual(48);
      expect(item.silhouette2d).toBeDefined();
      expect(item.silhouette2d!.bodyColor).toBe(item.defaultColor);
      expect(item.silhouette2d!.shape).toBe('engine');
      expect(item.silhouette2d!.accentColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(item.silhouette2d!.roofColor).toMatch(/^#[0-9a-f]{6}$/i);

      const mesh = createVehicleMesh(item.id)!;
      const box = new THREE.Box3().setFromObject(mesh);
      const size = box.getSize(new THREE.Vector3());
      expect(size.x).toBeCloseTo(item.lengthMm, 0);
      expect(size.z).toBeLessThanOrEqual(34);
      expect(box.min.y).toBeCloseTo(0, 1);
      expect(Math.abs(size.y - item.heightMm)).toBeLessThan(1.5);
      // Centred along the vehicle, so the magnets meet their neighbours.
      expect(box.min.x + box.max.x).toBeCloseTo(0, 0);

      const colors = meshColors(mesh);
      expect(hasColor(colors, GREY_FRONT)).toBe(true);
      expect(hasColor(colors, MAGNET)).toBe(true);
    },
  );

  it('paints the body in a given colour', () => {
    for (const item of BATCH_4_VEHICLES) {
      const tinted = createVehicleMesh(item.id, 0x00ff00)!;
      expect(hasColor(meshColors(tinted), 0x00ff00)).toBe(true);
    }
  });
});
