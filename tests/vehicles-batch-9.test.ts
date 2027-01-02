// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { Box3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createVehicleMesh } from '../src/render3d/trainMesh';
import { BATCH_9_VEHICLES } from '../src/vehicles/batch-9';
import { GREY_FRONT, MAGNET, hexToColor } from '../src/vehicles/parts';

describe('batch 9 vehicles', () => {
  it('contains all four road/novelty vehicles with expected inventory metadata', () => {
    expect(BATCH_9_VEHICLES).toHaveLength(4);
    expect(
      Object.fromEntries(BATCH_9_VEHICLES.map((v) => [v.id, v.sourceItemIds])),
    ).toEqual({
      hometown_fire_truck: ['TWR-0056'],
      bananamobile: ['TWR-0059'],
      crosby_cargo_truck: ['TWR-0060'],
      apple_car: ['TWR-0064'],
    });
    for (const vehicle of BATCH_9_VEHICLES) {
      expect(vehicle.role).toBe('vehicle');
      expect(vehicle.ownedQuantity).toBe(1);
    }
  });

  it.each(BATCH_9_VEHICLES)(
    '$id sits on the rails and matches its declared envelope',
    (vehicle) => {
      const mesh = createVehicleMesh(vehicle.id);
      expect(mesh).not.toBeNull();
      const bounds = new Box3().setFromObject(mesh!);
      expect(bounds.min.y).toBeCloseTo(0, 1);
      expect(bounds.max.y).toBeGreaterThanOrEqual(vehicle.heightMm - 2.5);
      expect(bounds.max.y).toBeLessThanOrEqual(vehicle.heightMm + 2.5);
      expect(bounds.min.x).toBeCloseTo(-vehicle.lengthMm / 2, 0);
      expect(bounds.max.x).toBeCloseTo(vehicle.lengthMm / 2, 0);
      expect(bounds.max.z - bounds.min.z).toBeGreaterThanOrEqual(vehicle.widthMm - 3);
      expect(bounds.max.z - bounds.min.z).toBeLessThanOrEqual(vehicle.widthMm + 3);
    },
  );

  it.each(BATCH_9_VEHICLES)(
    '$id has front and rear magnets, matching 2D silhouette, and supports repainting',
    (vehicle) => {
      const colors = vehicle.buildParts().map((part) => part.color);
      expect(colors.filter((color) => color === MAGNET)).toHaveLength(2);
      expect(vehicle.silhouette2d?.bodyColor).toBe(vehicle.defaultColor);
      expect(vehicle.silhouette2d?.shape).toBe('vehicle');
      for (const hex of [
        vehicle.defaultColor,
        vehicle.silhouette2d?.accentColor,
        vehicle.silhouette2d?.roofColor,
      ]) {
        expect(colors).toContain(hexToColor(hex));
      }

      const repainted = vehicle.buildParts(0x123456).map((part) => part.color);
      expect(repainted).toContain(0x123456);
      expect(repainted.filter((color) => color === MAGNET)).toHaveLength(2);
      if (vehicle.id === 'bananamobile') {
        expect(repainted).toContain(GREY_FRONT);
      }
    },
  );
});
