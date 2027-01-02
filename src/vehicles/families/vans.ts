// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { GREY_FRONT, PAINT } from '../../paint';
import { block, QUARTER, sharedShape, turned, type Part } from '../parts';
import { VAN_BLACK as black } from './gear';

/**
 * Coaches and vans of the Sodor and Sesame Street ranges: a deck, a body of painted
 * panels, and a roof carved from a flattened dowel. These are bodies only; the van's
 * running gear (`vanGear`) goes under them.
 */

const red = 0xce1930;
const yellow = 0xffc426;

// Thin painted details span both sides of the 28 mm wooden body.
function panel(x: number, y: number, w: number, h: number, color: number, depth = 28.4) {
  return block([w, h, depth], color, { x, y }, 0.15);
}

function roof(length: number, top: number, color: number, x = 0) {
  // A flattened dowel gives the roof a high crown and a shallow underside.
  const part = turned(16, length, color, { rz: QUARTER }, 32);
  const positions = part.geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    positions.setY(i, (y * (y > 0 ? 4 : 1)) / 16);
  }
  part.geometry.computeVertexNormals();
  part.geometry.translate(x, top - 4, 0);
  return part;
}

/** The painted panels and roofs of the coaches and vans. */
export const vanKit = { panel, roof };

/**
 * Coach on two axles, with a curved grey roof. `tram` is the short-bodied coach with
 * open balconies at each end (Henrietta); otherwise eight windows and a grey end.
 */
export function coach(shape: { tram: boolean }, paint: { body: number }): Part[] {
  return sharedShape(`coach:${shape.tram}`, [paint.body], ([c]) =>
    coachBody(c, shape.tram),
  );
}

function coachBody(color: number, tram: boolean): Part[] {
  const parts = [
    block([68, 4, 30], color, { y: 14 }),
    block([tram ? 44 : 68, 21, 28], color, { y: 26 }),
    roof(70, 40, 0x999995),
    panel(0, 34, tram ? 44 : 67, 1.6, black),
    panel(0, 22, tram ? 44 : 67, 0.8, black),
  ];
  if (tram) {
    for (const side of [-1, 1]) {
      parts.push(
        block([2, 10, 28], color, { x: side * 33, y: 20 }),
        panel(side * 28, 20, 12, 9, color),
        panel(side * 28, 24, 12, 1, black, 28.8),
        panel(side * 28, 16, 12, 1, black, 28.8),
      );
      for (const dx of [-4, 0, 4]) {
        for (const tilt of [-0.45, 0.45])
          parts.push(
            block([0.7, 9, 29], black, { x: side * 28 + dx, y: 20, rz: tilt }, 0.1),
          );
      }
    }
    for (let x = -18; x <= 18; x += 4.5) parts.push(panel(x, 29, 2.8, 7, black));
    parts.push(panel(0, 18, 44, 1, black));
  } else {
    for (const x of [-27, -20, -13, -5, 5, 13, 20, 27])
      parts.push(panel(x, 29, 4.6, 7, black));
    for (const x of [-31, -24, -9, 0, 9, 24, 31])
      parts.push(panel(x, 25, 0.55, 19, black, 28.6));
    parts.push(block([1, 17, 22], GREY_FRONT, { x: 34, y: 25 }));
  }
  return parts;
}

/**
 * Box van with a sliding door, a window panel and a roof slab. `birthday` has the
 * yellow door, a glass window and the party streamers.
 */
export function boxVan(shape: { birthday: boolean }, paint: { body: number }): Part[] {
  return sharedShape(`box-van:${shape.birthday}`, [paint.body], ([c]) =>
    boxVanBody(c, shape.birthday),
  );
}

function boxVanBody(color: number, birthday: boolean): Part[] {
  const door = birthday ? yellow : 0x087449;
  const parts = [
    block([62, 4, 32], color, { y: 14 }),
    block([58, 20, 28], color, { y: 26 }),
    block([62, 4, 32], color, { y: 37 }),
    panel(-9, 26, 36, 18, black),
    panel(-17, 26, 16, 16, birthday ? PAINT.glass : yellow, 28.8),
    panel(0, 26, 15, 16, 0x185f91, 28.8),
    panel(17, 26, 21, 19, door, 30),
  ];
  for (let x = 9; x <= 25; x += 4) parts.push(panel(x, 26, 1.6, 17, door, 31));
  for (let y = 21; y <= 31; y += 5) parts.push(panel(-17, y, 16, 1, 0xb96d28, 29));
  parts.push(
    block([1.5, 20, 29.4], birthday ? red : 0xb96d28, { x: -17, y: 26, rz: -0.8 }, 0.2),
  );
  if (birthday) {
    for (const x of [-23, -17, -11, 0])
      parts.push(turned(2.6, 30, x === -17 ? yellow : red, { x, y: 31, rx: QUARTER }));
    parts.push(panel(0, 23, 11, 8, yellow, 29.5), panel(0, 23, 2, 8, red, 30));
  }
  return parts;
}

/**
 * Sesame Street van: a panelled body with two grey window panels where the
 * characters are printed. `pigeon` is the caboose, with a raised roof on top.
 */
export function sesameVan(shape: { pigeon: boolean }, paint: { body: number }): Part[] {
  return sharedShape(`sesame-van:${shape.pigeon}`, [paint.body], ([c]) =>
    sesameBody(c, shape.pigeon),
  );
}

function sesameBody(color: number, pigeon: boolean): Part[] {
  const trim = pigeon ? 0xb92461 : 0x206696;
  const parts = [
    block([54, 6, 30], color, { y: 15 }),
    block([50, 19, 28], color, { y: 27 }),
    roof(56, 41, trim),
    panel(0, 27, 42, 17, trim),
  ];
  for (const x of [-10, 10]) {
    parts.push(panel(x, 27, 17, 14, black, 28.8), panel(x, 27, 16, 13, GREY_FRONT, 29.2));
  }
  if (pigeon) parts.push(block([18, 3, 28], trim, { y: 39 }), roof(18, 44, trim));
  return parts;
}
