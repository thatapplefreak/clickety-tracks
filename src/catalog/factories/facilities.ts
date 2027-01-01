// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  CRANE_DEPTH_MM,
  CRANE_LANE_OFFSET_MM,
  CRANE_WIDTH_MM,
  ENGINE_SHED_TRACK_MM,
  RISER_HEIGHT_MM,
  SAWMILL_DEPTH_MM,
  SAWMILL_LOWER_INNER_Y_MM,
  SAWMILL_LOWER_Y_MM,
  SAWMILL_STUB_MM,
  SAWMILL_UPPER_LENGTH_MM,
  SAWMILL_UPPER_Y_MM,
  SAWMILL_WIDTH_MM,
  STRAIGHT_4IN_MM,
  STRAIGHT_MEDIUM_MM,
  STRAIGHT_SHORT_MM,
  TURNTABLE_SIZE_MM,
} from '../dimensions';
import { DEAD_END, type ConnectorDef, type PieceType, type RouteDef } from '../types';
import { connectorEnd, straightConnectors } from './shared';
import { makeStraight } from './straight-curve';

/**
 * 4-way turntable. Deck is 162 mm, matching the published mechanical
 * turntable size. `main` aligns east-west; `diverge` aligns north-south.
 */
export function makeTurntable(): PieceType {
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

export function makeEngineShedTrack(): PieceType {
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

export function makeCargoCrane(): PieceType {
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
export function makeSawmill(): PieceType {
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

/**
 * Buildings made in one piece with their track. What stands beside the track is in
 * `destinations.ts`.
 */
export function makeDestinations(): PieceType[] {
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
