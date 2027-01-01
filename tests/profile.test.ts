import { describe, expect, it } from 'vitest';
import {
  HILL_ARCH_RISE_MM,
  HILL_LENGTH_MM,
  HILL_RAMP_LENGTH_MM,
  HILL_RAMP_RISE_MM,
  HILL_RISE_MM,
  RAMP_RISE_MM,
  STONE_BRIDGE_RISE_MM,
} from '../src/catalog/dimensions';
import { geometryOf } from '../src/catalog/geometry';
import { worldConnectors } from '../src/geometry/pose';
import { profileHeight, profilePitch } from '../src/geometry/profile';
import { emptyCollection, usageRows } from '../src/layout/collection';
import { rebuildConnections } from '../src/layout/connections';
import {
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { isSupported, pieceHeightMm } from '../src/layout/elevation';
import { unusedConnectors } from '../src/layout/graph';
import { makePlacedPiece } from '../src/layout/piece';
import { findSnap } from '../src/layout/snap';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../src/layout/types';
import { validateLayout } from '../src/layout/validate';
import { pieceSamples } from '../src/suggest/validate';
import { localHeightAt, pitchAt } from '../src/geometry/elevatedRoute';
import { advanceTrain, createTrainOnLayout, poseOnTrain } from '../src/train/follower';
import { atOpenEnd } from '../src/train/wreck';
import { overuseWarnings, paletteRows } from '../src/ui/palette-model';

const ramp = { startMm: 0, endMm: 64 };
const hill = { startMm: 0, endMm: 0, peakMm: 36 };
const shares = Array.from({ length: 101 }, (_, i) => i / 100);

describe('side profiles', () => {
  it('climbs a ramp as an S-curve, level at both ends', () => {
    const heights = shares.map((t) => profileHeight(ramp, t));
    expect(heights[0]).toBe(0);
    expect(heights.at(-1)).toBe(64);
    heights.slice(1).forEach((z, i) => expect(z).toBeGreaterThan(heights[i]!));
    expect(profilePitch(ramp, 0, 216)).toBe(0);
    expect(profilePitch(ramp, 1, 216)).toBeCloseTo(0);
    // Below the straight line in the first half and above it in the second.
    expect(profileHeight(ramp, 0.25)).toBeLessThan(16);
    expect(profileHeight(ramp, 0.75)).toBeGreaterThan(48);
  });

  it('goes up and back down a hill, level at the ends and the top', () => {
    expect(profileHeight(hill, 0)).toBe(0);
    expect(profileHeight(hill, 0.5)).toBe(36);
    expect(profileHeight(hill, 1)).toBe(0);
    for (const t of [0, 0.5, 1]) expect(profilePitch(hill, t, 216)).toBeCloseTo(0);
    expect(profilePitch(hill, 0.25, 216)).toBeCloseTo(-profilePitch(hill, 0.75, 216));
  });

  it.each([
    ['ramp', ramp],
    ['hill', hill],
    ['hill arch', { startMm: 18, endMm: 18, peakMm: 27, steepJoint: true }],
    ['hill ramp', { startMm: 0, endMm: 18, steepJoint: true }],
    ['hill ramp down', { startMm: 18, endMm: 0, steepJoint: true }],
  ])('has a pitch that matches the heights of a %s', (_name, profile) => {
    for (const t of shares.slice(1, -1)) {
      const climb = profileHeight(profile, t + 1e-4) - profileHeight(profile, t - 1e-4);
      expect(Math.tan(profilePitch(profile, t, 216))).toBeCloseTo(
        climb / (2e-4 * 216),
        2,
      );
    }
  });
});

describe('hill pieces', () => {
  const place = (typeId: string, id: string, x: number, pose = {}) =>
    makePlacedPiece(typeId, { id, x, y: 0, ...pose });
  const arch = place('ramp_hill_arch', 'hill', 0);
  const bumpEnd = HILL_LENGTH_MM / 2 + HILL_RAMP_LENGTH_MM;
  /** Flat track, a ramp, the hill, a ramp, and flat track, as in a loop. */
  const bump = [
    place('straight_long', 'before', -bumpEnd - 108),
    place('ramp_hill_end_female', 'up', -bumpEnd + 36),
    arch,
    place('ramp_hill_end', 'down', bumpEnd - 36, { rotation: Math.PI }),
    place('straight_long', 'after', bumpEnd + 108),
  ];
  const top = HILL_RAMP_RISE_MM + HILL_ARCH_RISE_MM;
  const layoutOf = (pieces: PlacedPiece[]): Layout => ({
    ...emptyLayout('Hill'),
    pieces,
    connections: rebuildConnections(pieces),
  });

  it('has a hill with two sockets, and ramps with a peg for them', () => {
    const endsOf = (piece: PlacedPiece) =>
      worldConnectors(piece, geometryOf(piece)).map((end) => [end.gender, end.z]);
    expect(endsOf(arch)).toEqual([
      ['female', HILL_RAMP_RISE_MM],
      ['female', HILL_RAMP_RISE_MM],
    ]);
    expect(endsOf(place('ramp_hill_end', 'ramp', 0))).toEqual([
      ['male', 0],
      ['male', HILL_RAMP_RISE_MM],
    ]);
    expect(endsOf(place('ramp_hill_end_female', 'ramp', 0))).toEqual([
      ['female', 0],
      ['male', HILL_RAMP_RISE_MM],
    ]);
    expect(pieceHeightMm(arch)).toBe(top);
    expect(Math.max(...pieceSamples(arch).map((at) => at.z))).toBeGreaterThan(top - 1);
    expect(isSupported(layoutOf([arch]), arch)).toBe(true);
  });

  it('builds a bump that joins flat track, with nothing to report inside it', () => {
    const layout = layoutOf(bump);
    expect(layout.connections).toHaveLength(4);
    const codes = validateLayout(layout).map((issue) => issue.code);
    expect(codes).toEqual(['open_end', 'open_end']);
    const male = layoutOf([place('ramp_hill_end', 'up', -bumpEnd + 36), arch, bump[3]!]);
    expect(male.connections).toHaveLength(2);
    expect(
      unusedConnectors(male).map(
        ({ pieceId }) => male.pieces.find((piece) => piece.id === pieceId)!.typeId,
      ),
    ).toEqual(['ramp_hill_end', 'ramp_hill_end']);
  });

  it.each([
    ['a hill between its ramps', bump],
    [
      'a stone bridge between straights',
      [
        place('straight_long', 'before', -288),
        place('bridge_stone', 'bridge', 0),
        place('straight_long', 'after', 288),
      ],
    ],
    [
      'ramps up to and down from a bridge',
      [
        place('straight_long', 'before', -432),
        place('ramp_ascending', 'up', -216),
        place('bridge_arch', 'bridge', 0, { z: RAMP_RISE_MM }),
        place('ramp_ascending', 'down', 216, { flipped: true }),
        place('straight_long', 'after', 432),
      ],
    ],
  ])('has no step or kink in the track over %s', (_name, pieces) => {
    const layout = layoutOf(pieces);
    expect(layout.connections).toHaveLength(pieces.length - 1);
    const step = 1;
    let train = { ...createTrainOnLayout(layout)!, pieceId: 'before', distanceMm: 0 };
    const heights: number[] = [];
    while (!atOpenEnd(layout, train)) {
      heights.push(poseOnTrain(layout, train)!.z);
      train = advanceTrain(layout, train, step);
    }
    expect(train.pieceId).toBe('after');
    const slopes = heights.slice(1).map((z, i) => (z - heights[i]!) / step);
    const bends = slopes.slice(1).map((slope, i) => Math.abs(slope - slopes[i]!));
    expect(Math.max(...heights)).toBeGreaterThan(top - 0.1);
    expect(heights.at(-1)).toBeCloseTo(0);
    expect(Math.max(...slopes.map(Math.abs))).toBeLessThan(0.56);
    expect(Math.max(...bends)).toBeLessThan(0.02);
  });

  it('meets its ramps at the same slope', () => {
    const slopes = [
      [bump[1]!, 1],
      [arch, 0],
      [arch, 1],
      [bump[3]!, 1],
    ] as const;
    const [up, start, end, down] = slopes.map(([piece, t]) => pitchAt(piece, t));
    expect(up).toBeGreaterThan(0.4);
    expect(start).toBeCloseTo(up!);
    expect(end).toBeCloseTo(-up!);
    // The second ramp is turned round, so it climbs towards the hill too.
    expect(down).toBeCloseTo(up!);
  });

  it('goes down a flipped end ramp', () => {
    const down = place('ramp_hill_end', 'ramp', 0, { flipped: true });
    const heights = [0, 0.5, 1].map((t) => localHeightAt(down, t));
    expect(heights).toEqual([HILL_RAMP_RISE_MM, HILL_RAMP_RISE_MM / 4, 0]);
    expect(pitchAt(down, 1)).toBeCloseTo(0);
    expect(pitchAt(down, 0)).toBeLessThan(-0.4);
  });

  it('keeps its shape through a save', () => {
    const doc = createWorkspace(layoutOf(bump));
    const saved = parseWorkspace(JSON.parse(serializeWorkspace(doc)));
    expect(saved.layouts[0]!.pieces.map((piece) => piece.geometry)).toEqual(
      bump.map((piece) => piece.geometry),
    );
    expect(saved.layouts[0]!.connections).toHaveLength(4);
  });

  it('does not snap a hill to flat track, which would sink it into the table', () => {
    const flat = place('straight_long', 'flat', 0);
    const near = place('ramp_hill_arch', 'moving', HILL_LENGTH_MM + 4);
    expect(findSnap(near, [flat], [])).toBeNull();
    const ramp = place('ramp_hill_end', 'ramp', HILL_LENGTH_MM / 2 + 40, {
      rotation: Math.PI,
    });
    expect(findSnap(ramp, [arch], [])?.movingConnectorId).toBe('b');
  });

  it('still loads the first hill, but does not offer it', () => {
    const old = place('ramp_hill', 'old', 0);
    const next = place('straight_long', 'next', 216);
    const doc = createWorkspace(layoutOf([old, next]));
    const raw = JSON.parse(serializeWorkspace(doc)) as WorkspaceDocument;
    // As it was saved before hills had end ramps.
    const geometry = raw.catalog!.pieces.ramp_hill!;
    geometry.name = 'Hill';
    delete geometry.underpass;
    const layout = parseWorkspace(raw).layouts[0]!;
    const loaded = layout.pieces[0]!;
    expect(layout.connections).toHaveLength(1);
    expect(pieceHeightMm(loaded)).toBe(HILL_RISE_MM);
    expect(loaded.geometry.connectors.map((end) => [end.gender, end.z])).toEqual([
      ['female', 0],
      ['male', 0],
    ]);
    const train = { ...createTrainOnLayout(layout)!, pieceId: 'old', distanceMm: 108 };
    expect(poseOnTrain(layout, train)!.z).toBeCloseTo(HILL_RISE_MM);

    const query = { search: '', category: 'ramp', ownedOnly: false } as const;
    const collection = emptyCollection();
    const offered = paletteRows(layout, collection, query).map((row) => row.piece.id);
    expect(offered).toEqual([
      'ramp_ascending',
      'ramp_end',
      'ramp_hill_arch',
      'ramp_hill_end',
      'ramp_hill_end_female',
    ]);
    const over = overuseWarnings(layout, collection).map((row) => row.piece.id);
    expect(over).toEqual(['straight_long', 'ramp_hill']);
    expect(usageRows(collection, layout)).toContainEqual(
      expect.objectContaining({ typeId: 'ramp_hill', used: 1 }),
    );
    expect(usageRows(collection, emptyLayout())).not.toContainEqual(
      expect.objectContaining({ typeId: 'ramp_hill' }),
    );
  });

  it('has room for track under a stone bridge', () => {
    const bridge = makePlacedPiece('bridge_stone', { id: 'bridge', x: 0, y: 0 });
    const under = makePlacedPiece('straight_long', { x: 0, y: 0, rotation: Math.PI / 2 });
    const pieces = [bridge, under];
    const issues = validateLayout({
      ...emptyLayout('Under'),
      pieces,
      connections: rebuildConnections(pieces),
    });
    expect(pieceHeightMm(bridge)).toBe(STONE_BRIDGE_RISE_MM);
    expect(issues.filter((issue) => issue.code === 'overlap')).toEqual([]);
  });
});

it('curves a saved ramp that recorded a straight climb', () => {
  const old = makePlacedPiece('ramp_ascending', { id: 'ramp', x: 0, y: 0 });
  for (const end of old.geometry.connectors) end.pitch = Math.atan2(64, 216);
  const layout = { ...emptyLayout('Old'), pieces: [old] };
  const train = { ...createTrainOnLayout(layout)!, distanceMm: 54 };
  expect(poseOnTrain(layout, train)!.z).toBeLessThan(RAMP_RISE_MM / 4);
  expect(worldConnectors(old, old.geometry).map((end) => end.z)).toEqual([
    0,
    RAMP_RISE_MM,
  ]);
});
