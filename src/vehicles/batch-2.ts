// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  domedTankEngine,
  ladyTankEngine,
  MOULDED_BLACK as black,
  mouldedGear as chassis,
  mouldedKit,
  narrowGaugeTankEngine,
} from './families';
import { ball, block, turned, GREY_FRONT, hexToColor, type Part } from './parts';
import type { CatalogVehicle } from './types';

const { barrel, cab, dome, linedTank } = mouldedKit;
const red = 0xd22e32;
const sides = [-1, 1];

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
    model: (c) => domedTankEngine({ ochre: true }, { body: c }),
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
    model: (c) => domedTankEngine({ ochre: false }, { body: c }),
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
    model: (c) => ladyTankEngine({ battery: false }, { body: c }),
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
    model: (c) => ladyTankEngine({ battery: true }, { body: c }),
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
    model: (c) => narrowGaugeTankEngine({ freddie: true }, { body: c }),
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
    model: (c) => narrowGaugeTankEngine({ freddie: false }, { body: c }),
  }),
];
