// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type * as Model from '../render3d/model';
import { MAGNET } from '../paint';

/**
 * The toy-model kit for catalog vehicles: the same `block`, `turned` and `ball` parts
 * the builder bodies are made of, plus their running gear.
 *
 * Batch files and the shape families in `./families` import from here and never from
 * `src/render3d`, because the vehicle list is also read by the 2D plan and the train
 * builder, which load before the 3D view.
 * The 3D view hands its kit over when it loads (see `src/render3d/vehicleParts.ts`),
 * and only the 3D view calls `buildParts`, so the parts are always there when needed.
 */

export type { Part, Placement } from '../render3d/model';
export { BRASS, GREY_FRONT, MAGNET, PAINT } from '../paint';

type Part = Model.Part;

/** Width of a vehicle body over its sides, millimetres. */
export const BODY_WIDTH = 32;
/** A quarter turn, to lay a `turned` part on its side. */
export const QUARTER = Math.PI / 2;

export interface PartKit {
  block: typeof Model.block;
  turned: typeof Model.turned;
  ball: typeof Model.ball;
  dowel: typeof Model.dowel;
  place: typeof Model.place;
  mirrored: typeof Model.mirrored;
}

let kit: PartKit | null = null;

/** Called by the 3D view when it loads. */
export function installPartKit(next: PartKit): void {
  if (kit && kit !== next) clearSharedShapes();
  kit = next;
}

export function partKitInstalled(): boolean {
  return kit !== null;
}

function use(): PartKit {
  if (!kit) {
    throw new Error(
      'Vehicle parts come from the 3D view: import src/render3d/vehicleParts first.',
    );
  }
  return kit;
}

/** Block with softened edges, centred on its placement. */
export const block: PartKit['block'] = (...args) => use().block(...args);
/** Dowel, cone, or disc standing on the Y axis, centred on its placement. */
export const turned: PartKit['turned'] = (...args) => use().turned(...args);
/** Roughly carved ball with flat facets. */
export const ball: PartKit['ball'] = (...args) => use().ball(...args);
/** Dowel between two points. */
export const dowel: PartKit['dowel'] = (...args) => use().dowel(...args);
/** Turn and move finished parts together. */
export const place: PartKit['place'] = (...args) => use().place(...args);
/** Finished parts mirrored across the vehicle, left for right. */
export const mirrored: PartKit['mirrored'] = (...args) => use().mirrored(...args);

const DARK = 0x33291f;
const BRASS_HUB = 0xd9a93f;

// ─── Shared geometry ────────────────────────────────────────────────────────────

/**
 * Colours handed to a shared shape are swapped for these stand-ins while it is built,
 * so the cached geometry holds no colour at all: stand-in `-1 - i` is colour `i`.
 */
const slot = (index: number): number => -1 - index;

const shapes = new Map<string, Part[]>();
const shapeStats = { builds: 0, reuses: 0 };
/** Keys of the shared shapes used while `sharedShapesUsed` runs. */
let watching: Set<string> | null = null;

/**
 * Parts of a shape that several vehicles share, built once and then copied. `key`
 * names the shape and everything that changes its geometry; `colors` are the paints,
 * and `build` gets stand-ins for them. Only the copies' colours differ, so a shape
 * can be drawn in any paint without building its geometry again.
 *
 * `build` must use its colours only as part colours: no shading or comparing them.
 * A colour that depends on another is worked out first and passed in its own slot.
 */
export function sharedShape<const C extends readonly number[]>(
  key: string,
  colors: C,
  build: (paint: { [K in keyof C]: number }) => Part[],
): Part[] {
  const cacheKey = `${key}|${colors.length}`;
  watching?.add(key);
  let template = shapes.get(cacheKey);
  if (template) {
    shapeStats.reuses += 1;
  } else {
    const stand = colors.map((_, i) => slot(i)) as { [K in keyof C]: number };
    template = build(stand);
    for (const part of template) {
      if (part.color < 0 ? -1 - part.color >= colors.length : part.color > 0xffffff) {
        throw new Error(`Shape ${key} worked out a colour from a paint slot.`);
      }
    }
    shapes.set(cacheKey, template);
    shapeStats.builds += 1;
  }
  return template.map((part) => ({
    ...part,
    color: part.color < 0 ? colors[-1 - part.color]! : part.color,
    geometry: part.geometry.clone(),
  }));
}

/** How many shapes are cached, and how often they were built and reused. */
export function sharedShapeStats(): { shapes: number; builds: number; reuses: number } {
  return { shapes: shapes.size, ...shapeStats };
}

/** Keys of the shared shapes `run` uses, such as the shapes of one vehicle. */
export function sharedShapesUsed(run: () => void): string[] {
  const outer = watching;
  const used = new Set<string>();
  watching = used;
  try {
    run();
    return [...used];
  } finally {
    used.forEach((key) => outer?.add(key));
    watching = outer;
  }
}

/** Drops the cached shapes, as when a new part kit is installed. */
export function clearSharedShapes(): void {
  for (const parts of shapes.values()) {
    for (const part of parts) part.geometry.dispose();
  }
  shapes.clear();
  shapeStats.builds = 0;
  shapeStats.reuses = 0;
}

// ─── Running gear ───────────────────────────────────────────────────────────────

/** A block of the frame under the body, centred across the vehicle. */
export interface GearFrame {
  size: [x: number, y: number, z: number];
  color: number;
  y: number;
  x?: number | undefined;
  bevel?: number | undefined;
}

/** A piece at each end: a round magnet, the collar behind it, or a square stem. */
export type GearEnd =
  | {
      /** Round piece lying along the vehicle. */
      radius: number;
      length: number;
      /** From the vehicle's end to the middle of the piece. */
      inset: number;
      y: number;
      color: number;
      sides?: number | undefined;
    }
  | {
      block: [x: number, y: number, z: number];
      inset: number;
      y: number;
      color: number;
    };

/** A disc on the outside of a wheel: a dish, a hub, or a cap. */
export interface WheelLayer {
  /** Millimetres, or a share of the wheel radius when `scaled`. */
  radius: number;
  scaled?: boolean | undefined;
  width: number;
  color: number;
  /** From the outer face of the wheel to the middle of this disc, outward. */
  out: number;
  sides?: number | undefined;
}

/** Thin bars across a wheel face, as on spoked wheels. */
export interface WheelSpokes {
  count: number;
  /** A share of the wheel radius. */
  length: number;
  thickness: number;
  depth: number;
  out: number;
  color: number;
  bevel: number;
}

export interface GearWheel {
  radius: number;
  width: number;
  /** Middle of the wheel across from the middle of the vehicle. */
  z: number;
  color: number;
  sides?: number | undefined;
  layers?: WheelLayer[] | undefined;
  spokes?: WheelSpokes | undefined;
}

/** A wheel position along the vehicle, or one with its own size. */
export type GearAxle =
  | number
  | {
      x: number;
      radius?: number | undefined;
      width?: number | undefined;
      z?: number | undefined;
    };

export interface GearStyle {
  /** Frame blocks; none when empty. */
  frame?: GearFrame[] | undefined;
  /** Pieces at each end, at `±(length / 2 - inset)`. */
  ends?: GearEnd[] | undefined;
  /** Which ends carry them: -1 the back, 1 the front. Both by default. */
  endsAt?: readonly (-1 | 1)[] | undefined;
  wheel?: GearWheel | undefined;
}

interface FullGear {
  frame: GearFrame[];
  ends: GearEnd[];
  wheel: GearWheel;
}

/** The plain running gear of the builder bodies, in its own brown and brass. */
function plainGear(length: number): FullGear {
  return {
    frame: [{ size: [length - 8, 5, 22], color: DARK, y: 8 }],
    ends: [{ radius: 4, length: 4, inset: 2, y: 9, color: MAGNET, sides: 14 }],
    wheel: {
      radius: 6,
      width: 4,
      z: 13,
      color: DARK,
      layers: [{ radius: 2.4, width: 1, color: BRASS_HUB, out: 0.3, sides: 10 }],
    },
  };
}

/** Every colour in a style, in a fixed order, and a copy that takes them from `paint`. */
function gearColors(style: FullGear): {
  colors: number[];
  repaint: (paint: readonly number[]) => FullGear;
} {
  const colors: number[] = [];
  const take = <T extends { color: number }>(item: T): T => {
    colors.push(item.color);
    return item;
  };
  style.frame.forEach(take);
  style.ends.forEach(take);
  take(style.wheel);
  style.wheel.layers?.forEach(take);
  if (style.wheel.spokes) take(style.wheel.spokes);
  return {
    colors,
    repaint: (paint) => {
      let i = 0;
      const next = <T extends { color: number }>(item: T): T => ({
        ...item,
        color: paint[i++]!,
      });
      const frame = style.frame.map(next);
      const ends = style.ends.map(next);
      const wheel = next(style.wheel);
      wheel.layers = style.wheel.layers?.map(next);
      if (style.wheel.spokes) wheel.spokes = next(style.wheel.spokes);
      return { frame, ends, wheel };
    },
  };
}

/**
 * Frame, wheels over the grooves, and a round magnet at each end. `axles` are the
 * wheel positions along the vehicle, millimetres from its middle. With no `style` this
 * is the builder bodies' own gear; a `style` gives a toy its own frame, end pieces
 * and wheels. The geometry is shared by every vehicle with the same gear.
 */
export function runningGear(
  length: number,
  axles: readonly GearAxle[],
  style: GearStyle = {},
): Part[] {
  const plain = plainGear(length);
  const full = {
    frame: style.frame ?? plain.frame,
    ends: style.ends ?? plain.ends,
    wheel: style.wheel ?? plain.wheel,
  };
  const endsAt = style.endsAt ?? [-1, 1];
  const { colors, repaint } = gearColors(full);
  // Colours are left out of the key: they are the slots.
  const shape = repaint(colors.map(() => 0));
  const key = `gear:${JSON.stringify([length, axles, endsAt, shape])}`;
  return sharedShape(key, colors, (paint) =>
    gearParts(length, axles, endsAt, repaint(paint)),
  );
}

function gearParts(
  length: number,
  axles: readonly GearAxle[],
  endsAt: readonly (-1 | 1)[],
  { frame, ends, wheel }: FullGear,
): Part[] {
  const parts: Part[] = frame.map((item) =>
    block(item.size, item.color, { x: item.x ?? 0, y: item.y }, item.bevel),
  );
  for (const end of endsAt) {
    for (const item of ends) {
      const x = end * (length / 2 - item.inset);
      parts.push(
        'block' in item
          ? block(item.block, item.color, { x, y: item.y })
          : turned(
              item.radius,
              item.length,
              item.color,
              { rz: QUARTER, x, y: item.y },
              item.sides,
            ),
      );
    }
  }
  for (const side of [-1, 1]) {
    for (const axle of axles) {
      const {
        x,
        radius = wheel.radius,
        width = wheel.width,
        z = wheel.z,
      } = typeof axle === 'number' ? { x: axle } : axle;
      const face = z + width / 2;
      parts.push(
        turned(
          radius,
          width,
          wheel.color,
          { rx: QUARTER, x, y: radius, z: side * z },
          wheel.sides,
        ),
      );
      for (const layer of wheel.layers ?? []) {
        parts.push(
          turned(
            layer.scaled ? radius * layer.radius : layer.radius,
            layer.width,
            layer.color,
            { rx: QUARTER, x, y: radius, z: side * (face + layer.out) },
            layer.sides,
          ),
        );
      }
      const spokes = wheel.spokes;
      for (let i = 0; spokes && i < spokes.count; i += 1) {
        parts.push(
          block(
            [radius * spokes.length, spokes.thickness, spokes.depth],
            spokes.color,
            {
              x,
              y: radius,
              z: side * (face + spokes.out),
              rz: (i * Math.PI) / spokes.count,
            },
            spokes.bevel,
          ),
        );
      }
    }
  }
  return parts;
}

/** `#rrggbb` as 0xRRGGBB, or `fallback` for anything else. */
export function hexToColor(value: string | undefined, fallback = 0): number {
  return value && /^#[0-9a-f]{6}$/i.test(value)
    ? Number.parseInt(value.slice(1), 16)
    : fallback;
}
