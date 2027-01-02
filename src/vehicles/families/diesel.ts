// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { GREY_FRONT } from '../../paint';
import { block, sharedShape, type Part } from '../parts';
import {
  SPECIAL_BLACK as BLACK,
  SPECIAL_CHARCOAL as CHARCOAL,
  specialGear,
} from './gear';

const SLATE_GREY = 0x404448;
const LIGHT_TRIM = 0xd6d9dc;
const WINDOW_DARK = 0x25282c;

/**
 * BR Class 08 diesel shunter on six wheels: a coloured hood collar round the grey
 * front, a grey main hood, and a cab at the back. `board` is the running board colour.
 */
export function dieselShunter(paint: { body: number; board: number }): Part[] {
  return [
    ...specialGear(78, [{ x: -19 }, { x: 0 }, { x: 19 }], {
      wheelColor: BLACK,
      hubColor: CHARCOAL,
    }),
    ...sharedShape('diesel-shunter', [paint.body, paint.board], ([body, boardColor]) =>
      shunterBody(body, boardColor),
    ),
  ];
}

function shunterBody(body: number, boardColor: number): Part[] {
  const parts: Part[] = [
    // Full-length running board.
    block([70, 3.8, 31], boardColor, { y: 13.5 }, 0.9),
    // Front coloured hood collar framing the grey front panel.
    block([9, 17, 23], body, { x: 24.5, y: 23.5 }, 1.1),
    block([2.4, 13.2, 16.4], GREY_FRONT, { x: 29.4, y: 23.2 }, 0.5),
    // Grey main hood behind the coloured collar.
    block([32, 16.8, 22.6], SLATE_GREY, { x: 4.5, y: 23.4 }, 1.0),
    // Thin coloured lower hood trim strip.
    block([32.4, 2.2, 23.1], body, { x: 4.5, y: 16.4 }, 0.4),
    // Raised top louver hatch on hood.
    block([20, 1.2, 14], CHARCOAL, { x: 5, y: 31.8 }, 0.4),
    // Rear cab in main body colour with crowned roof.
    block([21, 21.5, 27], body, { x: -21.5, y: 25.5 }, 1.2),
    block([22, 3.2, 27.6], body, { x: -21.5, y: 36.2 }, 1.1),
    block([21.4, 2.2, 21], body, { x: -21.5, y: 37.6 }, 0.9),
  ];

  for (const side of [-1, 1]) {
    // 2x2 geometric side vent louvers near the cab (no text).
    for (const vx of [-8, -3.5]) {
      for (const vy of [22.2, 26.8]) {
        parts.push(
          block([3.4, 3.6, 0.8], LIGHT_TRIM, { x: vx, y: vy, z: side * 11.4 }, 0.2),
          block([2.2, 2.4, 1.1], CHARCOAL, { x: vx, y: vy, z: side * 11.5 }, 0.2),
        );
      }
    }
    // Lower side equipment boxes along the hood.
    for (const bx of [-2, 4, 10]) {
      parts.push(
        block([4.6, 2.6, 0.8], CHARCOAL, { x: bx, y: 17.6, z: side * 11.5 }, 0.2),
      );
    }
    // Cab side windows and door panel recesses.
    parts.push(
      block([5, 6.2, 0.9], WINDOW_DARK, { x: -17.5, y: 29.8, z: side * 13.5 }, 0.2),
      block([6.4, 12.2, 0.9], WINDOW_DARK, { x: -25.2, y: 27, z: side * 13.5 }, 0.2),
    );
  }
  return parts;
}
