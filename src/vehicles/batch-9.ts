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

const BLACK = 0x1e2022;
const CHARCOAL = 0x2c3035;
const SILVER = 0xc8ccd0;
const SILVER_DARK = 0x8f949a;
const OFF_WHITE = 0xf2efe8;

const FIRE_RED = '#b81a24';
const BANANA_YELLOW = '#e5a11a';
const MAROON = '#6b1e2b';
const APPLE_RED = '#c91c22';

/** Front and rear round magnetic couplers positioned at ±length/2. */
function magnets(length: number, y = 9.5, collar = BLACK): Part[] {
  const half = length / 2;
  const parts: Part[] = [];
  for (const side of [-1, 1]) {
    parts.push(
      turned(4.2, 2.8, collar, { rz: QUARTER, x: side * (half - 3.0), y }, 14),
      turned(3.9, 3.0, MAGNET, { rz: QUARTER, x: side * (half - 1.5), y }, 16),
    );
  }
  return parts;
}

/** BRIO-style thick coloured wheel with a prominent shiny silver metal hub. */
function brioWheels(axles: number[], wheelColor: number, radius = 7.4): Part[] {
  const parts: Part[] = [];
  for (const side of [-1, 1]) {
    for (const x of axles) {
      parts.push(
        turned(radius, 4.8, wheelColor, { rx: QUARTER, x, y: radius, z: side * 13.3 }, 24),
        // Subtle recessed ring around the bright domed metal hub.
        turned(
          radius * 0.62,
          0.6,
          0x242628,
          { rx: QUARTER, x, y: radius, z: side * 15.6 },
          20,
        ),
        turned(
          radius * 0.56,
          1.1,
          SILVER,
          { rx: QUARTER, x, y: radius, z: side * 15.85 },
          20,
        ),
        turned(
          radius * 0.36,
          0.7,
          0xdde1e5,
          { rx: QUARTER, x, y: radius, z: side * 16.25 },
          16,
        ),
      );
    }
  }
  return parts;
}

/** Rubber-look black tire with bright silver rimmed hubcap (Hometown Roadway). */
function roadWheels(axles: number[], radius = 7.2): Part[] {
  const parts: Part[] = [];
  for (const side of [-1, 1]) {
    for (const x of axles) {
      parts.push(
        turned(radius, 4.8, BLACK, { rx: QUARTER, x, y: radius, z: side * 13.2 }, 24),
        turned(
          radius * 0.65,
          0.9,
          SILVER,
          { rx: QUARTER, x, y: radius, z: side * 15.55 },
          20,
        ),
        turned(
          radius * 0.42,
          1.0,
          SILVER_DARK,
          { rx: QUARTER, x, y: radius, z: side * 15.75 },
          16,
        ),
        turned(
          radius * 0.24,
          1.2,
          SILVER,
          { rx: QUARTER, x, y: radius, z: side * 15.95 },
          12,
        ),
      );
    }
  }
  return parts;
}

/** Classic 1993 Learning Curve black spoked train wheels. */
function spokedWheels(axles: number[], radius = 7.4): Part[] {
  const parts: Part[] = [];
  for (const side of [-1, 1]) {
    for (const x of axles) {
      parts.push(
        turned(radius, 4.4, BLACK, { rx: QUARTER, x, y: radius, z: side * 13.4 }, 24),
        turned(
          radius * 0.72,
          0.5,
          0x0d0e10,
          { rx: QUARTER, x, y: radius, z: side * 15.5 },
          20,
        ),
        turned(2.2, 1.2, BLACK, { rx: QUARTER, x, y: radius, z: side * 15.9 }, 12),
      );
      for (let i = 0; i < 6; i += 1) {
        parts.push(
          block(
            [radius * 1.48, 1.0, 0.5],
            BLACK,
            { x, y: radius, z: side * 15.75, rz: (i * Math.PI) / 6 },
            0.15,
          ),
        );
      }
    }
  }
  return parts;
}

/**
 * Hometown Roadway Red Ladder Fire Truck: articulated red cab tractor + ladder
 * trailer with red/white/blue roof light bar, silver front bumper, white ladder
 * with black rung openings, and 3 axles of silver-hub black road wheels.
 */
function fireTruckParts(tint?: number): Part[] {
  const body = tint ?? hexToColor(FIRE_RED);
  const lightBlue = 0x1b3460;
  const length = 108;

  const parts: Part[] = [
    ...magnets(length, 9.5, BLACK),
    ...roadWheels([-34, 11, 34], 7.2),
    // Underbody chassis bar tying tractor and trailer neatly over the rails.
    block([94, 5.0, 20], BLACK, { x: 0, y: 8.6 }, 0.8),

    // --- Front cab tractor (+X) ---
    // Lower cab apron and tucked curved silver front bumper.
    block([30.5, 11.5, 28.5], body, { x: 35.5, y: 15.5 }, 1.2),
    block([9.5, 2.8, 28.4], SILVER, { x: 45.8, y: 8.6 }, 0.9),
    // Upper cab body with softened front roof edge.
    block([30.5, 19.5, 28.5], body, { x: 35.2, y: 27.2 }, 1.8),
    // Dark front windshield recessed slightly into the cab front.
    block([2.2, 11.8, 22.8], CHARCOAL, { x: 49.7, y: 28.0 }, 0.5),
    // Subtle silver round headlights flanking the front magnet collar.
    turned(2.1, 1.3, SILVER, { rz: QUARTER, x: 50.4, y: 13.8, z: -9.5 }, 14),
    turned(2.1, 1.3, SILVER, { rz: QUARTER, x: 50.4, y: 13.8, z: 9.5 }, 14),
    // Red/white/blue 3-segment emergency light bar mounted across the cab roof.
    block([6.6, 4.4, 5.8], body, { x: 36, y: 39.0, z: 5.8 }, 0.6),
    block([6.6, 4.4, 5.8], OFF_WHITE, { x: 36, y: 39.0, z: 0 }, 0.6),
    block([6.6, 4.4, 5.8], lightBlue, { x: 36, y: 39.0, z: -5.8 }, 0.6),
    // Low rear tractor fifth-wheel deck sitting over axle 2.
    block([14, 7.6, 25], body, { x: 13, y: 14.2 }, 1.0),
    // Dark fifth-wheel turntable pin joining cab and trailer gooseneck.
    turned(6.2, 3.2, BLACK, { x: 10.5, y: 19.6 }, 16),

    // --- Rear ladder trailer (-X) ---
    // Overhanging gooseneck upper deck running from above axle 2 to the tail.
    block([62.5, 9.8, 28.5], body, { x: -18.2, y: 26.8 }, 1.4),
    // Lower trailer waist / equipment compartment between axle 2 and axle 3.
    block([24, 11.8, 28.0], body, { x: -12.5, y: 17.5 }, 1.1),
    // Clean rear wheel arch & rounded tail skirt wrapping behind axle 3.
    block([26, 12.2, 28.4], body, { x: -36.5, y: 19.8 }, 1.4),
    block([10, 14.5, 28.4], body, { x: -45.2, y: 16.5 }, 1.6),
    // Raised red ladder pivot housing at the very back of the trailer.
    block([10.5, 6.2, 28.0], body, { x: -44.2, y: 34.0 }, 1.2),

    // --- Signature white wooden ladder with black rung openings ---
    block([52.5, 6.2, 17.8], OFF_WHITE, { x: -13.5, y: 34.8 }, 0.8),
  ];

  // Six crisp black rectangular rung openings along the top of the white ladder.
  for (let i = 0; i < 6; i += 1) {
    const rx = 7.6 - i * 8.4;
    parts.push(block([5.8, 1.0, 13.0], BLACK, { x: rx, y: 37.7 }, 0.15));
  }

  // Side details mirrored on both sides of cab and trailer (pure geometry, no logos/text).
  for (const side of [-1, 1]) {
    const zSide = side * 14.35;
    parts.push(
      // Cab front quarter window (slightly sloped), main door window, and rear crew window.
      block([4.8, 9.0, 0.8], BLACK, { x: 45.2, y: 27.8, z: zSide, rz: 0.14 }, 0.2),
      block([10.4, 9.2, 0.8], BLACK, { x: 36.2, y: 27.8, z: zSide }, 0.2),
      block([6.8, 9.2, 0.8], BLACK, { x: 25.8, y: 27.8, z: zSide }, 0.2),
      // Crisp door/beltline accent strips.
      block([26.5, 0.8, 0.7], BLACK, { x: 35.2, y: 21.8, z: zSide }, 0.15),
      block([0.7, 17, 0.7], BLACK, { x: 30.2, y: 24.5, z: zSide }, 0.15),
      // Twin horizontal black trim stripes along the trailer upper side.
      block([47, 1.3, 0.7], BLACK, { x: -19.5, y: 28.5, z: zSide }, 0.15),
      block([47, 1.3, 0.7], BLACK, { x: -19.5, y: 25.8, z: zSide }, 0.15),
      // Small twin marker blocks flanking the trailer stripes.
      block([2.4, 1.3, 0.7], BLACK, { x: 7.5, y: 28.5, z: zSide }, 0.15),
      block([2.4, 1.3, 0.7], BLACK, { x: 7.5, y: 25.8, z: zSide }, 0.15),
      block([2.4, 1.3, 0.7], BLACK, { x: -46.5, y: 28.5, z: zSide }, 0.15),
      block([2.4, 1.3, 0.7], BLACK, { x: -46.5, y: 25.8, z: zSide }, 0.15),
      // Geometric pump-control panel outline on the lower trailer waist.
      block([11.5, 6.2, 0.7], BLACK, { x: -13, y: 18.8, z: side * 14.1 }, 0.15),
      block([10.1, 4.8, 0.9], body, { x: -13, y: 18.8, z: side * 14.15 }, 0.15),
      turned(1.3, 1.0, BLACK, { rx: QUARTER, x: -15.5, y: 18.2, z: side * 14.2 }, 10),
      turned(1.3, 1.0, BLACK, { rx: QUARTER, x: -10.5, y: 18.2, z: side * 14.2 }, 10),
    );
  }

  return parts;
}

/**
 * BRIO Busytown Yellow Banana Car: curved golden-yellow banana body rising to an
 * upturned prow at the front and a tall swooping tail at the rear, brown banana-tip
 * ends, tan BRIO wheels with silver metal hubs, and a seated geometric peg driver
 * in a red cap and dark-blue jacket with a plain GREY_FRONT face disc (no face).
 */
function bananamobileParts(tint?: number): Part[] {
  const body = tint ?? hexToColor(BANANA_YELLOW);
  const tipBrown = 0xa86424;
  const wheelTan = 0xa47440;
  const capRed = 0xc83e37;
  const jacketDark = 0x2c333c;
  const sleeveBlue = 0x3b6a9c;
  const hairGrey = 0x979591;
  const handBrown = 0x9a6d48;
  const length = 68;

  const parts: Part[] = [
    ...magnets(length, 9.5, body),
    ...brioWheels([-16.5, 16.5], wheelTan, 7.4),
    // Lower tapered wooden chassis between the wheels.
    block([52, 8.8, 22.0], body, { x: 0, y: 11.0 }, 1.6),
    block([12, 8.4, 19.2], body, { x: 25.5, y: 10.6, rz: -0.22 }, 1.6),

    // Sweeping crescent banana body shell (open cockpit in the middle).
    // Upturned front banana prow overhanging cleanly above the tapered nose.
    block([17, 7.6, 25.6], body, { x: 18.5, y: 18.8, rz: -0.44 }, 1.8),
    block([11, 6.4, 25.4], body, { x: 24.5, y: 22.0, rz: -0.58 }, 1.6),
    turned(3.4, 25.0, body, { rx: QUARTER, x: 27.6, y: 24.0 }, 18),

    // Scalloped low cockpit floor and curved side rails cradling the driver.
    block([24, 5.2, 25.4], body, { x: 1.0, y: 13.6 }, 1.4),
    block([24, 6.6, 3.8], body, { x: 1.0, y: 17.0, z: -10.8 }, 1.1),
    block([24, 6.6, 3.8], body, { x: 1.0, y: 17.0, z: 10.8 }, 1.1),
    // Dark recessed seat well floor.
    block([17, 2.0, 17.5], CHARCOAL, { x: -0.5, y: 15.8 }, 0.4),

    // Tall smoothly curved banana tail sweeping upward behind the driver.
    block([15, 9.5, 25.4], body, { x: -13.0, y: 17.8, rz: 0.62 }, 1.6),
    block([13, 12.5, 25.2], body, { x: -19.8, y: 24.2, rz: 0.42 }, 1.6),
    block([9.2, 13.0, 25.0], body, { x: -24.4, y: 31.2, rz: 0.28 }, 1.5),
    turned(3.8, 24.6, body, { rx: QUARTER, x: -26.4, y: 36.6 }, 18),

    // Small brown steering rim in front of the driver.
    turned(4.4, 1.5, handBrown, { rz: 0.9, x: 9.8, y: 21.8 }, 14),

    // --- Seated geometric wooden driver (NO FACE: plain GREY_FRONT face disc) ---
    // Torso: dark jacket with white shirt front.
    block([9.2, 11.5, 12.6], jacketDark, { x: -1.8, y: 22.4 }, 1.2),
    block([1.2, 10.2, 4.8], OFF_WHITE, { x: 2.8, y: 22.4 }, 0.3),
    // Blue sleeves & warm-brown forward-reaching wooden hands.
    block([8.2, 3.9, 3.6], sleeveBlue, { x: 2.8, y: 23.8, z: -7.5, rz: -0.14 }, 0.8),
    block([8.2, 3.9, 3.6], sleeveBlue, { x: 2.8, y: 23.8, z: 7.5, rz: -0.14 }, 0.8),
    block([4.8, 3.8, 3.4], handBrown, { x: 8.2, y: 23.4, z: -7.4 }, 0.8),
    block([4.8, 3.8, 3.4], handBrown, { x: 8.2, y: 23.4, z: 7.4 }, 0.8),
    // Rounded grey-haired wooden head with a plain GREY_FRONT disc on the front face.
    ball(6.1, hairGrey, { x: -1.6, y: 32.6 }, 1.0),
    turned(4.6, 2.0, GREY_FRONT, { rz: QUARTER, x: 3.6, y: 32.4 }, 18),
    // Iconic coral-red driver's cap with forward brim.
    turned([4.8, 5.7], 3.4, capRed, { x: -2.0, y: 38.6 }, 16),
    ball(4.8, capRed, { x: -2.0, y: 39.8 }, 0.44),
    block([5.6, 1.6, 8.2], capRed, { x: 2.4, y: 37.6, rz: -0.12 }, 0.5),
  ];

  // Brown banana-tip end patches on both sides of front prow & rear tail (no logos).
  for (const side of [-1, 1]) {
    parts.push(
      // Front banana tip patch with thin dark outline.
      block([4.8, 3.6, 0.7], BLACK, { x: 27.2, y: 23.8, z: side * 12.6, rz: -0.52 }, 0.2),
      block([3.6, 2.5, 0.9], tipBrown, { x: 27.2, y: 23.8, z: side * 12.7, rz: -0.52 }, 0.2),
      // Rear banana tip patch with thin dark outline.
      block([4.4, 5.4, 0.7], BLACK, { x: -25.8, y: 35.6, z: side * 12.55, rz: 0.26 }, 0.2),
      block([3.2, 4.2, 0.9], tipBrown, { x: -25.8, y: 35.6, z: side * 12.65, rz: 0.26 }, 0.2),
    );
  }

  return parts;
}

/**
 * Learning Curve Crosby Station Cargo Truck (1993): maroon pickup-style wooden
 * cargo truck with off-white framed cab windows, tall natural beechwood bed sides
 * (one horizontally grooved), and classic black spoked train wheels.
 */
function crosbyCargoTruckParts(tint?: number): Part[] {
  const body = tint ?? hexToColor(MAROON);
  const windowCream = 0xedeae2;
  const wood = PAINT.beech;
  const woodGroove = PAINT.beechDark;
  const length = 68;

  const parts: Part[] = [
    ...magnets(length, 9.0, BLACK),
    ...spokedWheels([-17, 17], 7.4),
    // Underbody chassis and full-length maroon lower body skirt.
    block([58, 5.2, 20.5], BLACK, { x: 0, y: 8.5 }, 0.8),
    block([60, 8.2, 28.0], body, { x: 0, y: 14.5 }, 1.1),

    // --- Maroon pickup hood & cab (+X) ---
    // Chunky front engine hood with subtle downward slope.
    block([14.5, 9.0, 27.6], body, { x: 23.0, y: 18.4, rz: -0.06 }, 1.4),
    // Twin round grey front headlights on the nose.
    turned(2.6, 1.4, GREY_FRONT, { rz: QUARTER, x: 30.4, y: 16.4, z: -7.6 }, 14),
    turned(2.6, 1.4, GREY_FRONT, { rz: QUARTER, x: 30.4, y: 16.4, z: 7.6 }, 14),
    // Upright cab behind the hood with gently sloped windshield front.
    block([15.5, 17.5, 27.8], body, { x: 7.2, y: 26.2 }, 1.4),
    block([7.5, 13.5, 27.4], body, { x: 14.8, y: 26.4, rz: 0.36 }, 1.3),
    // Plain off-white front windshield framed in black (no face/silhouette artwork).
    block([1.2, 10.2, 20.5], BLACK, { x: 17.8, y: 27.4, rz: 0.36 }, 0.2),
    block([1.4, 8.6, 18.7], windowCream, { x: 18.0, y: 27.4, rz: 0.36 }, 0.2),

    // --- Natural beechwood pickup cargo bed (-X) ---
    // Flat beechwood cargo floor.
    block([30.5, 3.6, 26.5], wood, { x: -15.5, y: 18.8 }, 0.6),
    // Left (-Z) smooth natural beechwood side wall rising slightly above the cab.
    block([31.5, 20.8, 4.4], wood, { x: -15.8, y: 29.4, z: -12.6 }, 0.9),
    // Right (+Z) natural beechwood side wall with horizontal wood grooves.
    block([31.5, 20.8, 4.4], wood, { x: -15.8, y: 29.4, z: 12.6 }, 0.9),
  ];

  // Horizontal wooden grooves carved along the outer face of the +Z bed side wall.
  for (let gy = 21.0; gy <= 37.5; gy += 2.75) {
    parts.push(
      block([31.2, 1.0, 0.9], woodGroove, { x: -15.8, y: gy, z: 14.75 }, 0.2),
    );
  }

  // Cab side windows (sloped front edge matching windshield, plain off-white, no faces).
  for (const side of [-1, 1]) {
    const zSide = side * 14.0;
    const zPane = side * 14.06;
    parts.push(
      // Main side window pane + black frame.
      block([9.8, 9.2, 0.7], BLACK, { x: 7.4, y: 28.0, z: zSide }, 0.2),
      block([8.2, 7.6, 0.9], windowCream, { x: 7.4, y: 28.0, z: zPane }, 0.2),
      // Sloped front A-pillar corner of side window matching windshield rake.
      block([4.6, 9.0, 0.7], BLACK, { x: 12.4, y: 27.6, z: zSide, rz: 0.34 }, 0.2),
      block([3.4, 7.4, 0.9], windowCream, { x: 12.1, y: 27.7, z: zPane, rz: 0.34 }, 0.2),
      // Crisp door outline seam below the side window.
      block([0.7, 13.5, 0.6], BLACK, { x: 1.5, y: 21.5, z: zSide }, 0.15),
      block([0.7, 10.5, 0.6], BLACK, { x: 14.5, y: 19.5, z: zSide }, 0.15),
    );
  }

  return parts;
}

/**
 * BRIO Busytown Red Apple Car: chunky bright-red apple-shaped open car with a
 * deep U-shaped cockpit cutout, natural beechwood bottom strip, green wheels
 * with silver metal hubs, and a bold forward-pointing dark-green leaf secured on
 * top by a silver screw (no figure, no logo).
 */
function appleCarParts(tint?: number): Part[] {
  const body = tint ?? hexToColor(APPLE_RED);
  const wheelGreen = 0x16783c;
  const leafGreen = 0x156435;
  const length = 60;

  const parts: Part[] = [
    ...magnets(length, 10.0, body),
    ...brioWheels([-13.5, 13.5], wheelGreen, 7.5),
    // Pale natural beechwood underside strip visible between the green wheels.
    block([40, 4.0, 21.0], PAINT.beech, { x: 0, y: 8.6 }, 0.7),

    // --- Sculpted red wooden apple body ---
    // Lower main wooden block supporting front nose, deep cockpit floor, and rear.
    block([52, 6.2, 27.6], body, { x: 0, y: 12.4 }, 1.4),
    // Curved concave front hood rising toward a rounded upturned apple nose (+X).
    block([10, 7.2, 27.6], body, { x: 21.0, y: 18.2, rz: -0.32 }, 1.6),
    block([6.5, 5.2, 27.4], body, { x: 24.0, y: 20.6, rz: -0.46 }, 1.4),

    // Low sculpted open cockpit sills & dark shadowed U-shaped interior cutout.
    block([17, 4.2, 3.0], body, { x: 7.5, y: 16.2, z: -12.3 }, 0.9),
    block([17, 4.2, 3.0], body, { x: 7.5, y: 16.2, z: 12.3 }, 0.9),
    // Dark recessed cockpit well & curved interior back wall so the U-scoop reads cleanly.
    block([15.5, 1.8, 21.0], 0x2a0c0e, { x: 6.5, y: 15.2 }, 0.3),
    block([2.6, 17.5, 20.8], 0x450d12, { x: -1.6, y: 24.8, rz: -0.18 }, 0.5),

    // Tall rounded rear half of the apple rising cleanly behind the U-shaped cutout.
    block([23, 24.0, 27.6], body, { x: -14.0, y: 26.2 }, 2.6),
    // Smooth rounded rear apple hump (flush side width 27.4, zero protruding ridges).
    block([18, 8.5, 27.4], body, { x: -14.0, y: 35.4 }, 2.4),
    // Upper front C-shaped overhang lip framing the top of the open cockpit cutout.
    block([11.5, 6.2, 27.5], body, { x: -1.8, y: 35.4 }, 1.8),

    // --- Signature dark-green leaf canopy cantilevered forward over the cockpit ---
    // Rounded leaf base anchored on the apple crown.
    turned(6.8, 4.4, leafGreen, { x: -9.5, y: 40.2 }, 22),
    // Chunky tapered leaf blade extending boldly forward over the open cockpit.
    block([17.5, 4.0, 10.4], leafGreen, { x: -1.0, y: 40.4, rz: -0.02 }, 1.6),
    block([14.0, 3.4, 6.6], leafGreen, { x: 8.2, y: 40.1, rz: -0.04 }, 1.3),
    turned(2.6, 3.0, leafGreen, { x: 14.5, y: 39.9 }, 16),
    // Subtle dark central leaf vein ridge.
    block([18.5, 0.7, 1.1], 0x0d4724, { x: 2.2, y: 42.2, rz: -0.03 }, 0.2),
    // Prominent domed silver mounting screw securing the leaf at its base.
    turned(2.2, 1.4, SILVER, { x: -9.5, y: 42.8 }, 16),
    ball(1.8, SILVER, { x: -9.5, y: 43.0 }, 0.55),
  ];

  return parts;
}

/** Catalog vehicles of batch 9. See `./types.ts` for what a batch file may import. */
export const BATCH_9_VEHICLES: CatalogVehicle[] = [
  {
    id: 'hometown_fire_truck',
    name: 'Red Ladder Fire Truck',
    role: 'vehicle',
    baseBody: 'coach',
    defaultColor: FIRE_RED,
    lengthMm: 108,
    widthMm: 33,
    heightMm: 42,
    maker: 'Hometown Roadway (ERTL / RC2)',
    era: 'Early 2000s (discontinued ERTL line); exact year unconfirmed.',
    productInfo:
      'Hometown Roadway by ERTL (RC2). Articulated red wooden fire cab and ladder trailer joined by magnets, with red/white/blue light bar and white ladder. Non-Thomas, track-compatible.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0056'],
    buildParts: fireTruckParts,
    silhouette2d: {
      bodyColor: FIRE_RED,
      accentColor: '#f2efe8',
      roofColor: '#f2efe8',
      shape: 'vehicle',
    },
  },
  {
    id: 'bananamobile',
    name: 'Yellow Banana Car',
    role: 'vehicle',
    baseBody: 'coach',
    defaultColor: BANANA_YELLOW,
    lengthMm: 68,
    widthMm: 33,
    heightMm: 42,
    maker: 'BRIO',
    itemNumber: '32511',
    era: '1998 (full production range unconfirmed).',
    productInfo:
      "BRIO Wooden Railway, Richard Scarry's Busytown: Bananas Gorilla and Bananamobile (32511 / 33251). Non-Thomas, track-compatible.",
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0059'],
    buildParts: bananamobileParts,
    silhouette2d: {
      bodyColor: BANANA_YELLOW,
      accentColor: '#a86424',
      roofColor: '#c83e37',
      shape: 'vehicle',
    },
  },
  {
    id: 'crosby_cargo_truck',
    name: 'Cargo Delivery Truck (Crosby Station)',
    role: 'vehicle',
    baseBody: 'brake_van',
    defaultColor: MAROON,
    lengthMm: 68,
    widthMm: 33,
    heightMm: 40,
    maker: 'Learning Curve',
    itemNumber: 'LC99057',
    era: '1993 version.',
    productInfo:
      'Learning Curve Thomas Wooden Railway Crosby Station Cargo Truck (LC99057), 1993 version with maroon wooden cab, natural beechwood bed sides, and black spoked wheels.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0060'],
    buildParts: crosbyCargoTruckParts,
    silhouette2d: {
      bodyColor: MAROON,
      accentColor: '#e7c48e',
      roofColor: MAROON,
      shape: 'vehicle',
    },
  },
  {
    id: 'apple_car',
    name: 'Red Apple Car',
    role: 'vehicle',
    baseBody: 'coach',
    defaultColor: APPLE_RED,
    lengthMm: 60,
    widthMm: 33,
    heightMm: 44,
    maker: 'BRIO',
    itemNumber: '32510',
    era: '1998 (full production range unconfirmed).',
    productInfo:
      "BRIO Wooden Railway, Richard Scarry's Busytown Lowly Worm and Apple Car (32510). Open red apple-shaped car with green leaf and green wheels. Non-Thomas, track-compatible.",
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0064'],
    buildParts: appleCarParts,
    silhouette2d: {
      bodyColor: APPLE_RED,
      accentColor: '#16783c',
      roofColor: '#156435',
      shape: 'vehicle',
    },
  },
];
