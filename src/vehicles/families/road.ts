// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { PAINT } from '../../paint';
import { block, QUARTER, sharedShape, turned, type Part } from '../parts';
import { drawbar } from './gear';

const { black } = PAINT;

/**
 * Crawler road vehicle: the drawbar, a wide frame, and a track on each side with
 * three road wheels, centred `center` along the vehicle. `hub` paints the wheel discs
 * and `belt` the track.
 */
export function crawler(
  shape: { length: number; center: number },
  paint: { hub: number; belt: number },
): Part[] {
  const { length, center } = shape;
  return [
    ...drawbar(length),
    ...sharedShape(
      `crawler:${length}:${center}`,
      [paint.hub, paint.belt],
      ([hub, belt]) => [
        block([length - 24, 5, 22], black, { y: 8 }),
        ...[-1, 1].flatMap((s) => {
          const z = s * 13;
          return [
            block([30, 15, 6], belt, { x: center, y: 8, z }),
            ...[-15, 0, 15].flatMap((dx) => {
              const at = { x: center + dx, y: 8, rx: QUARTER };
              return [
                turned(7.5, 6, belt, { ...at, z }),
                turned(5.7, 1, hub, { ...at, z: s * 16 }),
                turned(3, 1, black, { ...at, z: s * 16.5 }),
              ];
            }),
            ...Array.from({ length: 8 }, (_, i) =>
              block([2, 16, 6.4], belt, { x: center - 14 + i * 4, y: 8, z }, 0.4),
            ),
          ];
        }),
      ],
    ),
  ];
}
