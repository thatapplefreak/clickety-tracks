// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  ball,
  block,
  GREY_FRONT,
  hexToColor,
  MAGNET,
  PAINT,
  QUARTER,
  turned,
  type Part,
} from './parts';
import type { CatalogVehicle } from './types';

/**
 * Batch 4: a Playskool battery engine, the Tootsietoy Sesame Street engine, and eight
 * unbranded wooden engines from a Marketplace lot. Markings such as numbers, winged
 * badges and printed characters are left out. Plain plates and grey fronts stand in
 * for them.
 */

const LOT_NOTE =
  'Unknown product; item number and original set unknown. Non-Thomas, track-compatible wooden engine.';
const LOT_MAKER = 'Unknown; no maker marking assumed (underside not confirmed by Byron).';

/**
 * Chunky running gear of today's unbranded wooden engines: a black frame, big black
 * wheels with bright hubs, and a round magnet at each end on a short stem.
 */
function gear(
  length: number,
  axles: number[],
  options: {
    radius?: number;
    wheel?: number;
    hub?: number;
    frame?: number;
    frameTop?: number;
    frameWidth?: number;
  } = {},
): Part[] {
  const {
    radius = 8.5,
    wheel = PAINT.black,
    hub = PAINT.silver,
    frame = PAINT.black,
    frameTop = 14,
    frameWidth = 22,
  } = options;
  const parts: Part[] = [
    block([length - 10, frameTop - 3, frameWidth], frame, { y: (frameTop + 3) / 2 }),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      block([6, 4, 6], frame, { x: side * (length / 2 - 6), y: 10 }),
      turned(4, 4, MAGNET, { rz: QUARTER, x: side * (length / 2 - 2), y: 10 }, 14),
    );
    for (const x of axles) {
      parts.push(
        turned(radius, 3.6, wheel, { rx: QUARTER, x, y: radius, z: side * 14 }, 20),
        turned(radius * 0.45, 1.2, hub, { rx: QUARTER, x, y: radius, z: side * 16.2 }, 14),
      );
    }
  }
  return parts;
}

/** A thin painted panel on both sides of a body `width` across. */
function sides(
  size: [x: number, y: number],
  width: number,
  color: number,
  x: number,
  y: number,
): Part {
  return block([size[0], size[1], width + 0.6], color, { x, y }, 0.3);
}

/** A boiler band or painted ring around a boiler lying along X. */
function ring(radius: number, color: number, x: number, y: number): Part {
  return turned(radius + 0.2, 0.8, color, { rz: QUARTER, x, y }, 24);
}

/** Round front: a ring of `rim` with a plain grey disc where a face would be. */
function roundFront(radius: number, rim: number, x: number, y: number): Part[] {
  return [
    turned(radius, 1.4, rim, { rz: QUARTER, x, y }, 24),
    turned(radius * 0.62, 1.4, GREY_FRONT, { rz: QUARTER, x: x + 0.6, y }, 24),
  ];
}

// ─── Playskool red battery engine ───────────────────────────────────────────────

const PLAYSKOOL_RED = '#d8232a';
const PLAYSKOOL_BASE = 0x1d3b2a;

function playskoolParts(tint?: number): Part[] {
  const red = tint ?? hexToColor(PLAYSKOOL_RED);
  const length = 84;
  return [
    ...gear(length, [-22, 12], {
      radius: 9,
      hub: PAINT.dark,
      frame: PLAYSKOOL_BASE,
      frameTop: 10,
      frameWidth: 24,
    }),
    // Dark green base plate under the red shell.
    block([76, 3, 26], PLAYSKOOL_BASE, { y: 9.5 }),
    block([76, 10, 26], red, { y: 16 }),
    // Boiler, grey front and the nub of the smokebox door.
    turned(10, 46, red, { rz: QUARTER, x: 17, y: 24 }, 24),
    turned(8.2, 1.2, GREY_FRONT, { rz: QUARTER, x: 40.4, y: 24 }, 24),
    // Cup funnel, sand box and dome.
    turned(2.6, 4, red, { x: 30, y: 35.5 }),
    turned([4.6, 3], 5, red, { x: 30, y: 39 }),
    turned(2.6, 0.6, PAINT.dark, { x: 30, y: 41.6 }),
    turned([1.4, 2.6], 6, red, { x: 17, y: 36 }),
    ball(4.6, red, { x: 5, y: 33 }),
    // Cab with a roof overhang and a vent on top.
    block([26, 26, 27], red, { x: -28, y: 23 }),
    block([28, 3.6, 30], red, { x: -27, y: 37.8 }),
    block([9, 2.2, 10], red, { x: -26, y: 40.6 }),
    // Moulded louvres and the switch knob on the cab side.
    ...[-20, -18, -16].map((x) => sides([0.8, 9], 27, 0xb51d23, x, 26)),
    block([4, 3, 30], red, { x: -24, y: 19 }),
  ];
}

// ─── Tootsietoy Sesame Street engine ────────────────────────────────────────────

const ERNIE_YELLOW = '#f2d43a';
const ERNIE_BLUE = 0x3a8fd1;
const ERNIE_RED = 0xd8322b;

function ernieParts(tint?: number): Part[] {
  const yellow = tint ?? hexToColor(ERNIE_YELLOW);
  const length = 80;
  return [
    ...gear(length, [-21, 19], {
      radius: 9,
      wheel: 0x2f86c9,
      frame: PAINT.dark,
      frameTop: 10,
    }),
    // Low front body and the taller cab, one block of wood.
    block([70, 14, 28], yellow, { x: -1, y: 16 }),
    block([28, 31, 28], yellow, { x: -22, y: 24.5 }),
    block([34, 5, 32], ERNIE_BLUE, { x: -22, y: 42.5 }),
    // Cab window, a plain grey panel in a blue frame where the driver is printed.
    sides([18, 15], 28, ERNIE_BLUE, -21, 30),
    sides([15, 12], 28.4, GREY_FRONT, -21, 30),
    // Big red funnel.
    turned([6.5, 4.6], 12, ERNIE_RED, { x: 20, y: 29 }),
    turned(3.6, 0.6, PAINT.dark, { x: 20, y: 35.1 }),
    // Printed grey piping and bell on the side.
    sides([30, 1.2], 28, 0x9aa9b4, 14, 18.5),
    sides([4, 4], 28, 0x9aa9b4, 3, 20),
    // Plain grey front.
    block([1.2, 10, 20], GREY_FRONT, { x: 34.5, y: 16 }, 0.3),
  ];
}

// ─── Red diesel ─────────────────────────────────────────────────────────────────

const RED_DIESEL = '#cf2b2b';
const STRIPE_YELLOW = 0xf2c62f;
const BAND_GREY = 0xb9bcbd;

function redDieselParts(tint?: number): Part[] {
  const red = tint ?? hexToColor(RED_DIESEL);
  const length = 100;
  return [
    ...gear(length, [-26, 0, 26]),
    // Deck with its grey dotted band.
    block([94, 9, 32], red, { y: 18.5 }),
    sides([94, 3.4], 32, BAND_GREY, 0, 17),
    // Round nose with a black dome and a grey front.
    turned(7.6, 19, red, { rz: QUARTER, x: 37.5, y: 30.5 }, 24),
    turned(6.4, 1.2, GREY_FRONT, { rz: QUARTER, x: 47.2, y: 30.5 }, 24),
    ball(3, PAINT.black, { x: 39, y: 38 }, 0.7),
    // Long hood and the cab behind it.
    block([54, 14, 28], red, { x: 3, y: 30 }),
    block([26, 22, 32], red, { x: -35, y: 34 }),
    // Black-edged yellow lightning stripe.
    sides([46, 5], 28, PAINT.black, 4, 26.5),
    sides([44, 3.2], 28.4, STRIPE_YELLOW, 6, 26),
    block([9, 3.2, 28.9], STRIPE_YELLOW, { x: -15, y: 28.4, rz: 0.5 }, 0.3),
    // Cab windows and a plain silver plate.
    sides([13, 9], 32, PAINT.black, -34, 38.5),
    sides([5, 7], 32.4, 0xd8dcdc, -37, 38.5),
    sides([5, 7], 32.4, 0xd8dcdc, -31, 38.5),
    sides([14, 6], 32, BAND_GREY, -35, 27.5),
    // Hood panels.
    sides([20, 1], 28, PAINT.black, 14, 33),
  ];
}

// ─── White and blue bullet train ────────────────────────────────────────────────

const BULLET_WHITE = '#f4f4f0';
const BULLET_BLUE = 0x1f4fb4;

function bulletParts(tint?: number): Part[] {
  const white = tint ?? hexToColor(BULLET_WHITE);
  const length = 100;
  const slope = Math.atan2(16, 25);
  return [
    ...gear(length, [-26, 0, 26], { frameWidth: 24 }),
    // Long body with rounded edges, and the low white tip of the nose.
    block([70, 27, 30], white, { x: -13, y: 26.5 }, 4),
    block([26, 10, 30], white, { x: 34, y: 18 }, 4),
    // Blue sloped nose from the roof down to the tip.
    block([30, 12, 29.6], BULLET_BLUE, {
      x: 34.5 - Math.sin(slope) * 6,
      y: 32 - Math.cos(slope) * 6,
      rz: -slope,
    }, 3),
    // Plain grey panel on the tip, where a face would be.
    block([1, 5, 16], GREY_FRONT, { x: 47.2, y: 18 }, 0.3),
    // Blue roof stripe with round emblems.
    block([30, 1.2, 28], BULLET_BLUE, { x: 6, y: 40.2 }, 0.5),
    ...[-2, 10].map((x) => turned(2.2, 0.6, white, { x, y: 41 })),
    // Blue side stripe and door, black window outlines.
    sides([70, 3], 30, BULLET_BLUE, -12, 19),
    sides([7, 13], 30, BULLET_BLUE, -41, 26),
    ...[-30, -18, -6, 6].map((x) => sides([8, 5], 30, PAINT.black, x, 31.5)),
    ...[-30, -18, -6, 6].map((x) => sides([6.4, 3.4], 30.3, white, x, 31.5)),
  ];
}

// ─── Yellow diesel ──────────────────────────────────────────────────────────────

const YELLOW_DIESEL = '#f3cf2a';

function yellowDieselParts(tint?: number): Part[] {
  const yellow = tint ?? hexToColor(YELLOW_DIESEL);
  const length = 100;
  return [
    ...gear(length, [-28, 0, 28], { frameTop: 16 }),
    // Low body over the whole length, its front end the short nose.
    block([94, 14, 32], yellow, { y: 23 }),
    sides([94, 1.4], 32, PAINT.black, 0, 18.5),
    // Front cab with a black roof panel, a lower middle, and the tall rear hood.
    block([30, 14, 32], yellow, { x: 19, y: 37 }, 2.2),
    block([20, 1, 22], PAINT.black, { x: 19, y: 44.2 }, 0.3),
    block([18, 8, 32], yellow, { x: -5, y: 34 }),
    block([33, 14, 32], yellow, { x: -30.5, y: 37 }, 2.2),
    // Plain grey panel on the cab front, where a face would be.
    block([1.2, 10, 24], GREY_FRONT, { x: 34.4, y: 37 }, 0.3),
    // Grilles on the nose, window and door in the cab.
    sides([6, 3.4], 32, 0x8c8f91, 43, 26),
    sides([6, 3.4], 32, 0x8c8f91, 36, 26),
    sides([7, 7], 32, PAINT.black, 26, 38),
    sides([5.6, 5.6], 32.4, 0xe8ebe9, 26, 38),
    sides([6, 12], 32, PAINT.black, 14, 34),
    sides([4.6, 10.6], 32.4, yellow, 14, 34),
    // White panel band, grille and ladder on the rear hood.
    sides([30, 5], 32, 0xf4f1e8, -29, 35),
    sides([12, 5], 32.4, PAINT.black, -38, 40),
    sides([1.2, 12], 32, PAINT.black, -45, 36),
    // Plain white plate where the badge is.
    sides([8, 3], 32, 0xf4f1e8, 40, 20.5),
  ];
}

// ─── Green engine with a raised centre cab ──────────────────────────────────────

const GREEN_21 = '#2a6c36';
const GREEN_21_LINE = 0x1c4f25;

function green21Parts(tint?: number): Part[] {
  const green = tint ?? hexToColor(GREEN_21);
  const length = 100;
  return [
    ...gear(length, [-28, 0, 28], { frameTop: 16 }),
    // Body with sloped top edges at both ends, and the raised centre cab.
    block([94, 20, 32], green, { y: 26 }, 4),
    block([28, 9, 30], green, { y: 39.5 }, 1.6),
    block([26, 1, 28], PAINT.silver, { y: 44.2 }, 0.3),
    // Printed lines, doors, louvred windows and wheel arches.
    sides([94, 0.8], 32, GREEN_21_LINE, 0, 18.5),
    sides([94, 0.8], 32, GREEN_21_LINE, 0, 21),
    ...[-9, 9].map((x) => sides([5, 7], 32, GREEN_21_LINE, x, 32)),
    sides([6, 4], 32, GREEN_21_LINE, 0, 35.5),
    ...[-28, -18, 18, 28].map((x) => sides([8, 7], 32, GREEN_21_LINE, x, 28.5)),
    ...[-28, -18, 18, 28].map((x) =>
      turned(4, 32.4, 0x317a3e, { rx: QUARTER, x, y: 21.6 }, 16),
    ),
    ...[-42, 42].map((x) => sides([4.5, 10], 32, GREEN_21_LINE, x, 26)),
    // Plain grey front.
    block([1.2, 12, 22], GREY_FRONT, { x: 47.2, y: 25 }, 0.3),
  ];
}

// ─── Blue, yellow and silver diesel ─────────────────────────────────────────────

const BLUE_21 = '#2d5fb5';
const BAND_YELLOW = 0xf0d43a;

function blueYellowParts(tint?: number): Part[] {
  const blue = tint ?? hexToColor(BLUE_21);
  const length = 100;
  return [
    ...gear(length, [-26, 0, 26], { frameTop: 16 }),
    // Blue body, rounded blue cab ends and the silver roof between them.
    block([94, 20, 32], blue, { y: 26 }, 2),
    ...[-1, 1].map((side) =>
      turned(8, 30, blue, { rx: QUARTER, x: side * 39, y: 36 }, 20),
    ),
    block([80, 8, 30], PAINT.silver, { y: 40 }, 3.5),
    // Yellow band with black vents and doors.
    sides([94, 9], 32, BAND_YELLOW, 0, 24.5),
    ...[-40, 40].map((x) => sides([8, 7], 32.4, PAINT.black, x, 24.5)),
    ...[-27, 27].map((x) => sides([0.8, 14], 32.4, PAINT.black, x, 27)),
    // Cab windows and the row of small windows along the top.
    ...[-40, 40].map((x) => sides([8, 5], 32, PAINT.black, x, 32.5)),
    ...[-20, -14, -8, -2, 4, 10, 16].map((x) => sides([4, 3], 32, PAINT.black, x, 33)),
    // Plain grey front.
    block([1.2, 12, 22], GREY_FRONT, { x: 47.2, y: 27 }, 0.3),
  ];
}

// ─── Lime green steam engine ────────────────────────────────────────────────────

const LIME = '#8fd13f';

function limeParts(tint?: number): Part[] {
  const lime = tint ?? hexToColor(LIME);
  const length = 102;
  return [
    ...gear(length, [-33, -11, 11, 33]),
    // Running board with its black line.
    block([96, 6, 32], lime, { y: 17 }),
    sides([96, 1], 32, PAINT.black, 0, 16.5),
    // Long boiler with dotted rivet bands, a black panel and a silver knob.
    turned(10.5, 66, lime, { rz: QUARTER, x: 14, y: 30.5 }, 24),
    ...[-6, 6, 18, 30].map((x) => ring(10.5, 0x3d5a1c, x, 30.5)),
    block([11, 9, 21.6], PAINT.black, { x: 39, y: 27 }, 0.4),
    ball(3.2, PAINT.silver, { x: 40, y: 41.5 }),
    // Black smokebox front with a plain grey centre.
    ...roundFront(10.6, PAINT.black, 47.3, 30.5),
    // Cab with a black roof, window frame and plain plate.
    block([26, 24, 32], lime, { x: -36, y: 32 }),
    block([28, 3, 33], PAINT.black, { x: -36, y: 45.5 }, 1.4),
    sides([11, 9], 32, PAINT.black, -36, 36),
    sides([4, 7.4], 32.4, lime, -38.4, 36),
    sides([4, 7.4], 32.4, lime, -33.6, 36),
    sides([10, 4], 32, PAINT.black, -36, 27),
  ];
}

// ─── Black steam engine ─────────────────────────────────────────────────────────

const BLACK_STEAM = '#1e2022';
const CAB_BAND = 0xa8503a;
const PALE_BLUE = 0xa9d5d8;

function blackSteamParts(tint?: number): Part[] {
  const black = tint ?? hexToColor(BLACK_STEAM);
  const length = 102;
  return [
    ...gear(length, [-33, -11, 11, 33]),
    // Running board with its orange line.
    block([96, 6, 32], black, { y: 17 }),
    sides([96, 1.2], 32, 0xc8742b, 0, 18),
    // Glossy boiler with white bands and piping, pale blue grilles, two domes.
    turned(10.5, 66, black, { rz: QUARTER, x: 14, y: 30.5 }, 24),
    ...[-6, 10, 26].map((x) => ring(10.5, PAINT.white, x, 30.5)),
    block([44, 0.6, 21.2], PAINT.white, { x: 14, y: 33 }, 0.2),
    ...[4, 20].map((x) => block([8, 3, 21.4], PALE_BLUE, { x, y: 25.5 }, 0.3)),
    ball(3.3, black, { x: 38, y: 40.5 }, 0.7),
    ball(3, black, { x: 8, y: 40.5 }, 0.7),
    // Pale blue smokebox front with a plain grey centre.
    ...roundFront(10.6, PALE_BLUE, 47.3, 30.5),
    // Cab: red-brown band, white-framed windows, plain silver plate, round roof.
    block([26, 24, 32], black, { x: -36, y: 32 }),
    sides([26, 9], 32, CAB_BAND, -36, 27.5),
    sides([11, 8], 32, PAINT.white, -36, 38),
    sides([9.6, 6.6], 32.4, 0x8d979c, -36, 38),
    sides([10, 3.5], 32.6, PAINT.silver, -36, 26),
    block([28, 3, 33], black, { x: -36, y: 45.5 }, 1.4),
  ];
}

// ─── Dark green tank engine ─────────────────────────────────────────────────────

const DARK_GREEN = '#2b6b3d';
const LINING = 0xe7c93a;

function darkGreenTankParts(tint?: number): Part[] {
  const green = tint ?? hexToColor(DARK_GREEN);
  const length = 96;
  return [
    ...gear(length, [-28, 0, 28]),
    // Running board with yellow lining.
    block([90, 6, 32], green, { y: 17 }),
    sides([90, 0.8], 32, LINING, 0, 16.5),
    // Silver boiler front and chimney.
    turned(8.6, 20, PAINT.silver, { rz: QUARTER, x: 35, y: 28.6 }, 24),
    ...roundFront(8.6, PAINT.black, 45.6, 28.6),
    turned(3, 6, PAINT.silver, { x: 38, y: 39.5 }),
    turned(4.2, 2.6, PAINT.silver, { x: 38, y: 43.6 }),
    turned(2.6, 0.6, PAINT.dark, { x: 38, y: 45.1 }),
    // Side tanks and the cab with its roof.
    block([52, 18, 32], green, { x: -1, y: 29 }),
    block([22, 26, 32], green, { x: -36, y: 33 }),
    block([24, 3.4, 33], green, { x: -36, y: 46.3 }, 1.2),
    // Yellow lining on the tanks and cab, and the cab window.
    sides([46, 0.8], 32, LINING, -1, 36.5),
    sides([46, 0.8], 32, LINING, -1, 22),
    sides([10, 7], 32, LINING, -36, 39),
    sides([8.6, 5.6], 32.4, green, -36, 39),
    sides([10, 3], 32, LINING, 2, 29),
  ];
}

export const BATCH_4_VEHICLES: CatalogVehicle[] = [
  {
    id: 'playskool_red_battery',
    name: 'Red Battery Engine (Playskool)',
    role: 'engine',
    baseBody: 'tank',
    defaultColor: PLAYSKOOL_RED,
    lengthMm: 84,
    widthMm: 32,
    heightMm: 42,
    maker: 'PLAYSKOOL (wheels); Hasbro ©, Made in China (bottom), per Byron',
    productInfo:
      'Playskool (Hasbro) Woodland Junction wooden train line, red motorized engine; line match is likely but unconfirmed. Item number and original set unknown. Non-Thomas, track-compatible.',
    era: 'Mid-1990s; sellers list similar red Playskool battery engines as 1995, and a matching-looking red engine was in the 1996 Basic Woodland Junction set. Exact year unconfirmed.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0058'],
    buildParts: playskoolParts,
    silhouette2d: {
      bodyColor: PLAYSKOOL_RED,
      accentColor: '#1d3b2a',
      roofColor: PLAYSKOOL_RED,
      shape: 'engine',
    },
  },
  {
    id: 'sesame_ernie_engine',
    name: 'Yellow & Red Character Engine (Sesame Street)',
    role: 'engine',
    baseBody: 'tank',
    defaultColor: ERNIE_YELLOW,
    lengthMm: 80,
    widthMm: 32,
    heightMm: 45,
    maker: '©HENSON visible on engine (other markings unconfirmed)',
    productInfo:
      'Tootsietoy Sesame Street Railway Ernie engine; individually packaged. Item number unconfirmed. Non-Thomas, track-compatible.',
    era: '1994–1995 line (per Muppet Wiki); exact year unconfirmed.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0061'],
    buildParts: ernieParts,
    silhouette2d: {
      bodyColor: ERNIE_YELLOW,
      accentColor: '#d8322b',
      roofColor: '#3a8fd1',
      shape: 'engine',
    },
  },
  {
    id: 'red_diesel_24',
    name: 'Red Diesel Engine #24',
    role: 'engine',
    baseBody: 'diesel',
    defaultColor: RED_DIESEL,
    lengthMm: 100,
    widthMm: 32,
    heightMm: 45,
    maker: 'Unknown; no markings at all on the bottom (confirmed by Byron).',
    productInfo: LOT_NOTE,
    era: 'Unknown',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0093'],
    buildParts: redDieselParts,
    silhouette2d: {
      bodyColor: RED_DIESEL,
      accentColor: '#f2c62f',
      roofColor: RED_DIESEL,
      shape: 'engine',
    },
  },
  {
    id: 'bullet_train_white_blue',
    name: 'White & Blue Bullet Train Engine',
    role: 'engine',
    baseBody: 'diesel',
    defaultColor: BULLET_WHITE,
    lengthMm: 100,
    widthMm: 32,
    heightMm: 41,
    maker: 'Unknown; no markings on the bottom reported.',
    productInfo: LOT_NOTE,
    era: 'Unknown',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0094'],
    buildParts: bulletParts,
    silhouette2d: {
      bodyColor: BULLET_WHITE,
      accentColor: '#1f4fb4',
      roofColor: '#1f4fb4',
      shape: 'engine',
    },
  },
  {
    id: 'yellow_diesel_26',
    name: 'Yellow Diesel Engine #26',
    role: 'engine',
    baseBody: 'diesel',
    defaultColor: YELLOW_DIESEL,
    lengthMm: 100,
    widthMm: 32,
    heightMm: 45,
    maker: LOT_MAKER,
    productInfo: LOT_NOTE,
    era: 'Unknown',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0095'],
    buildParts: yellowDieselParts,
    silhouette2d: {
      bodyColor: YELLOW_DIESEL,
      accentColor: '#26282b',
      roofColor: '#26282b',
      shape: 'engine',
    },
  },
  {
    id: 'green_engine_21',
    name: 'Green Steam Engine #21',
    role: 'engine',
    baseBody: 'tank',
    defaultColor: GREEN_21,
    lengthMm: 100,
    widthMm: 32,
    heightMm: 45,
    maker: LOT_MAKER,
    productInfo: LOT_NOTE,
    era: 'Unknown',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0096'],
    buildParts: green21Parts,
    silhouette2d: {
      bodyColor: GREEN_21,
      accentColor: '#1c4f25',
      roofColor: '#c4c9cd',
      shape: 'engine',
    },
  },
  {
    id: 'blue_yellow_diesel_21',
    name: 'Blue, Yellow & Silver Diesel #21',
    role: 'engine',
    baseBody: 'diesel',
    defaultColor: BLUE_21,
    lengthMm: 100,
    widthMm: 32,
    heightMm: 44,
    maker: LOT_MAKER,
    productInfo: LOT_NOTE,
    era: 'Unknown',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0097'],
    buildParts: blueYellowParts,
    silhouette2d: {
      bodyColor: BLUE_21,
      accentColor: '#f0d43a',
      roofColor: '#c4c9cd',
      shape: 'engine',
    },
  },
  {
    id: 'lime_green_steam',
    name: 'Lime Green Steam Engine',
    role: 'engine',
    baseBody: 'tank',
    defaultColor: LIME,
    lengthMm: 102,
    widthMm: 32,
    heightMm: 47,
    maker: LOT_MAKER,
    productInfo: LOT_NOTE,
    era: 'Unknown',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0098'],
    buildParts: limeParts,
    silhouette2d: {
      bodyColor: LIME,
      accentColor: '#26282b',
      roofColor: '#26282b',
      shape: 'engine',
    },
  },
  {
    id: 'black_steam_engine',
    name: 'Black Steam Engine',
    role: 'engine',
    baseBody: 'tank',
    defaultColor: BLACK_STEAM,
    lengthMm: 102,
    widthMm: 32,
    heightMm: 47,
    maker: LOT_MAKER,
    productInfo: LOT_NOTE,
    era: 'Unknown',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0099'],
    buildParts: blackSteamParts,
    silhouette2d: {
      bodyColor: BLACK_STEAM,
      accentColor: '#a8503a',
      roofColor: BLACK_STEAM,
      shape: 'engine',
    },
  },
  {
    id: 'dark_green_tank_14',
    name: 'Dark Green Tank Engine #14',
    role: 'engine',
    baseBody: 'tank',
    defaultColor: DARK_GREEN,
    lengthMm: 96,
    widthMm: 32,
    heightMm: 48,
    maker: LOT_MAKER,
    productInfo: LOT_NOTE,
    era: 'Unknown',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0100'],
    buildParts: darkGreenTankParts,
    silhouette2d: {
      bodyColor: DARK_GREEN,
      accentColor: '#e7c93a',
      roofColor: DARK_GREEN,
      shape: 'engine',
    },
  },
];
