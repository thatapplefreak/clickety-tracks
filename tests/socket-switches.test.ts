// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { describe, expect, it } from 'vitest';
import {
  expandCatalogSet,
  listCatalogProducts,
  matchCatalogQuery,
} from '../src/catalog/api';
import { getPieceType, listPieceTypes } from '../src/catalog/catalog';
import { setSwitch, toggleSwitch } from '../src/commands/workspace';
import { defaultCollection, quantityOf } from '../src/layout/collection';
import { rebuildConnections } from '../src/layout/connections';
import { createWorkspace, emptyLayout, parseWorkspace } from '../src/layout/document';
import {
  chooseRoute,
  facingBranches,
  nextAlternateState,
  trailingSwitchState,
} from '../src/layout/graph';
import { makePlacedPiece } from '../src/layout/piece';
import { validateLayout } from '../src/layout/validate';
import { DESTINATION_LAYOUTS } from '../src/presets/destinations';
import { createTrackMesh, trackBodyMaterial } from '../src/render3d/trackMesh';
import { createTrainsOnLayout } from '../src/train/follower';
import { paletteRows } from '../src/ui/palette-model';
import { thumbMarkupSummary } from '../src/ui/thumbs';
import { Table, TrackLayer } from './train-layouts';

const PAIRS = [
  { id: 'switch_left_sockets', base: 'switch_left', branches: ['main', 'diverge'] },
  { id: 'switch_right_sockets', base: 'switch_right', branches: ['main', 'diverge'] },
  {
    id: 'switch_left_short_sockets',
    base: 'switch_left_short',
    branches: ['main', 'diverge'],
  },
  {
    id: 'switch_right_short_sockets',
    base: 'switch_right_short',
    branches: ['main', 'diverge'],
  },
  { id: 'switch_y_sockets', base: 'switch_y', branches: ['left', 'right'] },
] as const;

describe('switches with socket branches', () => {
  it.each(PAIRS)('$id has a peg on its single end and two sockets', (pair) => {
    const genders = (typeId: string) =>
      Object.fromEntries(
        getPieceType(typeId).connectors.map((end) => [end.id, end.gender]),
      );
    const [one, two] = pair.branches;
    expect(genders(pair.id)).toEqual({ stem: 'male', [one]: 'female', [two]: 'female' });
    expect(genders(pair.base)).toEqual({ stem: 'female', [one]: 'male', [two]: 'male' });
  });

  it.each(PAIRS)('$id is the same shape as $base', ({ id, base }) => {
    const [type, like] = [getPieceType(id), getPieceType(base)];
    expect(type.routes).toEqual(like.routes);
    expect(type.defaultSwitch).toBe(like.defaultSwitch);
    const places = (piece: typeof type) =>
      piece.connectors.map(({ gender: _gender, ...place }) => place);
    expect(places(type)).toEqual(places(like));
  });

  it.each(PAIRS)('$id joins pegs at its branches and a socket at its stem', (pair) => {
    for (const branch of pair.branches) {
      const track = new TrackLayer();
      track.first('sw', pair.id);
      track.add('in', 'straight_short', `sw.${branch}`, 'b');
      track.add('out', 'straight_short', 'sw.stem', 'a');
      expect(rebuildConnections(track.pieces)).toHaveLength(2);
      // Turned round, the same straights offer socket to socket and peg to peg.
      const wrong = new TrackLayer();
      wrong.first('sw', pair.id);
      wrong.add('in', 'straight_short', `sw.${branch}`, 'a');
      wrong.add('out', 'straight_short', 'sw.stem', 'b');
      expect(rebuildConnections(wrong.pieces)).toHaveLength(0);
    }
  });

  it.each(PAIRS)('$id faces $base with no adapter', ({ id, base, branches }) => {
    const track = new TrackLayer();
    track.first('a', base);
    track.add('b', id, `a.${branches[0]}`, branches[0]);
    const [joint] = rebuildConnections(track.pieces);
    expect([joint?.aConnectorId, joint?.bConnectorId]).toEqual([
      branches[0],
      branches[0],
    ]);
  });

  it.each(PAIRS)('$id sends and springs like any switch', ({ id, branches }) => {
    const [one, two] = branches;
    const piece = makePlacedPiece(id, { id: 'sw', x: 0, y: 0 });
    for (const state of branches) {
      const set = { ...piece, switchState: state };
      expect(chooseRoute(set, 'stem')?.route.id).toBe(state);
      expect(trailingSwitchState(piece, state)).toBe(state);
    }
    expect(facingBranches(piece, 'stem').map((item) => item.state)).toEqual([one, two]);
    expect(nextAlternateState({ ...piece, switchState: one })).toBe(two);
    expect(nextAlternateState({ ...piece, switchState: two })).toBe(one);

    const doc = createWorkspace({ ...emptyLayout('Test'), pieces: [piece] });
    const stateOf = (next: typeof doc) => next.layouts[0]!.pieces[0]!.switchState;
    expect(stateOf(toggleSwitch(doc, 'sw'))).toBe(two);
    expect(stateOf(setSwitch(doc, 'sw', two))).toBe(two);
    expect(() => setSwitch(doc, 'sw', one === 'left' ? 'main' : 'left')).toThrow(
      'cannot use state',
    );
    const saved = JSON.parse(JSON.stringify(setSwitch(doc, 'sw', two))) as unknown;
    const [loaded] = parseWorkspace(saved).layouts;
    expect(loaded!.pieces[0]).toMatchObject({ typeId: id, switchState: two });
  });

  it.each(PAIRS)('draws $id with one peg and two sockets', ({ id, base }) => {
    expect(thumbMarkupSummary(getPieceType(id))).toMatchObject({ male: 1, female: 2 });
    const parts = (typeId: string) =>
      createTrackMesh(makePlacedPiece(typeId, { x: 0, y: 0 }), trackBodyMaterial())
        .children.length;
    // A body, then two parts for each peg and one for each socket.
    expect(parts(id)).toBe(1 + 2 + 2);
    expect(parts(base)).toBe(1 + 2 * 2 + 1);
  });

  it('offers them in the palette and the collection', () => {
    const collection = defaultCollection();
    const query = { search: 'socket', category: 'switch', ownedOnly: false } as const;
    const rows = paletteRows(emptyLayout('Test'), collection, query);
    expect(rows.map((row) => row.piece.id)).toEqual(
      expect.arrayContaining(PAIRS.map((pair) => pair.id)),
    );
    for (const { id } of PAIRS) {
      expect(collection.products.some((item) => item.typeId === id)).toBe(true);
      expect(quantityOf(collection, id)).toBe(0);
    }
    const names = listPieceTypes().map((piece) => piece.shortName);
    expect(new Set(names).size).toBe(names.length);
  });

  it('maps the real products and packs to them', () => {
    const typeOf = (id: string) =>
      listCatalogProducts().find((product) => product.id === id)?.typeId;
    expect(typeOf('thomas.fisher.bhv84')).toBe('switch_left_short_sockets');
    expect(typeOf('thomas.fisher.bhv87')).toBe('switch_left_sockets');
    expect(typeOf('thomas.fisher.bhv88')).toBe('switch_y_sockets');
    expect(typeOf('thomas.fisher.bhv89')).toBe('switch_y');
    expect(typeOf('ikea.lillabo.y1')).toBe('switch_y_sockets');
    expect(matchCatalogQuery('BHV88').typeId).toBe('switch_y_sockets');
    // Plain names still mean the usual switches.
    expect(matchCatalogQuery('switch_left').typeId).toBe('switch_left');
    expect(matchCatalogQuery('Y switch').typeId).toBe('switch_y');
    const count = (setId: string, typeId: string) =>
      expandCatalogSet(setId).find((piece) => piece.typeId === typeId)?.quantity;
    expect(count('thomas.lc09808', 'switch_left_short')).toBe(1);
    expect(count('thomas.lc09808', 'switch_left_short_sockets')).toBe(1);
    expect(count('thomas.lc99949', 'switch_left_sockets')).toBe(1);
    expect(count('thomas.fisher.ffr59', 'switch_y_sockets')).toBe(1);
    expect(count('ikea.lillabo.10320077', 'switch_y_sockets')).toBe(2);
  });

  it('joins facing switches without an adapter in the new destination layouts', () => {
    for (const id of ['knapford-station', 'quarry-line', 'tidmouth-sheds']) {
      const layout = DESTINATION_LAYOUTS.find((item) => item.id === id)!.build();
      expect(validateLayout(layout)).toEqual([]);
      const socket = layout.pieces.filter((piece) => piece.typeId.endsWith('_sockets'));
      expect(socket, id).toHaveLength(1);
      const joints = layout.connections.filter((joint) =>
        [joint.aPieceId, joint.bPieceId].includes(socket[0]!.id),
      );
      expect(joints, id).toHaveLength(3);
      expect(
        layout.pieces.some((piece) => piece.typeId.startsWith('adapter_male')),
        id,
      ).toBe(id === 'tidmouth-sheds');
    }
  });

  it('lets an engine reach the turntable at Tidmouth sheds', () => {
    const layout = DESTINATION_LAYOUTS.find(
      (item) => item.id === 'tidmouth-sheds',
    )!.build();
    layout.pieces.find((piece) => piece.typeId === 'switch_left_short')!.switchState =
      'diverge';
    const turntable = layout.pieces.find((piece) => piece.typeId === 'turntable_4way')!;
    turntable.switchState = 'diverge';
    const table = new Table(layout, createTrainsOnLayout(layout));
    const seen = new Set<string>();
    table.run(40, () => table.trains.forEach((train) => seen.add(train.pieceId)));
    expect(seen).toContain(turntable.id);
  });
});
