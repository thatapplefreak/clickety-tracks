// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { PAINT } from '../../paint';
import { block, dowel, QUARTER, sharedShape, turned, type Part } from '../parts';
import { WORK_BASE_TOP as BASE_TOP, workGear } from './gear';

/** The working and novelty cars: painted wood and plastic on a black base. */

const RIVET = PAINT.silver;
const FRAME_GREY = 0x5b6066;
const GLASS = 0xd3e8ee;
const STAND_GREY = 0xb3b8be;

/** Small round rivet head standing on a surface at height `y`. */
function rivet(x: number, y: number, z: number): Part {
  return turned(1.1, 0.8, RIVET, { x, y: y + 0.4, z }, 10);
}

/** A cylinder lying along the car, centred at `x`, with radius `top` at its back end. */
function along(
  radius: number | [back: number, front: number],
  length: number,
  color: number,
  x: number,
  y: number,
  z = 0,
  sides = 24,
): Part {
  return turned(radius, length, color, { rz: QUARTER, x, y, z }, sides);
}

/** A rectangle of thin painted lines on a car side facing +Z (`face` = 1) or -Z. */
function outline(
  x: number,
  y: number,
  length: number,
  height: number,
  color: number,
  z: number,
  w = 0.7,
): Part[] {
  return [
    block([length, w, 0.4], color, { x, y: y + height / 2, z }, 0.15),
    block([length, w, 0.4], color, { x, y: y - height / 2, z }, 0.15),
    block([w, height, 0.4], color, { x: x + length / 2, y, z }, 0.15),
    block([w, height, 0.4], color, { x: x - length / 2, y, z }, 0.15),
  ];
}

/** Rivets, round parts lying along a car, and painted outlines on a side. */
export const workKit = { rivet, along, outline };

/**
 * Flat wagon: the black base with a painted wooden deck `deck` millimetres thick on
 * top, the full width of the car. Its load is each wagon's own.
 */
export function flatWagon(
  shape: { length: number; axles: number[]; deck: number },
  paint: { body: number },
): Part[] {
  const { length, axles, deck } = shape;
  return [
    ...workGear(length, axles),
    ...sharedShape(`flat-wagon:${length}:${deck}`, [paint.body], ([body]) => [
      block([length - 4, deck, 32], body, { y: BASE_TOP + deck / 2 }),
    ]),
  ];
}

/**
 * Construction flat: a 4 mm plastic deck with an upright at each end, for a drum or a
 * tipping hopper. `upright` is its height, width across, and distance from the middle.
 */
export function constructionFlat(
  shape: {
    length: number;
    axles: number[];
    upright: [height: number, width: number, x: number];
  },
  paint: { deck: number },
): Part[] {
  const { length, axles, upright } = shape;
  const [height, width, x] = upright;
  const deckTop = BASE_TOP + 4;
  return [
    ...workGear(length, axles),
    ...sharedShape(
      `construction-flat:${length}:${upright.join(',')}`,
      [paint.deck],
      ([deck]) => [
        block(
          [length - 6, deckTop - BASE_TOP, 32],
          deck,
          { y: (deckTop + BASE_TOP) / 2 },
          0.8,
        ),
        block([3, height, width], deck, { x, y: deckTop + height / 2 }, 0.8),
        block([3, height, width], deck, { x: -x, y: deckTop + height / 2 }, 0.8),
      ],
    ),
  ];
}

/**
 * Cylindrical aquarium car: black base, grey plastic frame, end blocks in the car's
 * colour and the clear tank between them, drawn as glass end rings and rods so the
 * animal inside shows through. The animal is each car's own. `plaque` adds a plain
 * grey plaque on the front end block.
 */
export function cylinderAquarium(
  shape: { plaque: boolean },
  paint: { body: number },
): Part[] {
  return [
    ...workGear(58, [-16, 16]),
    ...sharedShape(`cylinder-aquarium:${shape.plaque}`, [paint.body], ([body]) =>
      cylinderAquariumBody(body, shape.plaque),
    ),
  ];
}

function cylinderAquariumBody(body: number, plaque: boolean): Part[] {
  const length = 58;
  const frameTop = BASE_TOP + 5;
  const endTop = 35;
  const axisY = 28;
  const radius = 9;
  const parts: Part[] = [
    block(
      [length - 4, frameTop - BASE_TOP, 32],
      FRAME_GREY,
      { y: (frameTop + BASE_TOP) / 2 },
      0.8,
    ),
    block([8, endTop - frameTop, 30], body, { x: 23, y: (endTop + frameTop) / 2 }, 0.8),
    block([8, endTop - frameTop, 30], body, { x: -23, y: (endTop + frameTop) / 2 }, 0.8),
    rivet(23, endTop, 9),
    rivet(-23, endTop, -9),
    // The clear tank: end rings, rods round it and the little stand inside.
    along(radius, 1.6, GLASS, 18.2, axisY, 0, 28),
    along(radius, 1.6, GLASS, -18.2, axisY, 0, 28),
    block([30, 1.2, 9], STAND_GREY, { y: axisY - radius + 2 }, 0.3),
  ];
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    const y = axisY + Math.sin(a) * (radius - 0.5);
    const z = Math.cos(a) * (radius - 0.5);
    parts.push(dowel([-17.5, y, z], [17.5, y, z], 0.35, GLASS, 6));
  }
  if (plaque) {
    // Plain grey plaque on the end block.
    parts.push(block([0.6, 6, 6], FRAME_GREY, { x: 27.2, y: 29, z: -9 }, 0.2));
  }
  return parts;
}
