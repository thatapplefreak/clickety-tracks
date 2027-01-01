// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import {
  BRIDGE_MEDIUM_MM,
  LIFTING_BRIDGE_HUT_MM,
  LIFTING_BRIDGE_LOWER_X_MM,
  LIFTING_BRIDGE_OPENING_MM,
  LIFTING_BRIDGE_WIDTH_MM,
  RISER_HEIGHT_MM,
  SIGN_ARM_MM,
  TRACK_HEIGHT_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import { WOOD } from './materials';
import { block, board, flat, place, spot, turned, type Part } from './model';
import { PAINT } from './paint';
import { bricks, rect } from './parts';

/**
 * The fixed body and the stop signs of the lifting bridge. `liftSpan.ts` has the parts that
 * move, and `trackMesh.ts` the grooved track of both levels. The crank is on local -Y, which
 * is +Z here.
 */

const QUARTER = Math.PI / 2;
const END_MM = BRIDGE_MEDIUM_MM / 2 - 0.3;
const HALF_MM = LIFTING_BRIDGE_WIDTH_MM / 2;
/** The brick piers are set in a little from the edge of the base. */
const PIER_HALF_MM = HALF_MM - 1.5;
const FOOT_MM = TRACK_HEIGHT_MM;
const DECK_MM = RISER_HEIGHT_MM;
/** Height of one row of bricks. */
const ROW_MM = 5.1;

/** Wood that carries on from the track, without the shade at the foot of a building. */
function trackWood(fromX: number, toX: number, foot: number, z = 0, wide?: number): Part {
  const size: [number, number, number] = [
    toX - fromX,
    TRACK_HEIGHT_MM,
    wide ?? LIFTING_BRIDGE_WIDTH_MM,
  ];
  const at = { x: (fromX + toX) / 2, y: foot + TRACK_HEIGHT_MM / 2, z };
  return { ...block(size, WOOD, at, 0.5), unshaded: true };
}

/** Solid pier from its side outline. */
function pier(side: [x: number, y: number][]): Part {
  const shape = new THREE.Shape(side.map(([x, y]) => new THREE.Vector2(x, y)));
  return board(shape, PIER_HALF_MM * 2, PAINT.beech, {}, 0);
}

/** Bricks on both long sides of a pier. */
function brickSides(fromX: number, toX: number, rows: number): Part[] {
  return [0, Math.PI].flatMap((ry) =>
    place(bricks(toX - fromX, rows * ROW_MM, PAINT.brickRed), {
      ry,
      x: (fromX + toX) / 2,
      y: FOOT_MM,
      z: (ry === 0 ? 1 : -1) * (PIER_HALF_MM + 0.2),
    }),
  );
}

/** Bricks on an end of a pier. `facing` is 1 toward +X. */
function brickEnd(x: number, facing: 1 | -1): Part[] {
  return place(bricks(PIER_HALF_MM * 2 - 2, 10 * ROW_MM, PAINT.brickRed), {
    ry: facing * QUARTER,
    x: x + facing * 0.2,
    y: FOOT_MM,
  });
}

/** Wooden hut that stands on the table, with a band of windows and a pitched roof. */
function hutParts(): Part[] {
  const { fromX, toX, fromY, toY } = LIFTING_BRIDGE_HUT_MM;
  const wide = toX - fromX;
  const deep = toY - fromY;
  const at = { x: (fromX + toX) / 2, z: -(fromY + toY) / 2 };
  const eaves = 92;
  const windows = (width: number, out: number, ry: number): Part[] =>
    place(
      [
        rect(width, 14, PAINT.white, 0, eaves - 9, out + 0.15),
        ...[-1, 0, 1].map((pane) =>
          rect(
            width / 3 - 2,
            10.5,
            PAINT.black,
            pane * (width / 3 - 0.4),
            eaves - 9,
            out + 0.4,
          ),
        ),
      ],
      { ry, ...at },
    );
  const over = 3;
  const gable = new THREE.Shape([
    new THREE.Vector2(-deep / 2 - over, 0),
    new THREE.Vector2(deep / 2 + over, 0),
    new THREE.Vector2(0, 19),
  ]);
  return [
    block([wide, eaves, deep], PAINT.beech, { ...at, y: eaves / 2 }),
    ...windows(wide - 1.5, deep / 2, 0),
    ...windows(wide - 1.5, deep / 2, Math.PI),
    ...windows(deep - 1.5, wide / 2, QUARTER),
    ...windows(deep - 1.5, wide / 2, -QUARTER),
    // Its ridge runs along the deck, so each end is a triangle.
    board(gable, wide + 4, PAINT.roofGreen, { ry: QUARTER, ...at, y: eaves }, 0.8),
    ...[22, 49].map((y) =>
      spot(4, PAINT.dark, { ry: Math.PI, x: at.x, y, z: -toY - 0.2 }),
    ),
  ];
}

/** Wooden wheel with a peg for a handle. */
function crankParts(): Part[] {
  const x = -83;
  const y = 30;
  return [
    turned(17, 8, PAINT.beechDark, { rx: QUARTER, x, y, z: PIER_HALF_MM + 4.5 }, 28),
    turned(3, 9, PAINT.beech, { rx: QUARTER, x, y: y + 10, z: PIER_HALF_MM + 12 }, 12),
  ];
}

/**
 * One base with a brick pier on each side of the opening. A bridge saved before it had a
 * lower track of its own leaves the opening free, as other track may run through it.
 */
export function liftingBridgeParts(ownLowerTrack: boolean): Part[] {
  const { fromMm, toMm } = LIFTING_BRIDGE_OPENING_MM;
  const [left, right] = ownLowerTrack
    ? [
        LIFTING_BRIDGE_LOWER_X_MM - TRACK_WIDTH_MM / 2,
        LIFTING_BRIDGE_LOWER_X_MM + TRACK_WIDTH_MM / 2,
      ]
    : [fromMm, toMm];
  const wallEnd = ownLowerTrack ? -8 : fromMm;
  const lowTop = FOOT_MM + 7 * ROW_MM;
  const fixed = fromMm - 6;
  const shoulder = (TRACK_WIDTH_MM / 2 + HALF_MM) / 2;
  const shoulderWide = HALF_MM - TRACK_WIDTH_MM / 2;
  return [
    trackWood(-END_MM, left, 0),
    trackWood(right, END_MM, 0),
    pier([
      [-END_MM + 2, FOOT_MM],
      [wallEnd, FOOT_MM],
      [wallEnd, lowTop],
      [fixed, DECK_MM],
      [-END_MM + 2, DECK_MM],
    ]),
    ...brickSides(-END_MM + 3, fixed, 10),
    ...(ownLowerTrack ? brickSides(fixed, wallEnd - 0.5, 7) : []),
    ...brickEnd(-END_MM + 2, -1),
    pier([
      [toMm, FOOT_MM],
      [END_MM - 2, FOOT_MM],
      [END_MM - 2, DECK_MM],
      [toMm + 6, DECK_MM],
      [toMm, DECK_MM - 1.5],
    ]),
    ...brickSides(toMm + 1, END_MM - 3, 10),
    ...brickEnd(toMm, -1),
    ...brickEnd(END_MM - 2, 1),
    // The fixed deck is as wide as the base, and the track is let into it.
    ...[-shoulder, shoulder].flatMap((z) => [
      trackWood(-END_MM, fixed, DECK_MM, z, shoulderWide),
      trackWood(toMm + 6, END_MM, DECK_MM, z, shoulderWide),
    ]),
    ...hutParts(),
    ...crankParts(),
  ];
}

/** Octagon that faces +Z, with a flat edge on top. */
function octagon(radius: number, color: number, z: number): Part {
  const points = Array.from({ length: 8 }, (_, i): [number, number] => {
    const angle = ((i + 0.5) * Math.PI) / 4;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
  return flat(points, color, { z });
}

/** Stop sign on a post at the origin, with its arm along +X. It has no lettering. */
export function stopSignParts(): Part[] {
  const arm = 20.5;
  const at = { x: SIGN_ARM_MM * 0.6, y: arm };
  const face = (): Part[] => [octagon(7, PAINT.signRed, 2.2)];
  return [
    turned(4.4, 1.6, PAINT.white, { y: 0.8 }, 20),
    turned(2.9, 27, PAINT.white, { y: 13.5 }, 8),
    block([SIGN_ARM_MM, 10, 2.4], PAINT.white, { x: SIGN_ARM_MM / 2, y: arm }, 0.8),
    turned(8.4, 4, PAINT.white, { rx: QUARTER, ry: 0, rz: Math.PI / 8, ...at }, 8),
    ...place(face(), at),
    ...place(face(), { ry: Math.PI, ...at }),
  ];
}
