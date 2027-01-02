// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { ball, block, QUARTER, sharedShape, turned, type Part } from '../parts';
import { wagonGear } from './gear';

/**
 * Learning Curve wooden wagons: log cars, barrel cars, tankers and crate cars on the
 * black wagon gear. Each body is built once and painted per wagon.
 */

const RIVET_METAL = 0x9aa1a8;
const CRATE_MAGNET = 0x202226;
const CRATE_MAGNET_CORE = 0x121416;

/** Closed-ended eight-wheel log car with a fluted trough (Henry's Forest, Sawmill). */
export function logCar(paint: { body: number }): Part[] {
  return [
    ...wagonGear(78, [-25.5, -8.5, 8.5, 25.5], {
      chassisLength: 66,
      chassisHeight: 6.6,
      chassisWidth: 23,
      chassisY: 9.0,
      magnetY: 8.6,
    }),
    ...sharedShape('log-car', [paint.body], ([body]) => logCarBody(body)),
  ];
}

/** Open cradle car with a tall curved backstop and two ribbed barrels end to end. */
export function barrelCar(paint: { body: number; barrel: number }): Part[] {
  return [
    ...wagonGear(62, [-16, 16], {
      chassisLength: 49,
      chassisHeight: 7.4,
      chassisWidth: 22,
      chassisY: 9.0,
      magnetY: 8.8,
    }),
    ...sharedShape('barrel-car', [paint.body, paint.barrel], ([body, barrel]) =>
      barrelCarBody(body, barrel),
    ),
  ];
}

/** Cylindrical wooden tanker on a tall black base, with a dome and two fasteners. */
export function tanker(paint: { tank: number }): Part[] {
  return [
    ...wagonGear(62, [-15, 15], {
      chassisLength: 50,
      chassisHeight: 10.6,
      chassisWidth: 22.8,
      chassisY: 10.8,
      magnetY: 9.2,
    }),
    ...sharedShape('tanker', [paint.tank], ([tank]) => tankerBody(tank)),
  ];
}

/**
 * Open-slatted four-wheel cargo car with a crate and its crane magnet on top. A `trim`
 * paint adds end battens and slat bands to the crate.
 */
export function crateCar(paint: { bed: number; crate: number; trim?: number }): Part[] {
  const { trim } = paint;
  return [
    ...wagonGear(62, [-15.5, 15.5], {
      chassisLength: 49,
      chassisHeight: 9.2,
      chassisWidth: 23.6,
      chassisY: 9.8,
      magnetY: 9.0,
    }),
    ...(trim === undefined
      ? sharedShape('crate-car', [paint.bed, paint.crate], ([bed, crate]) =>
          crateCarBody(bed, crate),
        )
      : sharedShape(
          'crate-car:trimmed',
          [paint.bed, paint.crate, trim],
          ([bed, crate, t]) => crateCarBody(bed, crate, t),
        )),
  ];
}

/**
 * Closed-ended 8-wheel wooden log car with a hollowed-out rectangular trough and
 * horizontal fluted molding along both long sides (Henry's Forest & Sawmill Log Cars).
 */
function logCarBody(color: number): Part[] {
  const bodyLen = 70;
  const parts: Part[] = [
    // Solid trough base forming the recessed log bed floor at y = 17.6
    block([bodyLen, 5.4, 30.0], color, { y: 14.9 }, 0.8),
  ];

  // Closed end walls and smooth top end rims
  for (const side of [-1, 1] as const) {
    parts.push(
      block([4.8, 10.2, 30.0], color, { x: side * (bodyLen / 2 - 2.4), y: 21.8 }, 0.8),
      block([5.0, 2.2, 31.8], color, { x: side * (bodyLen / 2 - 2.5), y: 26.0 }, 0.6),
    );
  }

  // Long trough side walls, flush smooth top rim, and 4 horizontal fluted ribs per side
  for (const side of [-1, 1] as const) {
    parts.push(
      block([bodyLen, 10.2, 3.6], color, { y: 21.8, z: side * 13.2 }, 0.8),
      block([bodyLen + 0.4, 2.2, 4.4], color, { y: 26.0, z: side * 13.7 }, 0.6),
    );
    for (const ry of [14.2, 17.0, 19.8, 22.6]) {
      parts.push(
        block([bodyLen + 0.2, 1.7, 1.8], color, { y: ry, z: side * 15.0 }, 0.45),
      );
    }
  }

  return parts;
}

/** One horizontal ribbed wooden barrel along X with 4 raised hoops. */
function barrelParts(x: number, y: number, z: number, color: number): Part[] {
  const len = 21.4;
  const r = 9.0;
  const parts: Part[] = [turned(r, len, color, { rz: QUARTER, x, y, z }, 22)];
  for (const hx of [-9.9, -3.4, 3.4, 9.9]) {
    parts.push(turned(r + 0.7, 1.5, color, { rz: QUARTER, x: x + hx, y, z }, 22));
  }
  return parts;
}

/**
 * Open-ended asymmetric cradle barrel car: tall curved backstop wall on -Z, concave
 * floor with metal fastener, low retaining lip on +Z, and two ribbed barrels end-to-end.
 */
function barrelCarBody(bodyColor: number, barrelColor: number): Part[] {
  const cradleLen = 55;
  return [
    // Cradle floor deck
    block([cradleLen, 3.0, 30.0], bodyColor, { y: 13.8 }, 0.7),
    // Front low retaining lip (+Z, facing camera) with outer lower sill
    block([cradleLen, 2.2, 2.6], bodyColor, { y: 14.3, z: 14.6 }, 0.5),
    block([cradleLen, 4.0, 2.8], bodyColor, { y: 15.8, z: 13.6 }, 0.6),
    block([cradleLen, 2.4, 3.2], bodyColor, { y: 15.0, z: 11.4, rx: -0.42 }, 0.5),
    // Tall curved backstop wall (-Z)
    block([cradleLen, 4.4, 4.4], bodyColor, { y: 16.6, z: -10.5, rx: 0.45 }, 0.6),
    block([cradleLen, 7.8, 3.4], bodyColor, { y: 20.6, z: -13.1, rx: 0.16 }, 0.6),
    block([cradleLen, 3.4, 3.0], bodyColor, { y: 25.0, z: -14.1 }, 0.6),
    // Subtle silver cradle floor fastener visible in the gap between the barrels
    turned(2.2, 0.9, RIVET_METAL, { x: 0, y: 15.4, z: 1.0 }, 14),
    // Two distinct ribbed barrels resting end-to-end inside the curved cradle
    ...barrelParts(-13.4, 23.8, 0.5, barrelColor),
    ...barrelParts(13.4, 23.8, 0.5, barrelColor),
  ];
}

/**
 * Classic Learning Curve wooden cylindrical tanker: tall black wooden base block,
 * horizontal cylinder tank flush with chassis ends, central rounded dome, and two
 * silver dome-headed top fasteners.
 */
function tankerBody(tankColor: number): Part[] {
  const tankLen = 50;
  const tankRadius = 12.4;
  const tankCenterY = 25.6;
  const tankTopY = tankCenterY + tankRadius;

  return [
    // Main horizontal wooden cylinder tank
    turned(tankRadius, tankLen, tankColor, { rz: QUARTER, y: tankCenterY }, 28),
    // Central rounded top filler dome
    turned(4.4, 2.4, tankColor, { y: tankTopY + 0.6 }, 18),
    ball(4.3, tankColor, { y: tankTopY + 1.6 }, 0.45),
    // Two metal dome-headed top fasteners flanking the dome
    turned(2.4, 1.0, RIVET_METAL, { x: -14.5, y: tankTopY + 0.1 }, 14),
    ball(2.3, RIVET_METAL, { x: -14.5, y: tankTopY + 0.45 }, 0.4),
    turned(2.4, 1.0, RIVET_METAL, { x: 14.5, y: tankTopY + 0.1 }, 14),
    ball(2.3, RIVET_METAL, { x: 14.5, y: tankTopY + 0.45 }, 0.4),
  ];
}

/**
 * Open-slatted 4-wheel Learning Curve cargo car (3 side bays per side, solid low ends)
 * carrying a rectangular wooden crate with a flush circular black crane-pickup magnet.
 */
function crateCarBody(
  bedColor: number,
  crateColor: number,
  crateTrimColor?: number,
): Part[] {
  const bedLen = 53;
  const crateLen = 46.8;
  const crateW = 25.0;
  const crateH = 19.2;
  const crateCenterY = 26.6;
  const crateTopY = crateCenterY + crateH / 2;

  const parts: Part[] = [
    // Cargo car base floor overhanging chassis to 32 mm width
    block([bedLen, 3.0, 32.0], bedColor, { y: 15.6 }, 0.7),
  ];

  // Solid low front and back end walls
  for (const side of [-1, 1] as const) {
    parts.push(
      block([2.8, 9.6, 32.0], bedColor, { x: side * (bedLen / 2 - 1.4), y: 20.0 }, 0.6),
    );
  }

  // Open slatted side rails: top rail + 4 stanchion posts (3 open window bays per side)
  for (const side of [-1, 1] as const) {
    const zRail = side * 14.7;
    parts.push(block([bedLen, 2.7, 2.6], bedColor, { y: 23.4, z: zRail }, 0.5));
    for (const px of [-25.0, -8.5, 8.5, 25.0]) {
      parts.push(block([3.0, 7.6, 2.6], bedColor, { x: px, y: 19.6, z: zRail }, 0.45));
    }
  }

  // Rectangular wooden cargo crate sitting snugly inside the slatted frame
  parts.push(block([crateLen, crateH, crateW], crateColor, { y: crateCenterY }, 1.1));

  // Optional crate end battens and horizontal slat bands (no text/logos)
  if (crateTrimColor !== undefined) {
    for (const side of [-1, 1] as const) {
      parts.push(
        block(
          [3.0, crateH - 1.0, crateW + 0.5],
          crateTrimColor,
          {
            x: side * (crateLen / 2 - 2.6),
            y: crateCenterY,
          },
          0.35,
        ),
      );
    }
    for (const py of [21.6, 26.6, 31.6]) {
      parts.push(
        block([crateLen - 1.2, 0.7, crateW + 0.35], crateTrimColor, { y: py }, 0.15),
      );
    }
  }

  // Flush round black crane-pickup magnet centered on top of the crate
  parts.push(
    turned(5.0, 0.8, CRATE_MAGNET, { y: crateTopY + 0.05 }, 22),
    turned(1.4, 0.9, CRATE_MAGNET_CORE, { y: crateTopY + 0.08 }, 12),
  );

  return parts;
}
