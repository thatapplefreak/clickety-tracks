// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { GREY_FRONT } from '../../paint';
import { block, QUARTER, sharedShape, turned, type Part } from '../parts';
import { lotGear } from './gear';

/** Today's unbranded wooden engines: thin painted panels on chunky blocks. */

/** A thin painted panel on both sides of a body `width` across. */
function sides(
  size: [x: number, y: number],
  width: number,
  color: number,
  x: number,
  y: number,
): Part {
  return block([size[0], size[1], width + 0.6], color, { x, y }, 0.3);
}

/** A boiler band or painted ring around a boiler lying along X. */
function ring(radius: number, color: number, x: number, y: number): Part {
  return turned(radius + 0.2, 0.8, color, { rz: QUARTER, x, y }, 24);
}

/** Round front: a ring of `rim` with a plain grey disc where a face would be. */
function roundFront(radius: number, rim: number, x: number, y: number): Part[] {
  return [
    turned(radius, 1.4, rim, { rz: QUARTER, x, y }, 24),
    turned(radius * 0.62, 1.4, GREY_FRONT, { rz: QUARTER, x: x + 0.6, y }, 24),
  ];
}

/** The painted panels, rings and fronts of the unbranded engines. */
export const lotKit = { sides, ring, roundFront };

/**
 * Long-boiler steam engine on eight wheels, 102 mm: a running board with a painted
 * line, a long boiler, a round front with a grey centre, and a square cab with a roof.
 * Bands, domes and cab windows are each engine's own.
 */
export function longBoilerEngine(
  shape: { line: [height: number, y: number] },
  paint: { body: number; line: number; front: number; roof: number },
): Part[] {
  const [lineHeight, lineY] = shape.line;
  return [
    ...lotGear(102, [-33, -11, 11, 33]),
    ...sharedShape(
      `long-boiler-engine:${lineHeight}:${lineY}`,
      [paint.body, paint.line, paint.front, paint.roof],
      ([body, line, front, roof]) => [
        block([96, 6, 32], body, { y: 17 }),
        sides([96, lineHeight], 32, line, 0, lineY),
        turned(10.5, 66, body, { rz: QUARTER, x: 14, y: 30.5 }, 24),
        ...roundFront(10.6, front, 47.3, 30.5),
        block([26, 24, 32], body, { x: -36, y: 32 }),
        block([28, 3, 33], roof, { x: -36, y: 45.5 }, 1.4),
      ],
    ),
  ];
}

/**
 * Box-cab diesel on six wheels, 100 mm: one long 94 × 20 body block over a deep
 * frame, with a plain grey panel on the front. `edge` is how round the body's edges
 * are; cabs, roofs, bands and windows are each engine's own.
 */
export function boxCabDiesel(
  shape: { axle: number; edge: number; frontY: number },
  paint: { body: number },
): Part[] {
  const { axle, edge, frontY } = shape;
  return [
    ...lotGear(100, [-axle, 0, axle], { frameTop: 16 }),
    ...sharedShape(`box-cab-diesel:${edge}:${frontY}`, [paint.body], ([body]) => [
      block([94, 20, 32], body, { y: 26 }, edge),
      block([1.2, 12, 22], GREY_FRONT, { x: 47.2, y: frontY }, 0.3),
    ]),
  ];
}
