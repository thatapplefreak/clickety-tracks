// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { CURVE_ANGLE_RAD, STRAIGHT_MINI_MM } from '../dimensions';
import { type ConnectorDef, type PathSeg, type PieceType } from '../types';
import { connectorEnd, straightConnectors, straightRoute } from './shared';

export function makeStraight(
  id: string,
  name: string,
  shortName: string,
  aka: string,
  lengthMm: number,
  category: PieceType['category'] = 'straight',
): PieceType {
  return {
    id,
    name,
    shortName,
    aka,
    category,
    connectors: straightConnectors(lengthMm),
    routes: [straightRoute(lengthMm)],
    switchable: false,
  };
}

/**
 * Build a curve whose local origin is the midpoint of the two connectors.
 * `turn` is the direction of travel when going from connector `a` to `b`.
 */
export function makeCurve(
  id: string,
  name: string,
  shortName: string,
  radius: number,
  turn: 'left' | 'right',
  sweepAbs = CURVE_ANGLE_RAD,
  aka?: string,
): PieceType {
  const sweep = turn === 'left' ? sweepAbs : -sweepAbs;
  const startAngle = turn === 'left' ? -Math.PI / 2 : Math.PI / 2;
  const cx = 0;
  const cy = turn === 'left' ? radius : -radius;

  const start = {
    x: cx + Math.cos(startAngle) * radius,
    y: cy + Math.sin(startAngle) * radius,
  };
  const endAngle = startAngle + sweep;
  const end = {
    x: cx + Math.cos(endAngle) * radius,
    y: cy + Math.sin(endAngle) * radius,
  };

  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;

  const startHeadingTravel =
    turn === 'left' ? startAngle + Math.PI / 2 : startAngle - Math.PI / 2;
  const endHeadingTravel =
    turn === 'left' ? endAngle + Math.PI / 2 : endAngle - Math.PI / 2;

  const connectors: ConnectorDef[] = [
    connectorEnd(
      'a',
      start.x - midX,
      start.y - midY,
      startHeadingTravel + Math.PI,
      'female',
    ),
    connectorEnd('b', end.x - midX, end.y - midY, endHeadingTravel, 'male'),
  ];

  const segments: PathSeg[] = [
    {
      kind: 'arc',
      cx: cx - midX,
      cy: cy - midY,
      radius,
      startAngle,
      sweep,
    },
  ];

  const piece: PieceType = {
    id,
    name,
    shortName,
    category: 'curve',
    connectors,
    routes: [{ id: 'through', from: 'a', to: 'b', via: 'through', segments }],
    switchable: false,
  };
  if (aka) piece.aka = aka;
  return piece;
}

export function makeAdapter(
  id: string,
  name: string,
  shortName: string,
  gender: ConnectorDef['gender'],
  lengthMm = STRAIGHT_MINI_MM,
  aka = '54 mm',
): PieceType {
  return {
    id,
    name,
    shortName,
    aka,
    category: 'adapter',
    connectors: straightConnectors(lengthMm, gender, gender),
    routes: [straightRoute(lengthMm)],
    switchable: false,
  };
}

export function makeBuffer(
  id: string,
  name: string,
  shortName: string,
  lengthMm: number,
  gender: ConnectorDef['gender'] = 'female',
): PieceType {
  const half = lengthMm / 2;
  const heading = gender === 'female' ? Math.PI : 0;
  const x = gender === 'female' ? -half : half;
  return {
    id,
    name,
    shortName,
    aka: 'bumper',
    category: 'buffer',
    connectors: [connectorEnd('a', x, 0, heading, gender)],
    routes: [
      {
        id: 'through',
        from: 'a',
        to: 'b',
        via: 'through',
        segments: [{ kind: 'line', x1: -half, y1: 0, x2: half - 6, y2: 0 }],
      },
    ],
    switchable: false,
  };
}
