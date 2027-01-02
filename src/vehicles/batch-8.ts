// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { CatalogVehicle } from './types';
import {
  block,
  turned,
  dowel,
  runningGear,
  MAGNET,
  QUARTER,
  GREY_FRONT,
  PAINT,
  hexToColor,
  type Part,
} from './parts';

const { black, silver, steel, white } = PAINT;
const sides = [-1, 1];

function panel(x: number, y: number, width: number, height: number) {
  return block([2, height, width], GREY_FRONT, { x, y }, 0.8);
}

function lamps(x: number, y: number) {
  return sides.map((s) => turned(1.8, 1.6, silver, { x, y, z: s * 11, rz: QUARTER }));
}

// A narrow drawbar clears the blade, bucket and helicopter skids.
function frame(length: number, color: number = black): Part[] {
  return [
    block([length - 8, 5, 7], color, { y: 8 }),
    ...sides.map((s) =>
      turned(4, 4, MAGNET, { x: s * (length / 2 - 2), y: 9, rz: QUARTER }),
    ),
  ];
}

function road(
  length: number,
  axles: number[],
  radius = 7,
  hub: number = black,
  rearRadius = radius,
): Part[] {
  return [
    ...frame(length),
    block([length - 24, 5, 22], black, { y: 8 }),
    ...sides.flatMap((s) =>
      axles.flatMap((x, i) => {
        const r = i === 0 ? rearRadius : radius;
        const at = { x, y: r, rx: QUARTER };
        return [
          turned(r, 5, black, { ...at, z: s * 13 }, 24),
          turned(r * 0.73, 1, 0x37373a, { ...at, z: s * 15.5 }, 20),
          turned(r * 0.41, 1, hub, { ...at, z: s * 16 }),
        ];
      }),
    ),
  ];
}

function crawler(length: number, center: number, hub: number, belt: number): Part[] {
  return [
    ...frame(length),
    block([length - 24, 5, 22], black, { y: 8 }),
    ...sides.flatMap((s) => {
      const z = s * 13;
      return [
        block([30, 15, 6], belt, { x: center, y: 8, z }),
        ...[-15, 0, 15].flatMap((dx) => {
          const at = { x: center + dx, y: 8, rx: QUARTER };
          return [
            turned(7.5, 6, belt, { ...at, z }),
            turned(5.7, 1, hub, { ...at, z: s * 16 }),
            turned(3, 1, black, { ...at, z: s * 16.5 }),
          ];
        }),
        ...Array.from({ length: 8 }, (_, i) =>
          block([2, 16, 6.4], belt, { x: center - 14 + i * 4, y: 8, z }, 0.4),
        ),
      ];
    }),
  ];
}

function circus(c: number, l: number): Part[] {
  const gold = 0xeeb049;
  return [
    ...runningGear(l, [-19, 19]),
    block([58, 5, 32], c, { y: 13 }),
    ...sides.flatMap((s) => [
      block([58, 3, 3], c, { y: 29, z: s * 14 }),
      block([3, 3, 30], c, { x: s * 27, y: 29 }),
      ...[-27, -18, -9, 0, 9, 18, 27].map((x) =>
        block([2.6, 14, 2.6], c, { x, y: 22, z: s * 14 }, 0.4),
      ),
    ]),
    // A single flat wooden giraffe in the open rack.
    ...[-10, 6].map((x) => block([5, 12, 7], gold, { x, y: 21 })),
    block([26, 11, 7], gold, { x: -2, y: 28 }, 3),
    block([7, 21, 7], gold, { x: 12, y: 36, rz: -0.59 }),
    block([13, 7, 7], gold, { x: 20, y: 43 }, 2),
    turned(1.3, 3, gold, { x: 17, y: 46.5 }),
    ...(
      [
        [-9, 29],
        [-2, 26],
        [4, 30],
        [10, 33],
        [14, 39],
      ] as const
    ).map(([x, y]) => turned(2, 7.3, 0x84401c, { x, y, rx: QUARTER }, 6)),
  ];
}

function helicopter(c: number, l: number): Part[] {
  const red = PAINT.signRed;
  return [
    ...frame(l, c),
    ...sides.flatMap((s) =>
      [-8, 14].map((x) => turned(4, 3, black, { x, y: 4, z: s * 10, rx: QUARTER })),
    ),
    block([42, 26, 22], c, { x: 9, y: 23 }, 9),
    block([35, 9, 9], c, { x: -16, y: 27 }, 4),
    block([8, 18, 5], c, { x: -30, y: 30, rz: 0.25 }),
    block([10, 2, 22], c, { x: -26, y: 27 }),
    block([36, 1.6, 9.4], red, { x: -15, y: 26 }),
    block([30, 1.6, 22.6], red, { x: 5, y: 23 }),
    turned(8, 2, GREY_FRONT, { x: 29.5, y: 22, rz: QUARTER }),
    ...sides.flatMap((s) => [
      block([53, 8, 7], c, { x: 5, y: 8, z: s * 13.5 }, 3.4),
      ...[-6, 16].map((x) => dowel([x, 8, s * 13], [x, 15, s * 7], 1.5, c)),
      ...[3, 12].map((x) => block([7, 6, 2], black, { x, y: 29, z: s * 10.2 })),
      block([2, 7, 7], black, { x: 28, y: 31, z: s * 4, rz: 0.7 }),
    ]),
    turned(3, 5, steel, { x: 7, y: 37 }),
    ...[0, 2, -2].map((i) => {
      const ry = (i * Math.PI) / 3;
      return block(
        [19, 2, 5],
        black,
        { x: 7 + 8 * Math.cos(ry), y: 40, z: -8 * Math.sin(ry), ry },
        0.8,
      );
    }),
    turned(3, 2, silver, { x: 7, y: 41 }),
  ];
}

function bus(c: number, l: number): Part[] {
  return [
    ...road(l, [-20, 20]),
    block([68, 18, 28], c, { y: 21 }, 3),
    block([56, 15, 28], c, { x: -6, y: 32 }, 3),
    block([62, 5, 32], c, { x: -3, y: 39 }, 2.4),
    ...[-27, -16, -5, 6, 17].map((x) => block([8, 9, 28.4], white, { x, y: 32 })),
    block([2, 9, 21], white, { x: 21.5, y: 32 }),
    block([10, 16, 28.8], 0x442426, { x: -5, y: 19 }),
    block([8, 14, 29], 0x8e2020, { x: -5, y: 19 }),
    panel(34, 20, 16, 15),
    ...lamps(34, 17),
  ];
}

function tractor(c: number, l: number): Part[] {
  return [
    ...crawler(l, 0, c, 0x392f29),
    block([50, 3, 34], c, { y: 17.5 }),
    block([38, 16, 23], c, { x: 6, y: 26 }, 3),
    block([31, 10, 23.4], black, { x: 7, y: 26 }),
    ...[-5, 0, 5, 10, 15, 20].map((x) => block([2, 7, 24], 0x93502c, { x, y: 26 }, 0.4)),
    block([6, 10, 21], c, { x: -22, y: 23 }),
    turned(3.2, 6, c, { x: 12, y: 36 }),
    panel(25, 26, 21, 17),
  ];
}

function bulldozer(c: number, l: number): Part[] {
  return [
    ...crawler(l, -7, steel, 0x515459),
    block([48, 4, 32], c, { x: -7, y: 18 }),
    block([22, 21, 26], black, { x: -20, y: 30 }),
    block([16, 10, 26.4], PAINT.slate, { x: -20, y: 33 }),
    block([2, 9, 21], PAINT.slate, { x: -9, y: 34 }),
    block([25, 3, 29], black, { x: -20, y: 41 }),
    block([30, 13, 22], c, { x: 5, y: 26 }),
    turned(2, 10, black, { x: 1, y: 37, z: 8 }),
    panel(20, 27, 20, 14),
    ...sides.map((s) => dowel([-5, 18, s * 14], [30, 10, s * 14], 2, c)),
    block([4, 17, 34], c, { x: 30, y: 12, rz: -0.16 }),
    block([7, 2, 34], steel, { x: 31, y: 4 }),
  ];
}

function towTruck(c: number, l: number): Part[] {
  const blue = 0x234c67;
  const orange = 0xff9419;
  return [
    ...road(l, [-25, -9, 22]),
    block([66, 5, 23], black, { y: 11 }),
    block([36, 14, 28], blue, { x: -15, y: 20 }),
    block([31, 15, 28], c, { x: 18, y: 21 }),
    block([19, 13, 28], c, { x: 12, y: 32 }),
    block([12, 7, 28.4], black, { x: 12, y: 33 }),
    ...sides.map((s) => block([1, 7, 10], black, { x: 21.5, y: 33, z: s * 6 })),
    panel(34, 21, 21, 14),
    block([6, 10, 18], black, { x: -1, y: 30 }),
    block([29, 6, 9], orange, { x: -14, y: 36, rz: -0.51 }),
    block([14, 5, 10], orange, { x: -29, y: 42 }),
    turned(5.5, 7, black, { x: -31, y: 36 }),
    turned(4, 1, steel, { x: -31, y: 32.5 }),
  ];
}

function sedan(c: number, l: number): Part[] {
  return [
    ...road(l, [-16, 16], 8),
    block([50, 16, 27], c, { y: 20 }, 3),
    block([29, 19, 27], c, { x: -10, y: 30 }, 5),
    block([2, 10, 21], 0x514233, { x: 4, y: 32 }),
    block([1, 8, 19], silver, { x: 5, y: 32 }),
    ...[-17, -5].flatMap((x) => [
      block([11, 11, 27.4], 0x514233, { x, y: 32 }),
      block([9, 9, 27.8], silver, { x, y: 32 }),
    ]),
    panel(25, 20, 13, 10),
    ...lamps(25, 20),
  ];
}

function lorry(c: number, l: number): Part[] {
  const orange = 0xe96919;
  return [
    ...road(l, [-21, 22], 8),
    block([66, 6, 25], black, { y: 13 }),
    block([24, 22, 27], c, { x: 21, y: 26 }, 4),
    block([16, 7, 27.4], black, { x: 21, y: 32 }),
    block([2, 7, 21], black, { x: 32.5, y: 32 }),
    block([28, 4, 31], c, { x: 21, y: 38 }, 2),
    turned(2, 1, silver, { x: 24, y: 40 }),
    turned(8, 3, GREY_FRONT, { x: 33, y: 22, rz: QUARTER }),
    block([40, 3, 29], orange, { x: -13, y: 17 }),
    ...sides.flatMap((s) => [
      ...[20, 24, 28, 32].map((y) =>
        block([40, 3.7, 2], orange, { x: -13, y, z: s * 13 }, 0.4),
      ),
      ...[-30, -19, -8, 3].map((x) => block([2, 17, 2], black, { x, y: 25, z: s * 14 })),
      block([2, 16, 26], orange, { x: -13 + s * 19, y: 25 }),
    ]),
  ];
}

function loader(c: number, l: number): Part[] {
  return [
    ...road(l, [-20, 10], 7, silver, 12),
    block([50, 15, 21], c, { x: -9, y: 19 }),
    block([22, 19, 23], c, { x: -22, y: 32 }, 3),
    block([17, 10, 23.4], steel, { x: -22, y: 34 }),
    block([2, 10, 19], steel, { x: -11, y: 34 }),
    turned([2, 3], 3, 0xf78017, { x: -22, y: 43 }),
    panel(16, 20, 18, 12),
    ...sides.flatMap((s) => [
      block([31, 4, 4], c, { x: 10, y: 19, z: s * 13, rz: -0.32 }),
      turned(3, 5, c, { x: -4, y: 22, z: s * 13, rx: QUARTER }),
      block([15, 11, 2], c, { x: 28, y: 18, z: s * 16, rz: -0.25 }),
    ]),
    block([16, 2, 34], c, { x: 28, y: 14 }),
    block([3, 14, 34], c, { x: 21, y: 20, rz: 0.18 }),
  ];
}

function crane(c: number, l: number): Part[] {
  return [
    ...road(l, [-24, -8, 20], 7, silver),
    block([61, 13, 25], c, { y: 16 }),
    block([18, 16, 25], c, { x: 16, y: 24 }),
    block([12, 10, 25.5], steel, { x: 16, y: 25 }),
    block([3, 13, 24], steel, { x: 25, y: 26, rz: 0.43 }),
    panel(31, 16, 22, 9),
    turned(10, 3, 0x214476, { x: -17, y: 23 }),
    ...sides.map((s) => block([9, 12, 4], c, { x: -17, y: 29, z: s * 7 })),
    block([48, 7, 10], c, { x: 3, y: 37, rz: 0.33 }),
    turned(4, 12, c, { x: 25, y: 44, rx: QUARTER }),
    dowel([28, 44, 0], [34, 34, 0], 0.75, black),
    turned(4.5, 7, black, { x: 34, y: 31 }),
    turned(4, 1, silver, { x: 34, y: 27 }),
  ];
}

function vehicle({
  bodyColor,
  accentColor,
  roofColor,
  shape,
  model,
  ...entry
}: Omit<CatalogVehicle, 'defaultColor' | 'buildParts' | 'silhouette2d'> &
  Required<NonNullable<CatalogVehicle['silhouette2d']>> & {
    model: (color: number, length: number) => Part[];
  }): CatalogVehicle {
  return {
    ...entry,
    defaultColor: bodyColor,
    silhouette2d: { bodyColor, accentColor, roofColor, shape },
    buildParts: (color = hexToColor(bodyColor)) => model(color, entry.lengthMm),
  };
}

export const BATCH_8_VEHICLES: CatalogVehicle[] = [
  vehicle({
    id: 'circus_animal_car',
    name: 'Circus Animal Cage Car',
    baseBody: 'coach',
    role: 'car',
    ownedQuantity: 3,
    sourceItemIds: ['TWR-0043'],
    maker: 'Learning Curve',
    itemNumber: 'LC99075',
    era: '1996–2005',
    productInfo:
      'Circus Train, also sold in the Roundhouse Set (LC99403). Three red, yellow and green cars with five flat animals. Original packaging and date unconfirmed.',
    lengthMm: 68,
    widthMm: 32,
    heightMm: 48,
    bodyColor: '#da2035',
    accentColor: '#eeb049',
    roofColor: '#da2035',
    shape: 'coach',
    model: circus,
  }),
  vehicle({
    id: 'harold',
    name: 'White Rescue Helicopter (Harold)',
    baseBody: 'coach',
    role: 'vehicle',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0015'],
    maker: 'Learning Curve',
    itemNumber: 'LC99019',
    era: '1993–2007 and late 2008–2010',
    productInfo:
      'Classic Harold with white skids, red stripe and three-blade rotor. Glossy base suggests 1996 or later.',
    lengthMm: 78,
    widthMm: 34,
    heightMm: 42,
    bodyColor: '#faf8f2',
    accentColor: '#cf2130',
    roofColor: '#26282b',
    shape: 'vehicle',
    model: helicopter,
  }),
  vehicle({
    id: 'bertie',
    name: 'Red Double-Axle Bus (Bertie)',
    baseBody: 'coach',
    role: 'vehicle',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0017'],
    maker: 'Learning Curve',
    itemNumber: 'LC99008',
    era: '1994–2001',
    productInfo:
      'Original Bertie bus with white window panels and silver nail headlights.',
    lengthMm: 78,
    widthMm: 33,
    heightMm: 41.5,
    bodyColor: '#be2029',
    accentColor: '#f7f3e8',
    roofColor: '#be2029',
    shape: 'coach',
    model: bus,
  }),
  vehicle({
    id: 'terence',
    name: 'Orange Crawler Tractor (Terence)',
    baseBody: 'coach',
    role: 'vehicle',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0018'],
    maker: 'Learning Curve',
    itemNumber: 'LC99021',
    era: '1994–late 2002',
    productInfo: 'Terence tractor with orange wheels and removable caterpillar treads.',
    lengthMm: 60,
    widthMm: 34,
    heightMm: 39,
    bodyColor: '#ed5013',
    accentColor: '#392f29',
    roofColor: '#ed5013',
    shape: 'vehicle',
    model: tractor,
  }),
  vehicle({
    id: 'byron_bulldozer',
    name: 'Yellow Bulldozer (Byron)',
    baseBody: 'coach',
    role: 'vehicle',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0022'],
    maker: 'Learning Curve',
    itemNumber: 'LC99035',
    era: 'Introduced 2007',
    productInfo:
      'Byron from The Pack with a broad yellow blade, grey tracks and black cab.',
    lengthMm: 78,
    widthMm: 34,
    heightMm: 42.5,
    bodyColor: '#f3bc21',
    accentColor: '#515459',
    roofColor: '#26282b',
    shape: 'vehicle',
    model: bulldozer,
  }),
  vehicle({
    id: 'butch',
    name: 'Yellow Breakdown Tow Truck (Butch)',
    baseBody: 'coach',
    role: 'vehicle',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0027'],
    maker: 'Learning Curve',
    itemNumber: 'LC99159',
    era: '2001–2010',
    productInfo:
      'Original Butch recovery truck with black chassis, blue bed and magnetic orange crane.',
    lengthMm: 78,
    widthMm: 33,
    heightMm: 45.1,
    bodyColor: '#ff9810',
    accentColor: '#234c67',
    roofColor: '#ff9810',
    shape: 'vehicle',
    model: towTruck,
  }),
  vehicle({
    id: 'controller_car',
    name: "Blue Vintage Sedan (Stationmaster's Car)",
    baseBody: 'coach',
    role: 'vehicle',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0042'],
    maker: 'Learning Curve',
    itemNumber: 'LC99055',
    era: '1994–1996',
    productInfo:
      'Sir Topham Hatt’s Car. The collection has the yellow road-wheel version with silver headlights.',
    lengthMm: 60,
    widthMm: 33,
    heightMm: 39.5,
    bodyColor: '#ffb900',
    accentColor: '#c4c9cd',
    roofColor: '#ffb900',
    shape: 'vehicle',
    model: sedan,
  }),
  vehicle({
    id: 'elizabeth',
    name: 'Red Vintage Steam Lorry (Elizabeth)',
    baseBody: 'coach',
    role: 'vehicle',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0083'],
    maker: 'Learning Curve',
    itemNumber: 'LC99182',
    era: '2003–2005, Europe through 2006 and in 2009',
    productInfo:
      'Elizabeth vintage Sentinel lorry with orange tipping bed and black stakes. Early production possible, date unconfirmed.',
    lengthMm: 78,
    widthMm: 33,
    heightMm: 40.5,
    bodyColor: '#922e24',
    accentColor: '#e96919',
    roofColor: '#922e24',
    shape: 'vehicle',
    model: lorry,
  }),
  vehicle({
    id: 'scoop_digger',
    name: 'Yellow Backhoe Loader (Scoop)',
    baseBody: 'coach',
    role: 'vehicle',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0053'],
    maker: 'BRIO',
    itemNumber: '32801',
    era: 'From 2001',
    productInfo:
      'Bob and Scoop, standard wooden railway version with front bucket and no rear excavator.',
    lengthMm: 78,
    widthMm: 34,
    heightMm: 44.5,
    bodyColor: '#ffbd13',
    accentColor: '#7d858e',
    roofColor: '#ffbd13',
    shape: 'vehicle',
    model: loader,
  }),
  vehicle({
    id: 'lofty_crane',
    name: 'Blue Mobile Crane (Lofty)',
    baseBody: 'coach',
    role: 'vehicle',
    ownedQuantity: 1,
    sourceItemIds: ['TWR-0054'],
    maker: 'BRIO',
    itemNumber: '32803',
    era: 'From 2001',
    productInfo:
      'Lofty and Wendy, standard wooden railway version with a suspended lifting weight.',
    lengthMm: 78,
    widthMm: 33,
    heightMm: 48,
    bodyColor: '#2679bc',
    accentColor: '#26282b',
    roofColor: '#2679bc',
    shape: 'vehicle',
    model: crane,
  }),
];
