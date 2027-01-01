import {
  CROSSING_ARM_MM,
  CURVE_ANGLE_RAD,
  CURVE_LARGE_CENTERLINE_RADIUS_MM,
  CURVE_SMALL_CENTERLINE_RADIUS_MM,
  RAMP_LENGTH_MM,
  RAMP_RISE_MM,
  STRAIGHT_LONG_MM,
  STRAIGHT_MEDIUM_MM,
  STRAIGHT_MINI_MM,
  STRAIGHT_SHORT_MM,
  SWITCH_STRAIGHT_MM,
} from './dimensions';
import type { ConnectorDef, PathSeg, PieceType, RouteDef } from './types';

function connectorEnd(
  id: string,
  x: number,
  y: number,
  heading: number,
  gender: ConnectorDef['gender'],
  z = 0,
  pitch = 0,
): ConnectorDef {
  return { id, x, y, z, heading, pitch, gender };
}

function straightConnectors(
  lengthMm: number,
  genderA: ConnectorDef['gender'] = 'female',
  genderB: ConnectorDef['gender'] = 'male',
  zA = 0,
  zB = 0,
  pitch = 0,
): ConnectorDef[] {
  const half = lengthMm / 2;
  return [
    connectorEnd('a', -half, 0, Math.PI, genderA, zA, pitch),
    connectorEnd('b', half, 0, 0, genderB, zB, pitch),
  ];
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
): PieceType {
  return {
    id,
    name,
    shortName,
    aka,
    category: 'straight',
    connectors: straightConnectors(lengthMm),
    routes: [straightRoute(lengthMm)],
    switchable: false,
  };
}

/**
 * Build a 45° curve whose local origin is the midpoint of the two connectors.
 * `turn` is the direction of travel when going from connector `a` to `b`.
 */
function makeCurve(
  id: string,
  name: string,
  shortName: string,
  radius: number,
  turn: 'left' | 'right',
): PieceType {
  const sweep = turn === 'left' ? CURVE_ANGLE_RAD : -CURVE_ANGLE_RAD;
  // Start at the bottom of the circle so a left curve sits above the x axis.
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

  return {
    id,
    name,
    shortName,
    category: 'curve',
    connectors,
    routes: [{ id: 'through', from: 'a', to: 'b', via: 'through', segments }],
    switchable: false,
  };
}

/**
 * Left curved switch: 144 mm straight with a large curve grafted on at the
 * female (`stem`) end. Right switch is the same geometry mirrored in y.
 */
function makeCurvedSwitch(side: 'left' | 'right'): PieceType {
  const length = SWITCH_STRAIGHT_MM;
  const half = length / 2;
  const radius = CURVE_LARGE_CENTERLINE_RADIUS_MM;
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
    id: side === 'left' ? 'switch_left' : 'switch_right',
    name: side === 'left' ? 'Left switch' : 'Right switch',
    shortName: side === 'left' ? 'Switch L' : 'Switch R',
    category: 'switch',
    connectors,
    routes: [mainRoute, divergeRoute],
    switchable: true,
    defaultSwitch: 'main',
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
      // Adjacent arms use opposite genders so a figure-8 lobe can leave one
      // arm and return on the neighbour with a normal male/female chain.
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

function makeAdapter(
  id: string,
  name: string,
  shortName: string,
  gender: ConnectorDef['gender'],
): PieceType {
  return {
    id,
    name,
    shortName,
    aka: '54 mm',
    category: 'adapter',
    connectors: straightConnectors(STRAIGHT_MINI_MM, gender, gender),
    routes: [straightRoute(STRAIGHT_MINI_MM)],
    switchable: false,
  };
}

function makeBuffer(): PieceType {
  const lengthMm = STRAIGHT_MINI_MM;
  const half = lengthMm / 2;
  return {
    id: 'buffer_stop',
    name: 'Buffer stop',
    shortName: 'Buffer',
    aka: 'bumper',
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

function makeRamp(): PieceType {
  const half = RAMP_LENGTH_MM / 2;
  const pitch = Math.atan2(RAMP_RISE_MM, RAMP_LENGTH_MM);
  return {
    id: 'ramp_ascending',
    name: 'Ascending ramp',
    shortName: 'Ramp',
    aka: `rises ${RAMP_RISE_MM} mm`,
    category: 'ramp',
    connectors: straightConnectors(
      RAMP_LENGTH_MM,
      'female',
      'male',
      0,
      RAMP_RISE_MM,
      pitch,
    ),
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
    riseMm: RAMP_RISE_MM,
  };
}

export function buildPieceTypes(): PieceType[] {
  return [
    makeStraight('straight_long', 'Long straight', 'Long', '~8 in', STRAIGHT_LONG_MM),
    makeStraight(
      'straight_medium',
      'Medium straight',
      'Medium',
      '~6 in',
      STRAIGHT_MEDIUM_MM,
    ),
    makeStraight('straight_short', 'Short straight', 'Short', '~4 in', STRAIGHT_SHORT_MM),
    makeStraight('straight_mini', 'Mini straight', 'Mini', '~2 in', STRAIGHT_MINI_MM),
    makeCurve(
      'curve_large',
      'Large curve',
      'Large curve',
      CURVE_LARGE_CENTERLINE_RADIUS_MM,
      'left',
    ),
    makeCurve(
      'curve_small',
      'Small curve',
      'Small curve',
      CURVE_SMALL_CENTERLINE_RADIUS_MM,
      'left',
    ),
    makeCurvedSwitch('left'),
    makeCurvedSwitch('right'),
    makeYSwitch(),
    makeCrossing('crossing', '4-way crossing (108 mm)', 'Crossing', CROSSING_ARM_MM),
    makeCrossing('crossing_116', '4-way crossing (116 mm)', 'Cross 116', 116),
    makeAdapter('adapter_male_male', 'Male-male adapter', 'M-M adapter', 'male'),
    makeAdapter(
      'adapter_female_female',
      'Female-female adapter',
      'F-F adapter',
      'female',
    ),
    makeRamp(),
    makeBuffer(),
  ];
}
