// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import {
  RISER_HEIGHT_MM,
  SAWMILL_UPPER_LENGTH_MM,
  SAWMILL_UPPER_Y_MM,
  SAWMILL_WIDTH_MM,
  TRACK_HEIGHT_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import {
  BLADE,
  CHUTE,
  HOUSE,
  HUT,
  SAW_LEFT_X_MM,
  SAW_Y_MM,
  TRAY,
  TRAY_LENGTH_MM,
  TRAY_X_MM,
  TROUGH_FLOOR_MM,
} from '../layout/sawmill';
import { block, board, flat, place, turned, type Part } from './model';
import { PAINT } from './paint';
import { boardLines, bricks, paneWindow, rect, rubble, vine } from './parts';

/**
 * The sawmill as it stands: the saw on its stone foot, the hut beside it, and the house
 * at the dumper with the chute in front. `sawmillMoves.ts` has the parts that move. The
 * front of the piece is at +Z here.
 */

const QUARTER = Math.PI / 2;
const WOOD = PAINT.beech;
const GREEN = PAINT.roofGreen;
const ROOF = 0x6d747b;
const ROOF_RIDGE = 0x5f666d;
const WINDOW = 0x355f6b;
const PAINT_LIFT_MM = 0.25;

/** Paint on the stone foot stands out a little, and still has to be on its ground. */
const RIGHT_X = SAWMILL_WIDTH_MM / 2 - 0.6;
const SAW_Z = -SAW_Y_MM;
const BACK_Z = -SAWMILL_UPPER_Y_MM;
const HALF_TRACK = TRACK_WIDTH_MM / 2;

/** Foot of the saw: wood with painted stones on the front and the right end. */
const FOOT = { top: 30, front: 104.4, back: 21 } as const;
/** The green trough, whose sides slope down to a flat floor. */
const TROUGH = { right: 134, front: 97, back: -CHUTE.footY, rim: 52 } as const;
/** From here to the left the floor is flat, so that the halves can move apart. */
const APRON_X = -74;
const HOUSE_TOP = RISER_HEIGHT_MM + TRACK_HEIGHT_MM + 59;

function shape(points: [x: number, y: number][]): THREE.Shape {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
}

/** Outline in the ZY plane, given as depth and height, extruded along X. */
function across(
  points: [z: number, y: number][],
  fromX: number,
  toX: number,
  color: number,
  bevel = 0.6,
): Part {
  const side = shape(points.map(([z, y]) => [-z, y]));
  return board(side, toX - fromX, color, { ry: QUARTER, x: (fromX + toX) / 2 }, bevel);
}

function sawParts(): Part[] {
  const long = RIGHT_X - SAW_LEFT_X_MM;
  const middle = (RIGHT_X + SAW_LEFT_X_MM) / 2;
  const deep = FOOT.front - FOOT.back;
  const stones = (width: number): Part[] => [
    rect(width, FOOT.top - 4, PAINT.stoneLine, 0, FOOT.top / 2),
    ...rubble({ from: [-width / 2 + 1, 2], to: [width / 2 - 1, FOOT.top - 3] }, 9, 0.25),
  ];
  const floor = TROUGH_FLOOR_MM;
  const inner = 12;
  const parts: Part[] = [
    block([long, FOOT.top, deep], WOOD, {
      x: middle,
      y: FOOT.top / 2,
      z: (FOOT.front + FOOT.back) / 2,
    }),
    ...place(stones(long - 4), { x: middle, z: FOOT.front + PAINT_LIFT_MM }),
    ...place(stones(deep - 4), {
      ry: QUARTER,
      x: RIGHT_X + PAINT_LIFT_MM,
      z: (FOOT.front + FOOT.back) / 2,
    }),
    // Floor, with a slit for the pusher.
    block(
      [TROUGH.right - SAW_LEFT_X_MM, floor - FOOT.top, TROUGH.front - TROUGH.back],
      GREEN,
      {
        x: (TROUGH.right + SAW_LEFT_X_MM) / 2,
        y: (floor + FOOT.top) / 2,
        z: (TROUGH.front + TROUGH.back) / 2,
      },
    ),
    block(
      [TROUGH.right - APRON_X, 0.6, 2.4],
      PAINT.dark,
      {
        x: (TROUGH.right + APRON_X) / 2,
        y: floor + 0.1,
        z: SAW_Z,
      },
      0.1,
    ),
    // Sloping sides of the trough. The back one is lower, for logs to roll over.
    across(
      [
        [SAW_Z + inner, floor - 1],
        [TROUGH.front, floor - 1],
        [TROUGH.front, TROUGH.rim],
        [TROUGH.front - 5, TROUGH.rim],
      ],
      APRON_X,
      TROUGH.right,
      GREEN,
    ),
    across(
      [
        [TROUGH.back, floor - 1],
        [SAW_Z - inner, floor - 1],
        [TROUGH.back + 4, CHUTE.footUp - 1],
        [TROUGH.back, CHUTE.footUp - 1],
      ],
      APRON_X,
      TROUGH.right,
      GREEN,
    ),
    // Beside the blade only thin walls are left.
    ...[TROUGH.front - 2, TROUGH.back + 2].map((z) =>
      block([APRON_X - SAW_LEFT_X_MM + 2, 11, 4], GREEN, {
        x: (APRON_X + SAW_LEFT_X_MM) / 2 + 1,
        y: floor + 4.5,
        z,
      }),
    ),
    // Wedge behind the blade, which keeps the halves of a log apart.
    board(
      shape([
        [SAW_LEFT_X_MM + 1, -5],
        [SAW_LEFT_X_MM + 1, 5],
        [BLADE.x - 6, 1.2],
        [BLADE.x - 6, -1.2],
      ]),
      12,
      GREEN,
      { rx: -QUARTER, y: floor + 5.5, z: SAW_Z },
      0.4,
    ),
    // End of the trough, and wood around it.
    block([5, 12, TROUGH.front - TROUGH.back], GREEN, {
      x: TROUGH.right - 2.5,
      y: floor + 5,
      z: (TROUGH.front + TROUGH.back) / 2,
    }),
    block([RIGHT_X - TROUGH.right, 22, deep - 2], WOOD, {
      x: (RIGHT_X + TROUGH.right) / 2,
      y: FOOT.top + 11,
      z: (FOOT.front + FOOT.back) / 2,
    }),
    block([long - 2, CHUTE.footUp - FOOT.top - 1, 5], WOOD, {
      x: middle,
      y: (CHUTE.footUp + FOOT.top - 1) / 2,
      z: FOOT.back + 3,
    }),
    // Groove that the handle of the pusher runs in.
    rect(206, 2, PAINT.dark, 14, FOOT.top + 5, TROUGH.front + PAINT_LIFT_MM),
  ];
  return parts;
}

/** Walls of the small hut and of the house: bricks below, pale boards above. */
function paintedWall(
  width: number,
  height: number,
  brickTop: number,
  windows: number[],
): Part[] {
  const sill = brickTop + (height - brickTop) * 0.5;
  return [
    ...bricks(width, brickTop, PAINT.brickRed),
    rect(width, height - brickTop, PAINT.cream, 0, (height + brickTop) / 2),
    ...place(boardLines(width, height - brickTop, PAINT.sidingLine, 0.2, 5), {
      y: brickTop,
    }),
    ...windows.flatMap((x) =>
      paneWindow(9, Math.min(17, (height - brickTop) * 0.7), WINDOW, x, sill, 0.3),
    ),
  ];
}

function door(x: number): Part[] {
  return [
    rect(11, 21, PAINT.cream, x, 10.5, 0.5),
    rect(6.5, 7, WINDOW, x, 15, 0.7),
    rect(3, 5.5, PAINT.sidingLine, x - 2.2, 6.5, 0.7),
    rect(3, 5.5, PAINT.sidingLine, x + 2.2, 6.5, 0.7),
  ];
}

/** Hut with a roof that slopes down over the saw, and a block along its back. */
function hutParts(): Part[] {
  const { widthMm: width, depthMm: deep, x } = HUT;
  const z = -HUT.y;
  const front = z + deep / 2;
  const back = z - deep / 2;
  const [low, high] = [66, 78];
  const wall = (ry: number, at: { x: number; z: number }, paint: Part[]) =>
    place(paint, { ry, y: 0, ...at });
  return [
    across(
      [
        [back, 0],
        [front, 0],
        [front, low],
        [back, high],
      ],
      x - width / 2,
      x + width / 2,
      WOOD,
    ),
    ...wall(0, { x, z: front + PAINT_LIFT_MM }, paintedWall(width - 1, low - 1, 54, [])),
    ...wall(Math.PI, { x, z: back - PAINT_LIFT_MM }, [
      ...paintedWall(width - 1, high - 2, 40, [-15, 15]),
      ...door(-20),
      ...vine(34, 8, 2, 0.6),
    ]),
    ...[-1, 1].flatMap((side) =>
      wall(
        side * QUARTER,
        { x: x + side * (width / 2 + PAINT_LIFT_MM), z },
        paintedWall(deep - 1, low - 1, 38, [0]),
      ),
    ),
    // Roof.
    across(
      [
        [front + 9, low - 5],
        [front + 9, low - 1],
        [back - 3, high + 7],
        [back - 3, high + 1],
      ],
      x - width / 2 - 5,
      x + width / 2 + 5,
      ROOF,
      1,
    ),
    ...ridge(x, width - 12, back + 11, high - 1),
  ];
}

/** Long block on a roof, a little wider at the top. */
function ridge(x: number, width: number, z: number, y: number): Part[] {
  return [
    block([width - 3, 12, 9], ROOF_RIDGE, { x, y: y + 5, z }),
    across(
      [
        [z - 7, y + 10],
        [z + 7, y + 10],
        [z + 8, y + 14],
        [z + 4, y + 21],
        [z - 4, y + 21],
        [z - 8, y + 14],
      ],
      x - width / 2,
      x + width / 2,
      ROOF,
      0.8,
    ),
  ];
}

/**
 * The house stands behind the track, and its roof reaches out over the dumper. Two
 * wooden supports at the ends of the tray hold it.
 */
function houseParts(): Part[] {
  const front = -HOUSE.fromY;
  const back = -HOUSE.toY;
  const deep = front - back;
  const middle = (front + back) / 2;
  const top = HOUSE_TOP;
  const wide = HOUSE.wallX * 2;
  const parts: Part[] = [
    block([wide + 6, 4, FOOT.back - back - 1], WOOD, {
      x: TRAY_X_MM,
      y: 2,
      z: (FOOT.back + back - 1) / 2,
    }),
    // Back wall and ceiling.
    block([wide, top, 4], WOOD, { x: TRAY_X_MM, y: top / 2, z: back + 2 }),
    ...place(paintedWall(wide - 1, top - 2, 70, [-24, 0, 24]), {
      ry: Math.PI,
      x: TRAY_X_MM,
      z: back - PAINT_LIFT_MM,
    }),
    block([wide, 5, deep], WOOD, { x: TRAY_X_MM, y: top - 2.5, z: middle }),
  ];
  for (const side of [-1, 1]) {
    const x = TRAY_X_MM + side * HOUSE.wallX;
    parts.push(
      block([7, top, deep], WOOD, { x, y: top / 2, z: middle }),
      ...place(
        [
          ...paintedWall(deep - 1, top - 1, 70, [-6.2, 6.2]),
          ...(side > 0 ? vine(40, -6, 2, 0.6) : []),
        ],
        { ry: side * QUARTER, x: x + side * (3.5 + PAINT_LIFT_MM), z: middle },
      ),
      // Support at the end of the tray, under the fixed wood beside it.
      block([10, RISER_HEIGHT_MM - 0.3, 44], WOOD, {
        x: TRAY_X_MM + side * (TRAY_LENGTH_MM / 2 + 5.5),
        y: (RISER_HEIGHT_MM - 0.3) / 2,
        z: BACK_Z,
      }),
    );
    // Cut away below, so that the ramps have room.
    const from = side < 0 ? TRAY.fromMm - 8 : TRAY.toMm + 8;
    const end = side * (SAWMILL_UPPER_LENGTH_MM / 2 - 1);
    const deck = RISER_HEIGHT_MM - 0.3;
    const low = Math.min(40, Math.abs(end - from) + 8);
    parts.push(
      board(
        shape([
          [from, deck],
          [from, deck - low],
          [end - side * 5, deck - 10],
          [end, deck - 6],
          [end, deck],
        ]),
        HALF_TRACK * 2 - 2,
        WOOD,
        { z: BACK_Z },
        0.8,
      ),
    );
  }
  // Green handle on the outside of the right wall.
  parts.push(
    turned(3, 8, WOOD, { rz: QUARTER, x: TRAY_X_MM + HOUSE.wallX + 7, y: 58, z: middle }),
    block([4, 20, 7], GREEN, {
      rx: 0.7,
      x: TRAY_X_MM + HOUSE.wallX + 9,
      y: 52,
      z: middle + 5,
    }),
    // Roof, rounded a little over the front.
    across(
      [
        [-34, top + 2],
        [-34, top - 2],
        [-46, top],
        [back - 1, top - 1],
        [back - 1, top + 3],
        [-82, top + 11],
        [-64, top + 11],
      ],
      TRAY_X_MM - HOUSE.wallX - 9,
      TRAY_X_MM + HOUSE.wallX + 9,
      ROOF,
      1,
    ),
    ...ridge(TRAY_X_MM, wide + 6, -73, top + 3).slice(0, 2),
  );
  return parts;
}

/** Brick box with a sloping wooden top between two rails. */
function chuteParts(): Part[] {
  const { topY, topUp, footY, footUp } = CHUTE;
  const wide = TRAY_LENGTH_MM;
  const [from, to] = [TRAY_X_MM - wide / 2, TRAY_X_MM + wide / 2];
  const box: [number, number][] = [
    [-topY, 0],
    [FOOT.back, 0],
    [FOOT.back, footUpAt(FOOT.back)],
    [-topY, topUp],
  ];
  function footUpAt(z: number): number {
    return topUp + ((z + topY) / (topY - footY)) * (footUp - topUp);
  }
  const parts: Part[] = [
    across(box, from, to, PAINT.wood, 0.4),
    // It laps over the wood at the back of the trough.
    across(
      [
        [FOOT.back - 1, footUpAt(FOOT.back) - 4],
        [-footY, footUp - 3],
        [-footY, footUp],
        [FOOT.back - 1, footUpAt(FOOT.back)],
      ],
      from,
      to,
      PAINT.wood,
      0.1,
    ),
  ];
  for (const side of [-1, 1]) {
    const x = side < 0 ? from - 2 : to + 2;
    parts.push(
      across(
        [
          [-topY + 1, 0],
          [FOOT.back, 0],
          [FOOT.back, footUpAt(FOOT.back) + 5],
          [-topY + 1, topUp + 4],
        ],
        x - 2.4,
        x + 2.4,
        WOOD,
      ),
    );
    const paint = bricks(FOOT.back + topY - 4, 50, PAINT.brickRed);
    const bush = flat(
      [
        [-9, 1],
        [9, 1],
        [6, 8],
        [0, 12],
        [-7, 8],
      ],
      PAINT.grassDark,
      { z: 0.5 },
    );
    parts.push(
      ...place([...paint, bush], {
        ry: side * QUARTER,
        x: x + side * (2.4 + PAINT_LIFT_MM),
        z: (FOOT.back - topY) / 2,
      }),
    );
  }
  return parts;
}

/** Everything that stands still. */
export function sawmillBuildingParts(): Part[] {
  // Rounding must not put a foot a hair's breadth into the table.
  const parts = [...sawParts(), ...hutParts(), ...houseParts(), ...chuteParts()];
  return place(parts, { y: 0.01 });
}
