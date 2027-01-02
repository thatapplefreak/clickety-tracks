import { Box3, Vector3 } from 'three';
import { describe, it, expect } from 'vitest';
import '../src/render3d/vehicleParts';
import { GREY_FRONT, MAGNET, hexToColor } from '../src/vehicles/parts';
import { BATCH_2_VEHICLES as batch } from '../src/vehicles/batch-2';
import { isEngineBody } from '../src/train/designs';

describe('Batch 2 wooden railway vehicles', () => {
  it('keeps both halves of the express set under one collection item', () => {
    expect(batch.map((v) => [v.id, ...v.sourceItemIds])).toEqual([
      ['gordon_engine', 'TWR-0036'],
      ['gordon_tender', 'TWR-0036'],
      ['toby', 'TWR-0020'],
      ['stepney', 'TWR-0019'],
      ['oliver', 'TWR-0026'],
      ['neil', 'TWR-0028'],
      ['lady', 'TWR-0023'],
      ['lady_battery', 'TWR-0081'],
      ['fearless_freddie', 'TWR-0079'],
      ['peter_sam', 'TWR-0080'],
    ]);
  });
  it.each(batch)('$id matches its dimensions, paint and role', (v) => {
    const engine = v.id !== 'gordon_tender';
    expect(v.role).toBe(engine ? 'engine' : 'tender');
    expect(isEngineBody(v.baseBody)).toBe(engine);
    expect(v.ownedQuantity).toBe(1);
    expect(v.silhouette2d?.bodyColor).toBe(v.defaultColor);
    const parts = v.buildParts();
    const bounds = new Box3();
    for (const { geometry } of parts) {
      geometry.computeBoundingBox();
      bounds.union(geometry.boundingBox!);
    }
    const size = bounds.getSize(new Vector3());
    expect(bounds.min.y).toBeCloseTo(0);
    expect(size.x).toBeCloseTo(v.lengthMm);
    expect(Math.abs(size.y - v.heightMm)).toBeLessThan(0.6);
    expect(Math.abs(size.z - v.widthMm)).toBeLessThan(0.5);
    expect(parts.some((p) => p.color === hexToColor(v.defaultColor))).toBe(true);
    expect(parts.some((p) => p.color === GREY_FRONT)).toBe(engine);
    for (const side of [-1, 1]) {
      expect(
        parts.some(
          (p) =>
            p.color === MAGNET &&
            p.geometry.boundingBox!.containsPoint(
              new Vector3((side * v.lengthMm) / 2, 9, 0),
            ),
        ),
      ).toBe(true);
    }
    expect(v.buildParts(0x123456).some((p) => p.color === 0x123456)).toBe(true);
  });
});
