// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { PAINT } from './paint';
import { bar, block, flat, type Part } from './model';

/** Painted details and roofs that several toy models share. */

/** Roof with a gable at each end. The ridge runs along X. `y` is the eaves height. */
export function gableRoof(
  length: number,
  width: number,
  rise: number,
  color: number,
  y: number,
  z = 0,
): Part[] {
  const thick = 4;
  const slope = Math.atan2(rise, width / 2);
  const slab = Math.hypot(rise, width / 2) + 4;
  const sides = [-1, 1].map((side) =>
    block([length, thick, slab], color, {
      rx: side * slope,
      y: y + rise / 2 + thick / 2 - 1,
      z: z + side * (width / 4 + 1),
    }),
  );
  return [...sides, block([length + 2, 4, 6], color, { y: y + rise + 3, z })];
}

/** Repeatable random numbers from 0 to 1, so a model always looks the same. */
function sequence(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

/** Where a painted wall is, for filling it with stones. */
export interface WallArea {
  from: [x: number, y: number];
  to: [x: number, y: number];
  /** Curved edges. Stones are cut to them. Missing means the rectangle's own edges. */
  topAt?: (x: number) => number;
  footAt?: (x: number) => number;
}

const RUBBLE = [0xd9c9a3, 0xc2a678, 0xe8e0cb, 0xa88a62, 0xcfc3ad] as const;

/** Uneven painted stones in rough rows, on the XY plane and facing +Z. */
export function rubble(area: WallArea, size: number, z = 0): Part[] {
  const random = sequence(7);
  const parts: Part[] = [];
  const high = size * 0.72;
  const topAt = area.topAt ?? (() => area.to[1]);
  const footAt = area.footAt ?? (() => area.from[1]);
  let row = 0;
  for (let y = area.from[1] + high / 2; y < area.to[1]; y += high, row += 1) {
    let x = area.from[0] - (row % 2) * size * 0.4;
    while (x < area.to[0]) {
      const wide = size * (0.8 + random() * 0.6);
      const w = wide / 2 - 0.5;
      const h = high / 2 - 0.45;
      const nick = () => 0.55 + random() * 0.4;
      const cx = x + wide / 2;
      x += wide;
      const points: [number, number][] = [
        [cx - w, y - h * nick() + 0.4],
        [cx - w * nick(), y - h],
        [cx + w * nick(), y - h],
        [cx + w, y - h * nick() + 0.4],
        [cx + w, y + h * nick() - 0.4],
        [cx + w * nick(), y + h],
        [cx - w * nick(), y + h],
        [cx - w, y + h * nick() - 0.4],
      ];
      const color = RUBBLE[Math.floor(random() * RUBBLE.length)]!;
      const cut = points.map(([px, py]): [number, number] => {
        const at = Math.min(area.to[0], Math.max(area.from[0], px));
        return [at, Math.min(topAt(at), Math.max(footAt(at), py))];
      });
      // Slivers left by the edges would only look like noise.
      const left = Math.abs(
        THREE.ShapeUtils.area(cut.map(([px, py]) => new THREE.Vector2(px, py))),
      );
      if (left > size * size * 0.14) parts.push(flat(cut, color, { z }));
    }
  }
  return parts;
}

/** Brick wall with pale joints, on the XY plane, with its foot at y 0. */
export function bricks(width: number, height: number, color: number, z = 0): Part[] {
  const parts = [rect(width, height, PAINT.mortar, 0, height / 2, z)];
  const rows = Math.max(2, Math.round(height / 5));
  const high = height / rows;
  const long = 11;
  for (let row = 0; row < rows; row += 1) {
    const y = (row + 0.5) * high;
    for (let at = -width / 2 - (row % 2) * (long / 2); at < width / 2; at += long) {
      const left = Math.max(-width / 2, at) + 0.5;
      const right = Math.min(width / 2, at + long) - 0.5;
      if (right - left < 1) continue;
      parts.push(rect(right - left, high - 1, color, (left + right) / 2, y, z + 0.25));
    }
  }
  return parts;
}

/** Painted rectangle centred at x and y. */
export function rect(
  width: number,
  height: number,
  color: number,
  x: number,
  y: number,
  z = 0,
): Part {
  const w = width / 2;
  const h = height / 2;
  return flat(
    [
      [x - w, y - h],
      [x + w, y - h],
      [x + w, y + h],
      [x - w, y + h],
    ],
    color,
    { z },
  );
}

/** Pale boards, drawn as thin lines across a wall with its foot at y 0. */
export function boardLines(
  width: number,
  height: number,
  color: number,
  z = 0,
  step = 6,
): Part[] {
  const parts: Part[] = [];
  for (let y = step; y < height; y += step) {
    parts.push(rect(width, 0.9, color, 0, y, z));
  }
  return parts;
}

/** Four-pane window centred at x and y. */
export function paneWindow(
  width: number,
  height: number,
  frame: number,
  x: number,
  y: number,
  z = 0,
): Part[] {
  return [
    rect(width, height, frame, x, y, z),
    rect(width - 3, height - 3, PAINT.sky, x, y, z + 0.25),
    rect(1.2, height - 3, frame, x, y, z + 0.5),
    rect(width - 3, 1.2, frame, x, y, z + 0.5),
  ];
}

/** Climbing plant with a few leaves. */
export function vine(height: number, x: number, y: number, z = 0): Part[] {
  const parts = [bar([x, y], [x + 3, y + height], 1, PAINT.woodDark, { z })];
  for (let i = 0; i < 9; i += 1) {
    const up = (i + 0.5) / 9;
    const side = i % 2 === 0 ? -1 : 1;
    parts.push(
      flat(
        [0, 1, 2, 3, 4].map((k): [number, number] => {
          const turn = (k / 5) * Math.PI * 2 + i;
          return [
            x + 3 * up + side * 2.2 + Math.cos(turn) * 2.4,
            y + up * height + Math.sin(turn) * 2.4,
          ];
        }),
        i % 3 === 0 ? PAINT.leaf : PAINT.grassDark,
        { z: z + 0.25 },
      ),
    );
  }
  return parts;
}
