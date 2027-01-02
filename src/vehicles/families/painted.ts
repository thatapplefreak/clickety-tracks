// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { GREY_FRONT, PAINT } from '../../paint';
import { ball, block, QUARTER, sharedShape, turned, type Part } from '../parts';
import { PAINTED_DECK as DECK, paintedGear } from './gear';

/**
 * The painted classic engines and tenders, drawn as the wooden toy is built: a black
 * base on coloured wheels, a painted footplate, boiler, cab and tanks on top, a black
 * smokebox, and a plain grey disc where the face is.
 */

/** Top of the painted footplate. */
export const PAINTED_PLATE = 17;
/** Painted body width, a little inside the wheels. */
const SIDE = 31;
/** A painted line stands this far proud of the side it is on. */
export const PAINTED_LINE_W = SIDE + 0.5;

const PLATE = PAINTED_PLATE;
const LINE_W = PAINTED_LINE_W;
const BLACK = PAINT.black;
const WINDOW = PAINT.dark;

/** Painted footplate along the top of the base, with a line along each side. */
function footplate(length: number, color: number, line: number, x = 0): Part[] {
  return [
    block([length, PLATE - DECK, SIDE], color, { x, y: (DECK + PLATE) / 2 }, 0.8),
    block([length - 2, 0.9, LINE_W], line, { x, y: DECK + 1.2 }, 0.2),
  ];
}

/** A painted panel line round a box side, on both sides of the vehicle. */
function panelLine(
  x: number,
  y: number,
  length: number,
  height: number,
  color: number,
): Part[] {
  const w = 0.9;
  return [
    block([length, w, LINE_W], color, { x, y: y + height / 2 }, 0.2),
    block([length, w, LINE_W], color, { x, y: y - height / 2 }, 0.2),
    block([w, height, LINE_W], color, { x: x + length / 2, y }, 0.2),
    block([w, height, LINE_W], color, { x: x - length / 2, y }, 0.2),
  ];
}

/** A round part lying along the vehicle, from `back` to `front`. */
function along(
  radius: number,
  back: number,
  front: number,
  y: number,
  color: number,
): Part {
  return turned(
    radius,
    front - back,
    color,
    { rz: QUARTER, x: (back + front) / 2, y },
    28,
  );
}

/** Black smokebox from `back` to `front`, with the plain grey disc where the face is. */
function smokebox(radius: number, back: number, front: number, y: number): Part[] {
  return [
    along(radius, back, front, y, BLACK),
    along(radius - 1, front - 0.4, front + 1.2, y, GREY_FRONT),
  ];
}

/** Tall funnel with a lip, as on the tank engines. */
function funnel(x: number, foot: number, height: number): Part[] {
  return [
    turned([2.7, 3.2], height, BLACK, { x, y: foot + height / 2 }),
    turned(3.5, 1.5, BLACK, { x, y: foot + height }),
  ];
}

/** Short rounded funnel, as on the tender engines. */
function shortFunnel(x: number, foot: number): Part[] {
  return [
    turned([2.8, 3.2], 5, BLACK, { x, y: foot + 2.5 }),
    ball(3, BLACK, { x, y: foot + 5 }, 0.6),
  ];
}

function dome(x: number, foot: number, color: number, radius = 3.2): Part[] {
  return [
    turned([radius, radius + 0.6], 3, color, { x, y: foot + 1.5 }),
    ball(radius, color, { x, y: foot + 3 }, 0.9),
  ];
}

/** Cab with a black roof, two front windows framed in `frame`, and a lined side. */
function cab(
  x: number,
  length: number,
  top: number,
  color: number,
  line: number,
  frame: number,
): Part[] {
  const height = top - PLATE;
  const front = x + length / 2;
  const parts: Part[] = [
    block([length, height, SIDE], color, { x, y: PLATE + height / 2 }),
    block([length + 2, 3, 32], BLACK, { x, y: top + 1.5 }),
    ...panelLine(x, PLATE + height / 2 - 1, length - 4, height - 6, line),
  ];
  for (const z of [-7, 7]) {
    parts.push(
      block([0.8, 7, 8], frame, { x: front + 0.1, y: top - 6, z }, 0.3),
      block([1, 5.4, 6.4], WINDOW, { x: front + 0.3, y: top - 6, z }, 0.3),
    );
  }
  return parts;
}

export interface PaintedPaint {
  body: number;
  wheel: number;
  line: number;
  /** Frames round the cab's front windows. */
  frame: number;
}

// ─── Tenders ────────────────────────────────────────────────────────────────────

export interface CoalTenderShape {
  length: number;
  axles: number[];
  /** Top of the tank, where the coal sits. */
  top: number;
}

/** Tender: a lined tank on the base with a heap of coal on top. */
export function coalTender(
  shape: CoalTenderShape,
  paint: Omit<PaintedPaint, 'frame'>,
): Part[] {
  const { length, top } = shape;
  return [
    ...paintedGear(length, shape.axles, paint.wheel),
    ...sharedShape(
      `coal-tender:${length}:${top}`,
      [paint.body, paint.line],
      ([color, line]) => {
        const tank = top - DECK;
        const parts: Part[] = [
          block([length - 4, tank, SIDE], color, { y: DECK + tank / 2 }),
          block([length - 3, 2, 32], color, { y: top - 0.2 }, 0.6),
          ...panelLine(0, DECK + tank / 2, length - 12, tank - 5, line),
          // Coal, heaped a little higher at the front.
          block([length - 14, 2.4, 25], BLACK, { x: 2, y: top + 0.6 }, 0.8),
          // Raised back plate behind the coal.
          block([4, 3, SIDE], color, { x: -(length / 2 - 4), y: top + 1.5 }, 0.6),
        ];
        for (const [x, z] of [
          [8, -5],
          [2, 6],
          [-6, -2],
          [12, 4],
          [-12, 7],
          [-2, -8],
        ] as const) {
          parts.push(ball(3, BLACK, { x, y: top + 2.4, z }, 0.6));
        }
        return parts;
      },
    ),
  ];
}

// ─── Tank engines ───────────────────────────────────────────────────────────────

/** Tank engine with side tanks either side of the boiler, as Thomas is built. */
export function sideTankEngine(paint: PaintedPaint): Part[] {
  return [
    ...paintedGear(70, [-18, 0, 18], paint.wheel),
    ...sharedShape(
      'side-tank-engine',
      [paint.body, paint.line, paint.frame],
      ([color, line, frame]) => [
        ...footplate(66, color, line),
        // Side tanks, with the boiler top showing between them.
        block([34, 14, SIDE], color, { x: 6, y: PLATE + 7 }),
        ...panelLine(6, PLATE + 7, 30, 10, line),
        along(8.5, -12, 24, 27, color),
        ...smokebox(9, 24, 33, 26),
        ...funnel(28.5, 34, 8),
        ...dome(12, 35, color),
        ...cab(-23, 20, 40, color, line, frame),
      ],
    ),
  ];
}

/**
 * Saddle tank engine body on four wheels, as Percy is built, front at +34. The base
 * is left to the caller, who may set the body further back on a longer one.
 */
export function saddleTankBody(paint: Omit<PaintedPaint, 'wheel' | 'frame'>): Part[] {
  return sharedShape('saddle-tank-engine', [paint.body, paint.line], ([color, line]) => {
    const parts: Part[] = [
      ...footplate(64, color, line),
      // Square lower sides under the round saddle tank.
      block([30, 9, 29], color, { x: 1, y: PLATE + 4.5 }),
      along(10.5, -14, 16, 27, color),
      ...smokebox(9, 16, 30, 26),
      ...funnel(25, 34, 8),
      ball(2.6, color, { x: 8, y: 37.5 }, 0.9),
      ...cab(-23, 18, 39, color, line, BLACK),
      // Cab side windows.
      block([7, 5.5, LINE_W], WINDOW, { x: -21, y: 33 }, 0.3),
    ];
    for (const x of [-7, 2, 11]) {
      parts.push(turned(10.8, 1, line, { rz: QUARTER, x, y: 27 }, 28));
    }
    return parts;
  });
}

/** The saddle tank engine's base: black, on four wheels of the toy's colour. */
export function saddleTankBase(length: number, axles: number[], wheel: number): Part[] {
  return paintedGear(length, axles, wheel, 7);
}

// ─── Tender engines ─────────────────────────────────────────────────────────────

export interface ClassicTenderEngineShape {
  length: number;
  axles: number[];
  wheelRadius: number;
  /** Boiler radius, back end, smokebox back and front. */
  boiler: [radius: number, back: number, smokebox: number, front: number];
  /** Where the funnel and dome stand along the boiler. */
  funnelX: number;
  domeX: number;
  shortFunnel: boolean;
  /** Cab middle and length. */
  cab: [x: number, length: number];
}

/** Tender engine: a long boiler, a cab at the back and a long footplate. */
export function classicTenderEngine(
  shape: ClassicTenderEngineShape,
  paint: PaintedPaint,
): Part[] {
  return [
    ...paintedGear(shape.length, shape.axles, paint.wheel, shape.wheelRadius),
    ...sharedShape(
      `classic-tender-engine:${JSON.stringify(shape)}`,
      [paint.body, paint.line, paint.frame],
      ([color, line, frame]) => {
        const [radius, back, box, front] = shape.boiler;
        const y = PLATE + radius;
        const top = y + radius;
        return [
          ...footplate(shape.length - 4, color, line),
          along(radius, back, box, y, color),
          ...smokebox(radius + 0.4, box, front, y),
          // Lined running board valance below the boiler.
          block([box - back, 3, SIDE - 4], color, {
            x: (back + box) / 2,
            y: PLATE + 1.5,
          }),
          ...(shape.shortFunnel
            ? shortFunnel(shape.funnelX, top - 0.5)
            : funnel(shape.funnelX, top - 0.5, 7)),
          ...dome(shape.domeX, top - 0.8, color),
          ...cab(shape.cab[0], shape.cab[1], 41, color, line, frame),
        ];
      },
    ),
  ];
}
