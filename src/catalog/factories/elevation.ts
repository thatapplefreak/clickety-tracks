// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  BRIDGE_MEDIUM_MM,
  HILL_ARCH_RISE_MM,
  HILL_LENGTH_MM,
  HILL_RAMP_LENGTH_MM,
  HILL_RAMP_RISE_MM,
  LIFTING_BRIDGE_HUT_MM,
  LIFTING_BRIDGE_LOWER_X_MM,
  LIFTING_BRIDGE_WIDTH_MM,
  RISER_HEIGHT_MM,
  RISER_LENGTH_MM,
  RISER_OPENING_MM,
} from '../dimensions';
import { type ConnectorDef, type PieceType, type Underpass } from '../types';
import { connectorEnd, straightConnectors, middleOpening, straightRoute } from './shared';

export function makeRamp(
  id: string,
  name: string,
  shortName: string,
  lengthMm: number,
  riseMm: number,
  aka: string,
): PieceType {
  const half = lengthMm / 2;
  return {
    id,
    name,
    shortName,
    aka,
    category: 'ramp',
    connectors: straightConnectors(lengthMm, 'female', 'male', 0, riseMm),
    routes: [
      {
        id: 'through',
        from: 'a',
        to: 'b',
        via: 'through',
        segments: [{ kind: 'line', x1: -half, y1: 0, x2: half, y2: 0 }],
      },
    ],
    switchable: false,
    riseMm,
  };
}

/** A bump with both ends at the same height and its top in the middle. */
export function makeHill(
  id: string,
  name: string,
  shortName: string,
  lengthMm: number,
  peakMm: number,
  category: 'ramp' | 'bridge',
  underpass: Underpass | null,
): PieceType {
  return {
    id,
    name,
    shortName,
    aka: `${lengthMm} mm, ${peakMm} mm high`,
    category,
    connectors: straightConnectors(lengthMm),
    routes: [straightRoute(lengthMm)],
    switchable: false,
    peakMm,
    underpass,
  };
}

/**
 * Arched hill with a socket at both ends. The ends are off the table, at the height of
 * the high end of its short end ramps.
 */
export function makeHillArch(): PieceType {
  const top = HILL_RAMP_RISE_MM + HILL_ARCH_RISE_MM;
  return {
    id: 'ramp_hill_arch',
    name: 'Hill',
    shortName: 'Hill',
    aka: `${HILL_LENGTH_MM} mm, ${top} mm high, needs end ramps`,
    category: 'ramp',
    connectors: straightConnectors(
      HILL_LENGTH_MM,
      'female',
      'female',
      HILL_RAMP_RISE_MM,
      HILL_RAMP_RISE_MM,
    ),
    routes: [straightRoute(HILL_LENGTH_MM)],
    switchable: false,
    peakMm: HILL_ARCH_RISE_MM,
    steepJoint: true,
    // The real arch has an opening, but it is too low for a train.
    underpass: null,
  };
}

/** Short ramp up to a hill. Its high end `b` is a peg, for the hill's socket. */
export function makeHillRamp(
  id: string,
  name: string,
  shortName: string,
  lowEnd: ConnectorDef['gender'],
): PieceType {
  return {
    ...makeRamp(
      id,
      name,
      shortName,
      HILL_RAMP_LENGTH_MM,
      HILL_RAMP_RISE_MM,
      `${HILL_RAMP_LENGTH_MM} mm, rises ${HILL_RAMP_RISE_MM} mm to a hill`,
    ),
    connectors: straightConnectors(
      HILL_RAMP_LENGTH_MM,
      lowEnd,
      'male',
      0,
      HILL_RAMP_RISE_MM,
    ),
    steepJoint: true,
    underpass: null,
  };
}

/**
 * Bridge in one piece: a deck on brick piers, a level above the table, and a track of its
 * own that crosses under it. The deck comes first, as trains and tools take the first route
 * for the main one. As on the real piece, the deck has its peg at the hut's end, `a`, and
 * its socket at the small pier, and both ends of the lower track are sockets. Bridges saved
 * before the deck had this way round keep their ends (see `layout/bridgeUpgrade`).
 */
export function makeLiftingBridge(): PieceType {
  const x = LIFTING_BRIDGE_LOWER_X_MM;
  const half = LIFTING_BRIDGE_WIDTH_MM / 2;
  return {
    id: 'bridge_lifting',
    name: 'Lifting bridge',
    shortName: 'Lift bridge',
    aka: `${BRIDGE_MEDIUM_MM} mm, ${RISER_HEIGHT_MM} mm high`,
    category: 'bridge',
    connectors: [
      ...straightConnectors(
        BRIDGE_MEDIUM_MM,
        'male',
        'female',
        RISER_HEIGHT_MM,
        RISER_HEIGHT_MM,
      ),
      connectorEnd('a_lower', x, -half, -Math.PI / 2, 'female'),
      connectorEnd('b_lower', x, half, Math.PI / 2, 'female'),
    ],
    routes: [
      straightRoute(BRIDGE_MEDIUM_MM),
      {
        id: 'lower',
        from: 'a_lower',
        to: 'b_lower',
        via: 'through',
        segments: [{ kind: 'line', x1: x, y1: -half, x2: x, y2: half }],
      },
    ],
    switchable: false,
    // Its own track fills the opening.
    underpass: null,
    footprint: {
      widthMm: BRIDGE_MEDIUM_MM,
      depthMm: LIFTING_BRIDGE_WIDTH_MM,
      color: 0xe3bd84,
      annex: { ...LIFTING_BRIDGE_HUT_MM, color: 0x17704c },
    },
  };
}

export function makeRiser(): PieceType {
  return {
    id: 'riser_64',
    name: 'Elevated straight on 64 mm risers',
    shortName: 'Riser 64',
    aka: '64 mm',
    category: 'riser',
    connectors: straightConnectors(
      RISER_LENGTH_MM,
      'female',
      'male',
      RISER_HEIGHT_MM,
      RISER_HEIGHT_MM,
    ),
    routes: [straightRoute(RISER_LENGTH_MM)],
    switchable: false,
    underpass: middleOpening(RISER_OPENING_MM),
  };
}
