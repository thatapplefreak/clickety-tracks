// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createVehicleMesh, GREY_FRONT } from '../src/render3d/trainMesh';
import { CAR_BODIES, ENGINE_BODIES } from '../src/train/designs';
import { BATCH_3_VEHICLES } from '../src/vehicles/batch-3';
import { getCatalogVehicle, VEHICLE_BATCHES } from '../src/vehicles/registry';

const EXPECTED_IDS = [
  'diesel_10',
  'splatter',
  'dodge',
  'rusty',
  'trevor',
  'sodor_railway_repair',
  'polar_express_engine',
  'polar_express_tender',
  'snowflake_express_engine',
  'snowflake_express_tender',
] as const;

const HEX = /^#[0-9a-f]{6}$/i;

function meshColorHexes(group: THREE.Group): number[] {
  const mesh = group.children[0] as THREE.Mesh;
  const attr = mesh.geometry.getAttribute('color');
  const seen = new Set<number>();
  const color = new THREE.Color();
  for (let i = 0; i < attr.count; i += 1) {
    seen.add(color.fromBufferAttribute(attr, i).getHex());
  }
  return [...seen];
}

function hasColorNear(colors: number[], target: number, tolerance = 0.25): boolean {
  const goal = new THREE.Color(target);
  const sample = new THREE.Color();
  return colors.some((hex) => {
    sample.setHex(hex);
    // Foot shade scales lower vertices down to 0.74x, so compare brightness-tolerant distance.
    const ratio =
      Math.max(sample.r, sample.g, sample.b) /
      Math.max(0.001, Math.max(goal.r, goal.g, goal.b));
    const scale = Math.min(1, Math.max(0.65, ratio));
    return (
      Math.abs(sample.r - goal.r * scale) < tolerance &&
      Math.abs(sample.g - goal.g * scale) < tolerance &&
      Math.abs(sample.b - goal.b * scale) < tolerance
    );
  });
}

describe('batch 3 catalog vehicles', () => {
  it('defines all 10 expected batch 3 vehicles in the registry', () => {
    expect(BATCH_3_VEHICLES).toHaveLength(10);
    expect(BATCH_3_VEHICLES.map((v) => v.id)).toEqual(EXPECTED_IDS);
    expect(VEHICLE_BATCHES[3]).toBe(BATCH_3_VEHICLES);
    for (const id of EXPECTED_IDS) {
      expect(getCatalogVehicle(id)?.id).toBe(id);
    }
  });

  it('imports only ./types, ./parts, ./families and ../paint', () => {
    const source = readFileSync(
      new URL('../src/vehicles/batch-3.ts', import.meta.url),
      'utf8',
    );
    const imports = [...source.matchAll(/^import\s+[^;]*?from\s+'([^']+)'/gms)].map(
      ([, from]) => from,
    );
    for (const from of imports) {
      expect(['./types', './parts', './families', '../paint']).toContain(from);
    }
  });

  it('records expected ownership counts and source item ids', () => {
    const byId = new Map(BATCH_3_VEHICLES.map((v) => [v.id, v]));
    expect(byId.get('diesel_10')?.sourceItemIds).toEqual(['TWR-0021']);
    expect(byId.get('splatter')?.sourceItemIds).toEqual(['TWR-0024']);
    expect(byId.get('dodge')?.sourceItemIds).toEqual(['TWR-0025']);
    expect(byId.get('rusty')?.ownedQuantity).toBe(2);
    expect(byId.get('rusty')?.sourceItemIds).toEqual(['TWR-0037', 'TWR-0038']);
    expect(byId.get('trevor')?.sourceItemIds).toEqual(['TWR-0016']);
    expect(byId.get('sodor_railway_repair')?.sourceItemIds).toEqual(['TWR-0013']);
    expect(byId.get('polar_express_engine')?.sourceItemIds).toEqual(['TWR-0055']);
    expect(byId.get('polar_express_tender')?.sourceItemIds).toEqual(['TWR-0055']);
    expect(byId.get('snowflake_express_engine')?.sourceItemIds).toEqual(['TWR-0057']);
    expect(byId.get('snowflake_express_tender')?.sourceItemIds).toEqual(['TWR-0057']);
  });

  it.each(BATCH_3_VEHICLES.map((v) => [v.id, v] as const))(
    '%s has valid metadata, 2D silhouette, and 3D mesh proportions',
    (_id, vehicle) => {
      const allowedBodies: readonly string[] =
        vehicle.role === 'engine' ? ENGINE_BODIES : CAR_BODIES;
      expect(allowedBodies).toContain(vehicle.baseBody);
      expect(vehicle.defaultColor).toMatch(HEX);
      expect(vehicle.silhouette2d).toBeDefined();
      expect(vehicle.silhouette2d?.bodyColor).toMatch(HEX);
      expect(vehicle.silhouette2d?.accentColor).toMatch(HEX);
      expect(vehicle.silhouette2d?.roofColor).toMatch(HEX);
      expect(vehicle.silhouette2d?.shape).toBe(
        vehicle.role === 'tender' ? 'tender' : 'engine',
      );

      const mesh = createVehicleMesh(vehicle.id);
      expect(mesh).not.toBeNull();
      const box = new THREE.Box3().setFromObject(mesh!);
      const size = box.getSize(new THREE.Vector3());

      // Wheels rest on rail top (y = 0) and overall dimensions match catalog metadata.
      expect(box.min.y).toBeGreaterThanOrEqual(-0.5);
      expect(box.min.y).toBeLessThanOrEqual(0.5);
      expect(size.x).toBeGreaterThan(vehicle.lengthMm - 4);
      expect(size.x).toBeLessThan(vehicle.lengthMm + 4);
      expect(size.z).toBeLessThan(vehicle.widthMm + 6);
      expect(size.y).toBeGreaterThan(22);
      expect(size.y).toBeLessThan(vehicle.heightMm + 6);

      // Engines carry a plain grey front where a face would be.
      const defaultColors = meshColorHexes(mesh!);
      if (vehicle.role === 'engine') {
        expect(hasColorNear(defaultColors, GREY_FRONT, 0.08)).toBe(true);
      }

      // Custom paint tinting updates the generated mesh.
      const tinted = createVehicleMesh(vehicle.id, 0x22cc99)!;
      expect(hasColorNear(meshColorHexes(tinted), 0x22cc99, 0.08)).toBe(true);
    },
  );
});
