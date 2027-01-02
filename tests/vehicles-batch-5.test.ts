// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { Box3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createVehicleMesh } from '../src/render3d/trainMesh';
import { BATCH_5_VEHICLES as batch } from '../src/vehicles/batch-5';
import { GREY_FRONT, MAGNET, hexToColor } from '../src/vehicles/parts';

describe('batch 5', () => {
  it('keeps the two coaches and boxed pair distinct in the inventory', () => {
    expect(Object.fromEntries(batch.map((v) => [v.id, v.sourceItemIds]))).toEqual({
      tiny_conductors_engine: ['TWR-0101'],
      clarabel: ['TWR-0032', 'TWR-0082'],
      henrietta: ['TWR-0049'],
      toad: ['TWR-0039'],
      sodor_line_caboose: ['TWR-0048'],
      winter_wonderland_caboose: ['TWR-0051'],
      sesame_pigeon_caboose: ['TWR-0063'],
      sesame_elmo_oscar_car: ['TWR-0062'],
      box_car: ['TWR-0046'],
      happy_birthday_box_car: ['TWR-0088'],
    });
    expect(batch).toHaveLength(10);
    for (const v of batch)
      expect(v.ownedQuantity).toBe(['clarabel', 'box_car'].includes(v.id) ? 2 : 1);
  });
  it.each(batch)('$id fits its declared envelope and sits on the rails', (v) => {
    const bounds = new Box3().setFromObject(createVehicleMesh(v.id)!);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeCloseTo(v.heightMm);
    for (const side of [-1, 1]) {
      const end = side === 1 ? bounds.max : bounds.min;
      expect(end.x).toBeCloseTo((side * v.lengthMm) / 2);
      expect(end.z).toBeCloseTo((side * v.widthMm) / 2);
    }
  });
  it.each(batch)('$id keeps its magnets and trim when repainted', (v) => {
    const colors = v.buildParts().map((p) => p.color);
    expect(colors.filter((c) => c === MAGNET)).toHaveLength(2);
    expect(v.silhouette2d?.bodyColor).toBe(v.defaultColor);
    expect(v.silhouette2d?.shape).toBeTruthy();
    for (const value of [
      v.defaultColor,
      v.silhouette2d?.accentColor,
      v.silhouette2d?.roofColor,
    ])
      expect(colors).toContain(hexToColor(value));
    const tinted = v.buildParts(0x123456).map((p) => p.color);
    expect(tinted).toContain(0x123456);
    expect(tinted.filter((c) => c === MAGNET)).toHaveLength(2);
    if (
      ['tiny_conductors_engine', 'clarabel', 'toad'].includes(v.id) ||
      v.id.startsWith('sesame_')
    )
      expect(tinted).toContain(GREY_FRONT);
  });
});
