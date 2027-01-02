// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GREY_FRONT, MAGNET } from '../src/paint';
import { buildPartsGroup } from '../src/render3d/vehicleParts';
import { CAR_BODIES } from '../src/train/designs';
import { BATCH_7_VEHICLES } from '../src/vehicles/batch-7';
import { hexToColor, type Part } from '../src/vehicles/parts';
import { VEHICLE_BATCHES } from '../src/vehicles/registry';

const IDS = [
  'ballast_loader_car',
  'ballast_car',
  'breakdown_crane_car',
  'breakdown_flatbed_car',
  'handcar',
  'cement_mixer_car',
  'dumper_car',
  'aquarium_car_square',
  'aquarium_car_octopus',
  'aquarium_car_shark',
];

const HEX = /^#[0-9a-f]{6}$/i;

/** Paint colours of a vehicle's parts, as 0xRRGGBB. */
function colors(parts: Part[]): Set<number> {
  return new Set(parts.map((part) => part.color));
}

function bounds(parts: Part[]): THREE.Box3 {
  return new THREE.Box3().setFromObject(buildPartsGroup(parts));
}

const byId = (id: string) => BATCH_7_VEHICLES.find((item) => item.id === id)!;

describe('batch 7 vehicles', () => {
  it('holds the ten working and aquarium cars', () => {
    expect(BATCH_7_VEHICLES.map((item) => item.id)).toEqual(IDS);
    expect(VEHICLE_BATCHES[7]).toBe(BATCH_7_VEHICLES);
    for (const item of BATCH_7_VEHICLES) {
      expect(item.role).toBe('car');
      expect(CAR_BODIES).toContain(item.baseBody);
    }
    const owned = Object.fromEntries(
      BATCH_7_VEHICLES.map((item) => [item.id, item.ownedQuantity]),
    );
    expect(owned).toMatchObject({ aquarium_car_square: 2, handcar: 1, dumper_car: 1 });
    expect(byId('ballast_car').sourceItemIds).toEqual(['TWR-0013']);
    expect(byId('aquarium_car_shark').sourceItemIds).toEqual(['TWR-0092']);
  });

  it.each(BATCH_7_VEHICLES.map((item) => [item.id, item] as const))(
    '%s is in wooden railway scale and matches its measurements',
    (_id, item) => {
      expect(item.lengthMm).toBeGreaterThanOrEqual(56);
      expect(item.lengthMm).toBeLessThanOrEqual(78);
      expect(item.widthMm).toBeGreaterThanOrEqual(32);
      expect(item.widthMm).toBeLessThanOrEqual(34);
      expect(item.heightMm).toBeGreaterThanOrEqual(26);
      expect(item.heightMm).toBeLessThanOrEqual(48);

      const box = bounds(item.buildParts());
      const size = box.getSize(new THREE.Vector3());
      expect(size.x).toBeCloseTo(item.lengthMm, 0);
      expect(Math.abs(size.z - item.widthMm)).toBeLessThan(1.5);
      expect(Math.abs(size.y - item.heightMm)).toBeLessThan(1.5);
      // Sits on the rail, square across the track, magnets flush with each end.
      expect(box.min.y).toBeCloseTo(0, 1);
      expect(box.min.z).toBeCloseTo(-box.max.z, 1);
      expect(box.min.x).toBeCloseTo(-box.max.x, 0);
    },
  );

  it.each(BATCH_7_VEHICLES.map((item) => [item.id, item] as const))(
    '%s has magnets, its own colours, no face and a 2D silhouette',
    (_id, item) => {
      expect(item.defaultColor).toMatch(HEX);
      const own = colors(item.buildParts());
      expect(own.has(MAGNET)).toBe(true);
      expect(own.has(hexToColor(item.defaultColor))).toBe(true);
      // Cars have no front to paint, so no face and no grey face panel.
      expect(own.has(GREY_FRONT)).toBe(false);

      const tinted = colors(item.buildParts(0x00ff00));
      expect(tinted.has(0x00ff00)).toBe(true);
      expect(tinted.has(hexToColor(item.defaultColor))).toBe(false);

      const look = item.silhouette2d!;
      expect(look).toBeDefined();
      expect(look.bodyColor).toBe(item.defaultColor);
      for (const value of [look.accentColor, look.roofColor]) {
        expect(value).toMatch(HEX);
      }
      expect(look.shape).toBeDefined();
    },
  );

  it('pairs the set pieces with matching details', () => {
    for (const [a, b] of [
      ['ballast_loader_car', 'ballast_car'],
      ['breakdown_crane_car', 'breakdown_flatbed_car'],
    ] as const) {
      expect(byId(a).sourceItemIds).toEqual(byId(b).sourceItemIds);
      expect(byId(a).itemNumber).toBe(byId(b).itemNumber);
    }
    expect(byId('breakdown_crane_car').defaultColor).toBe(
      byId('breakdown_flatbed_car').defaultColor,
    );
    expect(byId('aquarium_car_octopus').defaultColor).toBe(
      byId('aquarium_car_shark').defaultColor,
    );
  });

  it('gives each car its signature load', () => {
    // Six wheels on the cement mixer, four on the others.
    const wheels = (id: string) =>
      byId(id)
        .buildParts()
        .filter((part) => part.color === 0x1f2023)
        .map((part) => {
          part.geometry.computeBoundingBox();
          return part.geometry.boundingBox!;
        })
        .filter((box) => box.min.y < 0.01 && box.max.z - box.min.z < 4.5).length;
    expect(wheels('cement_mixer_car')).toBe(6);
    expect(wheels('handcar')).toBe(4);
    // The crane boom rises above everything else in the batch.
    const tallest = [...BATCH_7_VEHICLES].sort((a, b) => b.heightMm - a.heightMm)[0]!;
    expect(tallest.id).toBe('breakdown_crane_car');
    // The two cylinder tanks hold different animals.
    const octopus = colors(byId('aquarium_car_octopus').buildParts());
    const shark = colors(byId('aquarium_car_shark').buildParts());
    expect([...octopus].some((color) => !shark.has(color))).toBe(true);
  });
});
