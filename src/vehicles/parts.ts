// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type * as Model from '../render3d/model';
import { MAGNET } from '../paint';

/**
 * The toy-model kit for catalog vehicles: the same `block`, `turned` and `ball` parts
 * the builder bodies are made of, plus their running gear.
 *
 * Batch files import from here and never from `src/render3d`, because the vehicle list
 * is also read by the 2D plan and the train builder, which load before the 3D view.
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

/**
 * Frame, wheels over the grooves, and a round magnet at each end. `axles` are the
 * wheel positions along the vehicle, millimetres from its middle.
 */
export function runningGear(length: number, axles: number[]): Part[] {
  const parts: Part[] = [block([length - 8, 5, 22], DARK, { y: 8 })];
  for (const side of [-1, 1]) {
    parts.push(
      turned(4, 4, MAGNET, { rz: QUARTER, x: side * (length / 2 - 2), y: 9 }, 14),
    );
    for (const x of axles) {
      parts.push(
        turned(6, 4, DARK, { rx: QUARTER, x, y: 6, z: side * 13 }, 16),
        turned(2.4, 1, BRASS_HUB, { rx: QUARTER, x, y: 6, z: side * 15.3 }, 10),
      );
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
