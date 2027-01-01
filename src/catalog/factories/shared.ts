// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { type ConnectorDef, type RouteDef, type Underpass } from '../types';

export function connectorEnd(
  id: string,
  x: number,
  y: number,
  heading: number,
  gender: ConnectorDef['gender'],
  z = 0,
): ConnectorDef {
  // The slope of a hill where it joins its end ramp comes from its side profile.
  return { id, x, y, z, heading, pitch: 0, gender };
}

export function straightConnectors(
  lengthMm: number,
  genderA: ConnectorDef['gender'] = 'female',
  genderB: ConnectorDef['gender'] = 'male',
  zA = 0,
  zB = 0,
): ConnectorDef[] {
  const half = lengthMm / 2;
  return [
    connectorEnd('a', -half, 0, Math.PI, genderA, zA),
    connectorEnd('b', half, 0, 0, genderB, zB),
  ];
}

/** Opening of this width in the middle of a piece. */
export function middleOpening(widthMm: number): Underpass {
  return { fromMm: -widthMm / 2, toMm: widthMm / 2 };
}

export function straightRoute(lengthMm: number): RouteDef {
  const half = lengthMm / 2;
  return {
    id: 'through',
    from: 'a',
    to: 'b',
    via: 'through',
    segments: [{ kind: 'line', x1: -half, y1: 0, x2: half, y2: 0 }],
  };
}
