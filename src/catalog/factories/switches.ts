// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  CURVE_ANGLE_RAD,
  CURVE_LARGE_CENTERLINE_RADIUS_MM,
  CURVE_SMALL_CENTERLINE_RADIUS_MM,
  SWITCH_SHORT_STRAIGHT_MM,
  SWITCH_STRAIGHT_MM,
  T_SWITCH_CENTERLINE_RADIUS_MM,
  T_SWITCH_LENGTH_MM,
} from '../dimensions';
import { type ConnectorDef, type PieceType, type RouteDef } from '../types';
import { connectorEnd } from './shared';

/**
 * Curved switch: a straight with a curve grafted on at the female (`stem`) end.
 * Right switch is the same geometry mirrored in y.
 */
export function makeCurvedSwitch(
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
 * BRIO T-switch (33463): a 216 mm straight with a 90° curve from each end to one branch
 * end in the middle, so a train can go between any two of its three ends. Source:
 * woodenrailway.info track T, inner radius about 88 mm. The ends follow a photo of the
 * loose toy: sockets on the stem and the branch, a peg on the far end of the straight.
 *
 * Its states name the two ends that are joined: `main` is the straight, `left` the curve
 * from the stem and `right` the curve from the main end.
 */
export function makeTSwitch(): PieceType {
  const half = T_SWITCH_LENGTH_MM / 2;
  const radius = T_SWITCH_CENTERLINE_RADIUS_MM;
  return {
    id: 'switch_t',
    name: 'T-Switch',
    shortName: 'T-switch',
    aka: '216 mm / 3-way',
    category: 'switch',
    connectors: [
      connectorEnd('stem', -half, 0, Math.PI, 'female'),
      connectorEnd('main', half, 0, 0, 'male'),
      connectorEnd('diverge', 0, radius, Math.PI / 2, 'female'),
    ],
    routes: [
      {
        id: 'main',
        from: 'stem',
        to: 'main',
        via: 'main',
        segments: [{ kind: 'line', x1: -half, y1: 0, x2: half, y2: 0 }],
      },
      {
        id: 'left',
        from: 'stem',
        to: 'diverge',
        via: 'left',
        segments: [
          {
            kind: 'arc',
            cx: -half,
            cy: radius,
            radius,
            startAngle: -Math.PI / 2,
            sweep: Math.PI / 2,
          },
        ],
      },
      {
        id: 'right',
        from: 'main',
        to: 'diverge',
        via: 'right',
        segments: [
          {
            kind: 'arc',
            cx: half,
            cy: radius,
            radius,
            startAngle: -Math.PI / 2,
            sweep: -Math.PI / 2,
          },
        ],
      },
    ],
    switchable: true,
    defaultSwitch: 'main',
  };
}

/**
 * The first T-switches: a straight with one 90° curve, in a left and a right hand. Kept
 * retired so old files still read; loading turns them into `switch_t`.
 */
export function makeOldTSwitch(side: 'left' | 'right'): PieceType {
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
    retired: true,
  };
}

/** Y switch: two short curves sharing a female stem. */
export function makeYSwitch(): PieceType {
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

export const LARGE_SWITCH = {
  length: SWITCH_STRAIGHT_MM,
  radius: CURVE_LARGE_CENTERLINE_RADIUS_MM,
};
export const SHORT_SWITCH = {
  length: SWITCH_SHORT_STRAIGHT_MM,
  radius: CURVE_SMALL_CENTERLINE_RADIUS_MM,
};

/** The switches whose branches end in sockets. */
export function makeSocketSwitches(): PieceType[] {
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
