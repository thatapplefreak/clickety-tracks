// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import type { ObjectModel } from '../layout/objects';
import {
  ball,
  bar,
  block,
  board,
  dowel,
  flat,
  place,
  spot,
  turned,
  type Part,
} from './model';
import { PAINT } from './paint';
import { boardLines, bricks, gableRoof, paneWindow, rect, rubble, vine } from './parts';

/**
 * Toy buildings and signs shaped after real wooden-railway accessories. They carry no
 * lettering, logos, or faces. Track runs along X through those that stand over it.
 */

const QUARTER = Math.PI / 2;
const EIGHTH = Math.PI / 4;
/** Painted details lie this far above the wood. */
const PAINT_LIFT_MM = 0.25;

/** The same painted wall on both X sides of a building. */
function onBothSides(x: number, z: number, wall: () => Part[]): Part[] {
  return [-1, 1].flatMap((side) =>
    place(wall(), { ry: side * QUARTER, x: side * (x + PAINT_LIFT_MM), z }),
  );
}

/** Square tower that gets narrower or wider, with the same paint on its four walls. */
function taperedTower(
  size: { foot: number; top: number; height: number; y: number; color: number },
  wall: (slant: number) => Part[],
): Part[] {
  const { foot, top, height, y, color } = size;
  const lean = Math.atan2((foot - top) / 2, height);
  const slant = height / Math.cos(lean);
  const corner = Math.SQRT1_2;
  const parts = [
    turned(
      [top * corner, foot * corner],
      height,
      color,
      { ry: EIGHTH, y: y + height / 2 },
      4,
    ),
  ];
  for (let side = 0; side < 4; side += 1) {
    const painted = place(wall(slant), { rx: -lean, y, z: foot / 2 + PAINT_LIFT_MM });
    parts.push(...place(painted, { ry: side * QUARTER }));
  }
  return parts;
}

/** Tank on a braced tower, with its spout folded up. */
function waterTowerParts(style: 'red' | 'yellow'): Part[] {
  const red = style === 'red';
  const roof = red ? PAINT.signRed : PAINT.yellow;
  const trim = red ? PAINT.black : PAINT.steel;
  const brace = red ? PAINT.woodDark : PAINT.silver;
  const post = red ? PAINT.cream : PAINT.wood;
  const legs = { foot: 44, top: 28, height: 40, y: 12 };
  return [
    block([72, 12, 64], PAINT.beech, { y: 6 }),
    ...taperedTower({ ...legs, color: red ? 0xd8c593 : 0x7a3b24 }, (slant) => [
      ...(red ? [] : boardLines(30, slant, PAINT.cream, 0, 7)),
      bar([-19.5, 2], [-12.4, slant - 1], 4.6, post, { z: 0.25 }),
      bar([19.5, 2], [12.4, slant - 1], 4.6, post, { z: 0.25 }),
      rect(40, 4, post, 0, 2.2, 0.25),
      rect(27, 4, post, 0, slant - 2.4, 0.25),
      bar([-17, 4], [11.5, slant - 4], 3.4, brace, { z: 0.5 }),
      bar([17, 4], [-11.5, slant - 4], 3.4, brace, { z: 0.5 }),
    ]),
    turned([24, 22], 17, roof, { y: 60 }, 28),
    turned(25.5, 4, trim, { y: 70 }, 28),
    turned(20.4, 15, 0x3f9fc6, { y: 79 }, 24),
    turned(20, 16, 0xcfe9ef, { y: 93 }, 24),
    turned([26, 27], 9, roof, { y: 104 }, 28),
    turned([8, 26], 15, roof, { y: 116 }, 28),
    // Spout: a pivot, a pipe, and a round mouth.
    block([16, 9, 9], trim, { y: 55, z: 25 }),
    turned([5.6, 6.4], 26, trim, { y: 68, z: 28, rx: 0.05 }, 14),
    turned(8.4, 15, trim, { rx: QUARTER, y: 84, z: 29 }, 18),
    turned(6, 1, PAINT.dark, { rx: QUARTER, y: 84, z: 36.4 }, 18),
  ];
}

/** White hut with two round arms, one up and one down. */
function signalHouseParts(): Part[] {
  const wall = (): Part[] => [
    ...boardLines(27, 64, PAINT.sidingLine),
    ...paneWindow(13, 15, PAINT.roofGreen, -4, 48, 0.25),
    ...vine(34, 4, 3, 0.25),
  ];
  const arm = (y: number, x: number, color: number): Part[] => [
    block([x - 14, 7, 3], color, { x: (x + 14) / 2, y, z: 6 }),
    turned(11.5, 3.4, color, { rx: QUARTER, x, y, z: 6 }, 24),
    spot(9.4, PAINT.white, { x, y, z: 7.9 }, 24),
    spot(8.4, color, { x, y, z: 8.1 }, 24),
  ];
  return [
    block([60, 12, 48], PAINT.beech, { y: 6 }),
    block([30, 66, 28], PAINT.siding, { x: -8, y: 45 }),
    ...place(wall(), { x: -8, y: 12, z: 14.25 }),
    ...place(wall(), { ry: Math.PI, x: -8, y: 12, z: -14.25 }),
    block([6, 66, 14], PAINT.beech, { x: 9, y: 45 }),
    ...arm(58, 20, PAINT.roofGreen),
    ...arm(34, 20, PAINT.signRed),
    ...place(gableRoof(38, 40, 9, PAINT.black, 77), { ry: QUARTER, x: -6 }),
  ];
}

/** Black lattice beam in the ZY plane. */
function jibParts(): Part[] {
  const parts: Part[] = [];
  const low: [number, number] = [-4, 92];
  const high: [number, number] = [56, 138];
  const bays = 6;
  for (const x of [-6, 6]) {
    const at = (share: number, over: boolean): [number, number, number] => {
      // The beam narrows toward its tip.
      const deep = over ? 17 * (1 - share) + 7 : 0;
      return [
        x,
        low[1] + (high[1] - low[1]) * share + deep * 0.8,
        low[0] + (high[0] - low[0]) * share - deep * 0.6 + 2,
      ];
    };
    parts.push(
      dowel(at(0, false), at(1, false), 1.7, PAINT.black, 6),
      dowel(at(0, true), at(1, true), 1.7, PAINT.black, 6),
      dowel(at(1, false), at(1, true), 1.7, PAINT.black, 6),
    );
    for (let bay = 0; bay < bays; bay += 1) {
      const from = bay / bays;
      const to = (bay + 1) / bays;
      parts.push(
        dowel(at(from, bay % 2 === 0), at(to, bay % 2 !== 0), 1.1, PAINT.black, 5),
      );
    }
  }
  return [...parts, dowel([-7, 140, 55], [7, 140, 55], 2.4, PAINT.black)];
}

/** Gantry over one track, with a grey winch cabin and a lattice beam. */
function craneParts(): Part[] {
  const truss = (): Part[] => {
    const parts = [rect(3.4, 78, PAINT.dark, -25, 41), rect(3.4, 78, PAINT.dark, 25, 41)];
    for (const y of [3.5, 41, 78.5]) parts.push(rect(53, 3.4, PAINT.dark, 0, y));
    for (const y of [3.5, 41]) {
      parts.push(
        bar([-25, y], [25, y + 37.5], 3, PAINT.dark, { z: 0.25 }),
        bar([25, y], [-25, y + 37.5], 3, PAINT.dark, { z: 0.25 }),
      );
    }
    return parts;
  };
  const cabin = (): Part[] => [
    rect(15, 17, PAINT.black, 0, 30),
    rect(12, 1, PAINT.silver, 0, 30, 0.25),
  ];
  return [
    block([58, 82, 10], PAINT.beech, { y: 41, z: 40 }),
    ...place(truss(), { z: 45.25 }),
    block([50, 82, 12], PAINT.beech, { y: 41, z: -40 }),
    block([44, 24, 36], PAINT.beech, { y: 72, z: -26 }),
    dowel([-10, 64, -34], [-10, 64, 36], 3.4, PAINT.beechDark),
    dowel([12, 72, -34], [12, 72, 36], 3.4, PAINT.beechDark),
    turned(6.5, 14, PAINT.white, { rx: QUARTER, x: -10, y: 64, z: 2 }, 14),
    // Crank on the near panel.
    turned([4, 9], 8, PAINT.signRed, { rx: QUARTER, x: -10, y: 56, z: 49 }, 14),
    turned([2.5, 3.5], 12, PAINT.signRed, { rx: QUARTER, x: -10, y: 56, z: 55 }, 12),
    // Cabin, with the winch wheel on its +X side.
    block([32, 48, 50], PAINT.steel, { y: 108, z: -28 }),
    block([38, 10, 56], PAINT.signRed, { y: 136, z: -28 }, 3),
    ...onBothSides(16, -12, () => place(cabin(), { y: 84 })),
    turned(15, 6, PAINT.beech, { rz: QUARTER, x: 19, y: 108, z: -36 }, 28),
    turned(2.6, 9, PAINT.beechDark, { rz: QUARTER, x: 26, y: 108, z: -45 }, 12),
    ...jibParts(),
    dowel([0, 92, 55], [0, 138, 55], 0.7, PAINT.white, 5),
    turned(7, 7, PAINT.signRed, { y: 90, z: 55 }, 18),
  ];
}

/** Tall white mill over the track, with a red hopper on its long green roof. */
function grainMillParts(): Part[] {
  const gable: [number, number][] = [
    [-22, 58],
    [-22, 100],
    [28, 54],
    [28, 42],
    [22, 58],
  ];
  const side = new THREE.Shape(gable.map(([z, y]) => new THREE.Vector2(-z, y)));
  const tower = (): Part[] => [
    ...boardLines(31, 140, PAINT.sidingLine),
    ...paneWindow(13, 20, PAINT.roofGreen, 3, 116, 0.25),
    ...paneWindow(13, 20, PAINT.roofGreen, -3, 76, 0.25),
    ...vine(46, 7, 10, 0.25),
  ];
  const slope = Math.atan2(58, 64);
  return [
    block([74, 10, 34], PAINT.beech, { y: 5, z: -41 }),
    block([74, 10, 28], PAINT.beech, { y: 5, z: 43 }),
    block([56, 140, 32], PAINT.siding, { y: 78, z: -38 }),
    ...onBothSides(28, -38, () => place(tower(), { y: 8 })),
    block([66, 8, 44], PAINT.roofGreen, { y: 151, z: -36, rx: 0.07 }),
    // Lean-to on the other side of the track.
    block([56, 40, 16], PAINT.siding, { y: 28, z: 38 }),
    ...[-25, 25].map((x) => board(side, 5, PAINT.siding, { ry: QUARTER, x }, 0.6)),
    ...place(
      [
        ...rubble({ from: [-27, 1], to: [27, 14] }, 7, 0.25),
        rect(54, 14, PAINT.stoneLine, 0, 7.5),
        ...[-14, 14].flatMap((x) => paneWindow(20, 15, PAINT.roofGreen, x, 24, 0)),
      ],
      { y: 9, z: 46.25 },
    ),
    block([64, 7, Math.hypot(58, 64)], PAINT.roofGreen, {
      rx: slope,
      y: 78,
      z: 17,
    }),
    block([22, 30, 20], 0xcfd8d6, { y: 94, z: 4 }),
    block([32, 34, 32], PAINT.signRed, { y: 124, z: 1 }, 4.5),
  ];
}

/** Log yard: a green saw trough in front, with a brick hut and a log slide behind. */
function sawmillParts(): Part[] {
  const parts: Part[] = [
    block([150, 16, 44], PAINT.beech, { y: 8, z: 32 }),
    ...place(
      [
        rect(146, 13, PAINT.stoneLine, 0, 7.5),
        ...rubble({ from: [-72, 1.5], to: [72, 14] }, 8, 0.25),
      ],
      { z: 54.25 },
    ),
    block([150, 14, 6], PAINT.roofGreen, { y: 23, z: 47 }),
    block([150, 4, 30], PAINT.roofGreen, { y: 18, z: 32 }),
    block([150, 18, 6], PAINT.beech, { y: 24, z: 14 }),
    block([6, 16, 32], PAINT.beech, { x: 72, y: 24, z: 31 }),
    block([14, 9, 8], PAINT.roofGreen, { x: 52, y: 25, z: 52 }),
    block([26, 3, 14], PAINT.silver, { x: 52, y: 27, z: 30 }, 0.6),
    turned(15, 1.6, PAINT.silver, { rx: QUARTER, x: -50, y: 28, z: 32 }, 28),
    turned(5, 2.4, PAINT.steel, { rx: QUARTER, x: -50, y: 28, z: 32 }, 16),
    // Hut.
    block([150, 8, 66], PAINT.beech, { y: 4, z: -23 }),
    block([52, 46, 46], PAINT.brickRed, { x: -42, y: 31, z: -26 }),
    ...[1, -1].flatMap((side) =>
      place(bricks(50, 44, PAINT.brickRed), {
        ry: side > 0 ? 0 : Math.PI,
        x: -42,
        y: 9,
        z: -26 + side * 23.25,
      }),
    ),
    ...place(bricks(44, 44, PAINT.brickRed), { ry: -QUARTER, x: -68.25, y: 9, z: -26 }),
    ...place(gableRoof(66, 60, 15, 0x6d747b, 53, -26), { x: -42 }),
    block([44, 14, 16], 0x5f666d, { x: -42, y: 73, z: -26 }),
    ...place(gableRoof(48, 20, 5, 0x6d747b, 80, -26), { x: -42 }),
    // Slide, with logs lying on it.
    block([64, 5, 62], PAINT.beech, { x: 32, y: 40, z: -18, rx: 0.5 }),
    ...[3, 61].map((x) => block([5, 11, 62], PAINT.beech, { x, y: 43, z: -18, rx: 0.5 })),
    block([56, 36, 12], PAINT.beech, { x: 32, y: 24, z: -44 }),
    ...[6, 58].map((x) => block([7, 74, 10], PAINT.beech, { x, y: 45, z: -46 })),
    block([50, 9, 8], PAINT.roofGreen, { x: 32, y: 62, z: -42 }),
    ...place(gableRoof(66, 32, 9, 0x6d747b, 82, -40), { x: 32 }),
    block([62, 8, 12], 0x5f666d, { x: 32, y: 96, z: -40 }),
  ];
  for (let i = 0; i < 5; i += 1) {
    const down = -24 + i * 12;
    parts.push(
      turned(5.4, 48, i % 2 === 0 ? PAINT.beech : PAINT.wood, {
        rz: QUARTER,
        x: 32,
        y: 47.5 - down * 0.52,
        z: -15 + down * 0.88,
      }),
    );
  }
  return parts;
}

/** Red barn with a yard, a loading slope, and two milk churns. */
function barnParts(): Part[] {
  const front = (): Part[] => {
    const parts = [
      rect(40, 34, PAINT.signRed, 0, 17),
      rect(34, 31, PAINT.dark, 0, 15.5, 0.25),
    ];
    for (let x = -32; x <= 32; x += 8) {
      if (Math.abs(x) < 22) parts.push(rect(0.9, 10, 0x6d1219, x, 40));
      else parts.push(rect(0.9, 46, 0x6d1219, x, 23));
    }
    for (const x of [-29, 29]) {
      parts.push(
        rect(12, 16, PAINT.white, x, 24, 0.25),
        rect(10, 14, PAINT.black, x, 24, 0.5),
        bar([x - 5, 17], [x + 5, 31], 1.6, PAINT.white, { z: 0.75 }),
        bar([x + 5, 17], [x - 5, 31], 1.6, PAINT.white, { z: 0.75 }),
      );
    }
    return parts;
  };
  const wedge = (foot: number, top: number): THREE.Shape =>
    new THREE.Shape([
      new THREE.Vector2(-46, 0),
      new THREE.Vector2(46, 0),
      new THREE.Vector2(46, top),
      new THREE.Vector2(-46, foot),
    ]);
  const churn = (x: number, z: number): Part[] => [
    turned(8, 18, PAINT.white, { x, y: 9, z }, 20),
    turned([6, 8], 4, PAINT.white, { x, y: 20, z }, 20),
    turned(7.6, 5, PAINT.white, { x, y: 24, z }, 20),
  ];
  const fence: Part[] = [];
  const rail = (from: [number, number], to: [number, number]): void => {
    for (const y of [14, 25]) {
      fence.push(dowel([from[0], y, from[1]], [to[0], y, to[1]], 1.9, 0x2e9b4f));
    }
    for (let i = 0; i <= 3; i += 1) {
      const x = from[0] + ((to[0] - from[0]) * i) / 3;
      const z = from[1] + ((to[1] - from[1]) * i) / 3;
      fence.push(dowel([x, 7, z], [x, 26, z], 1.9, 0x2e9b4f));
    }
  };
  rail([-60, 47], [10, 47]);
  rail([-60, 47], [-60, 18]);
  return [
    block([84, 9, 100], PAINT.beech, { x: -24, y: 4.5 }),
    block([78, 50, 54], PAINT.barn, { x: -24, y: 34, z: -20 }),
    ...place(front(), { x: -24, y: 9, z: 7.25 }),
    ...place(gableRoof(64, 84, 13, PAINT.black, 58), { ry: QUARTER, x: -24, z: -20 }),
    turned(11, 15, 0x1f8a3f, { x: -42, y: 77, z: -14 }, 22),
    turned(14, 10, 0x2fa04c, { x: -42, y: 88, z: -14 }, 22),
    ball(13.4, 0x2fa04c, { x: -42, y: 92, z: -14 }, 0.35),
    ...fence,
    // Slope for rolling churns down to the track.
    board(wedge(24, 46), 28, PAINT.beechDark, { ry: QUARTER, x: 33 }),
    board(wedge(36, 58), 6, PAINT.white, { ry: QUARTER, x: 51 }),
    ...churn(22, 54 - 8),
    ...churn(58, 32),
  ];
}

/** Plank shed under a green roof on posts, with yellow barrels outside. */
function barrelLoaderParts(): Part[] {
  const wall = (): Part[] => {
    const parts: Part[] = [];
    const shades = [0x8a5c38, 0x9b6a42, 0x7c5131];
    for (let i = 0; i < 16; i += 1) {
      parts.push(rect(5.2, 34, shades[i % 3]!, -44 + i * 5.87, 17));
    }
    return [
      ...parts,
      rect(13, 24, PAINT.cream, -20, 13, 0.25),
      rect(10, 21, 0x6b7f8c, -20, 12.5, 0.5),
      ...paneWindow(13, 14, PAINT.white, 32, 20, 0.25),
    ];
  };
  const barrel = (x: number, z: number): Part[] => [
    turned(8.6, 24, PAINT.yellow, { x, y: 12, z }, 20),
    ...[1.5, 8, 16, 22.5].map((y) => turned(9.4, 2, 0xdf9f1c, { x, y, z }, 20)),
  ];
  return [
    block([98, 38, 46], PAINT.beech, { y: 19, z: -18 }),
    ...place(wall(), { y: 1, z: 5.25 }),
    ...place(wall(), { ry: Math.PI, y: 1, z: -41.25 }),
    block([102, 6, 50], PAINT.beechDark, { y: 41, z: -18 }),
    block([30, 3, 30], 0x8e1f2a, { x: -32, y: 44, z: -18, rz: -0.12 }),
    block([34, 7, 7], PAINT.beechDark, { x: 6, y: 22, z: 10, rz: 0.6 }),
    ...[-36, 36].flatMap((x) =>
      [-34, -4].map((z) => dowel([x, 42, z], [x, 74, z], 4, PAINT.beechDark, 12)),
    ),
    ...gableRoof(104, 54, 15, PAINT.board, 72, -18),
    ...barrel(-38, 30),
    ...barrel(-16, 33),
    ...barrel(6, 31),
  ];
}

/** Control tower on a painted airfield, with a small biplane on an arm. */
function airfieldParts(): Part[] {
  const x = 34;
  const z = -12;
  const checks = (slant: number): Part[] => {
    const parts: Part[] = [];
    const rows = 5;
    const high = slant / rows;
    for (let row = 0; row < rows; row += 1) {
      const half = (share: number) => 25 - 8 * share;
      const low = half(row / rows);
      const top = half((row + 1) / rows);
      for (let i = 0; i < 6; i += 1) {
        if ((i + row) % 2 === 0) continue;
        const at = (edge: number, reach: number) => -reach + (edge / 6) * reach * 2;
        parts.push(
          flat(
            [
              [at(i, low), row * high],
              [at(i + 1, low), row * high],
              [at(i + 1, top), (row + 1) * high],
              [at(i, top), (row + 1) * high],
            ],
            PAINT.signRed,
          ),
        );
      }
    }
    return parts;
  };
  const windows = (slant: number): Part[] =>
    [-1.5, -0.5, 0.5, 1.5].map((i) =>
      flat(
        [
          [i * 10 - 4.2, slant * 0.42],
          [i * 10 + 4.2, slant * 0.42],
          [i * 11 + 4.6, slant * 0.88],
          [i * 11 - 4.6, slant * 0.88],
        ],
        PAINT.sky,
      ),
    );
  const ground = (): Part[] => [
    rect(44, 88, 0x3a4048, -42, 0),
    rect(38, 34, 0x555c64, 0, -24, 0.02),
    ...[-36, -18, 0, 18, 36].map((y) => rect(3, 10, PAINT.white, -42, y, 0.25)),
    ...[-12, -2, 8].map((i) =>
      bar([i - 5, -38], [i + 9, -12], 4.5, 0x8d949b, { z: 0.25 }),
    ),
    spot(15, 0xc9d96b, { x: 46, y: -32 }, 14),
    ...[0, 1, 2, 3, 4, 5].map((i) =>
      spot(
        1.7,
        i % 2 ? PAINT.white : PAINT.signRed,
        { x: 46 + Math.cos(i) * 9, y: -32 + Math.sin(i * 1.1) * 8, z: 0.25 },
        7,
      ),
    ),
  ];
  const plane: Part[] = [
    dowel([-46, 31, 12], [-46, 31, 38], 4.2, PAINT.yellow, 12),
    turned([3, 5.2], 7, PAINT.signRed, { rx: QUARTER, x: -46, y: 31, z: 40 }, 14),
    block([46, 2.6, 11], PAINT.yellow, { x: -46, y: 26, z: 30 }, 0.8),
    block([46, 2.6, 11], PAINT.yellow, { x: -46, y: 38, z: 30 }, 0.8),
    block([16, 2, 7], PAINT.yellow, { x: -46, y: 32, z: 13 }, 0.6),
    block([2, 8, 7], PAINT.signRed, { x: -46, y: 36, z: 13 }, 0.6),
    ...[-62, -30].map((at) => dowel([at, 26, 30], [at, 38, 30], 1, PAINT.signRed, 6)),
  ];
  return [
    block([134, 4, 94], 0x77b158, { y: 2 }, 1),
    ...place(ground(), { rx: -QUARTER, y: 4.25 }),
    ...place(
      [
        block([54, 4, 54], PAINT.roofGreen, { y: 6 }),
        ...taperedTower(
          { foot: 50, top: 34, height: 44, y: 8, color: PAINT.white },
          checks,
        ),
        turned(5.5, 5, PAINT.signRed, { rx: QUARTER, y: 24, z: 24 }, 16),
        turned(15, 16, PAINT.signRed, { y: 60 }, 24),
        ...taperedTower(
          { foot: 38, top: 50, height: 24, y: 67, color: PAINT.silver },
          windows,
        ),
        block([56, 5, 56], PAINT.black, { y: 93 }),
        turned([12, 15], 8, PAINT.signRed, { y: 99 }, 24),
        turned(4, 8, PAINT.signRed, { y: 106 }, 14),
        ball(7, PAINT.signRed, { y: 111 }, 0.85),
      ],
      { x, z },
    ),
    // Arm from the tower to the biplane.
    block([10, 12, 10], PAINT.signRed, { x: 18, y: 61, z: -6 }),
    dowel([16, 61, -4], [-40, 44, 24], 3.2, PAINT.sky, 10),
    turned(5, 7, PAINT.sky, { x: -44, y: 43, z: 26 }, 14),
    ...plane,
  ];
}

/** Sign cut from one board: a flared foot, a neck, and a head with `sides` sides. */
function boardSign(color: number, sides: number, turn: number): Part[] {
  const middle = 38;
  const head = 13;
  const neck = 5;
  const outline: [number, number][] = [
    [-12, 0],
    [12, 0],
    [12, 5],
    [neck + 1, 11],
    [neck, 15],
    [neck, 26],
  ];
  for (let i = 0; i <= sides; i += 1) {
    const angle = turn + (i / sides) * Math.PI * 2;
    const x = Math.cos(angle) * head;
    const y = middle + Math.sin(angle) * head;
    // Leave out the part of the head that meets the neck.
    if (y < middle && Math.abs(x) < neck + 0.5) continue;
    outline.push([x, y]);
  }
  outline.push([-neck, 26], [-neck, 15], [-neck - 1, 11], [-12, 5]);
  return [
    board(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))), 9, color),
  ];
}

/** Paint on the front and back of a sign head. */
function bothFaces(z: number, face: () => Part[]): Part[] {
  return [...place(face(), { z }), ...place(face(), { ry: Math.PI, z: -z })];
}

function stopSignParts(): Part[] {
  const turn = -QUARTER + Math.PI / 8;
  return [
    ...boardSign(PAINT.signRed, 8, turn),
    ...bothFaces(4.75, () => [
      spot(11.6, PAINT.white, { y: 38 }, 8, turn),
      spot(10.2, PAINT.signRed, { y: 38, z: 0.25 }, 8, turn),
    ]),
  ];
}

function crossingSignParts(): Part[] {
  const reach = 7.4;
  return [
    ...boardSign(PAINT.yellow, 24, -QUARTER + Math.PI / 24),
    ...bothFaces(4.75, () => [
      spot(11.8, PAINT.black, { y: 38 }, 28),
      spot(10.4, PAINT.yellow, { y: 38, z: 0.25 }, 28),
      bar([-reach, 38 - reach], [reach, 38 + reach], 2.6, PAINT.black, { z: 0.5 }),
      bar([-reach, 38 + reach], [reach, 38 - reach], 2.6, PAINT.black, { z: 0.5 }),
    ]),
  ];
}

/** Plastic sign on a white post: a yellow diamond with a picture of a traffic light. */
function lightSignParts(): Part[] {
  return [
    turned([8.6, 9.6], 6, PAINT.signRed, { y: 3 }, 24),
    turned([2, 2.8], 28, PAINT.white, { y: 19 }, 12),
    block([19, 19, 3], PAINT.yellow, { rz: EIGHTH, y: 42 }, 0.8),
    ...bothFaces(1.75, () => [
      rect(8, 17, PAINT.black, 0, 42),
      spot(2.1, PAINT.signRed, { y: 47.4, z: 0.25 }, 14),
      spot(2.1, PAINT.yellow, { y: 42, z: 0.25 }, 14),
      spot(2.1, 0x2fa04c, { y: 36.6, z: 0.25 }, 14),
    ]),
  ];
}

export const BUILDING_MODELS = {
  water_tower: () => waterTowerParts('red'),
  water_tower_yellow: () => waterTowerParts('yellow'),
  signal_house: signalHouseParts,
  crane: craneParts,
  grain_mill: grainMillParts,
  sawmill: sawmillParts,
  barn: barnParts,
  barrel_loader: barrelLoaderParts,
  airfield: airfieldParts,
  sign_stop: stopSignParts,
  sign_crossing: crossingSignParts,
  sign_light: lightSignParts,
} satisfies Partial<Record<ObjectModel, () => Part[]>>;
