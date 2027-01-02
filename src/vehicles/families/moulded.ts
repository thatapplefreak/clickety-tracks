// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { GREY_FRONT } from '../../paint';
import { ball, block, QUARTER, sharedShape, turned, type Part } from '../parts';
import { MOULDED_BLACK as black, mouldedGear } from './gear';

/**
 * The moulded classic tank engines: a tall black base under a painted deck, a boiler
 * of round barrels, a black smokebox with a grey disc where the face is, and a cab with
 * a black window band.
 */

const red = 0xd22e32;
const gold = 0xc99a50;
const sides = [-1, 1];

/** A barrel lying along the engine from `from` to `to`. */
function barrel(from: number, to: number, r: number, color: number, y = 30) {
  return turned(r, to - from, color, { x: (from + to) / 2, y, rz: QUARTER }, 24);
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

/** A thin painted border on both sides of a solid tank. */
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

/** The parts the moulded classics are made of, for the engines of their own shape. */
export const mouldedKit = { barrel, dome, cab, linedTank };

/**
 * Domed tank engine on six wheels: a short boiler with two domes. `ochre` is the
 * lined square-tank version (Stepney); otherwise rounded tanks and a bunker (Oliver).
 */
export function domedTankEngine(
  shape: { ochre: boolean },
  paint: { body: number },
): Part[] {
  const { ochre } = shape;
  const c = paint.body;
  return [
    ...mouldedGear(78, [-23, 0, 23], c, ochre ? c : black),
    ...sharedShape(`domed-tank-engine:${ochre}`, [c], ([c]) => [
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
    ]),
  ];
}

/**
 * Lady's shape: plum cab and deck, a gold-lined tank, a gold-banded smokebox and a
 * tapered funnel. The battery engine is longer, with a second tank behind the cab.
 */
export function ladyTankEngine(
  shape: { battery: boolean },
  paint: { body: number },
): Part[] {
  const plum = 0x531735;
  const { battery } = shape;
  const c = paint.body;
  return [
    ...mouldedGear(battery ? 80 : 70, battery ? [-22, 22] : [-17, 17], plum, c),
    ...sharedShape(`lady-tank-engine:${battery}`, [c], ([c]) => {
      const front = battery ? 31 : 26;
      const stack = battery ? 23 : 20;
      return [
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
          ? [
              block([11, 2, 13], black, { x: -25, y: 46 }),
              ...linedTank(-25, 19, 15, c, gold),
            ]
          : []),
      ];
    }),
  ];
}

/**
 * Narrow-gauge tank engine on six wheels with a red deck line. `freddie` has the black
 * cab, copper dome and gold bands; otherwise a side-lined bunker and an angular funnel.
 */
export function narrowGaugeTankEngine(
  shape: { freddie: boolean },
  paint: { body: number },
): Part[] {
  const copper = 0xa75c39;
  const { freddie } = shape;
  const c = paint.body;
  return [
    ...mouldedGear(76, [-22, 0, 22], c),
    ...sharedShape(`narrow-gauge-tank-engine:${freddie}`, [c], ([c]) => [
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
    ]),
  ];
}
