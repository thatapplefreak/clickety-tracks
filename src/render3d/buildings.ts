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

/** Parts made larger about the top of a 12 mm base they stand on. */
function enlarged(parts: Part[], scale: number): Part[] {
  for (const { geometry } of parts) {
    geometry.translate(0, -12, 0).scale(scale, scale, scale).translate(0, 12, 0);
  }
  return parts;
}

/**
 * Water tower on a base of its own. The yellow one is taller, and has two magnets in the
 * front edge of its base that hold it to the side of a track.
 */
function waterTowerParts(style: 'red' | 'yellow'): Part[] {
  const tower = waterTankParts(style);
  if (style === 'red') return [block([72, 12, 64], PAINT.beech, { y: 6 }), ...tower];
  const magnets = [-20, 20].flatMap((x) => [
    turned(3.9, 0.4, PAINT.steel, { rx: QUARTER, x, y: 6, z: 34 }, 20),
    turned(3.2, 0.8, PAINT.silver, { rx: QUARTER, x, y: 6, z: 34 }, 20),
  ]);
  return [
    block([80, 12, 68], PAINT.beech, { y: 6 }),
    ...magnets,
    // Set back, so the spout stays clear of trains on the track in front.
    ...place(tower, { z: -4 }),
  ];
}

/** Tank on a braced tower, with its spout folded up. Stands on a 12 mm base. */
function waterTankParts(style: 'red' | 'yellow'): Part[] {
  const red = style === 'red';
  const roof = red ? PAINT.signRed : PAINT.yellow;
  const trim = red ? PAINT.black : PAINT.steel;
  const brace = red ? PAINT.woodDark : PAINT.silver;
  const post = red ? PAINT.cream : PAINT.wood;
  const legs = { foot: 44, top: 28, height: red ? 40 : 42, y: 12 };
  const stretch = red ? 1 : 1.175;
  /** Height above the table of a point this far above the legs. */
  const up = (mm: number): number => legs.y + legs.height + mm * stretch;
  return [
    ...taperedTower({ ...legs, color: red ? 0xd8c593 : 0x7a3b24 }, (slant) => [
      ...(red ? [] : boardLines(30, slant, PAINT.cream, 0, 7)),
      bar([-19.5, 2], [-12.4, slant - 1], 4.6, post, { z: 0.25 }),
      bar([19.5, 2], [12.4, slant - 1], 4.6, post, { z: 0.25 }),
      rect(40, 4, post, 0, 2.2, 0.25),
      rect(27, 4, post, 0, slant - 2.4, 0.25),
      bar([-17, 4], [11.5, slant - 4], 3.4, brace, { z: 0.5 }),
      bar([17, 4], [-11.5, slant - 4], 3.4, brace, { z: 0.5 }),
    ]),
    turned([24, 22], 17 * stretch, roof, { y: up(8) }, 28),
    turned(25.5, 4 * stretch, trim, { y: up(18) }, 28),
    turned(20.4, 15 * stretch, 0x3f9fc6, { y: up(27) }, 24),
    turned(20, 16 * stretch, 0xcfe9ef, { y: up(41) }, 24),
    turned([26, 27], 9 * stretch, roof, { y: up(52) }, 28),
    turned([8, 26], 15 * stretch, roof, { y: up(64) }, 28),
    // Spout: a pivot, a pipe, and a round mouth.
    block([16, 9, 9], trim, { y: up(3), z: 25 }),
    turned([5.6, 6.4], 26 * stretch, trim, { y: up(16), z: 28, rx: 0.05 }, 14),
    turned(8.4, 15, trim, { rx: QUARTER, y: up(32), z: 29 }, 18),
    turned(6, 1, PAINT.dark, { rx: QUARTER, y: up(32), z: 36.4 }, 18),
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

/**
 * Buildings of the track pieces in `catalog/destinations.ts`, without the wood they stand
 * on. The track runs along X at z 0 and the building is on its -Z side.
 */
function trackWaterTowerParts(): Part[] {
  // The folded spout faces the track and ends at its edge.
  return place(enlarged(waterTankParts('red'), 1.13), { z: -62 });
}

/** White hut whose two round arms are folded back along the track, clear of trains. */
function trackSignalHouseParts(): Part[] {
  const wall = (): Part[] =>
    place(
      [
        ...boardLines(28, 76, PAINT.sidingLine),
        ...paneWindow(13, 16, PAINT.roofGreen, -3, 56, 0.25),
        ...vine(38, 4, 3, 0.25),
      ],
      { y: 12 },
    );
  const arm = (side: number, y: number, color: number): Part[] => [
    turned(2.8, 36, color, { y, z: -27 }, 12),
    block([16, 15, 3], color, { x: side * 9, y, z: -24.5 }),
    turned(12, 3.4, color, { rx: QUARTER, x: side * 21, y, z: -24.5 }, 24),
    spot(9.8, PAINT.white, { x: side * 21, y, z: -22.6 }, 24),
    spot(8.8, color, { x: side * 21, y, z: -22.4 }, 24),
  ];
  return [
    block([36, 75, 28], PAINT.siding, { y: 49.5, z: -46 }),
    ...onBothSides(18, -46, wall),
    // Two posts with the hinge of the arms between them.
    ...[-11, 11].map((x) => block([14, 75, 7], PAINT.beech, { x, y: 49.5, z: -29.5 })),
    ...arm(-1, 68, PAINT.roofGreen),
    ...arm(1, 32, PAINT.signRed),
    // The gable faces the track.
    ...place(gableRoof(40, 46, 14, PAINT.black, 86), { ry: QUARTER, z: -45 }),
  ];
}

/** Opening through the grain mill. An engine is 32 by 38 mm, on track 12 mm high. */
const MILL_HALF_MM = 22.5;
const MILL_OPEN_MM = 70;

/** Mill that stands over its track, with its tower on the -Z side. */
function trackGrainMillParts(): Part[] {
  const length = 118;
  const end = length / 2 - 3;
  const outer = 46;
  const steep = 0.84;
  const slope = Math.atan(steep);
  /** Underside of the long roof. */
  const roofAt = (z: number) => MILL_OPEN_MM + 4 + (MILL_HALF_MM - z) * steep;
  // Outlines are in the ZY plane. A quarter turn about Y puts -Z along the shape's X.
  const outline = (points: [z: number, y: number][], deep: number, x: number): Part =>
    board(
      new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(-z, y))),
      deep,
      PAINT.siding,
      { ry: QUARTER, x },
      0.6,
    );
  const gable: [number, number][] = [
    [-MILL_HALF_MM, MILL_OPEN_MM],
    [MILL_HALF_MM, MILL_OPEN_MM],
    [MILL_HALF_MM, roofAt(MILL_HALF_MM)],
    [-MILL_HALF_MM, roofAt(-MILL_HALF_MM)],
  ];
  const towerWall = (): Part[] =>
    place(
      [
        ...boardLines(22, 148, PAINT.sidingLine),
        ...paneWindow(13, 20, PAINT.roofGreen, 2, 122, 0.25),
        ...paneWindow(13, 20, PAINT.roofGreen, -2, 80, 0.25),
        ...vine(48, 4, 6, 0.25),
      ],
      { y: 12 },
    );
  const gableLines = (side: number): Part[] => {
    const lines: Part[] = [];
    for (let y = MILL_OPEN_MM + 8; y < roofAt(-MILL_HALF_MM) - 2; y += 6) {
      const low = MILL_HALF_MM - Math.max(0, (y - roofAt(MILL_HALF_MM)) / steep);
      const wide = low + MILL_HALF_MM;
      // Local X of a wall on the +X side points to -Z.
      lines.push(rect(wide, 0.9, PAINT.sidingLine, side * (MILL_HALF_MM - wide / 2), y));
    }
    return place(lines, {
      ry: side * QUARTER,
      x: side * (length / 2 + PAINT_LIFT_MM),
    });
  };
  const front = (): Part[] => [
    ...boardLines(length - 2, 40, PAINT.sidingLine),
    rect(length - 2, 14, PAINT.stoneLine, 0, 7.5, 0.1),
    ...rubble({ from: [-length / 2 + 1, 1], to: [length / 2 - 1, 14] }, 7, 0.25),
    ...[-42, -14, 14, 42].flatMap((x) =>
      paneWindow(24, 18, PAINT.roofGreen, x, 25, 0.25),
    ),
  ];
  return [
    block([length, 149, outer - MILL_HALF_MM], PAINT.siding, {
      y: 86.5,
      z: -(outer + MILL_HALF_MM) / 2,
    }),
    ...onBothSides(length / 2, -(outer + MILL_HALF_MM) / 2, towerWall),
    ...place(boardLines(length - 2, 148, PAINT.sidingLine), {
      ry: Math.PI,
      y: 12,
      z: -outer - PAINT_LIFT_MM,
    }),
    block([length + 8, 8, 34], PAINT.roofGreen, { y: 164.5, z: -33, rx: 0.07 }),
    // Low wall on the other side of the track.
    outline(
      [
        [MILL_HALF_MM, 12],
        [outer, 12],
        [outer, roofAt(outer) + 1],
        [MILL_HALF_MM, roofAt(MILL_HALF_MM) + 1],
      ],
      length,
      0,
    ),
    ...place(front(), { y: 12, z: outer + PAINT_LIFT_MM }),
    ...[-end, end].map((x) => outline(gable, 6, x)),
    ...[-1, 1].flatMap(gableLines),
    // Long roof, from inside the tower to just past the low wall.
    block([length + 6, 7, 75 / Math.cos(slope)], PAINT.roofGreen, {
      rx: slope,
      y: roofAt(9.5) + 3.5 * Math.cos(slope),
      z: 9.5 + 3.5 * Math.sin(slope),
    }),
    // Hopper, clear below and red on top.
    block([38, 28, 20], 0xcfd8d6, { y: 104, z: -7 }),
    block([52, 38, 30], PAINT.signRed, { y: 134, z: -6 }, 4.5),
  ];
}

/** Black lattice beam in the ZY plane, from its foot up to its tip. */
function jibParts(low: [z: number, y: number], high: [z: number, y: number]): Part[] {
  const parts: Part[] = [];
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
  const [z, y] = [high[0] - 1, high[1] + 2];
  return [...parts, dowel([-7, y, z], [7, y, z], 2.4, PAINT.black)];
}

/** Dark braces painted on the front of a gantry, with their foot at y 0. */
function trussPaint(width: number, height: number): Part[] {
  const side = width / 2 - 4;
  const middle = height / 2;
  const parts = [-side, side].map((x) => rect(3.4, height - 4, PAINT.dark, x, middle));
  for (const y of [3.5, middle, height - 3.5]) {
    parts.push(rect(width - 5, 3.4, PAINT.dark, 0, y));
  }
  for (const y of [3.5, middle]) {
    const top = y + middle - 3.5;
    parts.push(
      bar([-side, y], [side, top], 3, PAINT.dark, { z: 0.25 }),
      bar([side, y], [-side, top], 3, PAINT.dark, { z: 0.25 }),
    );
  }
  return parts;
}

/** Gantry over one track, with a grey winch cabin and a lattice beam. */
function craneParts(): Part[] {
  const cabin = (): Part[] => [
    rect(15, 17, PAINT.black, 0, 30),
    rect(12, 1, PAINT.silver, 0, 30, 0.25),
  ];
  return [
    block([58, 82, 10], PAINT.beech, { y: 41, z: 40 }),
    ...place(trussPaint(58, 82), { z: 45.25 }),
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
    ...jibParts([-4, 92], [56, 138]),
    dowel([0, 92, 55], [0, 138, 55], 0.7, PAINT.white, 5),
    turned(7, 7, PAINT.signRed, { y: 90, z: 55 }, 18),
  ];
}

/**
 * Cargo crane over two tracks side by side. The gantry stands outside both, and nothing
 * between its sides is lower than 76 mm, which is 64 mm above the wood.
 */
export function doubleCraneParts(): Part[] {
  const roof = new THREE.Shape(
    (
      [
        [-24, 0],
        [24, 0],
        [24, 4],
        [0, 12],
        [-24, 4],
      ] as const
    ).map(([x, y]) => new THREE.Vector2(x, y)),
  );
  return [
    block([78, 88, 6], PAINT.beech, { y: 44, z: 49 }),
    ...place(trussPaint(78, 88), { z: 52.25 }),
    block([70, 88, 12], PAINT.beech, { y: 44, z: -52 }),
    block([52, 14, 46], PAINT.beech, { y: 84, z: -24 }),
    dowel([-16, 83, -48], [-16, 83, 48], 3.4, PAINT.beechDark),
    dowel([16, 82, -48], [16, 82, 48], 3.4, PAINT.beechDark),
    turned(6, 16, PAINT.white, { rx: QUARTER, x: -16, y: 83, z: 12 }, 14),
    // Crank on the near panel.
    turned(8, 3, PAINT.signRed, { rx: QUARTER, x: -16, y: 62, z: 53.5 }, 16),
    block([6, 18, 2.4], PAINT.signRed, { x: -16, y: 54, z: 54 }, 0.6),
    turned(2.8, 5, PAINT.signRed, { rx: QUARTER, x: -16, y: 48, z: 55.5 }, 12),
    // Cabin, with the wooden winch wheel and its knob on the +X side.
    block([40, 44, 50], PAINT.steel, { y: 113, z: -27 }),
    board(roof, 56, PAINT.signRed, { y: 135, z: -27 }),
    ...onBothSides(20, -11, () => [rect(12, 17, PAINT.black, 0, 120)]),
    turned(16, 7, PAINT.beech, { rz: QUARTER, x: 23.5, y: 111, z: -35 }, 28),
    turned(2.8, 9, PAINT.beechDark, { rz: QUARTER, x: 30.5, y: 103, z: -43 }, 12),
    // Beam, with the magnet on its cable.
    ...jibParts([-3, 100], [48, 168]),
    dowel([0, 146, -8], [0, 172, 46], 0.7, PAINT.white, 5),
    dowel([0, 104, 47], [0, 168, 47], 0.7, PAINT.white, 5),
    turned(4, 5, PAINT.signRed, { y: 104, z: 47 }, 14),
    turned(7, 7, PAINT.signRed, { y: 98, z: 47 }, 18),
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

const MILL_ROOF = 0x6d747b;
const MILL_RIDGE = 0x5f666d;

/** Saw blade in the XY plane. */
function sawBlade(radius: number): THREE.Shape {
  const teeth = 18;
  return new THREE.Shape(
    Array.from({ length: teeth * 2 }, (_, i) => {
      const turn = (i / (teeth * 2)) * Math.PI * 2;
      const out = i % 2 === 0 ? radius : radius * 0.86;
      return new THREE.Vector2(Math.cos(turn) * out, Math.sin(turn) * out);
    }),
  );
}

/**
 * Sawmill between two tracks: one on the table in front, and one behind it that is
 * `deck` high. Logs tipped off the high track roll down a chute to the saw. Everything
 * keeps clear of both tracks, and of the ramps that lead up to the high one.
 */
export function twoLevelSawmillParts(
  deck: number,
  frontZ: number,
  backZ: number,
): Part[] {
  const wood = PAINT.beech;
  const green = PAINT.roofGreen;
  // Stone wall and saw trough, just behind the front track.
  const wall = frontZ - 22;
  const parts: Part[] = [
    block([286, 26, 50], wood, { y: 13, z: wall - 25 }),
    ...place(
      [
        rect(280, 22, PAINT.stoneLine, 0, 12.5),
        ...rubble({ from: [-139, 2], to: [139, 23] }, 9, 0.25),
      ],
      { z: wall + 0.25 },
    ),
    block([256, 20, 5], green, { y: 36, z: wall - 11 }),
    block([256, 4, 36], green, { y: 28, z: wall - 28 }),
    block([256, 20, 4], green, { y: 36, z: wall - 43 }),
    block([5, 24, 36], green, { x: -126, y: 38, z: wall - 28 }),
    block([272, 22, 5], wood, { y: 37, z: wall - 47.5 }),
    block([10, 22, 43], wood, { x: 133, y: 37, z: wall - 30 }),
    rect(190, 2, PAINT.dark, 20, 31, wall - 8.25),
    block([24, 11, 9], green, { x: 96, y: 32, z: wall - 4.5 }),
    block([46, 4, 20], PAINT.silver, { x: 98, y: 33, z: wall - 28 }, 0.6),
    board(sawBlade(17), 1.8, PAINT.silver, { x: -94, y: 47, z: wall - 28 }, 0),
    turned(5, 3.4, PAINT.steel, { rx: QUARTER, x: -94, y: 47, z: wall - 28 }, 16),
    turned(6, 66, wood, { rz: QUARTER, x: 36, y: 36, z: wall - 28 }),
  ];
  // Brick hut, in front of the ramp up to the high track.
  const hut = { x: -92, z: backZ + 47 };
  parts.push(
    block([70, 60, 38], PAINT.brickRed, { ...hut, y: 30 }),
    ...[0, Math.PI].flatMap((ry) =>
      place(bricks(68, 57, PAINT.brickRed), {
        ry,
        x: hut.x,
        y: 1,
        z: hut.z + (ry === 0 ? 1 : -1) * 19.25,
      }),
    ),
    ...[-1, 1].flatMap((side) =>
      place(bricks(36, 57, PAINT.brickRed), {
        ry: side * QUARTER,
        x: hut.x + side * 35.25,
        y: 1,
        z: hut.z,
      }),
    ),
    block([66, 14, 20], MILL_RIDGE, { ...hut, y: 66 }),
    ...place(gableRoof(84, 44, 22, MILL_ROOF, 58), hut),
    block([56, 14, 15], MILL_RIDGE, { ...hut, y: 86 }),
    ...place(gableRoof(60, 20, 5, MILL_ROOF, 92), hut),
  );
  // Posts under the high track, and the roof over it where cars are tipped.
  const depot = 44;
  parts.push(
    block([184, 6, 64], wood, { y: 3, z: backZ - 18 }),
    ...[-82, -20, 82].map((x) =>
      block([11, deck, 38], wood, { x, y: deck / 2, z: backZ }),
    ),
  );
  const top = deck + 72;
  for (const z of [backZ - 28, backZ + 27]) {
    parts.push(
      ...[-42, 42].map((x) => block([9, top, 8], wood, { x: depot + x, y: top / 2, z })),
      block([93, 6, 6], wood, { x: depot, y: top - 2, z }),
    );
  }
  parts.push(
    ...place(gableRoof(104, 70, 8, MILL_ROOF, top - 2), { x: depot, z: backZ }),
    block([92, 8, 15], MILL_RIDGE, { x: depot, y: top + 12, z: backZ }),
    block([96, 3, 19], MILL_ROOF, { x: depot, y: top + 17, z: backZ }),
    block([73, 14, 3], green, { x: depot, y: deck + 6, z: backZ + 25 }),
  );
  // Chute down to the trough, with logs lying on it.
  const slope = 0.52;
  const chute = { z: backZ + 46, y: deck - 7 };
  parts.push(
    block([78, 5, 50], wood, { ...chute, x: depot, rx: slope }),
    ...[-37, 37].flatMap((x) => [
      block([5, 11, 50], PAINT.beechDark, {
        x: depot + x,
        y: chute.y + 4,
        z: chute.z,
        rx: slope,
      }),
      block([7, chute.y - 3, 8], wood, {
        x: depot + x,
        y: (chute.y - 3) / 2,
        z: chute.z,
      }),
    ]),
  );
  [-15, -4, 7, 18].forEach((along, i) => {
    parts.push(
      turned(5, 62, i % 2 === 0 ? PAINT.wood : wood, {
        rz: QUARTER,
        x: depot + (i % 2) * 2 - 1,
        y: chute.y + 7.5 / Math.cos(slope) - along * Math.tan(slope),
        z: chute.z + along,
      }),
    );
  });
  return parts;
}

/** Red barn with a yard, a loading slope, and two milk churns. */
function barnParts(): Part[] {
  const front = (): Part[] => {
    const parts = [
      rect(54, 46, PAINT.signRed, 0, 23),
      rect(46, 42, PAINT.dark, 0, 21, 0.25),
    ];
    for (let x = -44; x <= 44; x += 11) {
      if (Math.abs(x) < 28) parts.push(rect(1.2, 15, 0x6d1219, x, 54));
      else parts.push(rect(1.2, 62, 0x6d1219, x, 31));
    }
    for (const x of [-39, 39]) {
      parts.push(
        rect(16, 21, PAINT.white, x, 32, 0.25),
        rect(13.4, 18.4, PAINT.black, x, 32, 0.5),
        bar([x - 6.7, 22.8], [x + 6.7, 41.2], 2.1, PAINT.white, { z: 0.75 }),
        bar([x + 6.7, 22.8], [x - 6.7, 41.2], 2.1, PAINT.white, { z: 0.75 }),
      );
    }
    return parts;
  };
  const wedge = (foot: number, top: number): THREE.Shape =>
    new THREE.Shape([
      new THREE.Vector2(-50, 0),
      new THREE.Vector2(50, 0),
      new THREE.Vector2(50, top),
      new THREE.Vector2(-50, foot),
    ]);
  const churn = (x: number, z: number): Part[] => [
    turned(10.6, 24, PAINT.white, { x, y: 12, z }, 20),
    turned([8, 10.6], 5.4, PAINT.white, { x, y: 26.6, z }, 20),
    turned(10.1, 6.6, PAINT.white, { x, y: 32, z }, 20),
  ];
  const fence: Part[] = [];
  const rail = (from: [number, number], to: [number, number]): void => {
    for (const y of [19, 33]) {
      fence.push(dowel([from[0], y, from[1]], [to[0], y, to[1]], 2.5, 0x2e9b4f));
    }
    for (let i = 0; i <= 3; i += 1) {
      const x = from[0] + ((to[0] - from[0]) * i) / 3;
      const z = from[1] + ((to[1] - from[1]) * i) / 3;
      fence.push(dowel([x, 10, z], [x, 35, z], 2.5, 0x2e9b4f));
    }
  };
  rail([-83, 59], [16, 59]);
  rail([-83, 59], [-83, 18]);
  return [
    block([112, 12, 128], PAINT.beech, { x: -33, y: 6 }),
    block([102, 68, 70], PAINT.barn, { x: -33, y: 45, z: -25 }),
    ...place(front(), { x: -33, y: 12, z: 10.25 }),
    ...place(gableRoof(79, 107, 17, PAINT.black, 77), { ry: QUARTER, x: -33, z: -24.5 }),
    turned(15, 20, 0x1f8a3f, { x: -57, y: 103, z: -16 }, 22),
    turned(19, 13, 0x2fa04c, { x: -57, y: 117, z: -16 }, 22),
    ball(18, 0x2fa04c, { x: -57, y: 123, z: -16 }, 0.35),
    ...fence,
    // Slope for rolling churns down to the track.
    board(wedge(32, 61), 46, PAINT.beechDark, { ry: QUARTER, x: 46.5, z: -14 }),
    board(wedge(48, 77), 9, PAINT.white, { ry: QUARTER, x: 74, z: -14 }),
    ...churn(54, 53),
    ...churn(79, 48),
  ];
}

/** Plank shed under a green roof on posts, with yellow barrels outside. */
function barrelLoaderParts(): Part[] {
  const wall = (): Part[] => {
    const parts: Part[] = [];
    const shades = [0x8a5c38, 0x9b6a42, 0x7c5131];
    for (let i = 0; i < 24; i += 1) {
      parts.push(rect(5.2, 43, shades[i % 3]!, -67.5 + i * 5.87, 21.5));
    }
    return [
      ...parts,
      rect(17, 30, PAINT.cream, -28, 16, 0.25),
      rect(13, 26, 0x6b7f8c, -28, 15.5, 0.5),
      ...paneWindow(17, 18, PAINT.white, 50, 25, 0.25),
    ];
  };
  const barrel = (x: number, z: number): Part[] => [
    turned(10.8, 30, PAINT.yellow, { x, y: 15, z }, 20),
    ...[1.9, 10, 20, 28.1].map((y) => turned(11.8, 2.5, 0xdf9f1c, { x, y, z }, 20)),
  ];
  return [
    block([142, 46, 46], PAINT.beech, { y: 23, z: -15 }),
    ...place(wall(), { y: 1, z: 8.25 }),
    ...place(wall(), { ry: Math.PI, y: 1, z: -38.25 }),
    block([148, 7, 50], PAINT.beechDark, { y: 49, z: -15 }),
    // Chute that lets the barrels roll out over the end.
    block([42, 4, 32], 0x8e1f2a, { x: -51, y: 53.5, z: -15, rz: 0.12 }),
    block([48, 10, 8], PAINT.beechDark, { x: 8, y: 28, z: 12, rz: 0.6 }),
    ...[-46, 58].flatMap((x) =>
      [-33, 3].map((z) => dowel([x, 50, z], [x, 92, z], 5, PAINT.beechDark, 12)),
    ),
    ...gableRoof(130, 51, 20, PAINT.board, 89, -15),
    ...barrel(-54, 30),
    ...barrel(-25, 32),
    ...barrel(4, 31),
  ];
}

/** Control tower on a painted airfield, with a small biplane on an arm. */
function airfieldParts(): Part[] {
  const x = 34;
  const z = -34;
  const checks = (slant: number): Part[] => {
    const parts: Part[] = [];
    const rows = 5;
    const high = slant / rows;
    for (let row = 0; row < rows; row += 1) {
      const half = (share: number) => 35 - 11 * share;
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
          [i * 14 - 5.9, slant * 0.42],
          [i * 14 + 5.9, slant * 0.42],
          [i * 15.4 + 6.4, slant * 0.88],
          [i * 15.4 - 6.4, slant * 0.88],
        ],
        PAINT.sky,
      ),
    );
  const ground = (): Part[] => [
    // Runway along the board, with a hatched apron joined to its front end.
    rect(50, 188, 0x3a4048, -62, 4),
    rect(62, 60, 0x3a4048, -6, -60),
    ...[-76, -52, -28, -4, 20, 44, 68, 92].map((y) =>
      rect(4, 10, PAINT.white, -62, y, 0.25),
    ),
    ...[-32, -20, -8, 4].map((at) =>
      bar([at, -86], [at + 16, -34], 6, 0x8d949b, { z: 0.25 }),
    ),
    spot(29, 0xc9d96b, { x: 68, y: -58 }, 18),
    ...[0, 1, 2, 3, 4, 5].map((i) =>
      spot(
        2.6,
        i % 2 ? PAINT.white : PAINT.signRed,
        { x: 68 + Math.cos(i) * 18, y: -58 + Math.sin(i * 1.1) * 16, z: 0.25 },
        7,
      ),
    ),
  ];
  const plane: Part[] = [
    dowel([-60, 43, -6], [-60, 43, 30], 5.9, PAINT.yellow, 12),
    turned([4.2, 7.3], 10, PAINT.signRed, { rx: QUARTER, x: -60, y: 43, z: 34 }, 14),
    block([64, 3.6, 15], PAINT.yellow, { x: -60, y: 36, z: 20 }, 1),
    block([64, 3.6, 15], PAINT.yellow, { x: -60, y: 53, z: 20 }, 1),
    block([22, 2.8, 10], PAINT.yellow, { x: -60, y: 44, z: -4 }, 0.8),
    block([2.8, 11, 10], PAINT.signRed, { x: -60, y: 50, z: -4 }, 0.8),
    ...[-82, -38].map((at) => dowel([at, 36, 20], [at, 53, 20], 1.4, PAINT.signRed, 6)),
  ];
  return [
    block([200, 5, 200], 0x77b158, { y: 2.5 }, 1),
    ...place(ground(), { rx: -QUARTER, y: 5.25 }),
    ...place(
      [
        block([76, 6, 76], PAINT.roofGreen, { y: 8 }),
        ...taperedTower(
          { foot: 70, top: 48, height: 62, y: 11, color: PAINT.white },
          checks,
        ),
        turned(7.7, 7, PAINT.signRed, { rx: QUARTER, y: 34, z: 33.5 }, 16),
        turned(21, 22, PAINT.signRed, { y: 84 }, 24),
        ...taperedTower(
          { foot: 53, top: 70, height: 33, y: 94, color: PAINT.silver },
          windows,
        ),
        block([78, 7, 78], PAINT.black, { y: 130 }),
        turned([17, 21], 11, PAINT.signRed, { y: 138.5 }, 24),
        turned(5.6, 11, PAINT.signRed, { y: 149 }, 14),
        ball(10, PAINT.signRed, { y: 156 }, 0.85),
      ],
      { x, z },
    ),
    // Arm from the tower to the biplane.
    block([14, 17, 14], PAINT.signRed, { x: 13, y: 84, z: -25 }),
    dowel([11, 84, -23], [-54, 62, 12], 4.5, PAINT.sky, 10),
    turned(7, 10, PAINT.sky, { x: -60, y: 60, z: 15 }, 14),
    ...plane,
  ];
}

/** Height of the middle of a wooden sign, and the thickness of its board. */
const SIGN_MIDDLE_MM = 49;
const SIGN_THICK_MM = 13;

/** Sign cut from one board: a flared foot, a neck, and a head with `sides` sides. */
function boardSign(color: number, sides: number, turn: number, head: number): Part[] {
  const middle = SIGN_MIDDLE_MM;
  const neck = 5;
  const outline: [number, number][] = [
    [-12, 0],
    [12, 0],
    [12, 5],
    [neck + 1, 11],
    [neck, 15],
    [neck, middle - 12],
  ];
  for (let i = 0; i <= sides; i += 1) {
    const angle = turn + (i / sides) * Math.PI * 2;
    const x = Math.cos(angle) * head;
    const y = middle + Math.sin(angle) * head;
    // Leave out the part of the head that meets the neck.
    if (y < middle && Math.abs(x) < neck + 0.5) continue;
    outline.push([x, y]);
  }
  outline.push([-neck, middle - 12], [-neck, 15], [-neck - 1, 11], [-12, 5]);
  return [
    board(
      new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))),
      SIGN_THICK_MM,
      color,
    ),
  ];
}

/** Paint on the front and back of a sign head. */
function bothFaces(z: number, face: () => Part[]): Part[] {
  return [...place(face(), { z }), ...place(face(), { ry: Math.PI, z: -z })];
}

function stopSignParts(): Part[] {
  const turn = -QUARTER + Math.PI / 8;
  return [
    ...boardSign(PAINT.signRed, 8, turn, 14),
    ...bothFaces(SIGN_THICK_MM / 2 + PAINT_LIFT_MM, () => [
      spot(12.5, PAINT.white, { y: SIGN_MIDDLE_MM }, 8, turn),
      spot(11, PAINT.signRed, { y: SIGN_MIDDLE_MM, z: 0.25 }, 8, turn),
    ]),
  ];
}

function crossingSignParts(): Part[] {
  const reach = 7.4;
  const middle = SIGN_MIDDLE_MM;
  return [
    ...boardSign(PAINT.yellow, 24, -QUARTER + Math.PI / 24, 13),
    ...bothFaces(SIGN_THICK_MM / 2 + PAINT_LIFT_MM, () => [
      spot(11.8, PAINT.black, { y: middle }, 28),
      spot(10.4, PAINT.yellow, { y: middle, z: 0.25 }, 28),
      bar([-reach, middle - reach], [reach, middle + reach], 2.6, PAINT.black, {
        z: 0.5,
      }),
      bar([-reach, middle + reach], [reach, middle - reach], 2.6, PAINT.black, {
        z: 0.5,
      }),
    ]),
  ];
}

/** Plastic sign on a white post: a yellow diamond with a picture of a traffic light. */
function lightSignParts(): Part[] {
  return [
    turned([8.6, 9.6], 6, PAINT.signRed, { y: 3 }, 24),
    turned([2, 2.8], 41, PAINT.white, { y: 25.5 }, 12),
    block([19, 19, 3], PAINT.yellow, { rz: EIGHTH, y: 55 }, 0.8),
    ...bothFaces(1.75, () => [
      rect(8, 17, PAINT.black, 0, 55),
      spot(2.1, PAINT.signRed, { y: 60.4, z: 0.25 }, 14),
      spot(2.1, PAINT.yellow, { y: 55, z: 0.25 }, 14),
      spot(2.1, 0x2fa04c, { y: 49.6, z: 0.25 }, 14),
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

/** Buildings by type of the track piece they are part of. */
export const DESTINATION_MODELS: Readonly<Record<string, () => Part[]>> = {
  dest_water_tower: trackWaterTowerParts,
  dest_signal_house: trackSignalHouseParts,
  dest_grain_mill: trackGrainMillParts,
};
