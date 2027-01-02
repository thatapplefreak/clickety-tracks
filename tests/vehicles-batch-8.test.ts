// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { Box3 } from 'three';
import { expect, it } from 'vitest';
import { createVehicleMesh } from '../src/render3d/trainMesh';
import { BATCH_8_VEHICLES } from '../src/vehicles/batch-8';
import { GREY_FRONT, MAGNET, hexToColor } from '../src/vehicles/parts';

it('maps the ten collection rows to twelve toys', () => {
  expect(
    Object.fromEntries(BATCH_8_VEHICLES.map((v) => [v.id, v.sourceItemIds])),
  ).toEqual({
    circus_animal_car: ['TWR-0043'],
    harold: ['TWR-0015'],
    bertie: ['TWR-0017'],
    terence: ['TWR-0018'],
    byron_bulldozer: ['TWR-0022'],
    butch: ['TWR-0027'],
    controller_car: ['TWR-0042'],
    elizabeth: ['TWR-0083'],
    scoop_digger: ['TWR-0053'],
    lofty_crane: ['TWR-0054'],
  });
  expect(BATCH_8_VEHICLES).toHaveLength(10);
});

it.each(BATCH_8_VEHICLES)(
  '$id fits its catalog dimensions and keeps its fittings when repainted',
  (v) => {
    const circus = v.id === 'circus_animal_car';
    expect(v.ownedQuantity).toBe(circus ? 3 : 1);
    expect(v.role).toBe(circus ? 'car' : 'vehicle');
    expect(v.silhouette2d?.bodyColor).toBe(v.defaultColor);
    expect(v.buildParts().map((p) => p.color)).toContain(hexToColor(v.defaultColor));
    const parts = v.buildParts(0x123456);
    expect(parts.some((p) => p.color === 0x123456)).toBe(true);
    if (!circus) expect(parts.some((p) => p.color === GREY_FRONT)).toBe(true);
    const ends = parts
      .filter((p) => p.color === MAGNET)
      .map((p) => {
        p.geometry.computeBoundingBox();
        return p.geometry.boundingBox!;
      });
    expect(ends.some((b) => Math.abs(b.min.x + v.lengthMm / 2) < 0.01)).toBe(true);
    expect(ends.some((b) => Math.abs(b.max.x - v.lengthMm / 2) < 0.01)).toBe(true);
    const box = new Box3().setFromObject(createVehicleMesh(v.id)!);
    expect(box.min.y).toBeCloseTo(0, 1);
    expect(box.max.y).toBeCloseTo(v.heightMm, 0);
    expect(box.max.z - box.min.z).toBeCloseTo(v.widthMm, 0);
    expect(box.max.x - box.min.x).toBeCloseTo(v.lengthMm, 1);
  },
);
