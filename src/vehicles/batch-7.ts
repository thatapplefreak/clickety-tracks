// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  ball,
  block,
  dowel,
  hexToColor,
  MAGNET,
  PAINT,
  place,
  QUARTER,
  turned,
  type Part,
} from './parts';
import type { CatalogVehicle } from './types';

/**
 * Batch 7: the working and novelty cars. Ballast cars, the breakdown crane and its
 * flatbed, the pump handcar, the cement mixer and dumper, and three aquarium cars.
 * Each stands on a black wooden base on black spoked wheels with a round magnet at
 * each end; the painted wood, plastic loads and cargo sit on top as plain blocks.
 */

const BLACK = 0x1f2023;
const WHEEL_FACE = 0x2b2d31;
const HUB = 0x3a3d42;
const RIVET = PAINT.silver;
/** Painted side lines stand this far out from the middle of the car. */
const SIDE = 15.6;

/** Top of the black wooden base, where the painted body starts. */
const BASE_TOP = 14;

/**
 * Black base, black spoked wheels over the grooves and a round magnet on a black collar
 * at each end. `axles` are the wheel positions along the car from its middle.
 */
function gear(length: number, axles: number[], radius = 6): Part[] {
  const half = length / 2;
  const parts: Part[] = [
    block([length - 6, BASE_TOP - 5, 22], BLACK, { y: (BASE_TOP + 5) / 2 }),
  ];
  for (const end of [-1, 1]) {
    parts.push(
      turned(4.2, 3, BLACK, { rz: QUARTER, x: end * (half - 4.5), y: 9 }, 14),
      turned(4, 3, MAGNET, { rz: QUARTER, x: end * (half - 1.5), y: 9 }, 14),
    );
    for (const x of axles) {
      parts.push(
        turned(radius, 4, BLACK, { rx: QUARTER, x, y: radius, z: end * 13 }, 20),
        turned(
          radius * 0.8,
          0.5,
          WHEEL_FACE,
          { rx: QUARTER, x, y: radius, z: end * 15.1 },
          20,
        ),
        turned(radius * 0.36, 1, HUB, { rx: QUARTER, x, y: radius, z: end * 15.5 }, 12),
      );
    }
  }
  return parts;
}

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

// ---------------------------------------------------------------------------------
// Sodor Railway Repair set: the yellow ballast loader car and the dark ballast car
// ---------------------------------------------------------------------------------

const LOADER_YELLOW = '#f2c41c';
const CHUTE_YELLOW = 0xf7d43a;
const GRAVEL = 0xc8cbc5;
const GRAVEL_SHADE = 0xa6aaa4;
const GRAVEL_LIGHT = 0xdfe1dc;

/**
 * One swivelling plastic chute, built along +X from its pivot and then tipped up by
 * `angle` toward the back of the car: a trough with two rails and gravel inside.
 */
function chute(length: number, angle: number, x: number, y: number, z: number): Part[] {
  const mid = -length / 2;
  const trough: Part[] = [
    block([length, 1.2, 6.4], CHUTE_YELLOW, { x: mid, y: 0.6 }, 0.4),
    block([length, 3, 1.2], CHUTE_YELLOW, { x: mid, y: 1.8, z: 3.2 }, 0.4),
    block([length, 3, 1.2], CHUTE_YELLOW, { x: mid, y: 1.8, z: -3.2 }, 0.4),
    block([length - 3, 1.4, 4.6], GRAVEL, { x: mid - 0.5, y: 1.9 }, 0.5),
  ];
  for (let i = 0; i < 4; i += 1) {
    trough.push(
      ball(
        1.1,
        GRAVEL_SHADE,
        { x: -4 - i * (length / 5), y: 2.6, z: (i % 2) * 1.4 - 0.7 },
        0.6,
      ),
    );
  }
  return [
    // Round plastic pivot on the deck.
    turned(3.4, 2.4, CHUTE_YELLOW, { x, y: y - 0.9, z }, 18),
    rivet(x, y + 0.3, z),
    ...place(trough, { rz: -angle, x, y: y + 0.5, z }),
  ];
}

function ballastLoaderParts(tint?: number): Part[] {
  const body = tint ?? hexToColor(LOADER_YELLOW);
  const length = 60;
  return [
    ...gear(length, [-17, 17]),
    // Thick yellow wooden deck with a raised step at the back.
    block([length - 4, 6, 32], body, { y: BASE_TOP + 3 }),
    block([18, 3, 28], body, { x: -17, y: BASE_TOP + 7.5 }, 0.8),
    ...chute(28, 0.74, 20, BASE_TOP + 7, 8),
    ...chute(28, 0.74, 8, BASE_TOP + 7, -8),
    ...chute(24, 0.74, -5, BASE_TOP + 10, 1),
  ];
}

const BALLAST_GREEN = '#3c4a2c';
const BALLAST_LINE = 0x97ad6a;

function ballastCarParts(tint?: number): Part[] {
  const body = tint ?? hexToColor(BALLAST_GREEN);
  const length = 58;
  const boxLength = 52;
  const low = BASE_TOP;
  const high = 27;
  const mid = (low + high) / 2;
  const parts: Part[] = [
    ...gear(length, [-16, 16]),
    block([boxLength, high - low, 31], body, { y: mid }, 1),
    // Black rim round the top of the box.
    block([boxLength + 1, 2, 32], BLACK, { y: high + 0.6 }, 0.6),
    // Gravel heaped in the box.
    block([boxLength - 4, 3, 28], GRAVEL, { y: high + 2 }, 1.2),
  ];
  // Stones heaped over the load, in rows across the box.
  for (let i = 0; i < 24; i += 1) {
    const x = -21 + (i % 8) * 6 + (Math.floor(i / 8) % 2) * 3;
    const z = -8 + Math.floor(i / 8) * 8;
    parts.push(ball(2.2, i % 3 ? GRAVEL : GRAVEL_LIGHT, { x, y: high + 3.2, z }, 0.7));
  }
  for (const side of [-1, 1]) {
    const z = side * SIDE;
    // Plank lines, the painted frame and the cross brace on each side.
    parts.push(...outline(0, mid, boxLength - 3, high - low - 3, BALLAST_LINE, z));
    for (const y of [low + 4.2, low + 8.6]) {
      parts.push(block([boxLength - 3, 0.6, 0.4], BALLAST_LINE, { y, z }, 0.15));
    }
    for (const x of [-12.5, 12.5]) {
      parts.push(block([0.7, high - low - 3, 0.4], BALLAST_LINE, { x, y: mid, z }, 0.15));
      parts.push(
        dowel([x - 11, low + 1.6, z], [x + 11, high - 1.6, z], 0.35, BALLAST_LINE),
        dowel([x - 11, high - 1.6, z], [x + 11, low + 1.6, z], 0.35, BALLAST_LINE),
      );
    }
  }
  return parts;
}

// ---------------------------------------------------------------------------------
// Breakdown train: the crane car and its flatbed
// ---------------------------------------------------------------------------------

const OLIVE = '#7a7428';
const OLIVE_SHADE = 0x5f5a1e;
const BOOM_YELLOW = 0xeedb4f;
const LIFT_RED = 0xc7352b;
const STRING = 0xd8ccae;
const HOLE = 0x1a1a17;

/** The yellow plastic lattice boom, built along +X from its foot. */
function boom(length: number): Part[] {
  const parts: Part[] = [
    block([length, 2, 7], BOOM_YELLOW, { x: length / 2, y: 3.2 }, 0.5),
    block([length, 2, 7], BOOM_YELLOW, { x: length / 2, y: -3.2 }, 0.5),
    // Head of the boom, turned down a little toward the front.
    block([6, 6, 7], BOOM_YELLOW, { x: length + 1.5, y: 0.5 }, 0.8),
    block([6, 8.4, 7], BOOM_YELLOW, { x: 1, y: 0 }, 0.8),
  ];
  const bays = 5;
  const step = (length - 4) / bays;
  for (let i = 0; i < bays; i += 1) {
    const x0 = 4 + i * step;
    parts.push(
      dowel([x0, -2.4, 0], [x0 + step, 2.4, 0], 0.8, BOOM_YELLOW),
      dowel([x0 + step, -2.4, 0], [x0 + step, 2.4, 0], 0.6, BOOM_YELLOW),
    );
  }
  return parts;
}

function craneCarParts(tint?: number): Part[] {
  const body = tint ?? hexToColor(OLIVE);
  const length = 58;
  const cabBack = -26;
  const cabFront = 2;
  const cabTop = 31;
  const cabMid = (cabBack + cabFront) / 2;
  const angle = 0.66;
  const boomLength = 29;
  const footX = cabFront - 4;
  const footY = 23;
  const tipX = footX + Math.cos(angle) * (boomLength + 3);
  const tipY = footY + Math.sin(angle) * (boomLength + 3) - 2.5;
  return [
    ...gear(length, [-16, 16]),
    // Crane body on the back of the base: an olive-gold cab with an open slot on top.
    block([cabFront - cabBack, cabTop - BASE_TOP, 30], body, {
      x: cabMid,
      y: (cabTop + BASE_TOP) / 2,
    }),
    block([12, 0.6, 7], HOLE, { x: cabMid - 3, y: cabTop + 0.05 }, 0.2),
    block(
      [cabFront - cabBack - 2, 1.2, 31],
      OLIVE_SHADE,
      { x: cabMid, y: BASE_TOP + 0.8 },
      0.4,
    ),
    // Round holes for the winding handle, one on each side.
    turned(2, 0.6, HOLE, { rx: QUARTER, x: cabFront - 8, y: 24, z: 15.1 }, 14),
    turned(2, 0.6, HOLE, { rx: QUARTER, x: cabFront - 8, y: 24, z: -15.1 }, 14),
    // A low black deck at the front, under the boom.
    block([18, 2, 22], BLACK, { x: 16, y: BASE_TOP + 1 }, 0.6),
    ...place(boom(boomLength), { rz: angle, x: footX, y: footY }),
    // The string down from the head, and the red lifting magnet on its end.
    dowel([tipX, tipY, 0], [tipX, 23, 0], 0.35, STRING, 6),
    turned(3.4, 3, LIFT_RED, { x: tipX, y: 21.5 }, 18),
    turned(1.8, 1.4, LIFT_RED, { x: tipX, y: 23.5 }, 12),
  ];
}

function flatbedParts(tint?: number): Part[] {
  const body = tint ?? hexToColor(OLIVE);
  const length = 60;
  const deckTop = BASE_TOP + 7;
  return [
    ...gear(length, [-17, 17]),
    block([length - 4, deckTop - BASE_TOP, 32], body, { y: (deckTop + BASE_TOP) / 2 }),
    rivet(-14, deckTop, 6),
    rivet(12, deckTop, -6),
    // The red round load waiting for the crane's magnet.
    turned(5, 4, LIFT_RED, { x: -2, y: deckTop + 2 }, 20),
    turned(2.6, 2, LIFT_RED, { x: -2, y: deckTop + 5 }, 16),
  ];
}

// ---------------------------------------------------------------------------------
// Pump handcar
// ---------------------------------------------------------------------------------

const HANDCAR_BLUE = '#3b8fd3';
const STAND_BLUE = 0x3f98da;
const HANDLE_YELLOW = 0xf2c150;

function handcarParts(tint?: number): Part[] {
  const body = tint ?? hexToColor(HANDCAR_BLUE);
  const length = 56;
  const deckTop = BASE_TOP + 6;
  const beamY = 33;
  return [
    ...gear(length, [-15, 15]),
    block([length - 4, deckTop - BASE_TOP, 32], body, { y: (deckTop + BASE_TOP) / 2 }),
    // Blue plastic pump stand with a round top, screwed to the deck.
    block([14, 2, 14], STAND_BLUE, { x: -2, y: deckTop + 1 }, 0.6),
    block(
      [8, beamY - deckTop - 2, 7],
      STAND_BLUE,
      { x: -2, y: (beamY + deckTop - 2) / 2 },
      1,
    ),
    turned(4, 7, STAND_BLUE, { rx: QUARTER, x: -2, y: beamY - 2 }, 18),
    rivet(-9, deckTop + 2, 5),
    // Black gear housing beside the stand, with a grey cap.
    block([5, 9, 5], BLACK, { x: 6, y: deckTop + 4.5 }, 0.8),
    turned(2, 0.6, MAGNET, { rx: QUARTER, x: 6, y: deckTop + 7, z: 2.7 }, 12),
    // Yellow walking beam with a black grip across each end.
    along(2.4, 36, HANDLE_YELLOW, -2, beamY),
    along(3.1, 5, HANDLE_YELLOW, -2, beamY),
    along(3, 3, HANDLE_YELLOW, -18, beamY),
    along(3, 3, HANDLE_YELLOW, 14, beamY),
    turned(1.8, 20, BLACK, { rx: QUARTER, x: -20.5, y: beamY }, 12),
    turned(1.8, 20, BLACK, { rx: QUARTER, x: 16.5, y: beamY }, 12),
  ];
}

// ---------------------------------------------------------------------------------
// Construction cars: the cement mixer and the dumper
// ---------------------------------------------------------------------------------

const DRUM_YELLOW = '#f2ce4a';
const RING_YELLOW = 0xe6b82c;
const CONSTRUCTION_RED = 0x7a2b1e;
const CHEVRON = 0x26241f;

function cementMixerParts(tint?: number): Part[] {
  const drum = tint ?? hexToColor(DRUM_YELLOW);
  const length = 68;
  const deckTop = BASE_TOP + 4;
  const axisY = 28.5;
  const parts: Part[] = [
    ...gear(length, [-22, 0, 22]),
    // Dark red plastic flatbed with an upright at each end.
    block(
      [length - 6, deckTop - BASE_TOP, 32],
      CONSTRUCTION_RED,
      { y: (deckTop + BASE_TOP) / 2 },
      0.8,
    ),
    block([3, 12, 28], CONSTRUCTION_RED, { x: 27, y: deckTop + 6 }, 0.8),
    block([3, 12, 28], CONSTRUCTION_RED, { x: -27, y: deckTop + 6 }, 0.8),
    rivet(-14, deckTop, 8),
    rivet(14, deckTop, -8),
    // Turning gear under the drum.
    turned(4, 2, CONSTRUCTION_RED, { x: -4, y: deckTop + 1 }, 16),
    // The drum: a short middle, a long cone to the front and a shorter one behind.
    along(9.5, 14, drum, 0, axisY, 0, 28),
    along([9.5, 5], 17, drum, 15.5, axisY, 0, 28),
    along([5.5, 9.5], 13, drum, -13.5, axisY, 0, 28),
    along(3.2, 2, drum, 25, axisY, 0, 16),
    along(3.6, 2, drum, -25, axisY, 0, 16),
    // Toothed ring round the drum.
    along(10.3, 2.6, RING_YELLOW, -8.2, axisY, 0, 36),
  ];
  // Black chevrons on the back cone, on both sides.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) {
      const x = -11.5 - i * 4;
      const r = 9.5 - (i * 4 + 2) * (4 / 13);
      parts.push(
        block(
          [2, 5, 0.6],
          CHEVRON,
          { rx: side * 0.25, rz: 0.5, x, y: axisY + 1, z: side * (r - 0.1) },
          0.2,
        ),
      );
    }
  }
  return parts;
}

const HOPPER_YELLOW = '#f1d35e';
const PANEL_RED = 0xc23a2c;
const DUMPER_GRAVEL = 0xdcd8d0;

/** One sloping hopper side, built upright and then leaned out toward `side`. */
function hopperSide(side: number, length: number, height: number, color: number): Part[] {
  const panels = 6;
  const bay = (length - 4) / panels;
  const parts: Part[] = [block([length, height, 1.6], color, {}, 0.5)];
  for (let i = 0; i < panels; i += 1) {
    parts.push(
      ...outline(
        -length / 2 + 2 + bay * (i + 0.5),
        0,
        bay - 1.8,
        height - 4,
        PANEL_RED,
        side * 0.9,
        0.6,
      ),
    );
  }
  return parts;
}

function dumperParts(tint?: number): Part[] {
  const hopper = tint ?? hexToColor(HOPPER_YELLOW);
  const length = 58;
  const deckTop = BASE_TOP + 4;
  const hopperLength = 44;
  const bottom = deckTop + 2.5;
  const top = 36;
  const height = top - bottom;
  const lean = 0.28;
  const sideZ = 11.8;
  return [
    ...gear(length, [-16, 16]),
    // Maroon frame: deck and a tall support at each end for the tipping pivot.
    block(
      [length - 6, deckTop - BASE_TOP, 32],
      CONSTRUCTION_RED,
      { y: (deckTop + BASE_TOP) / 2 },
      0.8,
    ),
    block([3, 14, 30], CONSTRUCTION_RED, { x: 24.5, y: deckTop + 7 }, 0.8),
    block([3, 14, 30], CONSTRUCTION_RED, { x: -24.5, y: deckTop + 7 }, 0.8),
    turned(1.6, 1, RIVET, { rz: QUARTER, x: 26.4, y: deckTop + 10 }, 10),
    turned(1.6, 1, RIVET, { rz: QUARTER, x: -26.4, y: deckTop + 10 }, 10),
    // Yellow plastic hopper, narrow at the foot and wide at the top.
    block([hopperLength - 2, 3, 20], hopper, { y: bottom + 1.5 }, 0.8),
    block(
      [2, height, 24],
      hopper,
      { x: hopperLength / 2 - 1, y: bottom + height / 2 },
      0.6,
    ),
    block(
      [2, height, 24],
      hopper,
      { x: -(hopperLength / 2 - 1), y: bottom + height / 2 },
      0.6,
    ),
    ...place(hopperSide(1, hopperLength, height, hopper), {
      rx: lean,
      y: bottom + height / 2,
      z: sideZ,
    }),
    ...place(hopperSide(-1, hopperLength, height, hopper), {
      rx: -lean,
      y: bottom + height / 2,
      z: -sideZ,
    }),
    // Light grey gravel filling the top.
    block([hopperLength - 3, 2.6, 27], DUMPER_GRAVEL, { y: top - 0.6 }, 1),
    // Hinges under the hopper.
    turned(1.4, 18, RIVET, { rx: QUARTER, x: 8, y: bottom - 0.6 }, 10),
    turned(1.4, 18, RIVET, { rx: QUARTER, x: -8, y: bottom - 0.6 }, 10),
  ];
}

// ---------------------------------------------------------------------------------
// Aquarium cars
// ---------------------------------------------------------------------------------

const SQUARE_BLUE = '#1f5fa9';
const END_GREEN = 0x4db23a;
const WATER = 0x2fb1bf;
const OCTOPUS_DARK = 0x1d2b43;

/** The dark octopus seen through one clear side of the square tank. */
function darkOctopus(z: number): Part[] {
  const out = Math.sign(z);
  const parts: Part[] = [ball(4, OCTOPUS_DARK, { x: -1, y: 29, z: z - out * 2.6 }, 1.1)];
  for (let i = 0; i < 4; i += 1) {
    parts.push(
      block(
        [5, 1.4, 1.2],
        OCTOPUS_DARK,
        { rz: 0.5 - i * 0.33, x: -6 + i * 3.8, y: 23.5, z },
        0.3,
      ),
    );
  }
  return parts;
}

function squareAquariumParts(tint?: number): Part[] {
  const body = tint ?? hexToColor(SQUARE_BLUE);
  const length = 58;
  const floor = BASE_TOP + 4;
  const roofFoot = 36;
  const inner = length - 4;
  return [
    ...gear(length, [-16, 16]),
    // Blue floor and arched roof.
    block([inner, floor - BASE_TOP, 32], body, { y: (floor + BASE_TOP) / 2 }, 0.8),
    block([inner + 2, 3, 32], body, { y: roofFoot + 1.5 }, 0.8),
    block([inner - 2, 1.6, 26], body, { y: roofFoot + 3.2 }, 0.8),
    rivet(-24, roofFoot + 3, 11),
    rivet(24, roofFoot + 3, -11),
    // Green wooden end boxes and the water tank between them.
    block([10, roofFoot - floor, 32], END_GREEN, {
      x: inner / 2 - 5,
      y: (roofFoot + floor) / 2,
    }),
    block([10, roofFoot - floor, 32], END_GREEN, {
      x: -(inner / 2 - 5),
      y: (roofFoot + floor) / 2,
    }),
    block([inner - 20, roofFoot - floor, 28], WATER, { y: (roofFoot + floor) / 2 }, 0.4),
    ...darkOctopus(14.3),
    ...darkOctopus(-14.3),
  ];
}

const TANK_BLUE = '#2443b4';
const FRAME_GREY = 0x5b6066;
const GLASS = 0xd3e8ee;
const STAND_GREY = 0xb3b8be;
const OCTOPUS_PURPLE = 0xa84dbf;
const SHARK_GREY = 0xc9ced3;

/**
 * Black base, grey plastic frame, blue end blocks and the clear tank lying between
 * them, drawn as glass end rings and rods so the animal inside shows through.
 */
function cylinderAquariumParts(body: number, animal: Part[], plaque: boolean): Part[] {
  const length = 58;
  const frameTop = BASE_TOP + 5;
  const endTop = 35;
  const axisY = 28;
  const radius = 9;
  const parts: Part[] = [
    ...gear(length, [-16, 16]),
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
  return [...parts, ...animal];
}

function purpleOctopus(): Part[] {
  const parts: Part[] = [ball(4.2, OCTOPUS_PURPLE, { x: 2, y: 28.5 }, 0.85)];
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    parts.push(
      dowel(
        [2, 25, 0],
        [2 + Math.cos(a) * 7, 22, Math.sin(a) * 5],
        1.1,
        OCTOPUS_PURPLE,
        6,
      ),
    );
  }
  return parts;
}

function greyShark(): Part[] {
  return [
    along([2, 3.2], 8, SHARK_GREY, -4, 28),
    along([3.2, 1.6], 9, SHARK_GREY, 4.5, 28),
    block([4, 4, 1], SHARK_GREY, { rz: -0.5, x: 0, y: 32 }, 0.3),
    block([2, 7, 1], SHARK_GREY, { rz: 0.5, x: -9, y: 28.5 }, 0.3),
    block([4, 1, 7], SHARK_GREY, { x: 1, y: 26 }, 0.3),
  ];
}

// ---------------------------------------------------------------------------------

const RAILWAY_REPAIR_ERA =
  'Product released 1998–2002; 1997 shelf date (per Thomas Wooden Railway Wiki). Likely the 2001–2002 version, as the engine has its name printed on the chassis; exact year unconfirmed.';
const RAILWAY_REPAIR_INFO =
  'Learning Curve Sodor Railway Repair (LC99089): a ballast cleaner engine sold with a yellow car with three swivelling ballast loader arms and a dark ballast car (per Thomas Wooden Railway Wiki).';
const BREAKDOWN_ERA =
  'Possibly 2002–2005; otherwise 1995, which also used bronze paint (per Thomas Wooden Railway Wiki). Exact version and year unconfirmed.';
const BREAKDOWN_INFO =
  'Learning Curve Breakdown Train (LC99067): crane car and matching flatbed sold together as a two-piece set.';
const CYLINDER_ERA =
  'Likely October 15, 2007, decoded from the chassis code 2887WJ00 (unconfirmed). Cylindrical design: 2004–2010.';
const CYLINDER_INFO =
  'Learning Curve Aquarium Cars (LC99160), 2004–2010 cylindrical plastic tank version, originally sold as an octopus and shark pair.';

/** Catalog vehicles of batch 7. See `./types.ts` for what a batch file may import. */
export const BATCH_7_VEHICLES: CatalogVehicle[] = [
  {
    id: 'ballast_loader_car',
    name: 'Yellow Ballast Loader Car',
    role: 'car',
    baseBody: 'coal',
    defaultColor: LOADER_YELLOW,
    lengthMm: 60,
    widthMm: 32,
    heightMm: 43,
    maker: 'Learning Curve (by product match; no maker mark visible)',
    itemNumber: 'LC99089',
    era: RAILWAY_REPAIR_ERA,
    productInfo: `${RAILWAY_REPAIR_INFO} Yellow wooden car with three swivelling yellow plastic chutes full of grey gravel.`,
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0013'],
    buildParts: ballastLoaderParts,
    silhouette2d: {
      bodyColor: LOADER_YELLOW,
      accentColor: '#f7d43a',
      roofColor: '#c8cbc5',
      shape: 'flat',
    },
  },
  {
    id: 'ballast_car',
    name: 'Ballast Hopper Car',
    role: 'car',
    baseBody: 'coal',
    defaultColor: BALLAST_GREEN,
    lengthMm: 58,
    widthMm: 32,
    heightMm: 32,
    maker: 'Learning Curve (by product match; no maker mark visible)',
    itemNumber: 'LC99089',
    era: RAILWAY_REPAIR_ERA,
    productInfo: `${RAILWAY_REPAIR_INFO} Dark green open wagon with light green lined planks and a grey-white gravel load.`,
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0013'],
    buildParts: ballastCarParts,
    silhouette2d: {
      bodyColor: BALLAST_GREEN,
      accentColor: '#97ad6a',
      roofColor: '#c8cbc5',
      shape: 'tender',
    },
  },
  {
    id: 'breakdown_crane_car',
    name: 'Olive Breakdown Crane Car',
    role: 'car',
    baseBody: 'log',
    defaultColor: OLIVE,
    lengthMm: 58,
    widthMm: 32,
    heightMm: 46,
    maker: 'Learning Curve (by product match; no maker mark visible)',
    itemNumber: 'LC99067',
    era: BREAKDOWN_ERA,
    productInfo: `${BREAKDOWN_INFO} Four-wheeled crane car with a metallic olive-gold cab, a yellow plastic lattice boom and a string with a red lifting magnet.`,
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0035'],
    buildParts: craneCarParts,
    silhouette2d: {
      bodyColor: OLIVE,
      accentColor: '#c7352b',
      roofColor: '#eedb4f',
      shape: 'flat',
    },
  },
  {
    id: 'breakdown_flatbed_car',
    name: 'Olive Breakdown Flatbed Car',
    role: 'car',
    baseBody: 'log',
    defaultColor: OLIVE,
    lengthMm: 60,
    widthMm: 32,
    heightMm: 27,
    maker: 'Learning Curve (by product match; no maker mark visible)',
    itemNumber: 'LC99067',
    era: BREAKDOWN_ERA,
    productInfo: `${BREAKDOWN_INFO} Metallic olive-gold flatbed with two rivets and a red round load for the crane.`,
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0035'],
    buildParts: flatbedParts,
    silhouette2d: {
      bodyColor: OLIVE,
      accentColor: '#5f5a1e',
      roofColor: '#c7352b',
      shape: 'flat',
    },
  },
  {
    id: 'handcar',
    name: 'Pump Handcar',
    role: 'car',
    baseBody: 'log',
    defaultColor: HANDCAR_BLUE,
    lengthMm: 56,
    widthMm: 32,
    heightMm: 36,
    maker: 'Learning Curve (by product match; no maker mark visible)',
    itemNumber: 'LC99154',
    era: 'Original 2000 design; wiki lists 2000–2004 and 2006, with a 2005 box also pictured (per Thomas Wooden Railway Wiki). Exact year unconfirmed.',
    productInfo:
      'Learning Curve Handcar (LC99154; also known as Push Car), original design: blue wooden base, blue pump stand and yellow pump handles with black grips. Also in the 2000 Engine Assortment, Sodor Mining Set and Up and Away Expansion Pack.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0040'],
    buildParts: handcarParts,
    silhouette2d: {
      bodyColor: HANDCAR_BLUE,
      accentColor: '#1f2023',
      roofColor: '#f2c150',
      shape: 'flat',
    },
  },
  {
    id: 'cement_mixer_car',
    name: 'Rotary Cement Mixer Car',
    role: 'car',
    baseBody: 'tanker',
    defaultColor: DRUM_YELLOW,
    lengthMm: 68,
    widthMm: 32,
    heightMm: 38,
    maker: 'Learning Curve (by product match; no maker mark visible)',
    era: 'Introduced 2001 (per Thomas Wooden Railway Wiki); included in sets through at least 2009. Exact year unconfirmed.',
    productInfo:
      'Learning Curve Cement Mixer (no separate item number listed): six-wheeled car with a dark red plastic flatbed and a turning yellow drum with a toothed ring. Included in Rusty with Construction Cars (LC99162) and other sets; original set unconfirmed.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0041'],
    buildParts: cementMixerParts,
    silhouette2d: {
      bodyColor: DRUM_YELLOW,
      accentColor: '#7a2b1e',
      roofColor: '#e6b82c',
      shape: 'tanker',
    },
  },
  {
    id: 'dumper_car',
    name: 'Tipping Dumper Car',
    role: 'car',
    baseBody: 'coal',
    defaultColor: HOPPER_YELLOW,
    lengthMm: 58,
    widthMm: 32,
    heightMm: 37,
    maker:
      'Learning Curve (by product match; partial printed logo on the end, not legible)',
    era: 'Introduced 2001 (Learning Curve); included in Rusty with Construction Cars through 2009 (per Thomas Wooden Railway Wiki). Exact year unconfirmed.',
    productInfo:
      'Learning Curve Dumper (no separate item number listed): maroon frame and end supports with a yellow plastic tipping hopper lined in red and a grey gravel load. Included in Rusty with Construction Cars (LC99162) and other sets; original set unconfirmed.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0050'],
    buildParts: dumperParts,
    silhouette2d: {
      bodyColor: HOPPER_YELLOW,
      accentColor: '#7a2b1e',
      roofColor: '#dcd8d0',
      shape: 'tender',
    },
  },
  {
    id: 'aquarium_car_square',
    name: 'Square Wooden Aquarium Car',
    role: 'car',
    baseBody: 'coach',
    defaultColor: SQUARE_BLUE,
    lengthMm: 58,
    widthMm: 32,
    heightMm: 40,
    maker: 'Learning Curve (by product match; no maker mark visible)',
    itemNumber: 'LC99160',
    era: '2001–2003 original square wooden design (per Thomas Wooden Railway Wiki); available in Europe until 2007. Exact year unconfirmed.',
    productInfo:
      'Learning Curve Aquarium Cars (LC99160), original square wooden tank version, sold as a pair: a blue car with a dark octopus (drawn here) and a maroon car with a blue shark, both with green end boxes.',
    ownedQuantity: 2,
    sourceItemIds: ['TWR-0047'],
    buildParts: squareAquariumParts,
    silhouette2d: {
      bodyColor: SQUARE_BLUE,
      accentColor: '#4db23a',
      roofColor: SQUARE_BLUE,
      shape: 'coach',
    },
  },
  {
    id: 'aquarium_car_octopus',
    name: 'Cylindrical Aquarium Car (Octopus)',
    role: 'car',
    baseBody: 'tanker',
    defaultColor: TANK_BLUE,
    lengthMm: 58,
    widthMm: 32,
    heightMm: 37,
    maker: 'Learning Curve (by product match; chassis printed with code 2887WJ00)',
    itemNumber: 'LC99160',
    era: CYLINDER_ERA,
    productInfo: `${CYLINDER_INFO} Clear tank with a purple octopus between blue end blocks on a grey frame.`,
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0091'],
    buildParts: (tint) =>
      cylinderAquariumParts(tint ?? hexToColor(TANK_BLUE), purpleOctopus(), false),
    silhouette2d: {
      bodyColor: TANK_BLUE,
      accentColor: '#5b6066',
      roofColor: '#d3e8ee',
      shape: 'tanker',
    },
  },
  {
    id: 'aquarium_car_shark',
    name: 'Cylindrical Aquarium Car (Shark)',
    role: 'car',
    baseBody: 'tanker',
    defaultColor: TANK_BLUE,
    lengthMm: 58,
    widthMm: 32,
    heightMm: 37,
    maker: 'Learning Curve (by product match; chassis printed with code 2887WJ00)',
    itemNumber: 'LC99160',
    era: CYLINDER_ERA,
    productInfo: `${CYLINDER_INFO} Clear tank with a grey shark between blue end blocks on a grey frame.`,
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0092'],
    buildParts: (tint) =>
      cylinderAquariumParts(tint ?? hexToColor(TANK_BLUE), greyShark(), true),
    silhouette2d: {
      bodyColor: TANK_BLUE,
      accentColor: '#5b6066',
      roofColor: '#d3e8ee',
      shape: 'tanker',
    },
  },
];
