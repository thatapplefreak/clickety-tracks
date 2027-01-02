// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { CatalogVehicle, SilhouetteShape } from './types';
import {
  block,
  turned,
  QUARTER,
  GREY_FRONT,
  MAGNET,
  PAINT,
  hexToColor,
  type Part,
} from './parts';

const black = 0x19191e;
const red = 0xce1930;
const green = 0x007560;
const yellow = 0xffc426;
const orange = 0xf76615;
const { white, silver } = PAINT;

// Thin painted details span both sides of the 28 mm wooden body.
function panel(x: number, y: number, w: number, h: number, color: number, depth = 28.4) {
  return block([w, h, depth], color, { x, y }, 0.15);
}

function roof(length: number, top: number, color: number, x = 0) {
  // A flattened dowel gives the roof a high crown and a shallow underside.
  const part = turned(16, length, color, { rz: QUARTER }, 32);
  const positions = part.geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    positions.setY(i, (y * (y > 0 ? 4 : 1)) / 16);
  }
  part.geometry.computeVertexNormals();
  part.geometry.translate(x, top - 4, 0);
  return part;
}

function chassis(length: number, wheel: number, metalHubs: boolean) {
  const axle = length / 2 - 16;
  const parts = [block([length - 8, 7, 21], black, { y: 9 })];
  for (const side of [-1, 1]) {
    parts.push(turned(4, 4, MAGNET, { x: side * (length / 2 - 2), y: 9, rz: QUARTER }));
    for (const x of [-axle, axle]) {
      parts.push(
        turned(7.5, 5, wheel, { x, y: 7.5, z: side * 13, rx: QUARTER }, 24),
        turned(wheel === orange ? 3.5 : 2.3, 1.5, metalHubs ? silver : 0x353539, {
          x,
          y: 7.5,
          z: side * 15.75,
          rx: QUARTER,
        }),
      );
    }
  }
  return parts;
}

function engine(color: number) {
  return [
    block([65, 5, 31], color, { y: 14 }),
    panel(0, 14, 56, 1, red, 31.3),
    block([11, 12, 30], black, { x: 33, y: 8, rz: -0.32 }),
    block([42, 11, 25], color, { x: 10, y: 21 }),
    turned(12.5, 42, color, { x: 10, y: 24, rz: QUARTER }, 24),
    turned(10, 1, GREY_FRONT, { x: 31.4, y: 24, rz: QUARTER }, 24),
    turned(4, 5, black, { x: 20, y: 37 }),
    turned(6, 5, red, { x: 20, y: 41.5 }),
    block([22, 26, 28], color, { x: -21, y: 28 }),
    panel(-21, 30, 16, 14, white),
    panel(-21, 30, 12, 11, PAINT.glass, 28.8),
    panel(-21, 30, 1, 11, yellow, 29),
    block([27, 5, 32], red, { x: -21, y: 42.5 }),
  ];
}

function coach(color: number, tram: boolean) {
  const parts = [
    block([68, 4, 30], color, { y: 14 }),
    block([tram ? 44 : 68, 21, 28], color, { y: 26 }),
    roof(70, 40, 0x999995),
    panel(0, 34, tram ? 44 : 67, 1.6, black),
    panel(0, 22, tram ? 44 : 67, 0.8, black),
  ];
  if (tram) {
    for (const side of [-1, 1]) {
      parts.push(
        block([2, 10, 28], color, { x: side * 33, y: 20 }),
        panel(side * 28, 20, 12, 9, color),
        panel(side * 28, 24, 12, 1, black, 28.8),
        panel(side * 28, 16, 12, 1, black, 28.8),
      );
      for (const dx of [-4, 0, 4]) {
        for (const tilt of [-0.45, 0.45])
          parts.push(
            block([0.7, 9, 29], black, { x: side * 28 + dx, y: 20, rz: tilt }, 0.1),
          );
      }
    }
    for (let x = -18; x <= 18; x += 4.5) parts.push(panel(x, 29, 2.8, 7, black));
    parts.push(panel(0, 18, 44, 1, black));
  } else {
    for (const x of [-27, -20, -13, -5, 5, 13, 20, 27])
      parts.push(panel(x, 29, 4.6, 7, black));
    for (const x of [-31, -24, -9, 0, 9, 24, 31])
      parts.push(panel(x, 25, 0.55, 19, black, 28.6));
    parts.push(block([1, 17, 22], GREY_FRONT, { x: 34, y: 25 }));
  }
  return parts;
}

function toad(color: number) {
  const parts = [
    block([56, 4, 30], color, { y: 14 }),
    block([38, 21, 28], color, { x: -9, y: 26 }),
    block([3, 10, 28], color, { x: 26, y: 20 }),
    block([1, 9, 20], GREY_FRONT, { x: 27.8, y: 20 }),
    roof(60, 41, white),
  ];
  for (const z of [-13, 13]) {
    parts.push(
      block([2, 15, 2], color, { x: 26, y: 30, z }),
      block([17, 9, 2], color, { x: 18, y: 20, z }),
      block([17, 1, 2.5], black, { x: 18, y: 24, z }),
    );
  }
  for (let y = 18; y <= 34; y += 4) parts.push(panel(-9, y, 37, 0.5, 0x48494a));
  for (const x of [-26, -8, 9]) parts.push(panel(x, 26, 2, 20, color, 29));
  return parts;
}

function caboose(color: number) {
  const parts = [
    block([62, 4, 31], color, { y: 14 }),
    block([54, 18, 28], color, { y: 24 }),
    block([62, 5, 32], black, { y: 34.5 }),
    block([28, 12, 28], color, { y: 37 }),
    block([31, 5, 32], black, { y: 44.5 }),
  ];
  for (let y = 18; y <= 30; y += 3) parts.push(panel(0, y, 53, 0.45, 0x891528));
  for (let y = 34; y <= 42; y += 3) parts.push(panel(0, y, 27, 0.45, 0x891528, 29));
  for (const side of [-1, 1]) {
    for (const dx of [-2, 2])
      for (const y of [23, 27]) parts.push(panel(side * 19 + dx, y, 3.2, 3.2, white, 29));
    for (const z of [-13, 13])
      parts.push(block([2, 17, 2], color, { x: side * 30, y: 24, z }));
  }
  return parts;
}

function winter(color: number) {
  const parts = [
    block([54, 5, 32], green, { y: 14 }),
    block([46, 21, 28], color, { y: 26 }),
    roof(54, 41, green),
    panel(0, 36, 53, 2, white, 31.5),
  ];
  for (let x = -20; x <= 20; x += 5) parts.push(panel(x, 26, 0.5, 19, 0x93142b));
  for (const x of [-14, 14])
    parts.push(panel(x, 28, 7, 8, black, 28.8), panel(x, 23, 9, 2, green, 29));
  for (const side of [-1, 1]) {
    for (let i = 0; i < 17; i++) {
      const h = 3 + ((i * 3) % 5);
      parts.push(
        turned([1.4, 0.2], h, white, { x: i * 3 - 24, y: 35.5 - h / 2, z: side * 15 }, 7),
      );
    }
    parts.push(
      turned(6, 1, green, { y: 26, z: side * 14.5, rx: QUARTER }),
      turned(3.4, 1, color, { y: 26, z: side * 14.7, rx: QUARTER }),
    );
  }
  return parts;
}

function sesame(color: number, pigeon: boolean) {
  const trim = pigeon ? 0xb92461 : 0x206696;
  const parts = [
    block([54, 6, 30], color, { y: 15 }),
    block([50, 19, 28], color, { y: 27 }),
    roof(56, 41, trim),
    panel(0, 27, 42, 17, trim),
  ];
  for (const x of [-10, 10]) {
    parts.push(panel(x, 27, 17, 14, black, 28.8), panel(x, 27, 16, 13, GREY_FRONT, 29.2));
  }
  if (pigeon) parts.push(block([18, 3, 28], trim, { y: 39 }), roof(18, 44, trim));
  return parts;
}

function boxCar(color: number, birthday: boolean) {
  const door = birthday ? yellow : 0x087449;
  const parts = [
    block([62, 4, 32], color, { y: 14 }),
    block([58, 20, 28], color, { y: 26 }),
    block([62, 4, 32], color, { y: 37 }),
    panel(-9, 26, 36, 18, black),
    panel(-17, 26, 16, 16, birthday ? PAINT.glass : yellow, 28.8),
    panel(0, 26, 15, 16, 0x185f91, 28.8),
    panel(17, 26, 21, 19, door, 30),
  ];
  for (let x = 9; x <= 25; x += 4) parts.push(panel(x, 26, 1.6, 17, door, 31));
  for (let y = 21; y <= 31; y += 5) parts.push(panel(-17, y, 16, 1, 0xb96d28, 29));
  parts.push(
    block([1.5, 20, 29.4], birthday ? red : 0xb96d28, { x: -17, y: 26, rz: -0.8 }, 0.2),
  );
  if (birthday) {
    for (const x of [-23, -17, -11, 0])
      parts.push(turned(2.6, 30, x === -17 ? yellow : red, { x, y: 31, rx: QUARTER }));
    parts.push(panel(0, 23, 11, 8, yellow, 29.5), panel(0, 23, 2, 8, red, 30));
  }
  return parts;
}

function model(
  lengthMm: number,
  heightMm: number,
  shape: SilhouetteShape,
  defaultColor: string,
  accentColor: string,
  roofColor: string,
  body: (color: number) => Part[],
  wheel = black,
) {
  return {
    lengthMm,
    heightMm,
    widthMm: 33,
    defaultColor,
    silhouette2d: { shape, bodyColor: defaultColor, accentColor, roofColor },
    buildParts: (color = hexToColor(defaultColor)) => [
      ...chassis(lengthMm, wheel, wheel === orange || shape === 'engine'),
      ...body(color),
    ],
  };
}

export const BATCH_5_VEHICLES: CatalogVehicle[] = [
  {
    id: 'tiny_conductors_engine',
    name: 'Tiny Conductors Engine',
    role: 'engine',
    baseBody: 'tank',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0101'],
    maker: 'Tiny Conductors',
    era: 'Unknown',
    productInfo:
      'Compatible wooden engine with a blue boiler and red chimney. Individual name and item number unconfirmed.',
    ...model(82, 45, 'engine', '#17448d', '#19191e', '#ce1930', engine),
  },
  {
    id: 'clarabel',
    name: 'Orange Branch-Line Coach (Clarabel)',
    role: 'car',
    baseBody: 'coach',
    ownedQuantity: 2,
    sourceItemIds: ['TWR-0032', 'TWR-0082'],
    maker: 'Learning Curve',
    itemNumber: 'LC99012',
    era: 'Likely 1997–early 2004',
    productInfo: 'Classic Clarabel coach with ochre sides and a curved grey roof.',
    ...model(78, 40, 'coach', '#cb7629', '#19191e', '#999995', (c) => coach(c, false)),
  },
  {
    id: 'henrietta',
    name: 'Orange Tram Coach (Henrietta)',
    role: 'car',
    baseBody: 'coach',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0049'],
    maker: 'Learning Curve',
    itemNumber: 'LC99020',
    era: '1993–1994 design',
    productInfo: 'Early grey-roof Henrietta with lattice railings on both platforms.',
    ...model(78, 40, 'coach', '#d77e30', '#19191e', '#999995', (c) => coach(c, true)),
  },
  {
    id: 'toad',
    name: 'Grey Brake Van (Toad)',
    role: 'car',
    baseBody: 'brake_van',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0039'],
    maker: 'Learning Curve',
    itemNumber: 'LC99086',
    era: 'Likely 1998–2003',
    productInfo: 'Original Toad brake van with an open veranda and white roof.',
    ...model(66, 41, 'caboose', '#777875', '#48494a', '#f7f3e8', toad),
  },
  {
    id: 'sodor_line_caboose',
    name: 'Red Line Caboose (Sodor Line)',
    role: 'car',
    baseBody: 'brake_van',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0048'],
    maker: 'Learning Curve',
    itemNumber: 'LC99050',
    era: 'Likely 1997–2000',
    productInfo:
      'Standard red Sodor Line Caboose with thick wheels and a black cupola roof.',
    ...model(70, 47, 'caboose', '#b81029', '#f7f3e8', '#19191e', caboose),
  },
  {
    id: 'winter_wonderland_caboose',
    name: 'Winter Wonderland Caboose',
    role: 'car',
    baseBody: 'brake_van',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0051'],
    maker: 'Learning Curve',
    era: 'Introduced 2002',
    productInfo:
      'Winter Wonderland Caboose with green running board and icicles. Also sold in the LC99170 train.',
    ...model(62, 41, 'caboose', '#ca1930', '#f7f3e8', '#007560', winter),
  },
  {
    id: 'sesame_pigeon_caboose',
    name: 'Blue & Yellow Caboose (Pigeon Caboose)',
    role: 'car',
    baseBody: 'brake_van',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0063'],
    maker: 'Tootsietoy',
    era: '1994–1995 line',
    productInfo:
      'Sesame Street Railway pigeon caboose with a yellow body, magenta roof and orange wheels.',
    ...model(
      62,
      44,
      'caboose',
      '#ffcf30',
      '#f76615',
      '#b92461',
      (c) => sesame(c, true),
      orange,
    ),
  },
  {
    id: 'sesame_elmo_oscar_car',
    name: 'Red & Green Gondola Car (Sesame Street)',
    role: 'car',
    baseBody: 'coal',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0062'],
    maker: 'Tootsietoy',
    era: '1994–1995 line',
    productInfo:
      'Sesame Street Railway Elmo and Oscar car with a light blue body and metal wheel hubs.',
    ...model(
      62,
      41,
      'coach',
      '#94c5d6',
      '#f76615',
      '#206696',
      (c) => sesame(c, false),
      orange,
    ),
  },
  {
    id: 'box_car',
    name: 'Covered Box Car',
    role: 'car',
    baseBody: 'coach',
    ownedQuantity: 2,
    sourceItemIds: ['TWR-0046'],
    maker: 'Learning Curve',
    itemNumber: 'LC99152',
    era: '2000–2004 (US)',
    productInfo:
      'Pair of green Box Cars with sliding doors and blue and yellow cargo panels.',
    ...model(70, 39, 'coach', '#008258', '#ffc426', '#008258', (c) => boxCar(c, false)),
  },
  {
    id: 'happy_birthday_box_car',
    name: 'Festive Box Car (Happy Birthday)',
    role: 'car',
    baseBody: 'coach',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0088'],
    maker: 'Learning Curve',
    era: '2006–2010',
    productInfo:
      'Birthday Box Car with a yellow sliding door from Happy Birthday Thomas and Box Car (LC99132).',
    ...model(70, 39, 'coach', '#e51b2d', '#ffc426', '#e51b2d', (c) => boxCar(c, true)),
  },
];
