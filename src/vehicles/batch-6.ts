// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  ball,
  block,
  dowel,
  hexToColor,
  MAGNET,
  QUARTER,
  turned,
  type Part,
} from './parts';
import type { CatalogVehicle } from './types';

const CHASSIS_BLACK = 0x1d1f23;
const WHEEL_BLACK = 0x1b1d20;
const WHEEL_DISH = 0x131518;
const WHEEL_HUB = 0x282b30;
const RIVET_METAL = 0x9aa1a8;
const CRATE_MAGNET = 0x202226;
const CRATE_MAGNET_CORE = 0x121416;
const GRAIN_YELLOW = 0xf0be1c;
const GRAIN_YELLOW_LIGHT = 0xfbd848;
const GRAIN_YELLOW_SHADE = 0xd69f12;
const HOPPER_BROWN = 0x7a4829;
const BARREL_RED = 0xce1e24;
const BARREL_YELLOW = 0xe4a318;
const BARREL_WHITE = 0xf3f0e8;
const CRATE_WOOD = 0xdeb47a;
const CRATE_TRIM = 0xa87646;
const CRATE_YELLOW = 0xf0c834;

interface GearOptions {
  chassisLength?: number;
  chassisHeight?: number;
  chassisWidth?: number;
  chassisY?: number;
  wheelRadius?: number;
  magnetY?: number;
}

/**
 * Learning Curve wooden-railway running gear: black chassis block, black spoked-look
 * wheels with dark center hubs, black magnet collars, and silver round magnets reaching
 * `±length / 2`.
 */
function woodenCarGear(
  length: number,
  axles: readonly number[],
  options: GearOptions = {},
): Part[] {
  const wheelR = options.wheelRadius ?? 6;
  const chassisLength = options.chassisLength ?? length - 12;
  const chassisHeight = options.chassisHeight ?? 6.8;
  const chassisWidth = options.chassisWidth ?? 22;
  const chassisY = options.chassisY ?? wheelR + 2.8;
  const magnetY = options.magnetY ?? wheelR + 2.8;

  const parts: Part[] = [
    block([chassisLength, chassisHeight, chassisWidth], CHASSIS_BLACK, { y: chassisY }, 0.9),
  ];

  for (const side of [-1, 1] as const) {
    parts.push(
      turned(4.4, 3.6, CHASSIS_BLACK, { rz: QUARTER, x: side * (length / 2 - 3.2), y: magnetY }, 16),
      turned(4.1, 2.2, MAGNET, { rz: QUARTER, x: side * (length / 2 - 1.1), y: magnetY }, 16),
    );
    for (const x of axles) {
      parts.push(
        turned(wheelR, 4.0, WHEEL_BLACK, { rx: QUARTER, x, y: wheelR, z: side * 13.0 }, 20),
        turned(wheelR * 0.72, 0.5, WHEEL_DISH, { rx: QUARTER, x, y: wheelR, z: side * 14.85 }, 16),
        turned(2.2, 1.4, WHEEL_HUB, { rx: QUARTER, x, y: wheelR, z: side * 15.2 }, 12),
      );
    }
  }
  return parts;
}

/**
 * Closed-ended 8-wheel wooden log car with a hollowed-out rectangular trough and
 * horizontal fluted molding along both long sides (Henry's Forest & Sawmill Log Cars).
 */
function flutedLogCarParts(color: number): Part[] {
  const length = 78;
  const bodyLen = 70;
  const parts: Part[] = [
    ...woodenCarGear(length, [-25.5, -8.5, 8.5, 25.5], {
      chassisLength: 66,
      chassisHeight: 6.6,
      chassisWidth: 23,
      chassisY: 9.0,
      magnetY: 8.6,
    }),
    // Solid trough base forming the recessed log bed floor at y = 17.6
    block([bodyLen, 5.4, 30.0], color, { y: 14.9 }, 0.8),
  ];

  // Closed end walls and smooth top end rims
  for (const side of [-1, 1] as const) {
    parts.push(
      block([4.8, 10.2, 30.0], color, { x: side * (bodyLen / 2 - 2.4), y: 21.8 }, 0.8),
      block([5.0, 2.2, 31.8], color, { x: side * (bodyLen / 2 - 2.5), y: 26.0 }, 0.6),
    );
  }

  // Long trough side walls, flush smooth top rim, and 4 horizontal fluted ribs per side
  for (const side of [-1, 1] as const) {
    parts.push(
      block([bodyLen, 10.2, 3.6], color, { y: 21.8, z: side * 13.2 }, 0.8),
      block([bodyLen + 0.4, 2.2, 4.4], color, { y: 26.0, z: side * 13.7 }, 0.6),
    );
    for (const ry of [14.2, 17.0, 19.8, 22.6]) {
      parts.push(
        block([bodyLen + 0.2, 1.7, 1.8], color, { y: ry, z: side * 15.0 }, 0.45),
      );
    }
  }

  return parts;
}

/** One horizontal ribbed wooden barrel along X with 4 raised hoops. */
function barrelParts(x: number, y: number, z: number, color: number): Part[] {
  const len = 21.4;
  const r = 9.0;
  const parts: Part[] = [
    turned(r, len, color, { rz: QUARTER, x, y, z }, 22),
  ];
  for (const hx of [-9.9, -3.4, 3.4, 9.9]) {
    parts.push(
      turned(r + 0.7, 1.5, color, { rz: QUARTER, x: x + hx, y, z }, 22),
    );
  }
  return parts;
}

/**
 * Open-ended asymmetric cradle barrel car: tall curved backstop wall on -Z, concave
 * floor with metal fastener, low retaining lip on +Z, and two ribbed barrels end-to-end.
 */
function barrelCarParts(bodyColor: number, barrelColor: number): Part[] {
  const length = 62;
  const cradleLen = 55;
  return [
    ...woodenCarGear(length, [-16, 16], {
      chassisLength: 49,
      chassisHeight: 7.4,
      chassisWidth: 22,
      chassisY: 9.0,
      magnetY: 8.8,
    }),
    // Cradle floor deck
    block([cradleLen, 3.0, 30.0], bodyColor, { y: 13.8 }, 0.7),
    // Front low retaining lip (+Z, facing camera) with outer lower sill
    block([cradleLen, 2.2, 2.6], bodyColor, { y: 14.3, z: 14.6 }, 0.5),
    block([cradleLen, 4.0, 2.8], bodyColor, { y: 15.8, z: 13.6 }, 0.6),
    block([cradleLen, 2.4, 3.2], bodyColor, { y: 15.0, z: 11.4, rx: -0.42 }, 0.5),
    // Tall curved backstop wall (-Z)
    block([cradleLen, 4.4, 4.4], bodyColor, { y: 16.6, z: -10.5, rx: 0.45 }, 0.6),
    block([cradleLen, 7.8, 3.4], bodyColor, { y: 20.6, z: -13.1, rx: 0.16 }, 0.6),
    block([cradleLen, 3.4, 3.0], bodyColor, { y: 25.0, z: -14.1 }, 0.6),
    // Subtle silver cradle floor fastener visible in the gap between the barrels
    turned(2.2, 0.9, RIVET_METAL, { x: 0, y: 15.4, z: 1.0 }, 14),
    // Two distinct ribbed barrels resting end-to-end inside the curved cradle
    ...barrelParts(-13.4, 23.8, 0.5, barrelColor),
    ...barrelParts(13.4, 23.8, 0.5, barrelColor),
  ];
}

/**
 * 8-wheel green grain hopper car with brown vertical/chevron side framing, flared
 * top hopper rim, and a bumpy crowned yellow grain mound.
 */
function grainMillCarParts(bodyColor: number): Part[] {
  const length = 70;
  const bodyLen = 58;
  const parts: Part[] = [
    ...woodenCarGear(length, [-21, -7, 7, 21], {
      chassisLength: 58,
      chassisHeight: 6.4,
      chassisWidth: 22,
      chassisY: 8.2,
      wheelRadius: 5.4,
      magnetY: 8.0,
    }),
    // Solid lower hopper core
    block([bodyLen, 9.2, 28.4], bodyColor, { y: 15.8 }, 0.8),
  ];

  // Upper hopper walls framing the open cargo well
  for (const side of [-1, 1] as const) {
    parts.push(
      block([bodyLen, 6.2, 3.6], bodyColor, { y: 22.8, z: side * 12.4 }, 0.7),
      block([4.8, 6.2, 28.4], bodyColor, { x: side * (bodyLen / 2 - 2.4), y: 22.8 }, 0.7),
      // Flared overhanging top rim rails
      block([bodyLen + 3.2, 2.4, 5.0], bodyColor, { y: 26.2, z: side * 13.5 }, 0.6),
      block([5.0, 2.4, 32.0], bodyColor, { x: side * (bodyLen / 2 + 1.6 - 2.5), y: 26.2 }, 0.6),
    );
  }

  // Brown timber side framing (rails, vertical posts, and central inverted-V chevron)
  for (const side of [-1, 1] as const) {
    const zFace = side * 14.35;
    parts.push(
      block([bodyLen - 2, 1.4, 0.9], HOPPER_BROWN, { y: 12.6, z: zFace }, 0.2),
      block([bodyLen - 2, 1.4, 0.9], HOPPER_BROWN, { y: 24.4, z: zFace }, 0.2),
    );
    for (const px of [-26, -11, 0, 11, 26]) {
      parts.push(
        block([1.5, 12.4, 1.0], HOPPER_BROWN, { x: px, y: 18.5, z: side * 14.4 }, 0.2),
      );
    }
    parts.push(
      dowel([-10.8, 13.1, side * 14.45], [0, 24.0, side * 14.45], 0.75, HOPPER_BROWN, 8),
      dowel([10.8, 13.1, side * 14.45], [0, 24.0, side * 14.45], 0.75, HOPPER_BROWN, 8),
    );
  }

  // Yellow grain load sitting proudly in the hopper well with bumpy kernel texture
  parts.push(
    block([49, 7.2, 19.6], GRAIN_YELLOW, { y: 27.0 }, 2.2),
    block([44, 3.8, 14.4], GRAIN_YELLOW, { y: 29.8 }, 1.8),
  );
  const bumpXs = [-20, -15, -10, -5, 0, 5, 10, 15, 20];
  for (let i = 0; i < bumpXs.length; i += 1) {
    const bx = bumpXs[i]!;
    const ridgeColor = i % 2 === 0 ? GRAIN_YELLOW_LIGHT : GRAIN_YELLOW;
    const edgeColor = i % 2 === 0 ? GRAIN_YELLOW : GRAIN_YELLOW_SHADE;
    parts.push(
      ball(2.9, ridgeColor, { x: bx, y: 31.6, z: i % 2 === 0 ? 1.1 : -1.1 }, 0.72),
      ball(2.5, edgeColor, { x: bx + 1.0, y: 30.3, z: 5.8 }, 0.72),
      ball(2.5, edgeColor, { x: bx - 1.0, y: 30.3, z: -5.8 }, 0.72),
    );
  }

  return parts;
}

/**
 * Classic Learning Curve wooden cylindrical tanker: tall black wooden base block,
 * horizontal cylinder tank flush with chassis ends, central rounded dome, and two
 * silver dome-headed top fasteners.
 */
function woodenTankerParts(tankColor: number): Part[] {
  const length = 62;
  const tankLen = 50;
  const tankRadius = 12.4;
  const tankCenterY = 25.6;
  const tankTopY = tankCenterY + tankRadius;

  return [
    ...woodenCarGear(length, [-15, 15], {
      chassisLength: tankLen,
      chassisHeight: 10.6,
      chassisWidth: 22.8,
      chassisY: 10.8,
      magnetY: 9.2,
    }),
    // Main horizontal wooden cylinder tank
    turned(tankRadius, tankLen, tankColor, { rz: QUARTER, y: tankCenterY }, 28),
    // Central rounded top filler dome
    turned(4.4, 2.4, tankColor, { y: tankTopY + 0.6 }, 18),
    ball(4.3, tankColor, { y: tankTopY + 1.6 }, 0.45),
    // Two metal dome-headed top fasteners flanking the dome
    turned(2.4, 1.0, RIVET_METAL, { x: -14.5, y: tankTopY + 0.1 }, 14),
    ball(2.3, RIVET_METAL, { x: -14.5, y: tankTopY + 0.45 }, 0.4),
    turned(2.4, 1.0, RIVET_METAL, { x: 14.5, y: tankTopY + 0.1 }, 14),
    ball(2.3, RIVET_METAL, { x: 14.5, y: tankTopY + 0.45 }, 0.4),
  ];
}

/**
 * Open-slatted 4-wheel Learning Curve cargo car (3 side bays per side, solid low ends)
 * carrying a rectangular wooden crate with a flush circular black crane-pickup magnet.
 */
function slattedCrateCarParts(
  bedColor: number,
  crateColor: number,
  crateTrimColor?: number,
): Part[] {
  const length = 62;
  const bedLen = 53;
  const crateLen = 46.8;
  const crateW = 25.0;
  const crateH = 19.2;
  const crateCenterY = 26.6;
  const crateTopY = crateCenterY + crateH / 2;

  const parts: Part[] = [
    ...woodenCarGear(length, [-15.5, 15.5], {
      chassisLength: 49,
      chassisHeight: 9.2,
      chassisWidth: 23.6,
      chassisY: 9.8,
      magnetY: 9.0,
    }),
    // Cargo car base floor overhanging chassis to 32 mm width
    block([bedLen, 3.0, 32.0], bedColor, { y: 15.6 }, 0.7),
  ];

  // Solid low front and back end walls
  for (const side of [-1, 1] as const) {
    parts.push(
      block([2.8, 9.6, 32.0], bedColor, { x: side * (bedLen / 2 - 1.4), y: 20.0 }, 0.6),
    );
  }

  // Open slatted side rails: top rail + 4 stanchion posts (3 open window bays per side)
  for (const side of [-1, 1] as const) {
    const zRail = side * 14.7;
    parts.push(
      block([bedLen, 2.7, 2.6], bedColor, { y: 23.4, z: zRail }, 0.5),
    );
    for (const px of [-25.0, -8.5, 8.5, 25.0]) {
      parts.push(
        block([3.0, 7.6, 2.6], bedColor, { x: px, y: 19.6, z: zRail }, 0.45),
      );
    }
  }

  // Rectangular wooden cargo crate sitting snugly inside the slatted frame
  parts.push(
    block([crateLen, crateH, crateW], crateColor, { y: crateCenterY }, 1.1),
  );

  // Optional crate end battens and horizontal slat bands (no text/logos)
  if (crateTrimColor !== undefined) {
    for (const side of [-1, 1] as const) {
      parts.push(
        block([3.0, crateH - 1.0, crateW + 0.5], crateTrimColor, {
          x: side * (crateLen / 2 - 2.6),
          y: crateCenterY,
        }, 0.35),
      );
    }
    for (const py of [21.6, 26.6, 31.6]) {
      parts.push(
        block([crateLen - 1.2, 0.7, crateW + 0.35], crateTrimColor, { y: py }, 0.15),
      );
    }
  }

  // Flush round black crane-pickup magnet centered on top of the crate
  parts.push(
    turned(5.0, 0.8, CRATE_MAGNET, { y: crateTopY + 0.05 }, 22),
    turned(1.4, 0.9, CRATE_MAGNET_CORE, { y: crateTopY + 0.08 }, 12),
  );

  return parts;
}

/** Catalog vehicles of batch 6. See `./types.ts` for what a batch file may import. */
export const BATCH_6_VEHICLES: CatalogVehicle[] = [
  {
    id: 'henrys_forest_log_car',
    name: 'Green Forest Log Car',
    role: 'car',
    baseBody: 'log',
    defaultColor: '#1d5e3f',
    lengthMm: 78,
    widthMm: 32,
    heightMm: 28,
    maker: 'Learning Curve',
    itemNumber: 'LC99051',
    era: '1998–2002',
    productInfo:
      "Learning Curve Henry's Forest Log Car (LC99051), green closed-ended 8-wheel wooden log car.",
    ownedQuantity: 2,
    sourceItemIds: ['TWR-0009', 'TWR-0007'],
    buildParts: (tint) => flutedLogCarParts(tint ?? hexToColor('#1d5e3f')),
    silhouette2d: {
      bodyColor: '#1d5e3f',
      accentColor: '#14442d',
      shape: 'flat',
    },
  },
  {
    id: 'sawmill_log_car',
    name: 'Red 8-Wheel Sawmill Log Car',
    role: 'car',
    baseBody: 'log',
    defaultColor: '#c41e2c',
    lengthMm: 78,
    widthMm: 32,
    heightMm: 28,
    maker: 'Learning Curve',
    itemNumber: 'LC99094',
    era: '1999–2001',
    productInfo:
      'Learning Curve Sawmill Log Car (LC99094), red eight-wheeled closed-ended wooden log car.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0014'],
    buildParts: (tint) => flutedLogCarParts(tint ?? hexToColor('#c41e2c')),
    silhouette2d: {
      bodyColor: '#c41e2c',
      accentColor: '#8e1520',
      shape: 'flat',
    },
  },
  {
    id: 'barrel_car_purple',
    name: 'Purple Barrel Car with Red Barrels',
    role: 'car',
    baseBody: 'log',
    defaultColor: '#4c226b',
    lengthMm: 62,
    widthMm: 32,
    heightMm: 34,
    maker: 'Learning Curve',
    itemNumber: 'LC99083',
    era: '1997–2003',
    productInfo:
      'Learning Curve Barrel Car with Barrels (LC99083), purple cradle car carrying two red barrels.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0012'],
    buildParts: (tint) => barrelCarParts(tint ?? hexToColor('#4c226b'), BARREL_RED),
    silhouette2d: {
      bodyColor: '#4c226b',
      roofColor: '#ce1e24',
      accentColor: '#35174c',
      shape: 'flat',
    },
  },
  {
    id: 'barrel_car_blue',
    name: 'Blue Barrel Car with Yellow Barrels',
    role: 'car',
    baseBody: 'log',
    defaultColor: '#1f4f9c',
    lengthMm: 62,
    widthMm: 32,
    heightMm: 34,
    maker: 'Learning Curve',
    itemNumber: 'LC99322',
    era: '1997–2000',
    productInfo:
      'Learning Curve Barrel Loader (LC99322), blue cradle barrel car carrying yellow barrels.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0011'],
    buildParts: (tint) => barrelCarParts(tint ?? hexToColor('#1f4f9c'), BARREL_YELLOW),
    silhouette2d: {
      bodyColor: '#1f4f9c',
      roofColor: '#e4a318',
      accentColor: '#15376e',
      shape: 'flat',
    },
  },
  {
    id: 'barrel_car_dairy',
    name: 'Dairy Farm Barrel Car',
    role: 'car',
    baseBody: 'log',
    defaultColor: '#2963ae',
    lengthMm: 62,
    widthMm: 32,
    heightMm: 34,
    maker: 'Learning Curve',
    itemNumber: 'LC99341',
    era: '2001–2002',
    productInfo:
      'Learning Curve Sodor Dairy Farm (LC99341/LC99356), blue barrel car carrying two white milk barrels.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0008'],
    buildParts: (tint) => barrelCarParts(tint ?? hexToColor('#2963ae'), BARREL_WHITE),
    silhouette2d: {
      bodyColor: '#2963ae',
      roofColor: '#f3f0e8',
      accentColor: '#1c467d',
      shape: 'flat',
    },
  },
  {
    id: 'grain_mill_car',
    name: 'Grain Mill Hopper Car',
    role: 'car',
    baseBody: 'coal',
    defaultColor: '#1b6647',
    lengthMm: 70,
    widthMm: 32,
    heightMm: 34,
    maker: 'Learning Curve',
    itemNumber: 'LC99331',
    era: '2000–2001',
    productInfo:
      'Learning Curve Grain Loader (LC99331), green 8-wheel grain hopper car with yellow grain load.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0006'],
    buildParts: (tint) => grainMillCarParts(tint ?? hexToColor('#1b6647')),
    silhouette2d: {
      bodyColor: '#1b6647',
      roofColor: '#f0be1c',
      accentColor: '#7a4829',
      shape: 'flat',
    },
  },
  {
    id: 'tidmouth_milk_tanker',
    name: 'White Milk Tanker',
    role: 'car',
    baseBody: 'tanker',
    defaultColor: '#f3efe6',
    lengthMm: 62,
    widthMm: 32,
    heightMm: 41,
    maker: 'Learning Curve',
    itemNumber: 'LC99054',
    era: '1997–2005',
    productInfo:
      'Learning Curve Tidmouth Milk Tanker (LC99054), white cylindrical wooden tanker with white dome on black chassis.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0044'],
    buildParts: (tint) => woodenTankerParts(tint ?? hexToColor('#f3efe6')),
    silhouette2d: {
      bodyColor: '#f3efe6',
      roofColor: '#ffffff',
      accentColor: '#256fa8',
      shape: 'tanker',
    },
  },
  {
    id: 'tar_tanker',
    name: 'Black Tar Tanker',
    role: 'car',
    baseBody: 'tanker',
    defaultColor: '#23262a',
    lengthMm: 62,
    widthMm: 32,
    heightMm: 41,
    maker: 'Learning Curve',
    itemNumber: 'LC99063',
    era: '1996–2003',
    productInfo:
      'Learning Curve Tar Tanker, from Tar Tanker and Fuel Car (LC99063), black cylindrical wooden tanker with black dome.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0045'],
    buildParts: (tint) => woodenTankerParts(tint ?? hexToColor('#23262a')),
    silhouette2d: {
      bodyColor: '#23262a',
      roofColor: '#363a40',
      accentColor: '#9aa1a8',
      shape: 'tanker',
    },
  },
  {
    id: 'red_cargo_crate_car',
    name: 'Red Shipping Crate Cargo Car',
    role: 'car',
    baseBody: 'coal',
    defaultColor: '#e23424',
    lengthMm: 62,
    widthMm: 32,
    heightMm: 37,
    maker: 'Learning Curve',
    era: '2004–2010',
    productInfo:
      'Learning Curve red open-slatted Cargo Car with natural wooden shipping crate and top magnet (from Water Tower Figure 8 Set LC99556).',
    ownedQuantity: 2,
    sourceItemIds: ['TWR-0089', 'TWR-0090'],
    buildParts: (tint) =>
      slattedCrateCarParts(tint ?? hexToColor('#e23424'), CRATE_WOOD, CRATE_TRIM),
    silhouette2d: {
      bodyColor: '#e23424',
      roofColor: '#deb47a',
      accentColor: '#26282b',
      shape: 'flat',
    },
  },
  {
    id: 'yumsters_cargo_car',
    name: 'Fruit Cargo Car (Yumsters)',
    role: 'car',
    baseBody: 'coal',
    defaultColor: '#222428',
    lengthMm: 62,
    widthMm: 32,
    heightMm: 37,
    maker: 'Learning Curve',
    era: '2000',
    productInfo:
      'Learning Curve 2000 promotional black open-sided cargo car with yellow magnetic fruit crate.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0052'],
    buildParts: (tint) =>
      slattedCrateCarParts(tint ?? hexToColor('#222428'), CRATE_YELLOW),
    silhouette2d: {
      bodyColor: '#222428',
      roofColor: '#f0c834',
      accentColor: '#3a3e44',
      shape: 'flat',
    },
  },
];
