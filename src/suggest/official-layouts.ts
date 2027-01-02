// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { ClassicSet } from './classic';
import type { UnlockAdd } from './types';

/** One piece of a run. Runs travel from socket `a` to peg `b` unless a step says so. */
export interface OfficialStep {
  typeId: string;
  flipped?: boolean;
  enter?: string;
  exit?: string;
  /** Lets another run start or end at this piece, written `name.end`. */
  name?: string;
}

/** Track laid end to end from a connector of the first piece, or of a named one. */
export interface OfficialRun {
  from: string;
  steps: OfficialStep[];
  /** Connector that the last piece joins, as in `from`. Left out for a dead end. */
  closes?: string;
  /** Sideways play taken up at the first piece, to keep two runs clear of each other. */
  shiftMm?: number;
}

/** Where a layout comes from. Links go to a page, never to an image. */
export interface OfficialSource {
  url: string;
  /** Date the page was last read, as YYYY-MM-DD. */
  checked: string;
}

/** A layout pictured by the maker for one boxed set, built from that set's track. */
export interface OfficialLayout extends ClassicSet {
  /** Catalog set ids that hold every piece of this layout. */
  setIds: string[];
  source: OfficialSource;
  /** True when a detail is not clear in the picture or had to change. `notes` says which. */
  unconfirmed?: boolean;
  notes?: string;
  first: OfficialStep;
  /**
   * The first piece is a switch where two ways round part. The built layout, ready-made
   * or suggested, sets it to send trains each way in turn, so its trains use all of the
   * loop.
   */
  alternateFirst?: boolean;
  /** Turn of the first piece in degrees, so the layout lies the way it is pictured. */
  turnDeg?: number;
  runs: OfficialRun[];
  /** A named bridge, and the end of the track below to draw to its middle. */
  under?: { bridge: string; track: string };
}

const CHECKED = '2027-01-01';
const WIKI = 'https://thomaswoodenrailway.fandom.com/wiki/';
const TRACK_ADVENTURE = 'https://trackadventure.co.uk/sets/';

const left = (typeId: string): OfficialStep => ({ typeId });
const right = (typeId: string): OfficialStep => ({ typeId, flipped: true });
const times = (step: OfficialStep, count: number): OfficialStep[] =>
  Array.from({ length: count }, () => step);

const UP: OfficialStep = { typeId: 'ramp_ascending' };
const DOWN: OfficialStep = { typeId: 'ramp_ascending', flipped: true };

/** Large-curve figure eight: two three-quarter lobes joined by a level run. */
const largeEight = (level: string[]): OfficialStep[] => [
  ...times(left('curve_large'), 6),
  ...level.map(left),
  ...times(right('curve_large'), 6),
];

/**
 * Spell out a run of track. `L` and `R` are short curves as seen when travelling, `l`
 * and `r` are large ones, and a digit is a straight of that many inches.
 */
function shortRun(code: string): OfficialStep[] {
  const pieces: Record<string, OfficialStep> = {
    L: left('curve_small'),
    R: right('curve_small'),
    l: left('curve_large'),
    r: right('curve_large'),
    '2': left('straight_2in'),
    '3': left('straight_half'),
    '4': left('straight_4in'),
    '6': left('straight_6in'),
    '8': left('straight_8in'),
  };
  return [...code].map((key) => {
    const step = pieces[key];
    if (!step) throw new Error(`Unknown track code ${key}`);
    return step;
  });
}

/** Go through a switch from its single end, or from a branch. */
const split = (typeId: string, exit: string, name: string): OfficialStep => ({
  typeId,
  enter: 'stem',
  exit,
  name,
});
const join = (typeId: string, enter: string, name: string): OfficialStep => ({
  typeId,
  enter,
  exit: 'stem',
  name,
});

type Entry = Omit<OfficialLayout, 'required' | 'source'> & { url: string };

function official({ url, ...entry }: Entry): OfficialLayout {
  return {
    ...entry,
    source: { url, checked: CHECKED },
    required: countPieces([entry.first, ...entry.runs.flatMap((run) => run.steps)]),
  };
}

function countPieces(steps: OfficialStep[]): UnlockAdd[] {
  const counts = new Map<string, number>();
  for (const { typeId } of steps) counts.set(typeId, (counts.get(typeId) ?? 0) + 1);
  return [...counts].map(([typeId, quantity]) => ({ typeId, quantity }));
}

const loop = (first: OfficialStep, steps: OfficialStep[]) => ({
  first,
  runs: [{ from: 'b', steps, closes: 'a' }],
});

const UP_AND_AROUND = {
  brandLabels: ['Thomas 5-in-1 Up and Around Set', 'Up and Around Sodor 5-in-1 Set'],
  setIds: ['thomas.lc98517'],
  url: `${WIKI}5-in-1_Up_and_Around_Set`,
};

const upAndAround = (
  id: string,
  shape: string,
  description: string,
  code: string,
  doubt: Pick<OfficialLayout, 'unconfirmed' | 'notes'> = {},
) =>
  official({
    ...UP_AND_AROUND,
    ...doubt,
    id: `official-up-around-${id}`,
    name: `Up and Around: ${shape}`,
    description,
    ...loop(left('bridge_stone'), shortRun(code)),
  });

/**
 * Layouts pictured on set boxes, instruction sheets, and maker product photos.
 *
 * Each uses only track from its set. A set whose picture needs a piece the catalog
 * does not have, or does not show how the track joins, is left out.
 */
export const OFFICIAL_LAYOUTS: OfficialLayout[] = [
  official({
    id: 'official-twin-circles',
    name: 'BRIO Classic Figure-8 Set layout',
    description: 'Two circles that touch at a curved crossing.',
    brandLabels: ['BRIO 33028 Classic Figure-8 Set', 'BRIO 33005 Bridge Starter Set'],
    setIds: ['brio.33028'],
    url: `${TRACK_ADVENTURE}brio-33028-classic-figure-8-set/`,
    first: left('crossing_curved'),
    runs: [
      { from: 'b', steps: times(left('curve_large'), 7), closes: 'a', shiftMm: 1 },
      { from: 'c', steps: times(left('curve_large'), 7), closes: 'd', shiftMm: -1 },
    ],
  }),
  official({
    id: 'official-freight-circle',
    name: 'Classic Freight Set layout',
    description: 'Circle with a siding that runs straight out to a buffer stop.',
    brandLabels: ['BRIO 33010 Classic Freight Set'],
    setIds: ['brio.33010'],
    url: `${TRACK_ADVENTURE}brio-33010-classic-freight-set/`,
    first: left('switch_right'),
    runs: [
      { from: 'diverge', steps: times(right('curve_large'), 7), closes: 'stem' },
      { from: 'main', steps: [left('straight_medium'), left('buffer_40')] },
    ],
  }),
  official({
    id: 'official-mountain-eight',
    name: 'Railway Starter Set A layout',
    description: 'Figure eight whose two ramps meet above the level track.',
    brandLabels: [
      'BRIO 33773 Railway Starter Set A',
      'BRIO 33106 Travel Explorer Set',
      'BRIO 33906 Animal Transport Set',
    ],
    setIds: ['brio.33773', 'brio.33106'],
    url: `${TRACK_ADVENTURE}brio-33773-railway-starter-a-set/`,
    notes: 'Leaves out the mountain that stands over the crossing. It holds no track.',
    ...loop(UP, [DOWN, ...largeEight(['straight_long', 'straight_long'])]),
  }),
  official({
    id: 'official-safari-eight',
    name: 'Animal Safari Set layout',
    description: 'Figure eight that crosses itself on a one-piece viaduct.',
    brandLabels: ['BRIO 33119 Animal Safari Set'],
    setIds: ['brio.33119'],
    url: `${TRACK_ADVENTURE}brio-33119-animal-safari-set/`,
    notes: 'The viaduct is mapped to the stone bridge, which has the same length.',
    ...loop(left('bridge_stone'), largeEight(['straight_long', 'straight_medium'])),
  }),
  official({
    id: 'official-lillabo-eight',
    name: 'LILLABO 20-piece set layout',
    description: 'Figure eight whose two ramps meet on a small bridge support.',
    brandLabels: ['IKEA LILLABO 20-piece basic train set'],
    setIds: ['ikea.lillabo.00320054'],
    url: 'https://www.ikea.com/us/en/p/lillabo-20-piece-basic-train-set-multicolor-00320054/',
    notes: 'Leaves out the plastic bridge support.',
    ...loop(UP, [
      DOWN,
      ...times(left('curve_ikea_large'), 6),
      ...times(left('straight_ikea_205'), 2),
      ...times(right('curve_ikea_large'), 6),
    ]),
  }),
  official({
    id: 'official-figure-8-set',
    name: 'Figure 8 Set layout',
    description: 'Figure eight of large curves that crosses itself on a stone bridge.',
    brandLabels: ['Thomas Figure 8 Set'],
    setIds: ['thomas.lc99505'],
    url: `${WIKI}Figure_8_Set`,
    ...loop(left('bridge_stone'), largeEight(['straight_6in', 'straight_8in'])),
  }),
  official({
    id: 'official-classic-figure-8',
    name: 'Thomas Classic Figure 8 Set layout',
    description: 'Figure eight with a shorter level run under its stone bridge.',
    brandLabels: ['Thomas Classic Figure 8 Set'],
    setIds: ['thomas.lc09802'],
    url: `${WIKI}Classic_Figure_8_Set`,
    ...loop(left('bridge_stone'), largeEight(['straight_6in', 'straight_6in'])),
  }),
  official({
    id: 'official-bridge-oval',
    name: 'Instant System Set No. 2 layout',
    description: 'Oval with a stone bridge on one side and two straights on the other.',
    brandLabels: ['Thomas Instant System Set No. 2'],
    setIds: ['thomas.lc99502'],
    url: `${WIKI}Instant_System_Set_No._2_(1996)`,
    ...loop(left('bridge_stone'), [
      ...times(left('curve_large'), 4),
      ...times(left('straight_8in'), 2),
      ...times(left('curve_large'), 4),
    ]),
  }),
  official({
    id: 'official-fuel-delivery-eight',
    name: 'Fuel Delivery Figure 8 Set layout',
    description: 'Compact figure eight with a short straight in each lobe.',
    brandLabels: ["Thomas Percy's Fuel Delivery Figure 8 Set"],
    setIds: ['thomas.lc98528'],
    url: `${WIKI}Percy's_Fuel_Delivery_Figure_8_Set`,
    ...loop(left('bridge_stone'), shortRun('RRRR4RR8LL4LLLL')),
  }),
  official({
    id: 'official-oval-starter',
    name: 'Oval Starter Set layout',
    description: 'Starter oval with one 3 inch straight on each side.',
    brandLabels: ['Thomas Oval Starter Set', 'Thomas Wooden Railway Starter Set'],
    setIds: ['thomas.fisher.y4419', 'thomas.fisher.y5854'],
    url: `${WIKI}Oval_Starter_Set`,
    ...loop(left('straight_half'), [
      ...times(left('curve_large'), 4),
      left('straight_half'),
      ...times(left('curve_large'), 4),
    ]),
  }),
  official({
    id: 'official-watermill-loop',
    name: 'Steaming Around Sodor layout',
    description: 'Oval that climbs over one ramp pair, with level track opposite.',
    brandLabels: ['Thomas Steaming Around Sodor'],
    setIds: ['thomas.bdg59'],
    url: `${WIKI}Steaming_Around_Sodor_(2014)`,
    unconfirmed: true,
    notes:
      'The photo shows the shape, but not clearly where the 3 inch straight goes. It is placed between the two 8 inch straights.',
    ...loop(UP, [
      DOWN,
      ...times(left('curve_large'), 4),
      left('straight_8in'),
      left('straight_half'),
      left('straight_8in'),
      ...times(left('curve_large'), 4),
    ]),
  }),
  upAndAround(
    'figure-8',
    'Figure 8',
    'Compact figure eight over a stone bridge, with a kink in one lobe.',
    'LLLL4LL6RLRRRRRR',
    {
      unconfirmed: true,
      notes:
        'The kink is two curves nearer the bridge than in the photo. In the pictured order the level run touches the side of the bridge opening, whose width here is an estimate.',
    },
  ),
  upAndAround(
    'bean',
    'Bean',
    'Loop that dips in toward its bridge between two round ends.',
    'RRRRRRLL4LRRRRR6',
  ),
  upAndAround(
    'oblong',
    'Oblong',
    'Long loop with a dip in one side and a bridge on the other.',
    'LRRRR6RRLLRR4RRR',
  ),
  upAndAround(
    'cloud',
    'Cloud',
    'Loop with a hump opposite the bridge.',
    '6RRRRLLRR4RLRRRR',
  ),
  upAndAround(
    'curved',
    'Curved',
    'Loop that bends around on itself below the bridge.',
    'RRRRRRLLL6RRRR4R',
  ),
  official({
    id: 'official-mail-delivery',
    name: "Harold's Mail Delivery Set layout",
    description:
      'Three joined loops around two Y switches that face each other, with a stone bridge.',
    brandLabels: ["Thomas Harold's Mail Delivery Set"],
    setIds: ['thomas.lc99559'],
    url: `${WIKI}Harold's_Mail_Delivery_Set`,
    notes:
      'The mail station stands beside the 4 inch straight, as in later copies of the set.',
    first: left('switch_y'),
    turnDeg: 135,
    runs: [
      {
        from: 'left',
        steps: [
          left('straight_2in'),
          { ...left('bridge_stone'), name: 'bridge' },
          ...shortRun('2RRRR23R'),
          join('switch_y_sockets', 'left', 'join'),
          { ...left('straight_6in'), name: 'low' },
          ...shortRun('3LL24LLL'),
        ],
        closes: 'stem',
      },
      { from: 'right', steps: shortRun('2LL3L'), closes: 'join.right' },
    ],
    under: { bridge: 'bridge', track: 'low.b' },
  }),
  official({
    id: 'official-edward-great',
    name: 'Edward the Great Set layout',
    description:
      'Loop with a second way round under a stone bridge, and a siding to a buffer stop.',
    brandLabels: ['Thomas Edward the Great Set'],
    setIds: ['thomas.lc99563'],
    url: `${WIKI}Edward_the_Great_Set`,
    unconfirmed: true,
    notes:
      'Follows the track plan, which shows two switches with sockets on the branches. The contents list names only one.',
    first: left('switch_right_short_sockets'),
    alternateFirst: true,
    turnDeg: 90,
    runs: [
      {
        from: 'stem',
        steps: [
          ...shortRun('2L4L44'),
          join('switch_left_short_sockets', 'main', 'siding'),
          ...shortRun('LL'),
          split('switch_left_short', 'main', 'split'),
          ...shortRun('LL'),
          { ...left('bridge_stone'), name: 'bridge' },
          ...shortRun('L'),
        ],
        closes: 'diverge',
      },
      {
        from: 'split.diverge',
        steps: [
          ...shortRun('L3R'),
          { ...right('curve_small'), name: 'low' },
          ...shortRun('LL4LL'),
        ],
        closes: 'main',
      },
      {
        from: 'siding.diverge',
        steps: [
          { typeId: 'curve_small', enter: 'b', exit: 'a' },
          { typeId: 'straight_8in', enter: 'b', exit: 'a' },
          left('buffer_40_male'),
        ],
      },
    ],
    under: { bridge: 'bridge', track: 'low.b' },
  }),
  official({
    id: 'official-stories-of-sodor',
    name: 'Stories of Sodor Set layout',
    description: 'Loop with a shorter way round inside it.',
    brandLabels: ['Thomas Stories of Sodor Set'],
    setIds: ['thomas.lc09733'],
    url: `${WIKI}Stories_of_Sodor_Set`,
    first: left('switch_left_short_sockets'),
    turnDeg: -90,
    runs: [
      {
        from: 'stem',
        steps: [
          ...shortRun('RR4'),
          split('switch_right_short', 'main', 'split'),
          ...shortRun('4RR4RR444RR'),
        ],
        closes: 'main',
      },
      { from: 'split.diverge', steps: shortRun('RRR4R'), closes: 'diverge' },
    ],
  }),
  official({
    id: 'official-60th-anniversary',
    name: '60th Anniversary Set layout',
    description:
      'Loop that climbs over the Knapford bridge, with a lower loop that passes under it.',
    brandLabels: ['Thomas 60th Anniversary Set', 'Thomas and Henry Steam Around Sodor'],
    setIds: ['thomas.lc99520'],
    url: `${WIKI}60th_Anniversary_Set`,
    notes:
      'The Knapford bridge is mapped to the arch bridge deck, and the track in the Stop and Go Station to a 4 inch straight.',
    first: left('switch_left_short'),
    alternateFirst: true,
    turnDeg: -45,
    runs: [
      {
        from: 'diverge',
        steps: [
          UP,
          left('bridge_tied_arch'),
          DOWN,
          ...shortRun('8LLL3L48444L'),
          join('switch_right_short_sockets', 'main', 'join'),
          ...shortRun('LL'),
        ],
        closes: 'stem',
      },
      { from: 'main', steps: shortRun('23LLLl4l'), closes: 'join.diverge' },
    ],
  }),
  official({
    id: 'official-jeremy-airfield',
    name: 'Jeremy and the Airfield Set layout',
    description:
      'Large loop with a raised bridge, and a second way round that passes under it.',
    brandLabels: ['Thomas Jeremy and the Airfield Set'],
    setIds: ['thomas.lc99569'],
    url: `${WIKI}Jeremy_and_the_Airfield_Set`,
    unconfirmed: true,
    notes:
      'Follows the track plan. The contents list has one more 4 inch and one fewer 6 inch straight, and a 2 inch one that the plan does not use. The bridge length is an estimate.',
    first: left('switch_right_short'),
    turnDeg: 90,
    runs: [
      {
        from: 'main',
        steps: [
          ...shortRun('R4R6RrLL64R'),
          join('switch_left_short_sockets', 'diverge', 'join'),
          ...shortRun('6RR46684RR46'),
        ],
        closes: 'stem',
      },
      {
        from: 'diverge',
        steps: [
          ...shortRun('R'),
          UP,
          left('bridge_double_suspension'),
          DOWN,
          ...shortRun('RR'),
        ],
        closes: 'join.main',
      },
    ],
  }),
];
