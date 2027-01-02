// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { ball, block, dowel, hexToColor, type Part } from './parts';
import { barrelCar, crateCar, logCar, tanker, wagonGear } from './families';
import type { CatalogVehicle } from './types';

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

/**
 * 8-wheel green grain hopper car with brown vertical/chevron side framing, flared
 * top hopper rim, and a bumpy crowned yellow grain mound.
 */
function grainMillCarParts(bodyColor: number): Part[] {
  const length = 70;
  const bodyLen = 58;
  const parts: Part[] = [
    ...wagonGear(length, [-21, -7, 7, 21], {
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
    buildParts: (tint) => logCar({ body: tint ?? hexToColor('#1d5e3f') }),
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
    buildParts: (tint) => logCar({ body: tint ?? hexToColor('#c41e2c') }),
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
    buildParts: (tint) => barrelCar({ body: tint ?? hexToColor('#4c226b'), barrel: BARREL_RED }),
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
    buildParts: (tint) => barrelCar({ body: tint ?? hexToColor('#1f4f9c'), barrel: BARREL_YELLOW }),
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
    buildParts: (tint) => barrelCar({ body: tint ?? hexToColor('#2963ae'), barrel: BARREL_WHITE }),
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
    buildParts: (tint) => tanker({ tank: tint ?? hexToColor('#f3efe6') }),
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
    buildParts: (tint) => tanker({ tank: tint ?? hexToColor('#23262a') }),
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
      crateCar({ bed: tint ?? hexToColor('#e23424'), crate: CRATE_WOOD, trim: CRATE_TRIM }),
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
      crateCar({ bed: tint ?? hexToColor('#222428'), crate: CRATE_YELLOW }),
    silhouette2d: {
      bodyColor: '#222428',
      roofColor: '#f0c834',
      accentColor: '#3a3e44',
      shape: 'flat',
    },
  },
];
