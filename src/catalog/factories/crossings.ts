// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  CROSSING_45_ARM_MM,
  CURVED_CROSSING_RADIUS_MM,
  CURVE_ANGLE_RAD,
} from '../dimensions';
import { type PieceType } from '../types';
import { connectorEnd } from './shared';

/**
 * Curved crossing: two large 45° curves joined in the middle.
 * Source: woodenrailway.info track H3.
 */
export function makeCurvedCrossing(): PieceType {
  const radius = CURVED_CROSSING_RADIUS_MM;
  const sweep = CURVE_ANGLE_RAD;
  // Centre each 45° arc so the two large curves cross at the origin.
  const leftStart = -Math.PI / 2 - sweep / 2;
  const leftEnd = leftStart + sweep;
  const rightStart = Math.PI / 2 + sweep / 2;
  const rightEnd = rightStart - sweep;
  const leftA = {
    x: Math.cos(leftStart) * radius,
    y: radius + Math.sin(leftStart) * radius,
  };
  const leftB = {
    x: Math.cos(leftEnd) * radius,
    y: radius + Math.sin(leftEnd) * radius,
  };
  const rightA = {
    x: Math.cos(rightStart) * radius,
    y: -radius + Math.sin(rightStart) * radius,
  };
  const rightB = {
    x: Math.cos(rightEnd) * radius,
    y: -radius + Math.sin(rightEnd) * radius,
  };

  return {
    id: 'crossing_curved',
    name: 'Curved crossing',
    shortName: 'Curve cross',
    aka: 'two large curves',
    category: 'crossing',
    connectors: [
      connectorEnd('a', leftA.x, leftA.y, leftStart + Math.PI / 2 + Math.PI, 'female'),
      connectorEnd('b', leftB.x, leftB.y, leftEnd + Math.PI / 2, 'male'),
      connectorEnd('c', rightA.x, rightA.y, rightStart - Math.PI / 2 + Math.PI, 'male'),
      connectorEnd('d', rightB.x, rightB.y, rightEnd - Math.PI / 2, 'female'),
    ],
    routes: [
      {
        id: 'left',
        from: 'a',
        to: 'b',
        via: 'through',
        segments: [
          {
            kind: 'arc',
            cx: 0,
            cy: radius,
            radius,
            startAngle: leftStart,
            sweep,
          },
        ],
      },
      {
        id: 'right',
        from: 'c',
        to: 'd',
        via: 'through',
        segments: [
          {
            kind: 'arc',
            cx: 0,
            cy: -radius,
            radius,
            startAngle: rightStart,
            sweep: -sweep,
          },
        ],
      },
    ],
    switchable: false,
  };
}

export function makeCrossing(
  id: string,
  name: string,
  shortName: string,
  armMm: number,
): PieceType {
  const half = armMm / 2;
  return {
    id,
    name,
    shortName,
    category: 'crossing',
    connectors: [
      connectorEnd('w', -half, 0, Math.PI, 'female'),
      connectorEnd('e', half, 0, 0, 'male'),
      connectorEnd('s', 0, -half, -Math.PI / 2, 'male'),
      connectorEnd('n', 0, half, Math.PI / 2, 'female'),
    ],
    routes: [
      {
        id: 'we',
        from: 'w',
        to: 'e',
        via: 'through',
        segments: [{ kind: 'line', x1: -half, y1: 0, x2: half, y2: 0 }],
      },
      {
        id: 'sn',
        from: 's',
        to: 'n',
        via: 'through',
        segments: [{ kind: 'line', x1: 0, y1: -half, x2: 0, y2: half }],
      },
    ],
    switchable: false,
  };
}

/** 45° criss-cross, 144 mm arms. Source: woodenrailway.info track H2. */
export function makeCrossing45(): PieceType {
  const half = CROSSING_45_ARM_MM / 2;
  const diag = half * Math.SQRT1_2;
  return {
    id: 'crossing_45',
    name: '45° criss-cross (144 mm)',
    shortName: 'Cross 45',
    aka: '144 mm',
    category: 'crossing',
    connectors: [
      connectorEnd('w', -half, 0, Math.PI, 'female'),
      connectorEnd('e', half, 0, 0, 'male'),
      connectorEnd('sw', -diag, -diag, Math.PI + Math.PI / 4, 'male'),
      connectorEnd('ne', diag, diag, Math.PI / 4, 'female'),
    ],
    routes: [
      {
        id: 'we',
        from: 'w',
        to: 'e',
        via: 'through',
        segments: [{ kind: 'line', x1: -half, y1: 0, x2: half, y2: 0 }],
      },
      {
        id: 'diag',
        from: 'sw',
        to: 'ne',
        via: 'through',
        segments: [{ kind: 'line', x1: -diag, y1: -diag, x2: diag, y2: diag }],
      },
    ],
    switchable: false,
  };
}
