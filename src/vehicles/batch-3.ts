// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  ball,
  block,
  BODY_WIDTH,
  GREY_FRONT,
  hexToColor,
  MAGNET,
  PAINT,
  QUARTER,
  turned,
  type Part,
} from './parts';
import type { CatalogVehicle } from './types';

const BLACK = 0x202226;
const CHARCOAL = 0x2f3236;
const SLATE_GREY = 0x404448;
const MEDIUM_GREY = 0x505458;
const LIGHT_TRIM = 0xd6d9dc;
const WINDOW_DARK = 0x25282c;

interface WheelSpec {
  x: number;
  radius?: number;
  width?: number;
  z?: number;
}

/**
 * Custom running gear when a toy uses black, red, grey, or mixed-diameter wheels, or a
 * front cowcatcher in place of a front magnet. Keeps rail clearance at y = 0.
 */
function customGear(
  length: number,
  wheels: WheelSpec[],
  options: {
    wheelColor?: number;
    hubColor?: number;
    chassisColor?: number;
    frontMagnet?: boolean;
    rearMagnet?: boolean;
    chassisRange?: [start: number, end: number];
  } = {},
): Part[] {
  const wheelColor = options.wheelColor ?? BLACK;
  const hubColor = options.hubColor ?? CHARCOAL;
  const chassisColor = options.chassisColor ?? BLACK;
  const [start, end] = options.chassisRange ?? [-(length / 2 - 4), length / 2 - 4];
  const parts: Part[] = [
    block([end - start, 5.5, 21], chassisColor, {
      x: (start + end) / 2,
      y: 8.2,
    }),
  ];
  if (options.frontMagnet ?? true) {
    parts.push(
      turned(4.2, 3.6, BLACK, { rz: QUARTER, x: length / 2 - 4.4, y: 9 }, 14),
      turned(4, 3.6, MAGNET, { rz: QUARTER, x: length / 2 - 1.8, y: 9 }, 14),
    );
  }
  if (options.rearMagnet ?? true) {
    parts.push(
      turned(4.2, 3.6, BLACK, { rz: QUARTER, x: -(length / 2 - 4.4), y: 9 }, 14),
      turned(4, 3.6, MAGNET, { rz: QUARTER, x: -(length / 2 - 1.8), y: 9 }, 14),
    );
  }
  for (const side of [-1, 1]) {
    for (const wheel of wheels) {
      const r = wheel.radius ?? 6.2;
      const w = wheel.width ?? 4;
      const z = wheel.z ?? 13;
      parts.push(
        turned(r, w, wheelColor, { rx: QUARTER, x: wheel.x, y: r, z: side * z }, 18),
        turned(
          r * 0.44,
          1.2,
          hubColor,
          { rx: QUARTER, x: wheel.x, y: r, z: side * (z + w / 2 + 0.3) },
          14,
        ),
      );
    }
  }
  return parts;
}

/** Shared BR Class 08 diesel shunter body for Splatter and Dodge. */
function shunterParts(body: number, boardColor: number): Part[] {
  const length = 78;
  const parts: Part[] = [
    ...customGear(length, [{ x: -19 }, { x: 0 }, { x: 19 }], {
      wheelColor: BLACK,
      hubColor: CHARCOAL,
    }),
    // Full-length running board.
    block([70, 3.8, 31], boardColor, { y: 13.5 }, 0.9),
    // Front coloured hood collar framing the grey front panel.
    block([9, 17, 23], body, { x: 24.5, y: 23.5 }, 1.1),
    block([2.4, 13.2, 16.4], GREY_FRONT, { x: 29.4, y: 23.2 }, 0.5),
    // Grey main hood behind the coloured collar.
    block([32, 16.8, 22.6], SLATE_GREY, { x: 4.5, y: 23.4 }, 1.0),
    // Thin coloured lower hood trim strip.
    block([32.4, 2.2, 23.1], body, { x: 4.5, y: 16.4 }, 0.4),
    // Raised top louver hatch on hood.
    block([20, 1.2, 14], CHARCOAL, { x: 5, y: 31.8 }, 0.4),
    // Rear cab in main body colour with crowned roof.
    block([21, 21.5, 27], body, { x: -21.5, y: 25.5 }, 1.2),
    block([22, 3.2, 27.6], body, { x: -21.5, y: 36.2 }, 1.1),
    block([21.4, 2.2, 21], body, { x: -21.5, y: 37.6 }, 0.9),
  ];

  for (const side of [-1, 1]) {
    // 2x2 geometric side vent louvers near the cab (no text).
    for (const vx of [-8, -3.5]) {
      for (const vy of [22.2, 26.8]) {
        parts.push(
          block([3.4, 3.6, 0.8], LIGHT_TRIM, { x: vx, y: vy, z: side * 11.4 }, 0.2),
          block([2.2, 2.4, 1.1], CHARCOAL, { x: vx, y: vy, z: side * 11.5 }, 0.2),
        );
      }
    }
    // Lower side equipment boxes along the hood.
    for (const bx of [-2, 4, 10]) {
      parts.push(
        block([4.6, 2.6, 0.8], CHARCOAL, { x: bx, y: 17.6, z: side * 11.5 }, 0.2),
      );
    }
    // Cab side windows and door panel recesses.
    parts.push(
      block([5, 6.2, 0.9], WINDOW_DARK, { x: -17.5, y: 29.8, z: side * 13.5 }, 0.2),
      block([6.4, 12.2, 0.9], WINDOW_DARK, { x: -25.2, y: 27, z: side * 13.5 }, 0.2),
    );
  }
  return parts;
}

/** Diesel 10: long olive-green 8-wheel diesel with hazard stripes and roof claw. */
function diesel10Parts(tint?: number): Part[] {
  const body = tint ?? hexToColor('#6a662f');
  const hazard = 0xc9c07c;
  const clawTan = 0xc49564;
  const clawShadow = 0xa37548;
  const length = 98;

  const parts: Part[] = [
    ...customGear(length, [{ x: -32 }, { x: -16 }, { x: 16 }, { x: 32 }], {
      wheelColor: BLACK,
      hubColor: CHARCOAL,
    }),
    // Main diesel body and slightly tapered upper shell.
    block([80, 14, 29], body, { x: -1, y: 18 }, 1.2),
    block([72, 10, 27], body, { x: -4, y: 26 }, 1.4),
    block([68, 4.2, 23], body, { x: -4, y: 31.5 }, 1.4),
    // Protruding lower nose and sloped front brow.
    block([14, 13.5, 27.5], body, { x: 36, y: 17.8 }, 1.2),
    block([10, 7, 25], body, { x: 33, y: 25.5, rz: -0.45 }, 1.1),
    // Plain grey front face panel.
    block([2.8, 12.4, 21], GREY_FRONT, { x: 43.2, y: 18.2 }, 0.8),
    // Sloped rear end cap.
    block([8, 13, 27], body, { x: -41, y: 18.5, rz: 0.25 }, 1.2),
    // Dark rear roof exhaust recess.
    block([16, 2.2, 16], CHARCOAL, { x: -31, y: 33.2 }, 0.5),
    // Front windshield dark recess under the claw brow.
    block([3, 5.2, 20], WINDOW_DARK, { x: 31.5, y: 27.2, rz: -0.35 }, 0.3),

    // Iconic tan roof claw ("Pinchy") folded forward along the roof.
    // Rear pivot turret and long twin hydraulic arm boom.
    block([11, 3.4, 13], clawShadow, { x: -16, y: 34.4 }, 0.6),
    block([46, 3.4, 11.5], clawTan, { x: 6, y: 35.4 }, 0.8),
    block([44, 1.6, 3.8], clawShadow, { x: 6, y: 37.3 }, 0.4),
    // Wide chunky claw bucket overhanging the front nose.
    block([14, 8.8, 20.5], clawTan, { x: 36.8, y: 35.2, rz: -0.46 }, 1.3),
    block([10.5, 3.8, 18.5], clawShadow, { x: 35.6, y: 31.4, rz: -0.46 }, 0.8),
  ];

  // Serrated claw teeth along the front lower edge of the jaw.
  for (const tz of [-7.2, -3.6, 0, 3.6, 7.2]) {
    parts.push(
      block([2.6, 3.4, 2.2], clawTan, { x: 42.8, y: 31.6, z: tz, rz: -0.46 }, 0.3),
    );
  }

  for (const side of [-1, 1]) {
    // Front and rear cab side windows.
    parts.push(
      block([10, 5.4, 0.9], WINDOW_DARK, { x: 20, y: 26.8, z: side * 13.7 }, 0.2),
      block([7.5, 4.6, 0.9], WINDOW_DARK, { x: -34, y: 26.8, z: side * 13.7 }, 0.2),
    );
    // Side engine louver grilles (2 rows x 3 bays).
    for (const gx of [-22, -9, 3]) {
      for (const gy of [23.6, 28.4]) {
        parts.push(
          block([9.6, 3.4, 0.8], CHARCOAL, { x: gx, y: gy, z: side * 13.8 }, 0.2),
        );
      }
    }
    // Pale yellow diagonal hazard stripes slanting up toward the rear along the lower skirt.
    for (let sx = -35; sx <= 31; sx += 8.2) {
      parts.push(
        block([3.2, 8.2, 0.8], hazard, {
          x: sx,
          y: 15.0,
          z: side * 14.5,
          rz: 0.56,
        }, 0.2),
      );
    }
  }

  return parts;
}

/** Rusty: short orange 4-wheel narrow-gauge diesel with black front & roof. */
function rustyParts(tint?: number): Part[] {
  const body = tint ?? hexToColor('#a64a1c');
  const ringLight = 0xe8e4da;
  const length = 66;

  const parts: Part[] = [
    ...customGear(length, [{ x: -16 }, { x: 16 }], {
      wheelColor: BLACK,
      hubColor: CHARCOAL,
    }),
    // Orange running board.
    block([58, 3.6, 31], body, { y: 13.5 }, 0.9),
    // Tall black rounded-top radiator front end.
    block([8.5, 17, 23.6], BLACK, { x: 20.5, y: 23.5 }, 1.2),
    turned(4.2, 23.2, BLACK, { rx: QUARTER, x: 20.5, y: 31.2 }, 14),
    turned(2.2, 1.4, PAINT.silver, { x: 20.5, y: 35.4 }, 12),
    // Plain grey front face panel.
    block([2.4, 12.2, 16.5], GREY_FRONT, { x: 25.2, y: 23.2 }, 0.6),
    // Lower orange hood body behind the black radiator.
    block([26, 14.6, 22.8], body, { x: 3.5, y: 22.4 }, 1.0),
    // Signature transverse cylindrical tank right in front of the cab.
    turned(4.2, 21.8, body, { rx: QUARTER, x: -9.5, y: 28.4 }, 16),
    turned(2.2, 1.4, PAINT.silver, { x: -9.5, y: 32.8 }, 12),
    // Rear orange cab with curved black roof.
    block([17, 19.6, 25], body, { x: -20.5, y: 25.0 }, 1.0),
    block([17.6, 2.8, 25.6], BLACK, { x: -20.5, y: 35.0 }, 1.0),
    block([17, 1.8, 20], BLACK, { x: -20.5, y: 36.2 }, 0.8),
  ];

  for (const side of [-1, 1]) {
    // Four small dark portholes with light rings along the lower hood side.
    for (const px of [-3.5, 1.5, 6.5, 11.5]) {
      parts.push(
        turned(2.0, 0.7, ringLight, { rx: QUARTER, x: px, y: 17.8, z: side * 11.5 }, 14),
        turned(1.4, 0.9, BLACK, { rx: QUARTER, x: px, y: 17.8, z: side * 11.6 }, 14),
      );
    }
    // Round dark cab window with light outer ring.
    parts.push(
      turned(4.3, 0.7, ringLight, { rx: QUARTER, x: -20.5, y: 28.4, z: side * 12.6 }, 16),
      turned(3.4, 0.9, WINDOW_DARK, { rx: QUARTER, x: -20.5, y: 28.4, z: side * 12.7 }, 16),
    );
  }

  return parts;
}

/** Trevor: green traction engine with oversized rear wheels, yellow chimney cap & flywheel. */
function trevorParts(tint?: number): Part[] {
  const body = tint ?? hexToColor('#195232');
  const yellow = 0xe8c426;
  const redTrim = 0xb82e24;
  const length = 68;

  const parts: Part[] = [
    ...customGear(
      length,
      [
        { x: 14, radius: 6.2, width: 4, z: 13 },
        { x: -16, radius: 12.2, width: 4.5, z: 14.4 },
      ],
      {
        wheelColor: BLACK,
        hubColor: CHARCOAL,
        chassisRange: [-28, 28],
      },
    ),
    // Front black cylinder boiler / smokebox and front pedestal block.
    block([14, 7, 20], BLACK, { x: 20, y: 12.5 }, 0.8),
    turned(8.8, 21, BLACK, { rz: QUARTER, x: 12.5, y: 18.8 }, 20),
    // Plain grey front disc.
    turned(7.8, 2.8, GREY_FRONT, { rz: QUARTER, x: 23.4, y: 18.8 }, 20),
    // Tall black chimney with flared yellow cap.
    turned([3.1, 3.6], 15.5, BLACK, { x: 16.5, y: 33.5 }, 16),
    turned([5.6, 4.5], 3.8, yellow, { x: 16.5, y: 42.2 }, 18),
    turned([3.6, 5.4], 2.0, yellow, { x: 16.5, y: 44.8 }, 18),
    // Black steam chest behind chimney with small yellow whistle nub.
    block([8.5, 9, 12.5], BLACK, { x: 9.5, y: 27.2 }, 0.9),
    turned(1.7, 3.2, yellow, { x: 10.5, y: 32.8 }, 10),
    // Green rear firebox / boiler block and lower side tanks.
    block([17, 15.5, 20.5], body, { x: -3.5, y: 22.8 }, 1.2),
    turned(8.4, 16.5, body, { rz: QUARTER, x: -3.5, y: 29.2 }, 18),
    block([13, 10, 26], body, { x: -0.5, y: 15.5 }, 1.0),
    // Rear green coal bunker / footplate between the big rear wheels.
    block([17, 11.5, 21], body, { x: -20.5, y: 19.2 }, 1.0),
    block([11, 2.2, 16], CHARCOAL, { x: -21.5, y: 25.0 }, 0.4),
  ];

  // Red lining accent on both sides of the green boiler.
  for (const side of [-1, 1]) {
    parts.push(
      block([10, 2.6, 0.7], redTrim, { x: -3, y: 28, z: side * 10.4 }, 0.2),
      block([8.2, 1.3, 0.9], body, { x: -3, y: 28, z: side * 10.5 }, 0.2),
    );
  }

  // Iconic green flywheel with yellow gear teeth mounted high on the left (-Z) side.
  const fx = -9.5;
  const fy = 31.0;
  const fz = -12.0;
  parts.push(
    turned(9.4, 2.6, yellow, { rx: QUARTER, x: fx, y: fy, z: fz }, 24),
    turned(7.4, 3.2, body, { rx: QUARTER, x: fx, y: fy, z: fz }, 20),
    turned(2.6, 4.0, PAINT.silver, { rx: QUARTER, x: fx, y: fy, z: fz }, 12),
    turned(1.3, 4.3, CHARCOAL, { rx: QUARTER, x: fx, y: fy, z: fz }, 10),
  );
  // Radial yellow gear teeth around the flywheel rim.
  for (let i = 0; i < 16; i += 1) {
    const angle = (i / 16) * Math.PI * 2;
    parts.push(
      block([2.2, 2.4, 2.4], yellow, {
        x: fx + Math.cos(angle) * 9.7,
        y: fy + Math.sin(angle) * 9.7,
        z: fz,
        rz: angle,
      }, 0.2),
    );
  }

  return parts;
}

/** Sodor Railway Repair: yellow ballast cleaner engine with twin stacks and rear gravel chute. */
function sodorRailwayRepairParts(tint?: number): Part[] {
  const body = tint ?? hexToColor('#e8b410');
  const redStripe = 0xc23227;
  const gravelLight = 0xdad7d0;
  const gravelMid = 0xb5b2aa;
  const length = 86;

  const parts: Part[] = [
    ...customGear(length, [{ x: -13 }, { x: 17 }], {
      wheelColor: BLACK,
      hubColor: CHARCOAL,
      chassisRange: [-35, 35],
    }),
    // Long yellow flat deck/running board.
    block([66, 3.8, 30], body, { x: 7, y: 13.5 }, 0.9),
    // Front ballast plow / bumper box ahead of the hood.
    block([10.5, 9.2, 16.5], body, { x: 34, y: 19.2 }, 1.0),
    block([1.8, 6.2, 11.5], BLACK, { x: 39.2, y: 18.6 }, 0.3),
    // Engine hood behind the front deck.
    block([27, 13.8, 22], body, { x: 10.5, y: 22.0 }, 1.1),
    // Plain grey front panel on the engine hood.
    block([2.4, 10.6, 15.8], GREY_FRONT, { x: 24.4, y: 21.8 }, 0.5),
    // Twin short black exhaust stacks on top of the hood.
    turned(1.6, 5.2, BLACK, { x: 13.5, y: 31.2, z: -3.2 }, 12),
    turned([2.4, 1.8], 1.6, BLACK, { x: 13.5, y: 34.0, z: -3.2 }, 12),
    turned(1.6, 5.2, BLACK, { x: 18.0, y: 31.2, z: 2.8 }, 12),
    turned([2.4, 1.8], 1.6, BLACK, { x: 18.0, y: 34.0, z: 2.8 }, 12),
    // Tall yellow cab behind the hood.
    block([19, 20.8, 26], body, { x: -12.5, y: 25.5 }, 1.1),
    // Rear yellow chute mounting cradle.
    block([13, 8.5, 22], body, { x: -27.5, y: 16.2 }, 0.9),
    // Angled rear ballast chute (U-trough rising backward and upward).
    block([28, 2.6, 14.0], body, { x: -30.5, y: 27.6, rz: -0.78 }, 0.6),
    block([28, 6.2, 2.2], body, { x: -30.5, y: 29.8, z: -6.2, rz: -0.78 }, 0.5),
    block([28, 6.2, 2.2], body, { x: -30.5, y: 29.8, z: 6.2, rz: -0.78 }, 0.5),
  ];

  // Bumpy pale-grey gravel pebbles resting inside the angled rear chute.
  for (let i = 0; i < 7; i += 1) {
    const t = -10.5 + i * 3.5;
    const gx = -30.5 + t * Math.cos(-0.78) + 2.2 * Math.sin(0.78);
    const gy = 27.6 + t * Math.sin(-0.78) + 2.2 * Math.cos(0.78);
    parts.push(
      ball(2.5, i % 2 === 0 ? gravelLight : gravelMid, { x: gx, y: gy, z: -2.6 }, 0.8),
      ball(2.5, i % 2 === 0 ? gravelMid : gravelLight, { x: gx + 0.4, y: gy + 0.5, z: 2.4 }, 0.85),
      ball(2.4, gravelLight, { x: gx - 0.3, y: gy + 0.8, z: 0 }, 0.75),
    );
  }

  for (const side of [-1, 1]) {
    // Crisp red sill accent stripe (plain stripe, no text).
    parts.push(
      block([58, 1.4, 0.7], redStripe, { x: 8, y: 12.5, z: side * 15.1 }, 0.2),
      // Geometric hood side vent panel.
      block([8, 6.5, 0.8], CHARCOAL, { x: 14, y: 22.4, z: side * 11.1 }, 0.2),
      block([8.5, 5.6, 0.8], CHARCOAL, { x: 3, y: 21.8, z: side * 11.1 }, 0.2),
      // Dark cab side window and doorway silhouette.
      block([11.5, 7.6, 0.9], BLACK, { x: -12.5, y: 30.2, z: side * 13.1 }, 0.2),
      block([6.2, 10.5, 0.9], BLACK, { x: -14.2, y: 22.0, z: side * 13.1 }, 0.2),
    );
  }

  return parts;
}

/** Polar Express engine: long dark navy Berkshire steam locomotive with yellow domes & grey wheels. */
function polarExpressEngineParts(tint?: number): Part[] {
  const body = tint ?? hexToColor('#182944');
  const domeYellow = 0xf2c429;
  const wheelGrey = 0x9c9890;
  const chromeHub = 0xcfd3d6;
  const snowWhite = 0xe8ecee;
  const length = 100;

  const parts: Part[] = [
    ...customGear(
      length,
      [
        { x: 19, radius: 6.2, width: 4.2, z: 13.4 },
        { x: 5, radius: 6.2, width: 4.2, z: 13.4 },
        { x: -11, radius: 8.8, width: 4.4, z: 13.6 },
        { x: -27, radius: 5.8, width: 4.0, z: 13.4 },
      ],
      {
        wheelColor: wheelGrey,
        hubColor: chromeHub,
        chassisColor: BLACK,
        frontMagnet: false,
        rearMagnet: true,
        chassisRange: [-44, 38],
      },
    ),
    // Front black sloped cowcatcher reaching +50 mm.
    block([10, 8.5, 22], BLACK, { x: 42.5, y: 9.2, rz: -0.42 }, 0.8),
    block([6.5, 4.4, 24], BLACK, { x: 46.2, y: 6.4, rz: -0.42 }, 0.7),
    block([3.4, 1.8, 24.4], snowWhite, { x: 47.6, y: 5.2, rz: -0.42 }, 0.3),
    // Black forward side skirt / cylinder fairing and running board.
    block([26, 10, 29], BLACK, { x: 26, y: 15.2 }, 1.1),
    block([58, 4.2, 28], BLACK, { x: -12, y: 14.5 }, 0.9),
    // Front black smokebox.
    turned(11.4, 22, BLACK, { rz: QUARTER, x: 31, y: 24.5 }, 24),
    // Plain grey front disc with dark central lamp boss.
    turned(9.4, 2.4, GREY_FRONT, { rz: QUARTER, x: 42.4, y: 24.5 }, 24),
    turned(2.8, 2.6, BLACK, { rz: QUARTER, x: 43.8, y: 24.5 }, 14),
    // Yellow front headlamp bell perched on top front of smokebox & short black funnel.
    ball(3.0, domeYellow, { x: 40.2, y: 36.6 }, 1.1),
    turned([4.1, 4.4], 5.6, BLACK, { x: 32.5, y: 36.8 }, 16),
    // Long dark navy boiler barrel.
    turned(11.5, 38, body, { rz: QUARTER, x: 1.5, y: 24.5 }, 24),
    // Three rounded yellow domes along the navy boiler + small rear yellow turret dome.
    ball(4.4, domeYellow, { x: 12.5, y: 35.4 }, 0.55),
    ball(4.4, domeYellow, { x: 0.5, y: 35.4 }, 0.55),
    ball(4.2, domeYellow, { x: -11, y: 35.4 }, 0.55),
    ball(2.7, domeYellow, { x: -18.5, y: 35.8 }, 0.8),
    // Subtle dark boiler bands.
    turned(11.8, 1.4, 0x15233a, { rz: QUARTER, x: 18, y: 24.5 }, 24),
    turned(11.8, 1.4, 0x15233a, { rz: QUARTER, x: 6.5, y: 24.5 }, 24),
    turned(11.8, 1.4, 0x15233a, { rz: QUARTER, x: -5.5, y: 24.5 }, 24),
    // Sleek dark navy cab with curved roof.
    block([23, 21.5, 27.5], body, { x: -29.5, y: 26.2 }, 1.4),
    block([24, 3.8, 28], body, { x: -29.5, y: 37.0 }, 1.4),
    block([22.5, 2.2, 22], body, { x: -29.5, y: 38.6 }, 1.1),
  ];

  for (const side of [-1, 1]) {
    // Crisp white running-board stripe stepping cleanly along the side skirt.
    parts.push(
      block([23, 1.5, 0.8], snowWhite, { x: 25.5, y: 20.0, z: side * 14.6 }, 0.2),
      block([5.2, 1.5, 0.8], snowWhite, { x: 13.8, y: 18.8, z: side * 14.4, rz: 0.48 }, 0.2),
      block([34, 1.4, 0.8], snowWhite, { x: -4.5, y: 17.5, z: side * 14.2 }, 0.2),
      // Lit warm-yellow cab window.
      block([8.8, 7.2, 0.9], 0xd9b82b, { x: -28.0, y: 29.5, z: side * 13.9 }, 0.3),
    );
  }

  return parts;
}

/** Polar Express tender: compact dark navy tender with stepped profile and grey wheels. */
function polarExpressTenderParts(tint?: number): Part[] {
  const body = tint ?? hexToColor('#182944');
  const wheelGrey = 0x9c9890;
  const chromeHub = 0xcfd3d6;
  const darkTop = 0x111a2c;
  const length = 58;

  const parts: Part[] = [
    ...customGear(length, [{ x: -11 }, { x: 11 }], {
      wheelColor: wheelGrey,
      hubColor: chromeHub,
      chassisColor: BLACK,
      chassisRange: [-23, 23],
    }),
    // Lower dark navy tender body.
    block([46, 15.5, 27.5], body, { x: 0, y: 20.2 }, 1.3),
    // Taller arched front coal bunker housing stepping smoothly down to rear water deck.
    block([27, 8.5, 27.2], body, { x: 9.0, y: 29.2 }, 1.4),
    block([25, 3.6, 22], body, { x: 9.0, y: 33.8 }, 1.3),
    block([8, 6.2, 26.8], body, { x: -5.2, y: 29.4, rz: 0.58 }, 1.2),
    // Stepped rear deck rim and dark recessed top.
    block([18, 2.2, 28], body, { x: -14, y: 28.4 }, 0.8),
    block([14, 1.6, 21], darkTop, { x: -14, y: 29.5 }, 0.4),
  ];

  for (const side of [-1, 1]) {
    // Plain light silver-grey accent line along the flank (no lettering).
    parts.push(
      block([34, 1.4, 0.7], 0xb8c0c8, { x: 0, y: 21.8, z: side * 13.8 }, 0.2),
    );
  }

  return parts;
}

/** Snowflake Express engine: red & evergreen holiday steam locomotive with gold trim & red wheels. */
function snowflakeExpressEngineParts(tint?: number): Part[] {
  const body = tint ?? hexToColor('#ad2424');
  const green = 0x185c35;
  const gold = 0xc9a23b;
  const wheelHub = 0x8c1b1b;
  const windowNavy = 0x243a5a;
  const length = 92;

  const parts: Part[] = [
    ...customGear(
      length,
      [
        { x: -21, radius: 7.2, width: 4.4, z: 13.4 },
        { x: -2, radius: 7.2, width: 4.4, z: 13.4 },
        { x: 17, radius: 7.2, width: 4.4, z: 13.4 },
      ],
      {
        wheelColor: body,
        hubColor: wheelHub,
        chassisColor: BLACK,
        frontMagnet: false,
        rearMagnet: true,
        chassisRange: [-40, 35],
      },
    ),
    // Festive evergreen running board.
    block([72, 4.4, 31], green, { x: 1, y: 14.8 }, 1.0),
    // Green & red sloped front cowcatcher reaching +46 mm.
    block([10, 8.8, 25], green, { x: 39.5, y: 10.6, rz: -0.45 }, 0.9),
    block([8.2, 8.4, 19], body, { x: 41.2, y: 10.4, rz: -0.45 }, 0.7),
    // Cowcatcher vertical dark slat grooves.
    block([8.6, 7.6, 1.0], wheelHub, { x: 41.4, y: 10.4, z: -5.5, rz: -0.45 }, 0.2),
    block([8.6, 7.6, 1.0], wheelHub, { x: 41.4, y: 10.4, z: 0, rz: -0.45 }, 0.2),
    block([8.6, 7.6, 1.0], wheelHub, { x: 41.4, y: 10.4, z: 5.5, rz: -0.45 }, 0.2),
    // Black front smokebox.
    turned(11.0, 21, BLACK, { rz: QUARTER, x: 25.5, y: 25.6 }, 24),
    // Plain grey front disc with gold bezel rim.
    turned(9.8, 2.0, gold, { rz: QUARTER, x: 35.8, y: 25.6 }, 24),
    turned(8.6, 2.4, GREY_FRONT, { rz: QUARTER, x: 36.4, y: 25.6 }, 24),
    // Red headlamp housing on top front of smokebox.
    block([5.4, 6.2, 5.6], body, { x: 34.8, y: 36.8 }, 0.8),
    turned(2.0, 1.6, gold, { rz: QUARTER, x: 37.6, y: 37.2 }, 12),
    // Squat black funnel topped by a wide flanged gold rim.
    turned([4.4, 4.8], 4.0, BLACK, { x: 25.5, y: 37.0 }, 16),
    turned([6.0, 5.4], 2.8, gold, { x: 25.5, y: 39.6 }, 18),
    // Red main boiler barrel with three crisp gold boiler bands.
    turned(11.3, 28, body, { rz: QUARTER, x: 2.0, y: 25.6 }, 24),
    turned(11.8, 1.8, gold, { rz: QUARTER, x: 13.5, y: 25.6 }, 24),
    turned(11.8, 1.8, gold, { rz: QUARTER, x: 2.0, y: 25.6 }, 24),
    turned(11.8, 1.8, gold, { rz: QUARTER, x: -9.5, y: 25.6 }, 24),
    // Two rounded evergreen domes on top of the boiler.
    ball(4.5, green, { x: 8.0, y: 36.6 }, 0.58),
    turned(1.6, 1.4, gold, { x: 8.0, y: 39.2 }, 12),
    ball(5.0, green, { x: -3.5, y: 36.8 }, 0.65),
    // Evergreen cab with arched red roof and small red roof switch cap.
    block([23, 21, 29], green, { x: -24.5, y: 27.2 }, 1.2),
    block([25.5, 3.6, 31], body, { x: -24.5, y: 38.6 }, 1.2),
    block([23.5, 2.0, 24], body, { x: -24.5, y: 40.0 }, 0.9),
    turned(2.6, 1.8, body, { x: -24.5, y: 41.3 }, 12),
  ];

  for (const side of [-1, 1]) {
    // Prominent gold steam cylinders behind the cowcatcher.
    parts.push(
      block([11, 7.6, 4.4], gold, { x: 29.5, y: 13.4, z: side * 15.2 }, 1.0),
      // Red boiler side panels framed by gold trim lines (no script text).
      block([24, 6.2, 1.4], gold, { x: 2.0, y: 19.6, z: side * 12.2 }, 0.3),
      block([22, 4.6, 1.6], body, { x: 2.0, y: 19.6, z: side * 12.4 }, 0.3),
      // Twin dark navy cab side windows framed in thin red trim.
      block([16.5, 7.4, 0.8], body, { x: -24.5, y: 31.8, z: side * 14.6 }, 0.2),
      block([7.0, 5.8, 1.0], windowNavy, { x: -28.4, y: 31.8, z: side * 14.7 }, 0.2),
      block([7.0, 5.8, 1.0], windowNavy, { x: -20.6, y: 31.8, z: side * 14.7 }, 0.2),
    );
  }

  return parts;
}

/** Snowflake Express tender: red holiday coal tender on a thick evergreen base with black wheels. */
function snowflakeExpressTenderParts(tint?: number): Part[] {
  const body = tint ?? hexToColor('#ad2424');
  const green = 0x185c35;
  const coal = 0x1c1e22;
  const length = 60;

  const parts: Part[] = [
    ...customGear(length, [{ x: -14 }, { x: 14 }], {
      wheelColor: BLACK,
      hubColor: CHARCOAL,
      chassisColor: BLACK,
      chassisRange: [-24, 24],
    }),
    // Prominent thick evergreen base skirt.
    block([54, 5.8, BODY_WIDTH - 1], green, { y: 14.6 }, 1.1),
    // Stepped red tender body: lower front shelf + taller rear coal walls.
    block([14, 11.5, 26.5], body, { x: 17.5, y: 22.8 }, 1.1),
    block([38, 15.2, 27.5], body, { x: -5.5, y: 24.6 }, 1.3),
    block([39.5, 3.0, 29.2], body, { x: -5.5, y: 31.8 }, 1.0),
    // Sculpted black coal heap rising above the rear bunker.
    block([32, 3.4, 22], coal, { x: -5.5, y: 33.4 }, 0.8),
  ];

  // Textured coal lumps along the heap.
  for (const cx of [-16, -10, -4, 2, 7]) {
    parts.push(
      ball(3.0, coal, { x: cx, y: 34.8, z: -4.5 }, 0.65),
      ball(3.2, coal, { x: cx + 1.2, y: 35.2, z: 3.8 }, 0.65),
      ball(3.1, CHARCOAL, { x: cx - 0.5, y: 35.4, z: 0 }, 0.6),
    );
  }

  return parts;
}

/** Catalog vehicles of batch 3. See `./types.ts` for what a batch file may import. */
export const BATCH_3_VEHICLES: CatalogVehicle[] = [
  {
    id: 'diesel_10',
    name: 'Olive Claw Diesel',
    role: 'engine',
    baseBody: 'diesel',
    defaultColor: '#6a662f',
    lengthMm: 98,
    widthMm: 32,
    heightMm: 42,
    maker: 'Learning Curve',
    itemNumber: 'LC99156',
    era: '2000–2010',
    productInfo:
      'Learning Curve Diesel 10 (LC99156), original 2000 olive design with roof-mounted tan claw and eight black wheels.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0021'],
    buildParts: diesel10Parts,
    silhouette2d: {
      bodyColor: '#6a662f',
      accentColor: '#c9c07c',
      roofColor: '#c49564',
      shape: 'engine',
    },
  },
  {
    id: 'splatter',
    name: 'Purple & Grey Shunter',
    role: 'engine',
    baseBody: 'diesel',
    defaultColor: '#4e406b',
    lengthMm: 78,
    widthMm: 32,
    heightMm: 38,
    maker: 'Learning Curve',
    itemNumber: 'LC99166',
    era: '2000–2011',
    productInfo:
      'Learning Curve Splatter (LC99166) purple and grey 0-6-0 diesel shunter, originally sold in the Dodge and Splatter pair (LC99157).',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0024'],
    buildParts: (tint) => {
      const body = tint ?? hexToColor('#4e406b');
      return shunterParts(body, body);
    },
    silhouette2d: {
      bodyColor: '#4e406b',
      accentColor: '#404448',
      roofColor: '#4e406b',
      shape: 'engine',
    },
  },
  {
    id: 'dodge',
    name: 'Olive & Grey Shunter',
    role: 'engine',
    baseBody: 'diesel',
    defaultColor: '#4c5425',
    lengthMm: 78,
    widthMm: 32,
    heightMm: 38,
    maker: 'Learning Curve',
    itemNumber: 'LC99165',
    era: '2000–2011',
    productInfo:
      'Learning Curve Dodge (LC99165) olive and grey 0-6-0 diesel shunter with grey running board, originally sold with Splatter (LC99157).',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0025'],
    buildParts: (tint) => shunterParts(tint ?? hexToColor('#4c5425'), MEDIUM_GREY),
    silhouette2d: {
      bodyColor: '#4c5425',
      accentColor: '#505458',
      roofColor: '#4c5425',
      shape: 'engine',
    },
  },
  {
    id: 'rusty',
    name: 'Orange Narrow-Gauge Diesel',
    role: 'engine',
    baseBody: 'diesel',
    defaultColor: '#a64a1c',
    lengthMm: 66,
    widthMm: 32,
    heightMm: 37,
    maker: 'Learning Curve',
    itemNumber: 'LC99061',
    era: '2001–2011',
    productInfo:
      'Learning Curve Rusty the Little Diesel (LC99061), black-roof narrow-gauge diesel with side portholes and round cab windows.',
    ownedQuantity: 2,
    sourceItemIds: ['TWR-0037', 'TWR-0038'],
    buildParts: rustyParts,
    silhouette2d: {
      bodyColor: '#a64a1c',
      accentColor: '#202226',
      roofColor: '#202226',
      shape: 'engine',
    },
  },
  {
    id: 'trevor',
    name: 'Green Traction Engine',
    role: 'engine',
    baseBody: 'tank',
    defaultColor: '#195232',
    lengthMm: 68,
    widthMm: 34,
    heightMm: 46,
    maker: 'Learning Curve',
    itemNumber: 'LC99150',
    era: '2000–2008',
    productInfo:
      'Learning Curve Trevor the Traction Engine (LC99150), original black-wheel version with yellow-capped chimney and toothed flywheel.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0016'],
    buildParts: trevorParts,
    silhouette2d: {
      bodyColor: '#195232',
      accentColor: '#e8c426',
      roofColor: '#202226',
      shape: 'engine',
    },
  },
  {
    id: 'sodor_railway_repair',
    name: 'Ballast Cleaner Engine',
    role: 'engine',
    baseBody: 'diesel',
    defaultColor: '#e8b410',
    lengthMm: 86,
    widthMm: 32,
    heightMm: 43,
    maker: 'Learning Curve',
    itemNumber: 'LC99089',
    era: '1998–2002',
    productInfo:
      'Learning Curve Sodor Railway Repair (LC99089) yellow ballast cleaner engine with twin exhaust stacks and rear gravel chute.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0013'],
    buildParts: sodorRailwayRepairParts,
    silhouette2d: {
      bodyColor: '#e8b410',
      accentColor: '#c23227',
      roofColor: '#e8b410',
      shape: 'engine',
    },
  },
  {
    id: 'polar_express_engine',
    name: 'Dark Navy Berkshire Engine',
    role: 'engine',
    baseBody: 'tender_engine',
    defaultColor: '#182944',
    lengthMm: 100,
    widthMm: 33,
    heightMm: 42,
    maker: 'BRIO',
    itemNumber: '32500',
    era: '2004–2005',
    productInfo:
      'BRIO Wooden Railway Battery Powered Polar Express (32500) dark navy Berkshire steam engine with yellow domes and grey wheels.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0055'],
    buildParts: polarExpressEngineParts,
    silhouette2d: {
      bodyColor: '#182944',
      accentColor: '#f2c429',
      roofColor: '#202226',
      shape: 'engine',
    },
  },
  {
    id: 'polar_express_tender',
    name: 'Dark Navy Express Tender',
    role: 'tender',
    baseBody: 'coal',
    defaultColor: '#182944',
    lengthMm: 58,
    widthMm: 32,
    heightMm: 36,
    maker: 'BRIO',
    itemNumber: '32500',
    era: '2004–2005',
    productInfo:
      'BRIO Wooden Railway Polar Express (32500) dark navy coal tender with stepped deck and grey wheels.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0055'],
    buildParts: polarExpressTenderParts,
    silhouette2d: {
      bodyColor: '#182944',
      accentColor: '#9c9890',
      roofColor: '#111a2c',
      shape: 'tender',
    },
  },
  {
    id: 'snowflake_express_engine',
    name: 'Red & Green Winter Engine',
    role: 'engine',
    baseBody: 'tender_engine',
    defaultColor: '#ad2424',
    lengthMm: 92,
    widthMm: 34,
    heightMm: 43,
    maker: 'Learning Curve / Lionel',
    itemNumber: '92307',
    era: '1998–1999',
    productInfo:
      'Lionel / Learning Curve Great Railway Adventures Snowflake Express (92307) holiday steam engine in red, evergreen, black and gold.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0057'],
    buildParts: snowflakeExpressEngineParts,
    silhouette2d: {
      bodyColor: '#ad2424',
      accentColor: '#185c35',
      roofColor: '#ad2424',
      shape: 'engine',
    },
  },
  {
    id: 'snowflake_express_tender',
    name: 'Red & Green Winter Tender',
    role: 'tender',
    baseBody: 'coal',
    defaultColor: '#ad2424',
    lengthMm: 60,
    widthMm: 32,
    heightMm: 36,
    maker: 'Learning Curve / Lionel',
    itemNumber: '92307',
    era: '1998–1999',
    productInfo:
      'Lionel / Learning Curve Great Railway Adventures Snowflake Express (92307) red and evergreen coal tender with black wheels.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0057'],
    buildParts: snowflakeExpressTenderParts,
    silhouette2d: {
      bodyColor: '#ad2424',
      accentColor: '#185c35',
      roofColor: '#1c1e22',
      shape: 'tender',
    },
  },
];
