// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  ADAPTER_2IN_MM,
  BRIDGE_EXTRA_LONG_MM,
  BRIDGE_LONG_MM,
  BRIDGE_MEDIUM_MM,
  BRIDGE_SHORT_MM,
  BUFFER_LENGTH_MM,
  BUFFER_LEGACY_LENGTH_MM,
  CRANE_DEPTH_MM,
  CRANE_LANE_OFFSET_MM,
  CRANE_WIDTH_MM,
  CROSSING_45_ARM_MM,
  CROSSING_ARM_MM,
  CROSSING_H1_ARM_MM,
  CURVED_CROSSING_RADIUS_MM,
  CURVE_ANGLE_RAD,
  CURVE_HALF_ANGLE_RAD,
  CURVE_IKEA_HALF_CENTERLINE_RADIUS_MM,
  CURVE_IKEA_LARGE_CENTERLINE_RADIUS_MM,
  CURVE_LARGE_CENTERLINE_RADIUS_MM,
  CURVE_SMALL_CENTERLINE_RADIUS_MM,
  ENGINE_SHED_TRACK_MM,
  HILL_ARCH_RISE_MM,
  HILL_LENGTH_MM,
  HILL_RAMP_LENGTH_MM,
  HILL_RAMP_RISE_MM,
  HILL_RISE_MM,
  LIFTING_BRIDGE_HUT_MM,
  LIFTING_BRIDGE_LOWER_X_MM,
  LIFTING_BRIDGE_WIDTH_MM,
  RAMP_END_LENGTH_MM,
  RAMP_END_RISE_MM,
  RAMP_LENGTH_MM,
  RAMP_RISE_MM,
  RISER_HEIGHT_MM,
  RISER_LENGTH_MM,
  RISER_OPENING_MM,
  SAWMILL_DEPTH_MM,
  SAWMILL_LOWER_INNER_Y_MM,
  SAWMILL_LOWER_Y_MM,
  SAWMILL_STUB_MM,
  SAWMILL_UPPER_LENGTH_MM,
  SAWMILL_UPPER_Y_MM,
  SAWMILL_WIDTH_MM,
  STATION_TRACK_MM,
  STONE_BRIDGE_LENGTH_MM,
  STONE_BRIDGE_OPENING_MM,
  STONE_BRIDGE_RISE_MM,
  STRAIGHT_2IN_MM,
  STRAIGHT_4IN_MM,
  STRAIGHT_5_75IN_MM,
  STRAIGHT_6IN_MM,
  STRAIGHT_8IN_MM,
  STRAIGHT_8_5IN_MM,
  STRAIGHT_HALF_MM,
  STRAIGHT_IKEA_50_MM,
  STRAIGHT_IKEA_100_MM,
  STRAIGHT_IKEA_146_MM,
  STRAIGHT_IKEA_205_MM,
  STRAIGHT_IKEA_240_MM,
  STRAIGHT_LONG_MM,
  STRAIGHT_MEDIUM_MM,
  STRAIGHT_MINI_MM,
  STRAIGHT_SHORT_MM,
  SWITCH_SHORT_STRAIGHT_MM,
  SWITCH_STRAIGHT_MM,
  T_SWITCH_CENTERLINE_RADIUS_MM,
  T_SWITCH_LENGTH_MM,
  TURNTABLE_SIZE_MM,
} from './dimensions';
import {
  DEAD_END,
  type ConnectorDef,
  type PathSeg,
  type PieceType,
  type RouteDef,
  type Underpass,
} from './types';

function connectorEnd(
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

function straightConnectors(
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
function middleOpening(widthMm: number): Underpass {
  return { fromMm: -widthMm / 2, toMm: widthMm / 2 };
}

function straightRoute(lengthMm: number): RouteDef {
  const half = lengthMm / 2;
  return {
    id: 'through',
    from: 'a',
    to: 'b',
    via: 'through',
    segments: [{ kind: 'line', x1: -half, y1: 0, x2: half, y2: 0 }],
  };
}

function makeStraight(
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
function makeCurve(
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

/**
 * Curved switch: a straight with a curve grafted on at the female (`stem`) end.
 * Right switch is the same geometry mirrored in y.
 */
function makeCurvedSwitch(
  side: 'left' | 'right',
  options: {
    id: string;
    name: string;
    shortName: string;
    length: number;
    radius: number;
  },
): PieceType {
  const { length, radius } = options;
  const half = length / 2;
  const sign = side === 'left' ? 1 : -1;
  const sweep = side === 'left' ? CURVE_ANGLE_RAD : -CURVE_ANGLE_RAD;

  const stemX = -half;
  const arcCx = stemX;
  const arcCy = sign * radius;
  const startAngle = side === 'left' ? -Math.PI / 2 : Math.PI / 2;
  const endAngle = startAngle + sweep;
  const curveEnd = {
    x: arcCx + Math.cos(endAngle) * radius,
    y: arcCy + Math.sin(endAngle) * radius,
  };
  const curveEndHeading =
    side === 'left' ? endAngle + Math.PI / 2 : endAngle - Math.PI / 2;

  const connectors: ConnectorDef[] = [
    connectorEnd('stem', stemX, 0, Math.PI, 'female'),
    connectorEnd('main', half, 0, 0, 'male'),
    connectorEnd('diverge', curveEnd.x, curveEnd.y, curveEndHeading, 'male'),
  ];

  const mainRoute: RouteDef = {
    id: 'main',
    from: 'stem',
    to: 'main',
    via: 'main',
    segments: [{ kind: 'line', x1: stemX, y1: 0, x2: half, y2: 0 }],
  };
  const divergeRoute: RouteDef = {
    id: 'diverge',
    from: 'stem',
    to: 'diverge',
    via: 'diverge',
    segments: [
      {
        kind: 'arc',
        cx: arcCx,
        cy: arcCy,
        radius,
        startAngle,
        sweep,
      },
    ],
  };

  return {
    id: options.id,
    name: options.name,
    shortName: options.shortName,
    category: 'switch',
    connectors,
    routes: [mainRoute, divergeRoute],
    switchable: true,
    defaultSwitch: 'main',
  };
}

/**
 * T-switch: 216 mm straight with a 90° curve. Source: woodenrailway.info
 * track T, inner radius about 88 mm.
 */
function makeTSwitch(side: 'left' | 'right'): PieceType {
  const length = T_SWITCH_LENGTH_MM;
  const half = length / 2;
  const radius = T_SWITCH_CENTERLINE_RADIUS_MM;
  const sign = side === 'left' ? 1 : -1;
  const sweep = side === 'left' ? Math.PI / 2 : -Math.PI / 2;
  const stemX = -half;
  const arcCx = stemX;
  const arcCy = sign * radius;
  const startAngle = side === 'left' ? -Math.PI / 2 : Math.PI / 2;
  const endAngle = startAngle + sweep;
  const curveEnd = {
    x: arcCx + Math.cos(endAngle) * radius,
    y: arcCy + Math.sin(endAngle) * radius,
  };
  const curveEndHeading =
    side === 'left' ? endAngle + Math.PI / 2 : endAngle - Math.PI / 2;

  return {
    id: side === 'left' ? 'switch_t_left' : 'switch_t_right',
    name: side === 'left' ? 'Left T-switch' : 'Right T-switch',
    shortName: side === 'left' ? 'T left' : 'T right',
    aka: '216 mm / 90°',
    category: 'switch',
    connectors: [
      connectorEnd('stem', stemX, 0, Math.PI, 'female'),
      connectorEnd('main', half, 0, 0, 'male'),
      connectorEnd('diverge', curveEnd.x, curveEnd.y, curveEndHeading, 'male'),
    ],
    routes: [
      {
        id: 'main',
        from: 'stem',
        to: 'main',
        via: 'main',
        segments: [{ kind: 'line', x1: stemX, y1: 0, x2: half, y2: 0 }],
      },
      {
        id: 'diverge',
        from: 'stem',
        to: 'diverge',
        via: 'diverge',
        segments: [
          {
            kind: 'arc',
            cx: arcCx,
            cy: arcCy,
            radius,
            startAngle,
            sweep,
          },
        ],
      },
    ],
    switchable: true,
    defaultSwitch: 'main',
  };
}

/**
 * Curved crossing: two large 45° curves joined in the middle.
 * Source: woodenrailway.info track H3.
 */
function makeCurvedCrossing(): PieceType {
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

/** Y switch: two short curves sharing a female stem. */
function makeYSwitch(): PieceType {
  const radius = CURVE_SMALL_CENTERLINE_RADIUS_MM;

  function branch(side: 'left' | 'right'): {
    connector: ConnectorDef;
    route: RouteDef;
  } {
    const sweep = side === 'left' ? CURVE_ANGLE_RAD : -CURVE_ANGLE_RAD;
    const startAngle = side === 'left' ? -Math.PI / 2 : Math.PI / 2;
    const cx = 0;
    const cy = side === 'left' ? radius : -radius;
    const endAngle = startAngle + sweep;
    const end = {
      x: cx + Math.cos(endAngle) * radius,
      y: cy + Math.sin(endAngle) * radius,
    };
    const endHeading = side === 'left' ? endAngle + Math.PI / 2 : endAngle - Math.PI / 2;
    return {
      connector: connectorEnd(side, end.x, end.y, endHeading, 'male'),
      route: {
        id: side,
        from: 'stem',
        to: side,
        via: side,
        segments: [{ kind: 'arc', cx, cy, radius, startAngle, sweep }],
      },
    };
  }

  const left = branch('left');
  const right = branch('right');

  return {
    id: 'switch_y',
    name: 'Y switch',
    shortName: 'Y switch',
    category: 'switch',
    connectors: [
      connectorEnd('stem', 0, 0, Math.PI, 'female'),
      left.connector,
      right.connector,
    ],
    routes: [left.route, right.route],
    switchable: true,
    defaultSwitch: 'left',
  };
}

/**
 * The same switch with every end swapped: a peg on the single end and a socket on each
 * branch. Two switches that face each other need one of each. Thomas Wooden Railway
 * track plans label the two kinds MMF and FFM, or MFF.
 */
function withSocketBranches(
  base: PieceType,
  names: Pick<PieceType, 'id' | 'name' | 'shortName'>,
): PieceType {
  return {
    ...base,
    ...names,
    aka: 'FFM: peg on the single end',
    connectors: base.connectors.map((end) => ({
      ...end,
      gender: end.gender === 'male' ? 'female' : 'male',
    })),
  };
}

function makeCrossing(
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
function makeCrossing45(): PieceType {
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

function makeAdapter(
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

function makeBuffer(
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

function makeRamp(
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
function makeHill(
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
function makeHillArch(): PieceType {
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
function makeHillRamp(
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
function makeLiftingBridge(): PieceType {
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

function makeRiser(): PieceType {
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

/**
 * 4-way turntable. Deck is 162 mm, matching the published mechanical
 * turntable size. `main` aligns east-west; `diverge` aligns north-south.
 */
function makeTurntable(): PieceType {
  const half = TURNTABLE_SIZE_MM / 2;
  return {
    id: 'turntable_4way',
    name: '4-way turntable',
    shortName: 'Turntable',
    aka: '162 mm',
    category: 'turntable',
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
        via: 'main',
        segments: [{ kind: 'line', x1: -half, y1: 0, x2: half, y2: 0 }],
      },
      {
        id: 'ns',
        from: 's',
        to: 'n',
        via: 'diverge',
        segments: [{ kind: 'line', x1: 0, y1: -half, x2: 0, y2: half }],
      },
    ],
    switchable: true,
    defaultSwitch: 'main',
  };
}

function makeEngineShedTrack(): PieceType {
  const lengthMm = ENGINE_SHED_TRACK_MM;
  const half = lengthMm / 2;
  return {
    id: 'engine_shed_track',
    name: 'Engine shed track',
    shortName: 'Shed track',
    aka: '144 mm dead end',
    category: 'buffer',
    connectors: [connectorEnd('a', -half, 0, Math.PI, 'female')],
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

/** One of several separate straight tracks through a building. */
interface Lane {
  route: string;
  /** Connector ids at the left and right end. */
  ends: [left: string, right: string];
  lengthMm: number;
  y: number;
  z: number;
  gender: ConnectorDef['gender'];
}

/** A building with its own tracks side by side. Trains cannot change between them. */
function makeLanes(
  lanes: Lane[],
  rest: Pick<PieceType, 'id' | 'name' | 'shortName' | 'aka' | 'footprint'>,
): PieceType {
  return {
    ...rest,
    category: 'station',
    connectors: lanes.flatMap(({ ends, lengthMm, y, z, gender }) => [
      connectorEnd(ends[0], -lengthMm / 2, y, Math.PI, gender, z),
      connectorEnd(ends[1], lengthMm / 2, y, 0, gender, z),
    ]),
    routes: lanes.map(({ route, ends, lengthMm, y }) => ({
      id: route,
      from: ends[0],
      to: ends[1],
      via: 'through',
      segments: [{ kind: 'line', x1: -lengthMm / 2, y1: y, x2: lengthMm / 2, y2: y }],
    })),
    switchable: false,
  };
}

function makeCargoCrane(): PieceType {
  const lane = { lengthMm: STRAIGHT_SHORT_MM, z: 0, gender: 'female' } as const;
  return makeLanes(
    [
      { ...lane, route: 'lane1', ends: ['a1', 'b1'], y: -CRANE_LANE_OFFSET_MM },
      { ...lane, route: 'lane2', ends: ['a2', 'b2'], y: CRANE_LANE_OFFSET_MM },
    ],
    {
      id: 'dest_crane',
      name: 'Double-track cargo crane',
      shortName: 'Cargo crane',
      aka: `${STRAIGHT_SHORT_MM} mm double track`,
      footprint: { widthMm: CRANE_WIDTH_MM, depthMm: CRANE_DEPTH_MM, color: 0x8fb0cc },
    },
  );
}

/**
 * Two pegs side by side on the left end, each on a stub of track that stops at the saw,
 * and a track through the dumper at the back. The high track comes first, so that new
 * trains start on it.
 */
function makeSawmill(): PieceType {
  const left = -SAWMILL_WIDTH_MM / 2;
  const upper = SAWMILL_UPPER_LENGTH_MM / 2;
  const lower = [
    { id: 'lower', end: 'a_lower', y: SAWMILL_LOWER_Y_MM },
    { id: 'lower2', end: 'a2_lower', y: SAWMILL_LOWER_INNER_Y_MM },
  ];
  return {
    id: 'dest_sawmill',
    name: 'Two-level sawmill',
    shortName: 'Sawmill',
    aka: `${SAWMILL_WIDTH_MM}×${SAWMILL_DEPTH_MM} mm, 2 levels`,
    category: 'station',
    footprint: {
      widthMm: SAWMILL_WIDTH_MM,
      depthMm: SAWMILL_DEPTH_MM,
      color: 0xa9bccb,
    },
    connectors: [
      connectorEnd(
        'a_upper',
        -upper,
        SAWMILL_UPPER_Y_MM,
        Math.PI,
        'female',
        RISER_HEIGHT_MM,
      ),
      connectorEnd('b_upper', upper, SAWMILL_UPPER_Y_MM, 0, 'female', RISER_HEIGHT_MM),
      ...lower.map(({ end, y }) => connectorEnd(end, left, y, Math.PI, 'male')),
    ],
    routes: [
      {
        id: 'upper',
        from: 'a_upper',
        to: 'b_upper',
        via: 'through',
        segments: [
          {
            kind: 'line',
            x1: -upper,
            y1: SAWMILL_UPPER_Y_MM,
            x2: upper,
            y2: SAWMILL_UPPER_Y_MM,
          },
        ],
      },
      ...lower.map(({ id, end, y }): RouteDef => ({
        id,
        from: end,
        to: DEAD_END,
        via: 'through',
        segments: [{ kind: 'line', x1: left, y1: y, x2: left + SAWMILL_STUB_MM, y2: y }],
      })),
    ],
    switchable: false,
  };
}

const LARGE_SWITCH = {
  length: SWITCH_STRAIGHT_MM,
  radius: CURVE_LARGE_CENTERLINE_RADIUS_MM,
};
const SHORT_SWITCH = {
  length: SWITCH_SHORT_STRAIGHT_MM,
  radius: CURVE_SMALL_CENTERLINE_RADIUS_MM,
};

/** The switches whose branches end in sockets. */
function makeSocketSwitches(): PieceType[] {
  const curved = (
    side: 'left' | 'right',
    size: typeof LARGE_SWITCH,
    names: Pick<PieceType, 'id' | 'name' | 'shortName'>,
  ) => withSocketBranches(makeCurvedSwitch(side, { ...size, ...names }), names);
  return [
    curved('left', LARGE_SWITCH, {
      id: 'switch_left_sockets',
      name: 'Left switch, socket branches',
      shortName: 'Socket sw L',
    }),
    curved('right', LARGE_SWITCH, {
      id: 'switch_right_sockets',
      name: 'Right switch, socket branches',
      shortName: 'Socket sw R',
    }),
    curved('left', SHORT_SWITCH, {
      id: 'switch_left_short_sockets',
      name: 'Short left switch, socket branches',
      shortName: 'Short skt L',
    }),
    curved('right', SHORT_SWITCH, {
      id: 'switch_right_short_sockets',
      name: 'Short right switch, socket branches',
      shortName: 'Short skt R',
    }),
    withSocketBranches(makeYSwitch(), {
      id: 'switch_y_sockets',
      name: 'Y switch, socket branches',
      shortName: 'Socket Y',
    }),
  ];
}

/**
 * Buildings made in one piece with their track. What stands beside the track is in
 * `destinations.ts`.
 */
function makeDestinations(): PieceType[] {
  return [
    makeStraight(
      'dest_water_tower',
      'Red water tower',
      'Red tower',
      '4 in integrated track',
      STRAIGHT_4IN_MM,
      'station',
    ),
    makeStraight(
      'dest_signal_house',
      'Stop & Go station',
      'Stop & Go',
      '4 in integrated track',
      STRAIGHT_4IN_MM,
      'station',
    ),
    {
      ...makeStraight(
        'dest_grain_mill',
        'Grain loader',
        'Grain mill',
        '144 mm F–F track',
        STRAIGHT_MEDIUM_MM,
        'station',
      ),
      // The real one has a socket at both ends and comes with a male adapter.
      connectors: straightConnectors(STRAIGHT_MEDIUM_MM, 'female', 'female'),
    },
  ];
}

export function buildPieceTypes(): PieceType[] {
  return [
    makeStraight(
      'straight_long',
      'Long straight',
      'Long',
      '216 mm / ~8.5 in',
      STRAIGHT_LONG_MM,
    ),
    makeStraight(
      'straight_medium',
      'Medium straight',
      'Medium',
      '144 mm / ~5.5 in',
      STRAIGHT_MEDIUM_MM,
    ),
    makeStraight(
      'straight_short',
      'Short straight',
      'Short',
      '108 mm / ~4.25 in',
      STRAIGHT_SHORT_MM,
    ),
    makeStraight(
      'straight_mini',
      'Mini straight',
      'Mini',
      '54 mm / ~2 in',
      STRAIGHT_MINI_MM,
    ),
    makeStraight('straight_half', 'Half straight', 'Half', '72 mm', STRAIGHT_HALF_MM),
    makeStraight('straight_2in', '2 inch straight', '2 in', '50.8 mm', STRAIGHT_2IN_MM),
    makeStraight('straight_4in', '4 inch straight', '4 in', '101.6 mm', STRAIGHT_4IN_MM),
    makeStraight(
      'straight_5_75in',
      '5 3/4 inch straight',
      '5.75 in',
      '146.05 mm',
      STRAIGHT_5_75IN_MM,
    ),
    makeStraight('straight_6in', '6 inch straight', '6 in', '152.4 mm', STRAIGHT_6IN_MM),
    makeStraight('straight_8in', '8 inch straight', '8 in', '203.2 mm', STRAIGHT_8IN_MM),
    makeStraight(
      'straight_8_5in',
      '8.5 inch straight',
      '8.5 in',
      '215.9 mm',
      STRAIGHT_8_5IN_MM,
    ),
    makeStraight(
      'straight_ikea_50',
      '50 mm straight',
      '50 mm',
      'IKEA family',
      STRAIGHT_IKEA_50_MM,
    ),
    makeStraight(
      'straight_ikea_100',
      '100 mm straight',
      '100 mm',
      'IKEA family',
      STRAIGHT_IKEA_100_MM,
    ),
    makeStraight(
      'straight_ikea_146',
      '146 mm straight',
      '146 mm',
      'IKEA family',
      STRAIGHT_IKEA_146_MM,
    ),
    makeStraight(
      'straight_ikea_205',
      '205 mm straight',
      '205 mm',
      'IKEA family',
      STRAIGHT_IKEA_205_MM,
    ),
    makeStraight(
      'straight_ikea_240',
      '240 mm straight',
      '240 mm',
      'IKEA family',
      STRAIGHT_IKEA_240_MM,
    ),
    makeCurve(
      'curve_large',
      'Large curve',
      'Large curve',
      CURVE_LARGE_CENTERLINE_RADIUS_MM,
      'left',
      CURVE_ANGLE_RAD,
      'R 202 mm',
    ),
    makeCurve(
      'curve_large_right',
      'Large curve right',
      'Large R',
      CURVE_LARGE_CENTERLINE_RADIUS_MM,
      'right',
      CURVE_ANGLE_RAD,
      'R 202 mm',
    ),
    makeCurve(
      'curve_small',
      'Small curve',
      'Small curve',
      CURVE_SMALL_CENTERLINE_RADIUS_MM,
      'left',
      CURVE_ANGLE_RAD,
      'R 110 mm',
    ),
    makeCurve(
      'curve_small_right',
      'Small curve right',
      'Small R',
      CURVE_SMALL_CENTERLINE_RADIUS_MM,
      'right',
      CURVE_ANGLE_RAD,
      'R 110 mm',
    ),
    makeCurve(
      'curve_ikea_large',
      'Large curve, 185 mm inner',
      'IKEA large',
      CURVE_IKEA_LARGE_CENTERLINE_RADIUS_MM,
      'left',
      CURVE_ANGLE_RAD,
      'R 205 mm',
    ),
    makeCurve(
      'curve_half_22',
      'Half curve 22.5°',
      'Half curve',
      CURVE_IKEA_HALF_CENTERLINE_RADIUS_MM,
      'left',
      CURVE_HALF_ANGLE_RAD,
      '22.5° / R 200 mm',
    ),
    makeCurvedSwitch('left', {
      id: 'switch_left',
      name: 'Left switch',
      shortName: 'Switch L',
      ...LARGE_SWITCH,
    }),
    makeCurvedSwitch('right', {
      id: 'switch_right',
      name: 'Right switch',
      shortName: 'Switch R',
      ...LARGE_SWITCH,
    }),
    makeCurvedSwitch('left', {
      id: 'switch_left_short',
      name: 'Short left switch',
      shortName: 'Short sw L',
      ...SHORT_SWITCH,
    }),
    makeCurvedSwitch('right', {
      id: 'switch_right_short',
      name: 'Short right switch',
      shortName: 'Short sw R',
      ...SHORT_SWITCH,
    }),
    makeYSwitch(),
    ...makeSocketSwitches(),
    makeTSwitch('left'),
    makeTSwitch('right'),
    makeCrossing('crossing', '4-way crossing (108 mm)', 'Crossing', CROSSING_ARM_MM),
    makeCrossing(
      'crossing_116',
      '4-way crossing (116 mm)',
      'Cross 116',
      CROSSING_H1_ARM_MM,
    ),
    makeCrossing45(),
    makeCurvedCrossing(),
    makeStraight(
      'bridge_tied_arch',
      'Tied-arch bridge deck',
      'Bridge 144',
      '144 mm span',
      BRIDGE_SHORT_MM,
      'bridge',
    ),
    makeStraight(
      'bridge_arch',
      'Arch bridge deck',
      'Bridge 216',
      '216 mm span',
      BRIDGE_MEDIUM_MM,
      'bridge',
    ),
    makeStraight(
      'bridge_double_suspension',
      'Double suspension bridge deck',
      'Bridge 324',
      '324 mm span',
      BRIDGE_LONG_MM,
      'bridge',
    ),
    makeStraight(
      'bridge_suspension',
      'Suspension bridge deck',
      'Bridge 360',
      '360 mm span',
      BRIDGE_EXTRA_LONG_MM,
      'bridge',
    ),
    makeHill(
      'bridge_stone',
      'Arched stone bridge',
      'Stone bridge',
      STONE_BRIDGE_LENGTH_MM,
      STONE_BRIDGE_RISE_MM,
      'bridge',
      middleOpening(STONE_BRIDGE_OPENING_MM * 2),
    ),
    makeLiftingBridge(),
    makeStraight(
      'bridge_grey',
      'Grey plastic bridge track',
      'Grey bridge',
      '8 in / 203.2 mm',
      STRAIGHT_8IN_MM,
      'bridge',
    ),
    makeAdapter('adapter_male_male', 'Male-male adapter', 'M-M adapter', 'male'),
    makeAdapter(
      'adapter_female_female',
      'Female-female adapter',
      'F-F adapter',
      'female',
    ),
    makeAdapter(
      'adapter_male_male_2in',
      '2 inch male-male adapter',
      'M-M 2 in',
      'male',
      ADAPTER_2IN_MM,
      '50.8 mm',
    ),
    makeAdapter(
      'adapter_female_female_2in',
      '2 inch female-female adapter',
      'F-F 2 in',
      'female',
      ADAPTER_2IN_MM,
      '50.8 mm',
    ),
    makeAdapter(
      'adapter_lionel_2in',
      '2 inch system adapter',
      'Lionel 2 in',
      'female',
      ADAPTER_2IN_MM,
      '50.8 mm',
    ),
    makeRamp(
      'ramp_ascending',
      'Ascending ramp',
      'Ramp',
      RAMP_LENGTH_MM,
      RAMP_RISE_MM,
      `rises ${RAMP_RISE_MM} mm`,
    ),
    {
      ...makeRamp(
        'ramp_end',
        'Track-to-surface ramp',
        'End ramp',
        RAMP_END_LENGTH_MM,
        RAMP_END_RISE_MM,
        '54 mm, assumed 12 mm rise',
      ),
      underpass: null,
    },
    makeHillArch(),
    makeHillRamp('ramp_hill_end', 'Hill end ramp', 'Hill ramp', 'male'),
    makeHillRamp(
      'ramp_hill_end_female',
      'Hill end ramp, female low end',
      'Hill ramp F',
      'female',
    ),
    // The first hill had the ends of a straight. Saved layouts may still hold one.
    {
      ...makeHill(
        'ramp_hill',
        'Hill without ramps',
        'Old hill',
        HILL_LENGTH_MM,
        HILL_RISE_MM,
        'ramp',
        null,
      ),
      retired: true,
    },
    makeRiser(),
    makeStraight(
      'tunnel_portal',
      'Tunnel portal',
      'Portal',
      '108 mm',
      STRAIGHT_SHORT_MM,
      'tunnel',
    ),
    makeStraight(
      'tunnel_straight',
      'Tunnel straight',
      'Tunnel',
      '216 mm',
      STRAIGHT_LONG_MM,
      'tunnel',
    ),
    makeBuffer('buffer_stop', 'Buffer stop', 'Buffer', BUFFER_LEGACY_LENGTH_MM),
    makeBuffer('buffer_40', 'Buffer stop 40 mm', 'Buffer 40', BUFFER_LENGTH_MM),
    makeBuffer(
      'buffer_40_male',
      'Male buffer stop 40 mm',
      'Buffer M',
      BUFFER_LENGTH_MM,
      'male',
    ),
    makeTurntable(),
    makeStraight(
      'station_track',
      'Station track',
      'Station',
      '144 mm',
      STATION_TRACK_MM,
      'station',
    ),
    ...makeDestinations(),
    makeEngineShedTrack(),
    makeCargoCrane(),
    makeSawmill(),
  ];
}
