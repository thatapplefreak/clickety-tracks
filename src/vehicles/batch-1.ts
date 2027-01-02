// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  classicTenderEngine,
  coalTender,
  PAINTED_LINE_W as LINE_W,
  PAINTED_PLATE as PLATE,
  saddleTankBase,
  saddleTankBody,
  sideTankEngine,
  type ClassicTenderEngineShape,
} from './families';
import {
  ball,
  block,
  GREY_FRONT,
  hexToColor,
  PAINT,
  place,
  QUARTER,
  turned,
  type Part,
} from './parts';
import type { CatalogVehicle } from './types';

/**
 * Batch 1: the classic painted engines and their tenders. The engines and tenders are
 * shapes from `./families` in each toy's own paint; the party streamers, the snow and
 * the plough are this batch's own.
 */

const BLACK = PAINT.black;

/** Painted streamers thrown over a side-tank engine, for the party engine. */
function streamers(): Part[] {
  const colors = [PAINT.signRed, PAINT.yellow, 0x2a56b8, PAINT.white, 0x3aa055];
  const parts: Part[] = [];
  [-9, -4, 1, 6, 11, 16, 20].forEach((x, i) => {
    const color = colors[i % colors.length]!;
    const turn = (i % 2 ? 1 : -1) * 0.18;
    parts.push(
      block([1.4, 0.8, LINE_W], color, { x, y: PLATE + 14.2, ry: turn }, 0.2),
      block([1.4, 9, LINE_W], color, { x: x + 1, y: PLATE + 8, ry: turn }, 0.2),
      turned(8.8, 1.4, color, { rz: QUARTER, x: x + 0.5, y: 27 }, 28),
    );
  });
  // Yellow bands round the black smokebox.
  for (const x of [26, 29.5]) {
    parts.push(turned(9.3, 1.2, PAINT.yellow, { rz: QUARTER, x, y: 26 }, 28));
  }
  return parts;
}

/** White snow on a saddle tank engine built by `saddleTankEngine`. */
function snow(): Part[] {
  const white = PAINT.white;
  const parts: Part[] = [
    block([17, 1, 27], white, { x: -23, y: 42.3 }, 0.4),
    block([8, 0.8, 27], white, { x: 31, y: PLATE + 0.3 }, 0.3),
  ];
  // Speckles over the tank, the smokebox and the cab.
  const flakes: [x: number, angle: number][] = [
    [-11, 0.2],
    [-8, -0.6],
    [-4, 0.9],
    [-1, -0.2],
    [3, 0.5],
    [6, -1.0],
    [9, 0.1],
    [12, -0.5],
    [14, 1.1],
    [-6, -1.2],
    [5, 1.3],
    [0, 0.0],
  ];
  for (const [x, angle] of flakes) {
    parts.push(
      ball(
        1.3,
        white,
        {
          x,
          y: 27 + 10.4 * Math.cos(angle),
          z: 10.4 * Math.sin(angle),
        },
        0.5,
      ),
    );
  }
  for (const [x, angle] of [
    [18, 0.3],
    [22, -0.7],
    [27, 0.8],
    [20, 1.2],
  ] as const) {
    parts.push(
      ball(
        1.2,
        white,
        { x, y: 26 + 8.9 * Math.cos(angle), z: 8.9 * Math.sin(angle) },
        0.5,
      ),
    );
  }
  for (const [x, y, z] of [
    [-27, 30, 1],
    [-20, 24, -1],
    [-16, 36, 1],
  ] as const) {
    parts.push(ball(1.2, white, { x, y, z: z * 15.6 }, 0.5));
  }
  return parts;
}

/** Grey and white plough in a V in front of the smokebox, tip at `tip`. */
function plough(tip: number): Part[] {
  const grey = 0xb4b9be;
  const angle = Math.atan2(15, 8);
  const parts: Part[] = [];
  for (const side of [-1, 1]) {
    parts.push(
      block(
        [17, 13, 2.2],
        grey,
        {
          x: tip - 6,
          y: 13.5,
          z: side * 7.5,
          ry: side * angle,
        },
        0.5,
      ),
    );
  }
  parts.push(
    block([7, 1.6, 22], grey, { x: tip - 7.5, y: 19.6 }, 0.5),
    block([6, 0.8, 18], PAINT.white, { x: tip - 7.5, y: 20.6 }, 0.3),
  );
  return parts;
}

const THOMAS_BLUE = '#2f80c8';
const THOMAS_WHEEL = 0x3b8fd6;
const PARTY_BLUE = '#4aa3dc';
const PERCY_GREEN = '#3fae3a';
const PERCY_WHEEL = 0x36a845;
const SNOW_GREEN = '#4db14a';
const JAMES_RED = '#c8202a';
const EDWARD_BLUE = '#3588c8';
const EDWARD_WHEEL = 0x3f98dc;
const HENRY_GREEN = '#2f9a45';
const HENRY_WHEEL = 0x4cbd68;
const RED_LINE = 0xc8342b;
const BROWN_LINE = 0x7a3b25;
const HENRY_LINE = 0x8a3a22;

const MAKER = 'Learning Curve (identified by product match)';

const JAMES: ClassicTenderEngineShape = {
  length: 78,
  axles: [-24, -6, 14],
  wheelRadius: 7,
  boiler: [9, -16, 23, 35],
  funnelX: 29.5,
  domeX: 6,
  shortFunnel: false,
  cab: [-27, 20],
};

const EDWARD: ClassicTenderEngineShape = {
  length: 74,
  axles: [-16, 12],
  wheelRadius: 7.5,
  boiler: [8.5, -16, 19, 33],
  funnelX: 26,
  domeX: 4,
  shortFunnel: true,
  cab: [-26, 18],
};

const HENRY: ClassicTenderEngineShape = {
  length: 92,
  axles: [-32, -16, 0, 20],
  wheelRadius: 7,
  boiler: [8, -23, 34, 44],
  funnelX: 39,
  domeX: 14,
  shortFunnel: true,
  cab: [-34, 20],
};

/** Catalog vehicles of batch 1. See `./types.ts` for what a batch file may import. */
export const BATCH_1_VEHICLES: CatalogVehicle[] = [
  {
    id: 'thomas',
    name: 'Blue Tank Engine #1 (Thomas)',
    role: 'engine',
    baseBody: 'tank',
    defaultColor: THOMAS_BLUE,
    lengthMm: 70,
    widthMm: 33,
    heightMm: 43,
    maker: MAKER,
    itemNumber: 'LC99001',
    productInfo:
      'Learning Curve Thomas the Tank Engine (LC99001), early design with a solid black funnel.',
    era: 'Likely 1997–1998 version; exact year unconfirmed.',
    ownedQuantity: 3,
    sourceItemIds: ['TWR-0030', 'TWR-0031', 'TWR-0087'],
    buildParts: (tint) =>
      sideTankEngine({
        body: tint ?? hexToColor(THOMAS_BLUE),
        wheel: THOMAS_WHEEL,
        line: RED_LINE,
        frame: PAINT.yellow,
      }),
    silhouette2d: {
      bodyColor: THOMAS_BLUE,
      accentColor: '#c8342b',
      roofColor: '#26282b',
      shape: 'engine',
    },
  },
  {
    id: 'thomas_happy_birthday',
    name: 'Festive Tank Engine #1 (Happy Birthday Thomas)',
    role: 'engine',
    baseBody: 'tank',
    defaultColor: PARTY_BLUE,
    lengthMm: 70,
    widthMm: 33,
    heightMm: 43,
    maker: MAKER,
    itemNumber: 'LC99132',
    productInfo:
      'Learning Curve Happy Birthday Thomas, from Happy Birthday Thomas and Box Car (LC99132), 2006–2010.',
    era: '2006–2010 (Europe 2009–2010); exact manufacture year unconfirmed.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0086'],
    buildParts: (tint) => [
      ...sideTankEngine({
        body: tint ?? hexToColor(PARTY_BLUE),
        wheel: 0x5cb0e4,
        line: BROWN_LINE,
        frame: PAINT.yellow,
      }),
      ...streamers(),
    ],
    silhouette2d: {
      bodyColor: PARTY_BLUE,
      accentColor: '#f3bd2b',
      roofColor: '#26282b',
      shape: 'engine',
    },
  },
  {
    id: 'percy',
    name: 'Green Saddle Tank Engine #6 (Percy)',
    role: 'engine',
    baseBody: 'tank',
    defaultColor: PERCY_GREEN,
    lengthMm: 68,
    widthMm: 33,
    heightMm: 43,
    maker: MAKER,
    itemNumber: 'LC99006',
    productInfo:
      'Learning Curve Thomas Wooden Railway Percy (LC99006). Wide-boiler design introduced in 2002, with the pre-2011 face.',
    era: 'Likely March 1, 2006, from the chassis code; visual design 2002–2010.',
    ownedQuantity: 2,
    sourceItemIds: ['TWR-0078', 'TWR-0084'],
    buildParts: (tint) => [
      ...saddleTankBase(68, [-14, 14], PERCY_WHEEL),
      ...saddleTankBody({ body: tint ?? hexToColor(PERCY_GREEN), line: RED_LINE }),
    ],
    silhouette2d: {
      bodyColor: PERCY_GREEN,
      accentColor: '#c8342b',
      roofColor: '#26282b',
      shape: 'engine',
    },
  },
  {
    id: 'percy_snow',
    name: 'Snow-Covered Saddle Tank #6 (Snow Percy)',
    role: 'engine',
    baseBody: 'tank',
    defaultColor: SNOW_GREEN,
    lengthMm: 74,
    widthMm: 33,
    heightMm: 43,
    maker: MAKER,
    productInfo:
      'Learning Curve Snow Covered Percy, from the Rumble and Race Mountain Set (LC99596). No separate item number found.',
    era: '2010–2012; exact manufacture date unconfirmed.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0085'],
    buildParts: (tint) => [
      ...saddleTankBase(74, [-17, 11], PERCY_WHEEL),
      ...place(
        [
          ...saddleTankBody({ body: tint ?? hexToColor(SNOW_GREEN), line: RED_LINE }),
          ...snow(),
        ],
        { x: -3 },
      ),
      ...plough(36),
    ],
    silhouette2d: {
      bodyColor: SNOW_GREEN,
      accentColor: '#f7f3e8',
      roofColor: '#26282b',
      shape: 'engine',
    },
  },
  {
    id: 'james_engine',
    name: 'Red Mogul Engine #5 (James)',
    role: 'engine',
    baseBody: 'tender_engine',
    defaultColor: JAMES_RED,
    lengthMm: 78,
    widthMm: 33,
    heightMm: 44,
    maker: 'None; plain black base (Learning Curve by product match)',
    itemNumber: 'LC99005',
    productInfo:
      'Learning Curve James and Tender (LC99005), classic design with red dome.',
    era: 'Likely 1996–1997 version; exact year unconfirmed.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0029'],
    buildParts: (tint) =>
      classicTenderEngine(JAMES, {
        body: tint ?? hexToColor(JAMES_RED),
        wheel: BLACK,
        line: BLACK,
        frame: BLACK,
      }),
    silhouette2d: {
      bodyColor: JAMES_RED,
      accentColor: '#26282b',
      roofColor: '#26282b',
      shape: 'engine',
    },
  },
  {
    id: 'james_tender',
    name: "Red Coal Tender #5 (James's Tender)",
    role: 'tender',
    baseBody: 'coal',
    defaultColor: JAMES_RED,
    lengthMm: 58,
    widthMm: 33,
    heightMm: 35,
    maker: 'None; plain black base (Learning Curve by product match)',
    itemNumber: 'LC99005',
    productInfo:
      'Learning Curve James and Tender (LC99005), classic design with red dome.',
    era: 'Likely 1996–1997 version; exact year unconfirmed.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0029'],
    buildParts: (tint) =>
      coalTender(
        { length: 58, axles: [-14, 14], top: 31 },
        { body: tint ?? hexToColor(JAMES_RED), wheel: BLACK, line: BLACK },
      ),
    silhouette2d: {
      bodyColor: JAMES_RED,
      accentColor: '#26282b',
      roofColor: '#26282b',
      shape: 'tender',
    },
  },
  {
    id: 'edward_engine',
    name: 'Blue 4-4-0 Engine #2 (Edward)',
    role: 'engine',
    baseBody: 'tender_engine',
    defaultColor: EDWARD_BLUE,
    lengthMm: 74,
    widthMm: 33,
    heightMm: 44,
    maker: MAKER,
    itemNumber: 'LC99002',
    productInfo:
      'Learning Curve Edward and Tender (LC99002), classic design with blue wheels.',
    era: 'Likely 1997 version, possibly 1996; exact year unconfirmed.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0033'],
    buildParts: (tint) =>
      classicTenderEngine(EDWARD, {
        body: tint ?? hexToColor(EDWARD_BLUE),
        wheel: EDWARD_WHEEL,
        line: RED_LINE,
        frame: GREY_FRONT,
      }),
    silhouette2d: {
      bodyColor: EDWARD_BLUE,
      accentColor: '#c8342b',
      roofColor: '#26282b',
      shape: 'engine',
    },
  },
  {
    id: 'edward_tender',
    name: "Blue Coal Tender #2 (Edward's Tender)",
    role: 'tender',
    baseBody: 'coal',
    defaultColor: EDWARD_BLUE,
    lengthMm: 58,
    widthMm: 33,
    heightMm: 35,
    maker: MAKER,
    itemNumber: 'LC99002',
    productInfo:
      'Learning Curve Edward and Tender (LC99002), classic design with blue wheels.',
    era: 'Likely 1997 version, possibly 1996; exact year unconfirmed.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0033'],
    buildParts: (tint) =>
      coalTender(
        { length: 58, axles: [-14, 14], top: 31 },
        { body: tint ?? hexToColor(EDWARD_BLUE), wheel: EDWARD_WHEEL, line: RED_LINE },
      ),
    silhouette2d: {
      bodyColor: EDWARD_BLUE,
      accentColor: '#c8342b',
      roofColor: '#26282b',
      shape: 'tender',
    },
  },
  {
    id: 'henry_engine',
    name: 'Green Mixed-Traffic Engine #3 (Henry)',
    role: 'engine',
    baseBody: 'tender_engine',
    defaultColor: HENRY_GREEN,
    lengthMm: 92,
    widthMm: 33,
    heightMm: 44,
    maker: MAKER,
    itemNumber: 'LC99003',
    productInfo:
      'Learning Curve Henry and Tender (LC99003), original pre-2002 design with a slender boiler.',
    era: 'Likely 1996–1998 version; exact year unconfirmed.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0034'],
    buildParts: (tint) =>
      classicTenderEngine(HENRY, {
        body: tint ?? hexToColor(HENRY_GREEN),
        wheel: HENRY_WHEEL,
        line: HENRY_LINE,
        frame: GREY_FRONT,
      }),
    silhouette2d: {
      bodyColor: HENRY_GREEN,
      accentColor: '#8a3a22',
      roofColor: '#26282b',
      shape: 'engine',
    },
  },
  {
    id: 'henry_tender',
    name: "Green Coal Tender #3 (Henry's Tender)",
    role: 'tender',
    baseBody: 'coal',
    defaultColor: HENRY_GREEN,
    lengthMm: 62,
    widthMm: 33,
    heightMm: 37,
    maker: MAKER,
    itemNumber: 'LC99003',
    productInfo:
      'Learning Curve Henry and Tender (LC99003), original pre-2002 design with a slender boiler.',
    era: 'Likely 1996–1998 version; exact year unconfirmed.',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0034'],
    buildParts: (tint) =>
      coalTender(
        { length: 62, axles: [-16, 16], top: 33 },
        { body: tint ?? hexToColor(HENRY_GREEN), wheel: HENRY_WHEEL, line: HENRY_LINE },
      ),
    silhouette2d: {
      bodyColor: HENRY_GREEN,
      accentColor: '#8a3a22',
      roofColor: '#26282b',
      shape: 'tender',
    },
  },
];
