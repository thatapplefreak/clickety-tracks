// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { CatalogVehicle } from './types';
import {
  ball,
  block,
  turned,
  QUARTER,
  GREY_FRONT,
  MAGNET,
  hexToColor,
  type Part,
} from './parts';

const black = 0x19181c;
const red = 0xd22e32;
const gold = 0xc99a50;
const plum = 0x531735;
const sides = [-1, 1];

function barrel(from: number, to: number, r: number, color: number, y = 30) {
  return turned(r, to - from, color, { x: (from + to) / 2, y, rz: QUARTER }, 24);
}

// Thick moulded wheels with a recessed field between rim and spokes.
function chassis(length: number, axles: number[], deck: number, wheel = black): Part[] {
  const parts = [
    block([length - 10, 13, 21], black, { y: 10 }),
    block([length - 10, 4, 32], deck, { y: 18 }, 0.7),
  ];
  for (const side of sides) {
    parts.push(barrelForMagnet(side, length));
    for (const x of axles) {
      const at = { x, y: 8.5, rx: QUARTER };
      parts.push(
        turned(8.5, 4.6, wheel, { ...at, z: side * 12.8 }, 24),
        turned(
          6.6,
          0.4,
          wheel === black ? 0x08090b : (wheel >>> 1) & 0x7f7f7f,
          { ...at, z: side * 15.1 },
          24,
        ),
        turned(2.8, 1, wheel, { ...at, z: side * 15.5 }),
      );
      for (let i = 0; i < 6; i++) {
        parts.push(
          block(
            [13.6, 1.2, 0.5],
            wheel,
            { x, y: 8.5, z: side * 15.4, rz: (i * Math.PI) / 6 },
            0.15,
          ),
        );
      }
    }
  }
  return parts;
}

function barrelForMagnet(side: number, length: number) {
  return turned(4.8, 5, MAGNET, { x: side * (length / 2 - 2.5), y: 9, rz: QUARTER });
}

function dome(x: number, color: number, r = 3.6): Part[] {
  return [turned(r, 5, color, { x, y: 40 }), ball(r, color, { x, y: 42.5 }, 0.85)];
}

function cab(x: number, length: number, color: number, roof = black): Part[] {
  return [
    block([length, 24, 29], color, { x, y: 31.5 }),
    block([length + 1, 3, 32], roof, { x, y: 44.5 }),
    block([length - 6, 10, 29.5], black, { x, y: 37 }, 0.7),
  ];
}

// A thin painted border on both sides of a solid tank.
function linedTank(
  x: number,
  length: number,
  height: number,
  color: number,
  line: number,
): Part[] {
  const y = 20 + height / 2;
  return [
    block([length, height + 0.4, 29], color, { x, y }),
    block([length - 2, height - 2, 29.3], line, { x, y }, 0.4),
    block([length - 4, height - 4, 29.6], color, { x, y }, 0.4),
  ];
}

function gordon(c: number): Part[] {
  return [
    ...chassis(100, [-34, -12, 10, 32], c, c),
    block([89, 1.6, 32.2], red, { y: 17 }, 0.3),
    ...cab(-36, 18, c),
    block([1, 10, 29.8], c, { x: -36, y: 37 }),
    ...linedTank(-36, 18, 12, c, red),
    barrel(-28, 22, 11, c),
    barrel(22, 39, 11.2, black),
    barrel(39, 42, 10, GREY_FRONT),
    ...dome(-5, c, 3),
    turned(3.5, 3, black, { x: 31, y: 41 }),
    ball(4, black, { x: 31, y: 42 }, 0.55),
  ];
}

function tender(c: number): Part[] {
  return [
    ...chassis(58, [-13, 13], c, c),
    ...linedTank(-3, 41, 17, c, red),
    block([6, 17, 28.8], c, { x: 20, y: 28.5, rz: 0.25 }),
    block([37, 3, 24], black, { x: -3, y: 37 }),
    ...[-13, -3, 7].map((x) => ball(6, black, { x, y: 38 }, 0.36)),
  ];
}

function tram(c: number): Part[] {
  const slate = 0x657478,
    roof = 0xbab9b4;
  const parts = [
    ...chassis(76, [-22, 22], slate),
    block([65, 10, 32.5], slate, { y: 15 }),
    block([64, 1.4, 33], 0x879392, { y: 13 }),
    block([63, 23, 30], c, { y: 31 }),
    block([3, 15, 16], GREY_FRONT, { x: 32, y: 28 }),
    block([66, 4, 12], roof, { y: 43 }, 0.6),
    ...sides.map((side) =>
      block([66, 3, 11.5], roof, { y: 42.35, z: side * 10.5, rx: side * 0.2 }, 0.6),
    ),
  ];
  for (let y = 23; y < 41; y += 3)
    parts.push(block([63.3, 0.5, 30.3], 0x543925, { y }, 0.1));
  for (const x of [-26, -7, 0, 7, 26])
    parts.push(block([6, 9, 30.6], black, { x, y: 36 }, 0.4));
  for (const side of sides) {
    parts.push(
      block([7, 20, 30.7], 0x39291f, { x: side * 18, y: 30 }),
      block([63.6, 9, 6], black, { z: side * 10, y: 36 }),
      turned(2, 0.7, 0x777572, { x: side * 18, y: 45 }),
      block([4, 11, 32], slate, { x: side * 30, y: 10 }),
    );
  }
  return parts;
}

function classic(c: number, ochre: boolean): Part[] {
  return [
    ...chassis(78, [-23, 0, 23], c, ochre ? c : black),
    ...cab(-26, 16, c, ochre ? c : black),
    barrel(-19, 14, 10, c),
    barrel(14, 29, 10.2, black),
    barrel(29, 32, 9.5, GREY_FRONT),
    ...dome(-5, c),
    ...dome(22, black, 3.9),
    ...(ochre
      ? [
          ...linedTank(-3, 30, 19, c, 0x205538),
          block([67, 1.6, 32.2], red, { y: 17 }, 0.3),
        ]
      : [
          block([31, 17, 29], c, { x: -3, y: 28 }, 3),
          block([8, 18, 26], c, { x: -30, y: 29 }),
        ]),
  ];
}

function neil(c: number): Part[] {
  return [
    ...chassis(68, [-17, 17], c),
    block([40, 19, 21], c, { x: 6, y: 29 }),
    barrel(26, 29, 9, GREY_FRONT),
    turned(4, 8, black, { x: 19, y: 42 }),
    ball(4, black, { x: 19, y: 46 }, 0.4),
    ball(3.5, c, { x: -6, y: 38.5 }),
    block([5, 19, 30], c, { x: -26, y: 29 }),
    ...sides.map((side) => block([14, 19, 5], c, { x: -21, y: 29, z: side * 12.5 })),
  ];
}

function lady(c: number, battery: boolean): Part[] {
  const front = battery ? 31 : 26;
  const stack = battery ? 23 : 20;
  return [
    ...chassis(battery ? 80 : 70, battery ? [-22, 22] : [-17, 17], plum, c),
    ...cab(battery ? -25 : -21, battery ? 20 : 17, plum, plum),
    ...linedTank(-3, battery ? 25 : 20, 15, c, gold),
    barrel(-16, battery ? 11 : 17, 10, c),
    barrel(battery ? 11 : 17, front, 10.3, gold),
    barrel(front, front + 3, 9, GREY_FRONT),
    ...dome(-9, gold, 4),
    turned([3.6, 2.2], 8, battery ? plum : black, { x: stack, y: 43 }),
    turned(4, 1, battery ? gold : black, { x: stack, y: 47 }),
    ...sides.map((side) =>
      turned(3, 5, gold, { x: front - 3, y: 23, z: side * 11, rz: QUARTER }),
    ),
    ...(battery
      ? [block([11, 2, 13], black, { x: -25, y: 46 }), ...linedTank(-25, 19, 15, c, gold)]
      : []),
  ];
}

function narrow(c: number, freddie: boolean): Part[] {
  const copper = 0xa75c39;
  return [
    ...chassis(76, [-22, 0, 22], c),
    ...cab(-24, 18, freddie ? black : c),
    barrel(-16, 16, 10, c),
    barrel(16, 27, 10, black),
    barrel(27, 30, 9, GREY_FRONT),
    ...linedTank(0, 31, freddie ? 14 : 16, c, freddie ? black : red),
    block([64, 1.4, 32.2], red, { y: 17 }, 0.3),
    ...(freddie
      ? [
          block([18, 14, 29.8], c, { x: -24, y: 26.8 }),
          block([3, 5, 28], c, { x: -15, y: 40 }),
          ...dome(-1, copper),
          turned(3.5, 7, black, { x: 21, y: 42 }),
          turned(4.5, 2, copper, { x: 21, y: 46 }),
          ...[-8, 8].map((x) => barrel(x, x + 1, 10.3, gold)),
        ]
      : [
          ball(4, c, { y: 39 }, 0.7),
          turned([6, 3.5], 9, black, { x: 21, y: 43 }, 4),
          ...linedTank(-24, 17, 14, c, red),
        ]),
  ];
}

interface Spec {
  id: string;
  name: string;
  source: string;
  itemNumber: string;
  maker?: string;
  productInfo: string;
  era: string;
  lengthMm: number;
  heightMm: number;
  colors: [string, string, string];
  model: (color: number) => Part[];
}

function vehicle({
  source,
  colors,
  model,
  maker = 'Not visible in photo',
  ...info
}: Spec): CatalogVehicle {
  const [bodyColor, accentColor, roofColor] = colors;
  const isTender = info.id === 'gordon_tender';
  return {
    ...info,
    maker,
    role: isTender ? 'tender' : 'engine',
    baseBody: isTender ? 'coal' : info.id === 'gordon_engine' ? 'tender_engine' : 'tank',
    widthMm: info.id === 'toby' ? 33 : 32,
    ownedQuantity: 1,
    sourceItemIds: [source],
    defaultColor: bodyColor,
    silhouette2d: {
      bodyColor,
      accentColor,
      roofColor,
      shape: isTender ? 'tender' : info.id === 'toby' ? 'coach' : 'engine',
    },
    buildParts: (color = hexToColor(bodyColor)) => model(color),
  };
}

const express = {
  source: 'TWR-0036',
  itemNumber: 'LC99004',
  productInfo: 'Learning Curve Gordon and Tender, classic design with blue wheels.',
  era: 'Likely 1997, possibly 1996. Exact year unconfirmed.',
};
const dark = '#19181c',
  lining = '#d22e32',
  blue = '#1979b1';

export const BATCH_2_VEHICLES: CatalogVehicle[] = [
  vehicle({
    ...express,
    id: 'gordon_engine',
    name: 'Blue Express Engine #4 (Gordon)',
    lengthMm: 100,
    heightMm: 46,
    colors: [blue, lining, dark],
    model: gordon,
  }),
  vehicle({
    ...express,
    id: 'gordon_tender',
    name: "Blue Express Tender #4 (Gordon's Tender)",
    lengthMm: 58,
    heightMm: 40,
    colors: [blue, lining, dark],
    model: tender,
  }),
  vehicle({
    id: 'toby',
    name: 'Brown Steam Tram #7 (Toby)',
    source: 'TWR-0020',
    itemNumber: 'LC99007',
    productInfo:
      'Learning Curve Toby the Tram Engine, classic curved roof secured by two screws. Also included in sets.',
    era: '1994–2001 design, likely 1997–2001. Exact year unconfirmed.',
    lengthMm: 76,
    heightMm: 45,
    colors: ['#92613d', '#657478', '#bab9b4'],
    model: tram,
  }),
  vehicle({
    id: 'stepney',
    name: 'Yellow-Ochre Tank Engine #55 (Stepney)',
    source: 'TWR-0019',
    itemNumber: 'LC99073',
    productInfo:
      'Learning Curve Stepney, pre-2003 design with thick mustard wheels. Also included in sets.',
    era: '1997–2001 design with later reissues.',
    lengthMm: 78,
    heightMm: 46,
    colors: ['#c78b16', '#205538', '#c78b16'],
    model: (c) => classic(c, true),
  }),
  vehicle({
    id: 'oliver',
    name: 'Green Great Western Tank #11 (Oliver)',
    source: 'TWR-0026',
    itemNumber: 'LC99062',
    productInfo:
      'Learning Curve Oliver the Great Western tank engine with rounded funnel.',
    era: 'Likely 1997–1998. Exact year unconfirmed.',
    lengthMm: 78,
    heightMm: 46,
    colors: ['#007440', dark, dark],
    model: (c) => classic(c, false),
  }),
  vehicle({
    id: 'neil',
    name: 'Dark Green Box Tank Engine (Neil)',
    source: 'TWR-0028',
    itemNumber: 'LC99090',
    maker: 'Base printed “NIEL” per Byron. No maker or year marking reported.',
    productInfo: 'Learning Curve Neil, Sodor and Mainland Railway No. 2.',
    era: 'Introduced 1999. Wider 1999 or smaller 2001 cab version unconfirmed.',
    lengthMm: 68,
    heightMm: 48,
    colors: ['#075747', dark, '#075747'],
    model: neil,
  }),
  vehicle({
    id: 'lady',
    name: 'Purple & Gold Tank Engine (Lady)',
    source: 'TWR-0023',
    itemNumber: 'LC99155',
    productInfo: 'Learning Curve Lady, original Thomas and the Magic Railroad design.',
    era: '2000–2003 original design.',
    lengthMm: 70,
    heightMm: 48,
    colors: ['#84123e', '#c99a50', '#531735'],
    model: (c) => lady(c, false),
  }),
  vehicle({
    id: 'lady_battery',
    name: 'Battery Purple & Gold Engine (Battery Lady)',
    source: 'TWR-0081',
    itemNumber: 'LC99716',
    maker: 'Learning Curve / RC2 by product match. Maker illegible in photo.',
    productInfo: 'Learning Curve Battery-Powered Lady, European item LC99478.',
    era: '2002–2009. Exact year unconfirmed.',
    lengthMm: 80,
    heightMm: 48,
    colors: ['#831332', '#c99a50', '#531735'],
    model: (c) => lady(c, true),
  }),
  vehicle({
    id: 'fearless_freddie',
    name: 'Grey Narrow-Gauge Tank #7 (Fearless Freddie)',
    source: 'TWR-0079',
    itemNumber: 'LC98004',
    productInfo:
      'Learning Curve Fearless Freddie, original design with inward-curving bufferbeam.',
    era: '2007–2012 design. Approximate chassis code 2817WJ00 suggests October 8, 2007.',
    lengthMm: 76,
    heightMm: 47,
    colors: ['#e5e3da', lining, dark],
    model: (c) => narrow(c, true),
  }),
  vehicle({
    id: 'peter_sam',
    name: 'Green Narrow-Gauge Tank #4 (Peter Sam)',
    source: 'TWR-0080',
    itemNumber: 'LC99138',
    productInfo:
      'Learning Curve Peter Sam, likely the redesigned reissue with angular funnel.',
    era: 'Likely 2008 design. Chassis code and manufacture year unconfirmed.',
    lengthMm: 76,
    heightMm: 48,
    colors: ['#07654b', lining, dark],
    model: (c) => narrow(c, false),
  }),
];
