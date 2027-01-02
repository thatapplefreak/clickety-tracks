// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { MAGNET, PAINT } from '../../paint';
import { runningGear, type GearAxle, type GearEnd, type Part } from '../parts';

/**
 * The running gear of each toy range in the catalog, as styles of the one shared
 * `runningGear`. Each range has its own frame, end pieces and wheels; the wheels are
 * always over the grooves and the magnets always reach the ends.
 */

/** A darker shade of a colour, for wheel hubs. */
export function shade(color: number, amount = 0.78): number {
  const r = Math.round(((color >> 16) & 0xff) * amount);
  const g = Math.round(((color >> 8) & 0xff) * amount);
  const b = Math.round((color & 0xff) * amount);
  return (r << 16) | (g << 8) | b;
}

/** Plain round magnet on each end, with no collar. */
function magnet(
  radius: number,
  length: number,
  inset: number,
  y: number,
  sides?: number,
) {
  return { radius, length, inset, y, color: MAGNET, sides } satisfies GearEnd;
}

// ─── Painted classics (batch 1) ─────────────────────────────────────────────────

/** Top of the black wooden base of the painted classics, where the body starts. */
export const PAINTED_DECK = 14;
const PAINTED_BLACK = PAINT.black;

/**
 * Black wooden base, thick painted wheels with a darker hub and a cap in the wheel
 * colour, and a round magnet at each end.
 */
export function paintedGear(
  length: number,
  axles: number[],
  wheel: number,
  radius = 6.5,
): Part[] {
  return runningGear(length, axles, {
    frame: [
      {
        size: [length - 6, PAINTED_DECK - 5, 22],
        color: PAINTED_BLACK,
        y: (PAINTED_DECK + 5) / 2,
      },
    ],
    ends: [magnet(4, 4, 2, 9, 14)],
    wheel: {
      radius,
      width: 4,
      z: 13.5,
      color: wheel,
      sides: 20,
      layers: [
        {
          radius: 0.62,
          scaled: true,
          width: 0.6,
          color: shade(wheel),
          out: 0.1,
          sides: 16,
        },
        { radius: 1.8, width: 1.2, color: wheel, out: 0.7, sides: 10 },
      ],
    },
  });
}

// ─── Moulded classics (batch 2) ─────────────────────────────────────────────────

export const MOULDED_BLACK = 0x19181c;

/**
 * Tall black base under a painted deck, and thick moulded wheels with a recessed
 * field and six spokes between rim and hub.
 */
export function mouldedGear(
  length: number,
  axles: number[],
  deck: number,
  wheel = MOULDED_BLACK,
): Part[] {
  const recess = wheel === MOULDED_BLACK ? 0x08090b : (wheel >>> 1) & 0x7f7f7f;
  return runningGear(length, axles, {
    frame: [
      { size: [length - 10, 13, 21], color: MOULDED_BLACK, y: 10 },
      { size: [length - 10, 4, 32], color: deck, y: 18, bevel: 0.7 },
    ],
    ends: [magnet(4.8, 5, 2.5, 9)],
    wheel: {
      radius: 8.5,
      width: 4.6,
      z: 12.8,
      color: wheel,
      sides: 24,
      layers: [
        { radius: 6.6, width: 0.4, color: recess, out: 0, sides: 24 },
        { radius: 2.8, width: 1, color: wheel, out: 0.4 },
      ],
      spokes: {
        count: 6,
        length: 1.6,
        thickness: 1.2,
        depth: 0.5,
        out: 0.3,
        color: wheel,
        bevel: 0.15,
      },
    },
  });
}

// ─── Diesels and specials (batch 3) ─────────────────────────────────────────────

export const SPECIAL_BLACK = 0x202226;
export const SPECIAL_CHARCOAL = 0x2f3236;

export interface SpecialGearOptions {
  wheelColor?: number;
  hubColor?: number;
  chassisColor?: number;
  frontMagnet?: boolean;
  rearMagnet?: boolean;
  chassisRange?: [start: number, end: number];
}

/**
 * Black, red, grey or mixed-size wheels with a small hub, a magnet in a black collar
 * at each end, or a cowcatcher at the front in place of the front magnet.
 */
export function specialGear(
  length: number,
  wheels: GearAxle[],
  options: SpecialGearOptions = {},
): Part[] {
  const [start, end] = options.chassisRange ?? [-(length / 2 - 4), length / 2 - 4];
  const endsAt = [
    ...((options.rearMagnet ?? true) ? [-1 as const] : []),
    ...((options.frontMagnet ?? true) ? [1 as const] : []),
  ];
  return runningGear(length, wheels, {
    frame: [
      {
        size: [end - start, 5.5, 21],
        color: options.chassisColor ?? SPECIAL_BLACK,
        x: (start + end) / 2,
        y: 8.2,
      },
    ],
    ends: [
      { radius: 4.2, length: 3.6, inset: 4.4, y: 9, color: SPECIAL_BLACK, sides: 14 },
      magnet(4, 3.6, 1.8, 9, 14),
    ],
    endsAt,
    wheel: {
      radius: 6.2,
      width: 4,
      z: 13,
      color: options.wheelColor ?? SPECIAL_BLACK,
      sides: 18,
      layers: [
        {
          radius: 0.44,
          scaled: true,
          width: 1.2,
          color: options.hubColor ?? SPECIAL_CHARCOAL,
          out: 0.3,
          sides: 14,
        },
      ],
    },
  });
}

// ─── Unbranded lot (batch 4) ────────────────────────────────────────────────────

export interface LotGearOptions {
  radius?: number;
  wheel?: number;
  hub?: number;
  frame?: number;
  frameTop?: number;
  frameWidth?: number;
}

/**
 * Chunky gear of today's unbranded wooden engines: a black frame, big black wheels
 * with bright hubs, and a round magnet at each end on a short stem.
 */
export function lotGear(length: number, axles: number[], options: LotGearOptions = {}) {
  const {
    radius = 8.5,
    wheel = PAINT.black,
    hub = PAINT.silver,
    frame = PAINT.black,
    frameTop = 14,
    frameWidth = 22,
  } = options;
  return runningGear(length, axles, {
    frame: [
      {
        size: [length - 10, frameTop - 3, frameWidth],
        color: frame,
        y: (frameTop + 3) / 2,
      },
    ],
    ends: [{ block: [6, 4, 6], inset: 6, y: 10, color: frame }, magnet(4, 4, 2, 10, 14)],
    wheel: {
      radius,
      width: 3.6,
      z: 14,
      color: wheel,
      sides: 20,
      layers: [
        { radius: 0.45, scaled: true, width: 1.2, color: hub, out: 0.4, sides: 14 },
      ],
    },
  });
}

// ─── Coaches and vans (batch 5) ─────────────────────────────────────────────────

export const VAN_BLACK = 0x19191e;

/**
 * Black base on two axles 16 mm in from each end, big wheels with a black or metal hub.
 */
export function vanGear(length: number, wheel: number, hub: number, hubRadius: number) {
  const axle = length / 2 - 16;
  return runningGear(length, [-axle, axle], {
    frame: [{ size: [length - 8, 7, 21], color: VAN_BLACK, y: 9 }],
    ends: [magnet(4, 4, 2, 9)],
    wheel: {
      radius: 7.5,
      width: 5,
      z: 13,
      color: wheel,
      sides: 24,
      layers: [{ radius: hubRadius, width: 1.5, color: hub, out: 0.25 }],
    },
  });
}

// ─── Learning Curve wagons (batch 6) ────────────────────────────────────────────

export const WAGON_BLACK = 0x1d1f23;

export interface WagonGearOptions {
  chassisLength?: number;
  chassisHeight?: number;
  chassisWidth?: number;
  chassisY?: number;
  wheelRadius?: number;
  magnetY?: number;
}

/**
 * Black chassis block, black wheels with a dark dish and hub, and silver magnets in
 * black collars reaching `±length / 2`.
 */
export function wagonGear(
  length: number,
  axles: readonly number[],
  options: WagonGearOptions = {},
): Part[] {
  const wheelR = options.wheelRadius ?? 6;
  const magnetY = options.magnetY ?? wheelR + 2.8;
  return runningGear(length, axles, {
    frame: [
      {
        size: [
          options.chassisLength ?? length - 12,
          options.chassisHeight ?? 6.8,
          options.chassisWidth ?? 22,
        ],
        color: WAGON_BLACK,
        y: options.chassisY ?? wheelR + 2.8,
        bevel: 0.9,
      },
    ],
    ends: [
      { radius: 4.4, length: 3.6, inset: 3.2, y: magnetY, color: WAGON_BLACK, sides: 16 },
      magnet(4.1, 2.2, 1.1, magnetY, 16),
    ],
    wheel: {
      radius: wheelR,
      width: 4,
      z: 13,
      color: 0x1b1d20,
      sides: 20,
      layers: [
        {
          radius: 0.72,
          scaled: true,
          width: 0.5,
          color: 0x131518,
          out: -0.15,
          sides: 16,
        },
        { radius: 2.2, width: 1.4, color: 0x282b30, out: 0.2, sides: 12 },
      ],
    },
  });
}

// ─── Working cars (batch 7) ─────────────────────────────────────────────────────

export const WORK_BLACK = 0x1f2023;
/** Top of the black wooden base of the working cars. */
export const WORK_BASE_TOP = 14;

/** Black base, black wheels with a dark face and hub, magnets on black collars. */
export function workGear(length: number, axles: number[], radius = 6): Part[] {
  return runningGear(length, axles, {
    frame: [
      {
        size: [length - 6, WORK_BASE_TOP - 5, 22],
        color: WORK_BLACK,
        y: (WORK_BASE_TOP + 5) / 2,
      },
    ],
    ends: [
      { radius: 4.2, length: 3, inset: 4.5, y: 9, color: WORK_BLACK, sides: 14 },
      magnet(4, 3, 1.5, 9, 14),
    ],
    wheel: {
      radius,
      width: 4,
      z: 13,
      color: WORK_BLACK,
      sides: 20,
      layers: [
        { radius: 0.8, scaled: true, width: 0.5, color: 0x2b2d31, out: 0.1, sides: 20 },
        { radius: 0.36, scaled: true, width: 1, color: 0x3a3d42, out: 0.5, sides: 12 },
      ],
    },
  });
}

// ─── Road vehicles (batch 8) ────────────────────────────────────────────────────

/** A narrow drawbar with a magnet at each end, clear of blades, buckets and skids. */
export function drawbar(length: number, color: number = PAINT.black): Part[] {
  return runningGear(length, [], {
    frame: [{ size: [length - 8, 5, 7], color, y: 8 }],
    ends: [magnet(4, 4, 2, 9)],
  });
}

/**
 * Drawbar, a wide frame between the wheels, and black road wheels with a dark dish
 * and a hub. The first axle, at the back, may have bigger wheels.
 */
export function roadGear(
  length: number,
  axles: number[],
  radius = 7,
  hub: number = PAINT.black,
  rearRadius = radius,
): Part[] {
  return runningGear(
    length,
    axles.map((x, i) =>
      i === 0 && rearRadius !== radius ? { x, radius: rearRadius } : x,
    ),
    {
      frame: [
        { size: [length - 8, 5, 7], color: PAINT.black, y: 8 },
        { size: [length - 24, 5, 22], color: PAINT.black, y: 8 },
      ],
      ends: [magnet(4, 4, 2, 9)],
      wheel: {
        radius,
        width: 5,
        z: 13,
        color: PAINT.black,
        sides: 24,
        layers: [
          { radius: 0.73, scaled: true, width: 1, color: 0x37373a, out: 0, sides: 20 },
          { radius: 0.41, scaled: true, width: 1, color: hub, out: 0.5 },
        ],
      },
    },
  );
}

// ─── Road and BRIO cars (batch 9) ───────────────────────────────────────────────

export const CAR_BLACK = 0x1e2022;
const CAR_SILVER = 0xc8ccd0;

export type CarWheel = 'brio' | 'road' | 'spoked';

/**
 * Round magnets in collars at `±length / 2`, and one of three wheels: BRIO wheels in a
 * colour with a shiny hub, black road tyres with a silver hubcap, or black spoked
 * train wheels. `chassis` is the bar under the body, when there is a plain one.
 */
export function carGear(
  length: number,
  axles: number[],
  options: {
    wheel: CarWheel;
    radius: number;
    wheelColor?: number;
    magnetY: number;
    collar: number;
    chassis?: { size: [number, number, number]; y: number; bevel: number };
  },
): Part[] {
  const { radius } = options;
  const wheels = {
    brio: {
      radius,
      width: 4.8,
      z: 13.3,
      color: options.wheelColor ?? CAR_BLACK,
      sides: 24,
      layers: [
        { radius: 0.62, scaled: true, width: 0.6, color: 0x242628, out: -0.1, sides: 20 },
        {
          radius: 0.56,
          scaled: true,
          width: 1.1,
          color: CAR_SILVER,
          out: 0.15,
          sides: 20,
        },
        { radius: 0.36, scaled: true, width: 0.7, color: 0xdde1e5, out: 0.55, sides: 16 },
      ],
    },
    road: {
      radius,
      width: 4.8,
      z: 13.2,
      color: CAR_BLACK,
      sides: 24,
      layers: [
        {
          radius: 0.65,
          scaled: true,
          width: 0.9,
          color: CAR_SILVER,
          out: -0.05,
          sides: 20,
        },
        { radius: 0.42, scaled: true, width: 1, color: 0x8f949a, out: 0.15, sides: 16 },
        {
          radius: 0.24,
          scaled: true,
          width: 1.2,
          color: CAR_SILVER,
          out: 0.35,
          sides: 12,
        },
      ],
    },
    spoked: {
      radius,
      width: 4.4,
      z: 13.4,
      color: CAR_BLACK,
      sides: 24,
      layers: [
        { radius: 0.72, scaled: true, width: 0.5, color: 0x0d0e10, out: -0.1, sides: 20 },
        { radius: 2.2, width: 1.2, color: CAR_BLACK, out: 0.3, sides: 12 },
      ],
      spokes: {
        count: 6,
        length: 1.48,
        thickness: 1,
        depth: 0.5,
        out: 0.15,
        color: CAR_BLACK,
        bevel: 0.15,
      },
    },
  };
  const chassis = options.chassis;
  return runningGear(length, axles, {
    frame: chassis ? [{ ...chassis, color: CAR_BLACK, x: 0 }] : [],
    ends: [
      {
        radius: 4.2,
        length: 2.8,
        inset: 3,
        y: options.magnetY,
        color: options.collar,
        sides: 14,
      },
      magnet(3.9, 3, 1.5, options.magnetY, 16),
    ],
    wheel: wheels[options.wheel],
  });
}
