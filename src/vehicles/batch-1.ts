// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  ball,
  block,
  GREY_FRONT,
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
 * Batch 1: the classic painted engines and their tenders. Each is drawn as the wooden
 * toy is built: a black base on coloured spoked wheels, a painted footplate, boiler,
 * cab and tanks on top, a black smokebox, and a plain grey disc where the face is.
 */

/** Top of the black wooden base, where the painted body starts. */
const DECK = 14;
/** Top of the painted footplate. */
const PLATE = 17;
/** Painted body width, a little inside the wheels. */
const SIDE = 31;
/** A painted line stands this far proud of the side it is on. */
const LINE_W = SIDE + 0.5;

const BLACK = PAINT.black;
const WINDOW = PAINT.dark;

/** A darker shade of a colour, for wheel hubs. */
function shade(color: number, amount = 0.78): number {
  const r = Math.round(((color >> 16) & 0xff) * amount);
  const g = Math.round(((color >> 8) & 0xff) * amount);
  const b = Math.round((color & 0xff) * amount);
  return (r << 16) | (g << 8) | b;
}

/**
 * Black wooden base, thick painted wheels with a hub, and a round magnet at each end.
 * The base and magnets match `runningGear`; the wheels are the toy's own colour.
 */
function base(length: number, axles: number[], wheel: number, radius = 6.5): Part[] {
  const parts: Part[] = [block([length - 6, DECK - 5, 22], BLACK, { y: (DECK + 5) / 2 })];
  const hub = shade(wheel);
  for (const side of [-1, 1]) {
    parts.push(
      turned(4, 4, MAGNET, { rz: QUARTER, x: side * (length / 2 - 2), y: 9 }, 14),
    );
    for (const x of axles) {
      parts.push(
        turned(radius, 4, wheel, { rx: QUARTER, x, y: radius, z: side * 13.5 }, 20),
        turned(
          radius * 0.62,
          0.6,
          hub,
          { rx: QUARTER, x, y: radius, z: side * 15.6 },
          16,
        ),
        turned(1.8, 1.2, wheel, { rx: QUARTER, x, y: radius, z: side * 16.2 }, 10),
      );
    }
  }
  return parts;
}

/** Painted footplate along the top of the base, with a line along each side. */
function footplate(length: number, color: number, line: number, x = 0): Part[] {
  return [
    block([length, PLATE - DECK, SIDE], color, { x, y: (DECK + PLATE) / 2 }, 0.8),
    block([length - 2, 0.9, LINE_W], line, { x, y: DECK + 1.2 }, 0.2),
  ];
}

/** A painted panel line round a box side, on both sides of the vehicle. */
function panelLine(
  x: number,
  y: number,
  length: number,
  height: number,
  color: number,
): Part[] {
  const w = 0.9;
  return [
    block([length, w, LINE_W], color, { x, y: y + height / 2 }, 0.2),
    block([length, w, LINE_W], color, { x, y: y - height / 2 }, 0.2),
    block([w, height, LINE_W], color, { x: x + length / 2, y }, 0.2),
    block([w, height, LINE_W], color, { x: x - length / 2, y }, 0.2),
  ];
}

/** A round part lying along the vehicle, from `back` to `front`. */
function along(
  radius: number,
  back: number,
  front: number,
  y: number,
  color: number,
): Part {
  return turned(
    radius,
    front - back,
    color,
    { rz: QUARTER, x: (back + front) / 2, y },
    28,
  );
}

/** Black smokebox from `back` to `front`, with the plain grey disc where the face is. */
function smokebox(radius: number, back: number, front: number, y: number): Part[] {
  return [
    along(radius, back, front, y, BLACK),
    along(radius - 1, front - 0.4, front + 1.2, y, GREY_FRONT),
  ];
}

/** Tall funnel with a lip, as on the tank engines. */
function funnel(x: number, foot: number, height: number): Part[] {
  return [
    turned([2.7, 3.2], height, BLACK, { x, y: foot + height / 2 }),
    turned(3.5, 1.5, BLACK, { x, y: foot + height }),
  ];
}

/** Short rounded funnel, as on the tender engines. */
function shortFunnel(x: number, foot: number): Part[] {
  return [
    turned([2.8, 3.2], 5, BLACK, { x, y: foot + 2.5 }),
    ball(3, BLACK, { x, y: foot + 5 }, 0.6),
  ];
}

function dome(x: number, foot: number, color: number, radius = 3.2): Part[] {
  return [
    turned([radius, radius + 0.6], 3, color, { x, y: foot + 1.5 }),
    ball(radius, color, { x, y: foot + 3 }, 0.9),
  ];
}

/** Cab with a black roof, two front windows framed in `frame`, and a lined side. */
function cab(
  x: number,
  length: number,
  top: number,
  color: number,
  line: number,
  frame: number,
): Part[] {
  const height = top - PLATE;
  const front = x + length / 2;
  const parts: Part[] = [
    block([length, height, SIDE], color, { x, y: PLATE + height / 2 }),
    block([length + 2, 3, 32], BLACK, { x, y: top + 1.5 }),
    ...panelLine(x, PLATE + height / 2 - 1, length - 4, height - 6, line),
  ];
  for (const z of [-7, 7]) {
    parts.push(
      block([0.8, 7, 8], frame, { x: front + 0.1, y: top - 6, z }, 0.3),
      block([1, 5.4, 6.4], WINDOW, { x: front + 0.3, y: top - 6, z }, 0.3),
    );
  }
  return parts;
}

/** Tender: a lined tank on the base with a heap of coal on top. */
function tender(
  length: number,
  axles: number[],
  color: number,
  wheel: number,
  line: number,
  top: number,
): Part[] {
  const tank = top - DECK;
  const parts: Part[] = [
    ...base(length, axles, wheel),
    block([length - 4, tank, SIDE], color, { y: DECK + tank / 2 }),
    block([length - 3, 2, 32], color, { y: top - 0.2 }, 0.6),
    ...panelLine(0, DECK + tank / 2, length - 12, tank - 5, line),
    // Coal, heaped a little higher at the front.
    block([length - 14, 2.4, 25], BLACK, { x: 2, y: top + 0.6 }, 0.8),
    // Raised back plate behind the coal.
    block([4, 3, SIDE], color, { x: -(length / 2 - 4), y: top + 1.5 }, 0.6),
  ];
  for (const [x, z] of [
    [8, -5],
    [2, 6],
    [-6, -2],
    [12, 4],
    [-12, 7],
    [-2, -8],
  ] as const) {
    parts.push(ball(3, BLACK, { x, y: top + 2.4, z }, 0.6));
  }
  return parts;
}

/** Tank engine with side tanks either side of the boiler, as Thomas is built. */
function sideTankEngine(
  color: number,
  wheel: number,
  line: number,
  frame: number,
): Part[] {
  return [
    ...base(70, [-18, 0, 18], wheel),
    ...footplate(66, color, line),
    // Side tanks, with the boiler top showing between them.
    block([34, 14, SIDE], color, { x: 6, y: PLATE + 7 }),
    ...panelLine(6, PLATE + 7, 30, 10, line),
    along(8.5, -12, 24, 27, color),
    ...smokebox(9, 24, 33, 26),
    ...funnel(28.5, 34, 8),
    ...dome(12, 35, color),
    ...cab(-23, 20, 40, color, line, frame),
  ];
}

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

/** Saddle tank engine on four wheels, as Percy is built. Front at +34. */
function saddleTankEngine(color: number, wheel: number, line: number): Part[] {
  const parts: Part[] = [
    ...footplate(64, color, line),
    // Square lower sides under the round saddle tank.
    block([30, 9, 29], color, { x: 1, y: PLATE + 4.5 }),
    along(10.5, -14, 16, 27, color),
    ...smokebox(9, 16, 30, 26),
    ...funnel(25, 34, 8),
    ball(2.6, color, { x: 8, y: 37.5 }, 0.9),
    ...cab(-23, 18, 39, color, line, BLACK),
    // Cab side windows.
    block([7, 5.5, LINE_W], WINDOW, { x: -21, y: 33 }, 0.3),
  ];
  for (const x of [-7, 2, 11]) {
    parts.push(turned(10.8, 1, line, { rz: QUARTER, x, y: 27 }, 28));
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

interface TenderEngineLook {
  length: number;
  axles: number[];
  wheelRadius: number;
  color: number;
  wheel: number;
  line: number;
  frame: number;
  /** Boiler radius, back end, smokebox back and front. */
  boiler: [radius: number, back: number, smokebox: number, front: number];
  /** Where the funnel and dome stand along the boiler. */
  funnelX: number;
  domeX: number;
  shortFunnel: boolean;
  /** Cab middle and length. */
  cab: [x: number, length: number];
}

/** Tender engine: a long boiler, a cab at the back and a long footplate. */
function tenderEngine(look: TenderEngineLook): Part[] {
  const [radius, back, box, front] = look.boiler;
  const y = PLATE + radius;
  const top = y + radius;
  return [
    ...base(look.length, look.axles, look.wheel, look.wheelRadius),
    ...footplate(look.length - 4, look.color, look.line),
    along(radius, back, box, y, look.color),
    ...smokebox(radius + 0.4, box, front, y),
    // Lined running board valance below the boiler.
    block([box - back, 3, SIDE - 4], look.color, { x: (back + box) / 2, y: PLATE + 1.5 }),
    ...(look.shortFunnel
      ? shortFunnel(look.funnelX, top - 0.5)
      : funnel(look.funnelX, top - 0.5, 7)),
    ...dome(look.domeX, top - 0.8, look.color),
    ...cab(look.cab[0], look.cab[1], 41, look.color, look.line, look.frame),
  ];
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

const jamesLook = (color: number): TenderEngineLook => ({
  length: 78,
  axles: [-24, -6, 14],
  wheelRadius: 7,
  color,
  wheel: BLACK,
  line: BLACK,
  frame: BLACK,
  boiler: [9, -16, 23, 35],
  funnelX: 29.5,
  domeX: 6,
  shortFunnel: false,
  cab: [-27, 20],
});

const edwardLook = (color: number): TenderEngineLook => ({
  length: 74,
  axles: [-16, 12],
  wheelRadius: 7.5,
  color,
  wheel: EDWARD_WHEEL,
  line: RED_LINE,
  frame: GREY_FRONT,
  boiler: [8.5, -16, 19, 33],
  funnelX: 26,
  domeX: 4,
  shortFunnel: true,
  cab: [-26, 18],
});

const henryLook = (color: number): TenderEngineLook => ({
  length: 92,
  axles: [-32, -16, 0, 20],
  wheelRadius: 7,
  color,
  wheel: HENRY_WHEEL,
  line: HENRY_LINE,
  frame: GREY_FRONT,
  boiler: [8, -23, 34, 44],
  funnelX: 39,
  domeX: 14,
  shortFunnel: true,
  cab: [-34, 20],
});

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
      sideTankEngine(
        tint ?? hexToColor(THOMAS_BLUE),
        THOMAS_WHEEL,
        RED_LINE,
        PAINT.yellow,
      ),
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
      ...sideTankEngine(
        tint ?? hexToColor(PARTY_BLUE),
        0x5cb0e4,
        BROWN_LINE,
        PAINT.yellow,
      ),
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
      ...base(68, [-14, 14], PERCY_WHEEL, 7),
      ...saddleTankEngine(tint ?? hexToColor(PERCY_GREEN), PERCY_WHEEL, RED_LINE),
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
      ...base(74, [-17, 11], PERCY_WHEEL, 7),
      ...place(
        [
          ...saddleTankEngine(tint ?? hexToColor(SNOW_GREEN), PERCY_WHEEL, RED_LINE),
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
    buildParts: (tint) => tenderEngine(jamesLook(tint ?? hexToColor(JAMES_RED))),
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
      tender(58, [-14, 14], tint ?? hexToColor(JAMES_RED), BLACK, BLACK, 31),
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
    buildParts: (tint) => tenderEngine(edwardLook(tint ?? hexToColor(EDWARD_BLUE))),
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
      tender(58, [-14, 14], tint ?? hexToColor(EDWARD_BLUE), EDWARD_WHEEL, RED_LINE, 31),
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
    buildParts: (tint) => tenderEngine(henryLook(tint ?? hexToColor(HENRY_GREEN))),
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
      tender(62, [-16, 16], tint ?? hexToColor(HENRY_GREEN), HENRY_WHEEL, HENRY_LINE, 33),
    silhouette2d: {
      bodyColor: HENRY_GREEN,
      accentColor: '#8a3a22',
      roofColor: '#26282b',
      shape: 'tender',
    },
  },
];
