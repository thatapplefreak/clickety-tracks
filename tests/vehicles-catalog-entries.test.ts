import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createVehicleMesh } from '../src/render3d/trainMesh';
import { CAR_BODIES, ENGINE_BODIES } from '../src/train/designs';
import { VEHICLE_BATCHES, VEHICLE_CATALOG } from '../src/vehicles/registry';

/**
 * Rules every vehicle in the real catalog keeps. These run on whatever the batch files
 * hold, so a batch that breaks one fails here and not on the table.
 */
const ALL = Object.values(VEHICLE_BATCHES).flat();
const HEX = /^#[0-9a-f]{6}$/i;

describe('collection catalog entries', () => {
  it('has nine batch files, each listed by the registry', () => {
    const files = readdirSync(new URL('../src/vehicles/', import.meta.url)).filter(
      (name) => /^batch-\d+\.ts$/.test(name),
    );
    expect(files.sort()).toEqual(
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `batch-${n}.ts`).sort(),
    );
    expect(Object.keys(VEHICLE_BATCHES).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('keeps the 3D view out of the batch files and the shape families', () => {
    const names = [
      ...readdirSync(new URL('../src/vehicles/', import.meta.url)).filter((name) =>
        name.endsWith('.ts'),
      ),
      ...readdirSync(new URL('../src/vehicles/families/', import.meta.url)).map(
        (name) => `families/${name}`,
      ),
    ];
    expect(names).toContain('families/index.ts');
    for (const name of names) {
      const source = readFileSync(
        new URL(`../src/vehicles/${name}`, import.meta.url),
        'utf8',
      );
      const imports = [
        ...source.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gms),
      ];
      for (const [, from] of imports) {
        expect(from, `${name} imports ${from}`).not.toMatch(/render3d|three\/examples/);
      }
    }
  });

  it('gives every vehicle a unique id', () => {
    const ids = ALL.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(VEHICLE_CATALOG).toHaveLength(ids.length);
  });

  it.each(ALL.map((item) => [item.id, item] as const))(
    '%s is complete and in scale',
    (_id, item) => {
      expect(item.id).toMatch(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/);
      expect(item.name.trim()).not.toBe('');
      expect(item.maker.trim()).not.toBe('');
      expect(item.productInfo.trim()).not.toBe('');
      expect(['engine', 'tender', 'car', 'vehicle']).toContain(item.role);
      const bodies: readonly string[] =
        item.role === 'engine' ? ENGINE_BODIES : CAR_BODIES;
      expect(bodies).toContain(item.baseBody);
      expect(item.defaultColor).toMatch(HEX);
      for (const color of [
        item.silhouette2d?.bodyColor,
        item.silhouette2d?.accentColor,
        item.silhouette2d?.roofColor,
      ]) {
        if (color !== undefined) expect(color).toMatch(HEX);
      }
      expect(item.lengthMm).toBeGreaterThanOrEqual(40);
      expect(item.lengthMm).toBeLessThanOrEqual(140);
      expect(item.widthMm).toBeGreaterThanOrEqual(28);
      expect(item.widthMm).toBeLessThanOrEqual(40);
      expect(item.heightMm).toBeGreaterThanOrEqual(20);
      expect(item.heightMm).toBeLessThanOrEqual(60);
      expect(Number.isInteger(item.ownedQuantity)).toBe(true);
      expect(item.ownedQuantity).toBeGreaterThanOrEqual(0);
      expect(Array.isArray(item.sourceItemIds)).toBe(true);

      const mesh = createVehicleMesh(item.id)!;
      const size = new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3());
      // Magnet to magnet, over the wheels, and from the rail up.
      expect(size.x).toBeGreaterThan(item.lengthMm - 4);
      expect(size.x).toBeLessThan(item.lengthMm + 4);
      expect(size.z).toBeLessThan(item.widthMm + 6);
      expect(size.y).toBeLessThan(item.heightMm + 8);
    },
  );
});
