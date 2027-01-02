import { createHash } from 'node:crypto';
import { Box3, Vector3 } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import '../src/render3d/vehicleParts';
import { ball, block, dowel, mirrored, place, turned } from '../src/render3d/model';
import { SHAPE_FAMILIES } from '../src/vehicles/families';
import {
  clearSharedShapes,
  installPartKit,
  MAGNET,
  runningGear,
  sharedShape,
  sharedShapeStats,
  sharedShapesUsed,
  type Part,
} from '../src/vehicles/parts';
import { getCatalogVehicle, VEHICLE_CATALOG } from '../src/vehicles/registry';

/** Every vertex position of the parts, rounded and sorted, so order does not matter. */
function shape(parts: Part[]): string {
  const each = parts.map(({ geometry }) => {
    const plain = geometry.index ? geometry.toNonIndexed() : geometry;
    const values = Array.from(plain.getAttribute('position').array, (n) =>
      (Math.round(n * 1000) / 1000 + 0).toFixed(3),
    );
    return createHash('sha1').update(values.join(',')).digest('hex');
  });
  return each.sort().join('|');
}

/** The shape with each part's colour, so two paint jobs of one shape differ. */
function painted(parts: Part[]): string {
  return parts
    .map((part) => `${part.color}:${shape([part])}`)
    .sort()
    .join('|');
}

function vehicle(id: string) {
  const found = getCatalogVehicle(id);
  if (!found) throw new Error(`No vehicle ${id}`);
  return found;
}

function bounds(parts: Part[]): Box3 {
  const box = new Box3();
  for (const { geometry } of parts) {
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox!);
  }
  return box;
}

beforeEach(() => clearSharedShapes());

describe('shape families', () => {
  const families = Object.entries(SHAPE_FAMILIES);
  const uses = (key: string, family: string) =>
    key === family || key.startsWith(`${family}:`);

  it('lists each catalog vehicle at most once, in families of two or more', () => {
    const ids = families.flatMap(([, members]) => members);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(getCatalogVehicle(id), id).toBeDefined();
    for (const [family, members] of families) {
      expect(members.length, family).toBeGreaterThanOrEqual(2);
    }
    expect(families).toHaveLength(21);
  });

  it.each(families)(
    'draws every vehicle of %s, and no other, from it',
    (family, members) => {
      for (const item of VEHICLE_CATALOG) {
        const keys = sharedShapesUsed(() => item.buildParts());
        expect(
          keys.some((key) => uses(key, family)),
          `${item.id} and ${family}`,
        ).toBe(members.includes(item.id));
      }
    },
  );

  it.each(families)('keeps the vehicles of %s apart', (_family, members) => {
    // Same-shape toys may differ only in paint, but never come out as one mesh.
    const looks = members.map((id) => painted(vehicle(id).buildParts()));
    expect(new Set(looks).size).toBe(members.length);
  });

  it('gives no two catalog vehicles the same painted model', () => {
    const looks = new Map<string, string>();
    for (const item of VEHICLE_CATALOG) {
      const look = painted(item.buildParts());
      expect(looks.get(look), item.id).toBeUndefined();
      looks.set(look, item.id);
    }
  });

  it('draws the barrel cars as one shape in three paint jobs', () => {
    const [purple, blue, dairy] = SHAPE_FAMILIES['barrel-car']!.map((id) =>
      vehicle(id).buildParts(),
    );
    expect(shape(blue!)).toBe(shape(purple!));
    expect(shape(dairy!)).toBe(shape(purple!));
    expect(painted(blue!)).not.toBe(painted(purple!));
  });

  it('keeps distinguishing details on top of a shared shape', () => {
    // Henry is longer than James, Lady's battery engine has a second tank, and the
    // party engine wears streamers over the plain side tank engine.
    const length = (id: string) =>
      bounds(vehicle(id).buildParts()).getSize(new Vector3()).x;
    expect(length('henry_engine')).toBeGreaterThan(length('james_engine'));
    expect(vehicle('lady_battery').buildParts().length).toBeGreaterThan(
      vehicle('lady').buildParts().length,
    );
    expect(vehicle('thomas_happy_birthday').buildParts().length).toBeGreaterThan(
      vehicle('thomas').buildParts().length,
    );
    expect(shape(vehicle('oliver').buildParts())).not.toBe(
      shape(vehicle('stepney').buildParts()),
    );
  });
});

describe('shared geometry', () => {
  const build = ([body, trim]: readonly number[]): Part[] => [
    block([10, 4, 6], body!, { y: 2 }),
    turned(2, 3, trim!, { y: 6 }),
    ball(1, 0x123456, { y: 9 }),
  ];

  it('builds a shape once and copies it in each paint', () => {
    const red = sharedShape('test-shape', [0xff0000, 0x00ff00], build);
    const blue = sharedShape('test-shape', [0x0000ff, 0x00ff00], build);
    expect(sharedShapeStats()).toEqual({ shapes: 1, builds: 1, reuses: 1 });
    expect(red.map((part) => part.color)).toEqual([0xff0000, 0x00ff00, 0x123456]);
    expect(blue.map((part) => part.color)).toEqual([0x0000ff, 0x00ff00, 0x123456]);
    expect(shape(blue)).toBe(shape(red));
    expect(blue[0]!.geometry).not.toBe(red[0]!.geometry);
  });

  it('hands out copies that can be moved without moving the next one', () => {
    const first = sharedShape('test-shape', [1, 2], build);
    place(first, { x: 50 });
    mirrored(first);
    const next = sharedShape('test-shape', [1, 2], build);
    expect(bounds(next).min.x).toBeCloseTo(-5);
  });

  it('keeps shapes with different keys or slot counts apart', () => {
    sharedShape('test-shape', [1, 2], build);
    sharedShape('test-shape:long', [1, 2], build);
    sharedShape('test-shape', [1, 2, 3], build);
    expect(sharedShapeStats().builds).toBe(3);
  });

  it('refuses a shape that works a colour out from a paint slot', () => {
    expect(() =>
      sharedShape('test-shaded', [0x808080], ([body]) => [
        block([1, 1, 1], (body! >>> 1) & 0xffffffff),
      ]),
    ).toThrow(/worked out a colour/);
  });

  it('reuses a vehicle model when it is painted another colour', () => {
    const james = vehicle('james_engine');
    const own = james.buildParts();
    const { builds } = sharedShapeStats();
    const tinted = james.buildParts(0x00aa00);
    expect(sharedShapeStats().builds).toBe(builds);
    expect(shape(tinted)).toBe(shape(own));
    expect(tinted.some((part) => part.color === 0x00aa00)).toBe(true);
  });

  it('builds nothing new for the second vehicle of a family of one shape', () => {
    vehicle('tidmouth_milk_tanker').buildParts();
    const { builds } = sharedShapeStats();
    vehicle('tar_tanker').buildParts();
    expect(sharedShapeStats().builds).toBe(builds);
  });

  it('starts again when another part kit is installed', () => {
    sharedShape('test-shape', [1, 2], build);
    expect(sharedShapeStats().shapes).toBe(1);
    installPartKit({ block, turned, ball, dowel, place, mirrored });
    expect(sharedShapeStats()).toEqual({ shapes: 0, builds: 0, reuses: 0 });
    sharedShape('test-shape', [1, 2], build);
    expect(sharedShapeStats().builds).toBe(1);
  });
});

describe('running gear', () => {
  it('keeps the builder bodies gear: frame, six wheels with hubs, two magnets', () => {
    const parts = runningGear(84, [-22, 0, 22]);
    expect(parts).toHaveLength(1 + 2 + 3 * 2 * 2);
    const box = bounds(parts);
    expect(box.min.y).toBeCloseTo(0);
    expect(box.getSize(new Vector3()).x).toBeCloseTo(84);
    expect(parts.filter((part) => part.color === MAGNET)).toHaveLength(2);
  });

  it('shares gear geometry between vehicles whose gear differs only in colour', () => {
    const style = (wheel: number) => ({
      wheel: { radius: 6, width: 4, z: 13, color: wheel },
    });
    const red = runningGear(60, [-17, 17], style(0xff0000));
    const builds = sharedShapeStats().builds;
    const blue = runningGear(60, [-17, 17], style(0x0000ff));
    expect(sharedShapeStats().builds).toBe(builds);
    expect(shape(blue)).toBe(shape(red));
    runningGear(62, [-17, 17], style(0x0000ff));
    expect(sharedShapeStats().builds).toBe(builds + 1);
  });

  it('puts end pieces only where asked, and sizes each wheel on its rail', () => {
    const parts = runningGear(80, [{ x: -20, radius: 10 }, 20], {
      frame: [],
      ends: [{ radius: 4, length: 4, inset: 2, y: 9, color: MAGNET }],
      endsAt: [-1],
      wheel: {
        radius: 6,
        width: 4,
        z: 13,
        color: 0x111111,
        spokes: {
          count: 6,
          length: 1.5,
          thickness: 1,
          depth: 0.5,
          out: 0.2,
          color: 0x222222,
          bevel: 0.1,
        },
      },
    });
    const magnets = parts.filter((part) => part.color === MAGNET);
    expect(magnets).toHaveLength(1);
    expect(bounds(magnets).min.x).toBeCloseTo(-40);
    expect(parts.filter((part) => part.color === 0x222222)).toHaveLength(6 * 2 * 2);
    const tyres = parts
      .filter((part) => part.color === 0x111111)
      .map((part) => bounds([part]));
    for (const tyre of tyres) expect(tyre.min.y).toBeCloseTo(0);
    expect(Math.max(...tyres.map((tyre) => tyre.max.y))).toBeCloseTo(20);
  });
});
