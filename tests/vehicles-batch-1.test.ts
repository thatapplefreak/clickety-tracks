import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GREY_FRONT, MAGNET } from '../src/paint';
import { buildPartsGroup } from '../src/render3d/vehicleParts';
import { BATCH_1_VEHICLES } from '../src/vehicles/batch-1';
import { hexToColor, type Part } from '../src/vehicles/parts';

const IDS = [
  'thomas',
  'thomas_happy_birthday',
  'percy',
  'percy_snow',
  'james_engine',
  'james_tender',
  'edward_engine',
  'edward_tender',
  'henry_engine',
  'henry_tender',
];

/** Paint colours of a vehicle's parts, as 0xRRGGBB. */
function colors(parts: Part[]): Set<number> {
  return new Set(parts.map((part) => part.color));
}

function bounds(group: THREE.Group): THREE.Box3 {
  return new THREE.Box3().setFromObject(group);
}

describe('batch 1 vehicles', () => {
  it('holds the ten classic engines and tenders', () => {
    expect(BATCH_1_VEHICLES.map((item) => item.id)).toEqual(IDS);
    const owned = Object.fromEntries(
      BATCH_1_VEHICLES.map((item) => [item.id, item.ownedQuantity]),
    );
    expect(owned).toMatchObject({ thomas: 3, percy: 2, percy_snow: 1 });
    expect(BATCH_1_VEHICLES.find((item) => item.id === 'thomas')!.sourceItemIds).toEqual([
      'TWR-0030',
      'TWR-0031',
      'TWR-0087',
    ]);
  });

  it.each(BATCH_1_VEHICLES.map((item) => [item.id, item] as const))(
    '%s is in wooden railway scale and matches its measurements',
    (_id, item) => {
      if (item.role === 'engine') {
        expect(item.lengthMm).toBeGreaterThanOrEqual(68);
        expect(item.lengthMm).toBeLessThanOrEqual(102);
      } else {
        expect(item.lengthMm).toBeGreaterThanOrEqual(56);
        expect(item.lengthMm).toBeLessThanOrEqual(78);
      }
      expect(item.widthMm).toBeGreaterThanOrEqual(32);
      expect(item.widthMm).toBeLessThanOrEqual(34);
      expect(item.heightMm).toBeGreaterThanOrEqual(26);
      expect(item.heightMm).toBeLessThanOrEqual(48);

      const box = bounds(buildPartsGroup(item.buildParts()));
      const size = box.getSize(new THREE.Vector3());
      expect(size.x).toBeCloseTo(item.lengthMm, 0);
      expect(Math.abs(size.z - item.widthMm)).toBeLessThan(1.5);
      expect(Math.abs(size.y - item.heightMm)).toBeLessThan(1.5);
      // Sits on the rail, square across the track.
      expect(box.min.y).toBeCloseTo(0, 1);
      expect(box.min.z).toBeCloseTo(-box.max.z, 1);
      expect(box.min.x).toBeCloseTo(-box.max.x, 0);
    },
  );

  it.each(BATCH_1_VEHICLES.map((item) => [item.id, item] as const))(
    '%s has magnets, its own colours and a 2D silhouette',
    (_id, item) => {
      const own = colors(item.buildParts());
      expect(own.has(MAGNET)).toBe(true);
      expect(own.has(hexToColor(item.defaultColor))).toBe(true);
      if (item.role === 'engine') expect(own.has(GREY_FRONT)).toBe(true);

      const tinted = colors(item.buildParts(0x00ff00));
      expect(tinted.has(0x00ff00)).toBe(true);
      expect(tinted.has(hexToColor(item.defaultColor))).toBe(false);

      expect(item.silhouette2d).toBeDefined();
      expect(item.silhouette2d!.bodyColor).toBe(item.defaultColor);
      expect(item.silhouette2d!.shape).toBe(item.role === 'engine' ? 'engine' : 'tender');
    },
  );

  it('pairs each tender with its engine', () => {
    for (const name of ['james', 'edward', 'henry']) {
      const engine = BATCH_1_VEHICLES.find((item) => item.id === `${name}_engine`)!;
      const tender = BATCH_1_VEHICLES.find((item) => item.id === `${name}_tender`)!;
      expect(engine.baseBody).toBe('tender_engine');
      expect(tender.role).toBe('tender');
      expect(tender.defaultColor).toBe(engine.defaultColor);
      expect(tender.sourceItemIds).toEqual(engine.sourceItemIds);
    }
  });
});
