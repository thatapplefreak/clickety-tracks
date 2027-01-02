// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createVehicleMesh } from '../src/render3d/trainMesh';
import { BATCH_6_VEHICLES } from '../src/vehicles/batch-6';
import { getCatalogVehicle } from '../src/vehicles/registry';

const EXPECTED_IDS = [
  'henrys_forest_log_car',
  'sawmill_log_car',
  'barrel_car_purple',
  'barrel_car_blue',
  'barrel_car_dairy',
  'grain_mill_car',
  'tidmouth_milk_tanker',
  'tar_tanker',
  'red_cargo_crate_car',
  'yumsters_cargo_car',
] as const;

const HEX = /^#[0-9a-f]{6}$/i;

function meshBox(group: THREE.Group): THREE.Box3 {
  return new THREE.Box3().setFromObject(group);
}

describe('vehicle catalog batch 6', () => {
  it('defines all 10 expected batch 6 vehicles in order', () => {
    expect(BATCH_6_VEHICLES.map((v) => v.id)).toEqual([...EXPECTED_IDS]);
    for (const vehicle of BATCH_6_VEHICLES) {
      expect(getCatalogVehicle(vehicle.id)).toBe(vehicle);
    }
  });

  it('imports only allowed catalog modules (keeps 3D code lazy)', () => {
    const source = readFileSync(
      new URL('../src/vehicles/batch-6.ts', import.meta.url),
      'utf8',
    );
    const imports = [
      ...source.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gms),
    ].map((match) => match[1]);
    for (const target of imports) {
      expect(['./types', './parts', './families', '../paint']).toContain(target);
    }
  });

  it.each(BATCH_6_VEHICLES.map((v) => [v.id, v] as const))(
    '%s has valid metadata, 2D silhouette, and scaled 3D geometry',
    (_id, vehicle) => {
      expect(vehicle.role).toBe('car');
      expect(vehicle.ownedQuantity).toBeGreaterThanOrEqual(1);
      expect(vehicle.sourceItemIds.length).toBeGreaterThanOrEqual(1);
      expect(vehicle.defaultColor).toMatch(HEX);
      expect(vehicle.silhouette2d).toBeDefined();
      expect(vehicle.silhouette2d!.bodyColor).toMatch(HEX);
      if (vehicle.silhouette2d!.accentColor) {
        expect(vehicle.silhouette2d!.accentColor).toMatch(HEX);
      }
      if (vehicle.silhouette2d!.roofColor) {
        expect(vehicle.silhouette2d!.roofColor).toMatch(HEX);
      }

      const mesh = createVehicleMesh(vehicle.id);
      expect(mesh).not.toBeNull();
      const box = meshBox(mesh!);
      const size = box.getSize(new THREE.Vector3());

      // Wheels rest cleanly on the rail (y = 0)
      expect(box.min.y).toBeCloseTo(0, 1);
      // Magnet-to-magnet length, width, and height match declared dimensions closely
      expect(size.x).toBeGreaterThan(vehicle.lengthMm - 2);
      expect(size.x).toBeLessThan(vehicle.lengthMm + 2);
      expect(size.z).toBeGreaterThan(28);
      expect(size.z).toBeLessThan(vehicle.widthMm + 2);
      expect(size.y).toBeGreaterThan(vehicle.heightMm - 4);
      expect(size.y).toBeLessThan(vehicle.heightMm + 2);

      // Accepts a custom tint colour without failing
      const tinted = createVehicleMesh(vehicle.id, 0x33aa55);
      expect(tinted).not.toBeNull();
      const tintedSize = meshBox(tinted!).getSize(new THREE.Vector3());
      expect(tintedSize.x).toBeCloseTo(size.x, 1);
    },
  );

  it('gives the three barrel cars distinct barrel and body colours', () => {
    const purple = getCatalogVehicle('barrel_car_purple')!;
    const blue = getCatalogVehicle('barrel_car_blue')!;
    const dairy = getCatalogVehicle('barrel_car_dairy')!;
    expect(new Set([
      purple.silhouette2d?.roofColor,
      blue.silhouette2d?.roofColor,
      dairy.silhouette2d?.roofColor,
    ]).size).toBe(3);
  });

  it('matches collection quantities and source item ids', () => {
    expect(getCatalogVehicle('henrys_forest_log_car')?.ownedQuantity).toBe(2);
    expect(getCatalogVehicle('henrys_forest_log_car')?.sourceItemIds).toEqual([
      'TWR-0009',
      'TWR-0007',
    ]);
    expect(getCatalogVehicle('red_cargo_crate_car')?.ownedQuantity).toBe(2);
    expect(getCatalogVehicle('red_cargo_crate_car')?.sourceItemIds).toEqual([
      'TWR-0089',
      'TWR-0090',
    ]);
    expect(getCatalogVehicle('barrel_car_dairy')?.sourceItemIds).toEqual(['TWR-0008']);
  });
});
