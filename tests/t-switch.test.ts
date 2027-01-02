import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getPieceType, listPieceTypes } from '../src/catalog/catalog';
import { matchCatalogQuery } from '../src/catalog/match';
import { expandCatalogSet } from '../src/catalog/api';
import { routeLength, sampleRoute } from '../src/geometry/paths';
import { worldConnectors } from '../src/geometry/pose';
import {
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import {
  defaultCollection,
  emptyCollection,
  quantityOf,
  usageRows,
} from '../src/layout/collection';
import { validateConnections } from '../src/layout/connections';
import {
  chooseRoute,
  exitConnector,
  facingBranches,
  nextAlternateState,
  trailingSwitchState,
} from '../src/layout/graph';
import { geometryOf } from '../src/catalog/geometry';
import { makePlacedPiece } from '../src/layout/piece';
import type {
  Collection,
  Layout,
  PlacedPiece,
  SwitchState,
  WorkspaceDocument,
} from '../src/layout/types';
import { validateLayout } from '../src/layout/validate';
import {
  placePiece,
  setCollectionQuantity,
  setSwitch,
  toggleSwitch,
} from '../src/commands/workspace';
import { DESTINATION_LAYOUTS } from '../src/presets/destinations';
import { READY_LAYOUTS } from '../src/presets/ready';
import { inventoryFromCollection } from '../src/suggest/inventory';
import { pickBranch, usableBranches } from '../src/train/routing';
import { paletteRows } from '../src/ui/palette-model';
import { Table, TrackLayer, trainAt } from './train-layouts';

const OLD = ['switch_t_left', 'switch_t_right'];
const R = 108;

const closeTo = (actual: { x: number; y: number }, x: number, y: number) => {
  expect(actual.x).toBeCloseTo(x, 6);
  expect(actual.y).toBeCloseTo(y, 6);
};

describe('T-switch piece', () => {
  const tee = getPieceType('switch_t');

  it('has a straight and two curves that meet at the branch end', () => {
    expect(tee).toMatchObject({
      name: 'T-Switch',
      category: 'switch',
      switchable: true,
      defaultSwitch: 'main',
    });
    const ends = Object.fromEntries(tee.connectors.map((end) => [end.id, end]));
    expect(ends.stem).toMatchObject({ x: -R, y: 0, gender: 'female' });
    expect(ends.stem!.heading).toBeCloseTo(Math.PI);
    expect(ends.main).toMatchObject({ x: R, y: 0, heading: 0, gender: 'male' });
    expect(ends.diverge).toMatchObject({ x: 0, y: R, gender: 'female' });
    expect(ends.diverge!.heading).toBeCloseTo(Math.PI / 2);

    expect(tee.routes.map(({ id, from, to, via }) => [id, from, to, via])).toEqual([
      ['main', 'stem', 'main', 'main'],
      ['left', 'stem', 'diverge', 'left'],
      ['right', 'main', 'diverge', 'right'],
    ]);
    for (const route of tee.routes) {
      const from = ends[route.from]!;
      const to = ends[route.to]!;
      const start = sampleRoute(route.segments, 0);
      const end = sampleRoute(route.segments, routeLength(route.segments));
      closeTo(start.position, from.x, from.y);
      closeTo(end.position, to.x, to.y);
      expect(Math.cos(end.heading - to.heading)).toBeCloseTo(1);
    }
    const [, left, right] = tee.routes;
    expect(left!.segments[0]).toMatchObject({ kind: 'arc', cx: -R, cy: R, radius: R });
    expect(right!.segments[0]).toMatchObject({ kind: 'arc', cx: R, cy: R, radius: R });
  });

  it('is the one T-switch offered, and the first ones are only kept to read old files', () => {
    const offered = listPieceTypes().map(({ id }) => id);
    expect(offered).toContain('switch_t');
    for (const id of OLD) {
      expect(getPieceType(id).retired).toBe(true);
      expect(offered).not.toContain(id);
      expect(emptyCollection().products.map(({ typeId }) => typeId)).not.toContain(id);
      expect(defaultCollection().products.map(({ typeId }) => typeId)).not.toContain(id);
    }
    const rows = paletteRows(emptyLayout(), defaultCollection(), {
      search: 't-switch',
      category: 'all',
      ownedOnly: false,
    });
    expect(rows.map(({ piece }) => piece.id)).toEqual(['switch_t']);
    const usage = usageRows(defaultCollection(), emptyLayout()).map(
      ({ typeId }) => typeId,
    );
    expect(usage.filter((id) => id.startsWith('switch_t'))).toEqual(['switch_t']);
  });

  it('is not laid or counted as a first T-switch any more', () => {
    const doc = createWorkspace();
    for (const id of OLD) {
      expect(() => placePiece(doc, id, 0, 0)).toThrow('retired; use switch_t');
      expect(() => setCollectionQuantity(doc, id, 1)).toThrow('retired; use switch_t');
    }
    expect(placePiece(doc, 'switch_t', 0, 0).layouts[0]!.pieces[0]!.typeId).toBe(
      'switch_t',
    );
  });

  it('is what BRIO 33463 and the sets that hold it map to', () => {
    expect(matchCatalogQuery('BRIO T-switch 33463').typeId).toBe('switch_t');
    expect(expandCatalogSet('melissa.707')).toEqual([
      expect.objectContaining({ typeId: 'switch_t', quantity: 6 }),
    ]);
  });
});

/** The end a train leaves a T-switch by, set to `state`, when it comes in at `entry`. */
function exitFrom(state: SwitchState, entry: string) {
  const piece = makePlacedPiece('switch_t', { x: 0, y: 0, switchState: state });
  const chosen = chooseRoute(piece, entry)!;
  return {
    exit: exitConnector(chosen.route, chosen.reversed),
    sprung: trailingSwitchState(piece, entry, chosen.route.id),
  };
}

/** Entry end, state, exit end, and the state the switch is left in. */
const MOVES: [string, SwitchState, string, SwitchState][] = [
  ['stem', 'main', 'main', 'main'],
  ['stem', 'left', 'diverge', 'left'],
  ['stem', 'right', 'main', 'main'],
  ['main', 'main', 'stem', 'main'],
  ['main', 'right', 'diverge', 'right'],
  ['main', 'left', 'stem', 'main'],
  ['diverge', 'left', 'stem', 'left'],
  ['diverge', 'right', 'main', 'right'],
  ['diverge', 'main', 'stem', 'left'],
];

describe('T-switch routing', () => {
  it.each(MOVES)(
    'from %s set to %s leaves by %s and is left %s',
    (entry, state, exit, sprung) => {
      expect(exitFrom(state, entry)).toEqual({ exit, sprung });
    },
  );

  it('offers both ways on at every end', () => {
    const piece = makePlacedPiece('switch_t', { x: 0, y: 0 });
    expect(facingBranches(piece, 'stem')).toEqual([
      { state: 'main', exitConnectorId: 'main' },
      { state: 'left', exitConnectorId: 'diverge' },
    ]);
    expect(facingBranches(piece, 'main')).toEqual([
      { state: 'main', exitConnectorId: 'stem' },
      { state: 'right', exitConnectorId: 'diverge' },
    ]);
    expect(facingBranches(piece, 'diverge')).toEqual([
      { state: 'left', exitConnectorId: 'stem' },
      { state: 'right', exitConnectorId: 'main' },
    ]);
  });

  it('still has no choice at the trailing ends of other switches', () => {
    const piece = makePlacedPiece('switch_left', { x: 0, y: 0 });
    expect(facingBranches(piece, 'main')).toEqual([]);
    expect(facingBranches(piece, 'diverge')).toEqual([]);
    expect(facingBranches(piece, 'stem')).toHaveLength(2);
    expect(facingBranches(makePlacedPiece('switch_y', { x: 0, y: 0 }), 'left')).toEqual(
      [],
    );
  });

  it('cycles main, left, right by toggle and by alternate mode', () => {
    const piece = makePlacedPiece('switch_t', { id: 't', x: 0, y: 0 });
    expect(nextAlternateState(piece)).toBe('left');
    expect(nextAlternateState({ ...piece, switchState: 'left' })).toBe('right');
    expect(nextAlternateState({ ...piece, switchState: 'right' })).toBe('main');

    let doc = createWorkspace({ ...emptyLayout(), pieces: [piece] });
    const states: (SwitchState | undefined)[] = [];
    for (let i = 0; i < 3; i += 1) {
      doc = toggleSwitch(doc, 't');
      states.push(doc.layouts[0]!.pieces[0]!.switchState);
    }
    expect(states).toEqual(['left', 'right', 'main']);
    for (const state of ['main', 'left', 'right'] as const) {
      expect(setSwitch(doc, 't', state).layouts[0]!.pieces[0]!.switchState).toBe(state);
    }
    expect(() => setSwitch(doc, 't', 'diverge')).toThrow('cannot use state diverge');
  });
});

/** A T-switch with a long straight at each end, its `a` end against the switch. */
function teeWithLegs(state: SwitchState): Layout {
  const track = new TrackLayer();
  track.first('t', 'switch_t');
  track.pieces[0]!.switchState = state;
  track.add('at_stem', 'straight_long', 't.stem');
  track.add('at_main', 'straight_long', 't.main');
  track.add('at_diverge', 'straight_long', 't.diverge');
  return track.layout();
}

const LEG = { stem: 'at_stem', main: 'at_main', diverge: 'at_diverge' } as const;

describe('trains on a T-switch', () => {
  it.each(MOVES)(
    'a train from %s with the switch %s runs out by %s and leaves it %s',
    (entry, state, exit, sprung) => {
      const start = LEG[entry as keyof typeof LEG];
      const end = LEG[exit as keyof typeof LEG];
      const table = new Table(teeWithLegs(state), [
        trainAt('a', start, 120, { direction: -1 }),
      ]);
      let seen = false;
      table.until(() => {
        const train = table.train('a');
        if (train.pieceId === 't') {
          seen = true;
          const piece = table.layout.pieces.find(({ id }) => id === 't')!;
          expect(piece.switchState).toBe(sprung);
        }
        return train.pieceId === end;
      });
      expect(seen).toBe(true);
      expect(table.events).toEqual([]);
    },
  );

  it('lets a train that picks its own way go either way on from any end', () => {
    const layout = teeWithLegs('main');
    const withRouting: Layout = {
      ...layout,
      trains: [{ id: 'a', name: 'a', cars: [], routing: 'random' }],
    };
    const piece = layout.pieces[0]!;
    expect(usableBranches(withRouting, piece, 'stem')).toEqual(['main', 'left']);
    expect(usableBranches(withRouting, piece, 'main')).toEqual(['main', 'right']);
    expect(usableBranches(withRouting, piece, 'diverge')).toEqual(['left', 'right']);
    const train = trainAt('a', 'at_diverge', 10);
    expect(pickBranch(withRouting, train, piece, 'diverge', () => 0.9)).toBe('right');
    expect(pickBranch(withRouting, train, piece, 'diverge', () => 0)).toBe('left');
    const alternate: Layout = {
      ...withRouting,
      trains: [{ id: 'a', name: 'a', cars: [], routing: 'alternate' }],
    };
    expect(
      pickBranch(
        alternate,
        { ...train, lastBranches: { t: 'left' } },
        piece,
        'diverge',
        () => 0,
      ),
    ).toBe('right');
  });
});

/** An old T-switch with a straight on each of its ends, gendered as they were. */
function oldTee(typeId: string, pose: Partial<PlacedPiece>): Layout {
  const track = new TrackLayer();
  track.pieces.push(makePlacedPiece(typeId, { id: 't', x: 0, y: 0, ...pose }));
  track.add('at_stem', 'straight_long', 't.stem', 'b');
  track.add('at_main', 'straight_long', 't.main', 'a');
  track.add('at_diverge', 'straight_long', 't.diverge', 'a');
  return track.layout();
}

const ends = (piece: PlacedPiece) =>
  Object.fromEntries(
    worldConnectors(piece, piece.geometry).map(({ connectorId, position }) => [
      connectorId,
      position,
    ]),
  );

function saveAndLoad(layout: Layout, collection?: Collection): WorkspaceDocument {
  const doc = createWorkspace(layout, collection);
  expect(validateConnections(layout)).toEqual([]);
  return parseWorkspace(JSON.parse(serializeWorkspace(doc)));
}

describe('loading old T-switches', () => {
  const poses: [string, Partial<PlacedPiece>][] = [
    ['switch_t_left', { x: 120, y: -40, rotation: 0.5 }],
    ['switch_t_left', { x: -30, y: 200, rotation: 2.1, flipped: true }],
    ['switch_t_right', { x: 300, y: 90, rotation: 0 }],
    ['switch_t_right', { x: 10, y: 20, rotation: -1.2 }],
    ['switch_t_right', { x: -200, y: -50, rotation: 4, flipped: true }],
  ];

  it.each(poses)(
    'turns a %s at %o into a T-switch with its ends in place',
    (typeId, pose) => {
      for (const switchState of [undefined, 'main', 'diverge'] as const) {
        const layout = oldTee(typeId, {
          ...pose,
          ...(switchState ? { switchState } : {}),
        });
        const before = layout.pieces[0]!;
        const loaded = saveAndLoad(layout).layouts[0]!;
        const after = loaded.pieces.find(({ id }) => id === 't')!;
        expect(after.typeId).toBe('switch_t');
        expect(after.geometry.typeId).toBe('switch_t');
        expect(after.geometry.routes).toHaveLength(3);
        expect(after).toMatchObject({
          x: before.x,
          y: before.y,
          rotation: before.rotation,
        });
        const was = ends(before);
        const now = ends(after);
        for (const id of ['stem', 'main', 'diverge']) {
          closeTo(now[id]!, was[id]!.x, was[id]!.y);
        }
        expect(after.switchState).toBe(switchState === 'diverge' ? 'left' : 'main');
        // The branch end is a socket now, so its joint to a socket goes; the rest stay.
        expect(loaded.connections.map(({ bPieceId }) => bPieceId).sort()).toEqual([
          'at_main',
          'at_stem',
        ]);
        expect(loaded.pieces).toHaveLength(4);
        expect(validateConnections(loaded)).toEqual([]);
        const issues = validateLayout(loaded);
        expect(issues).toContainEqual(
          expect.objectContaining({ code: 'gender_mismatch' }),
        );
        expect(issues).toContainEqual(
          expect.objectContaining({
            code: 'open_end',
            pieceId: 't',
            connectorId: 'diverge',
          }),
        );
      }
    },
  );

  it('keeps a train from the old stem to the old branch on the same curve', () => {
    for (const typeId of OLD) {
      const loaded = saveAndLoad(oldTee(typeId, { switchState: 'diverge' })).layouts[0]!;
      const tee = loaded.pieces.find(({ id }) => id === 't')!;
      const chosen = chooseRoute(tee, 'stem')!;
      expect(exitConnector(chosen.route, chosen.reversed)).toBe('diverge');
    }
  });

  it('keeps a branch joint that still mates, to a peg', () => {
    const track = new TrackLayer();
    track.pieces.push(makePlacedPiece('switch_t_left', { id: 't', x: 0, y: 0 }));
    track.add('peg', 'straight_long', 't.diverge', 'b');
    const layout = track.layout();
    const doc = createWorkspace(layout);
    // The old file had a peg on a peg, which the app never wrote, but the new one mates.
    const raw = JSON.parse(serializeWorkspace(doc)) as WorkspaceDocument;
    const loaded = parseWorkspace(raw).layouts[0]!;
    expect(loaded.connections).toHaveLength(1);
  });

  it('loads the same again once saved', () => {
    const once = saveAndLoad(oldTee('switch_t_right', { rotation: 1, flipped: true }));
    const twice = parseWorkspace(JSON.parse(serializeWorkspace(once)));
    expect(twice.layouts).toEqual(once.layouts);
    expect(serializeWorkspace(twice)).not.toContain('switch_t_right');
  });

  it('reads a first-version file with old T-switches', () => {
    const raw = {
      format: 'train-table-builder',
      version: 1,
      layout: {
        id: 'old',
        name: 'Old',
        pieces: [
          { id: 't1', typeId: 'switch_t_right', x: 0, y: 0, rotation: 0.3 },
          {
            id: 't2',
            typeId: 'switch_t_left',
            x: 500,
            y: 0,
            rotation: 0,
            switchState: 'diverge',
          },
        ],
        connections: [],
      },
      collection: {
        items: [
          { typeId: 'switch_t_left', quantity: 2 },
          { typeId: 'switch_t_right', quantity: 3 },
        ],
      },
    };
    const doc = parseWorkspace(raw);
    const [t1, t2] = doc.layouts[0]!.pieces;
    expect(t1).toMatchObject({ typeId: 'switch_t', flipped: true, switchState: 'main' });
    expect(t2).toMatchObject({ typeId: 'switch_t', flipped: false, switchState: 'left' });
    expect(quantityOf(doc.collection, 'switch_t')).toBe(5);
  });
});

describe('collections with old T-switches', () => {
  it('counts both hands as one T-switch and moves placed pieces to its row', () => {
    const collection: Collection = {
      revision: 3,
      products: [
        ...defaultCollection().products,
        {
          id: 'generic.switch_t_left',
          name: 'Left T-switch',
          typeId: 'switch_t_left',
          quantity: 2,
          variant: 'generic',
        },
        {
          id: 'generic.switch_t_right',
          name: 'Right T-switch',
          typeId: 'switch_t_right',
          quantity: 1,
          variant: 'generic',
        },
        {
          id: 'brio.33463',
          name: 'T-Switch',
          typeId: 'switch_t_left',
          quantity: 4,
          brand: 'BRIO',
          sku: '33463',
          variant: 'catalog',
        },
      ],
    };
    const layout = oldTee('switch_t_right', {});
    layout.pieces[0]!.productId = 'generic.switch_t_right';
    const doc = saveAndLoad(layout, collection);
    const rows = doc.collection.products.filter(({ typeId }) =>
      typeId.startsWith('switch_t'),
    );
    expect(rows).toEqual([
      expect.objectContaining({
        id: 'generic.switch_t',
        typeId: 'switch_t',
        quantity: 3,
      }),
      expect.objectContaining({ id: 'brio.33463', typeId: 'switch_t', quantity: 4 }),
    ]);
    expect(quantityOf(doc.collection, 'switch_t')).toBe(7);
    expect(doc.layouts[0]!.pieces[0]!.productId).toBe('generic.switch_t');
    const usage = usageRows(doc.collection, doc.layouts[0]!).filter(({ typeId }) =>
      typeId.startsWith('switch_t'),
    );
    expect(usage).toEqual([{ typeId: 'switch_t', name: 'T-Switch', used: 1, owned: 7 }]);
    expect(inventoryFromCollection(collection).switch_t).toBe(7);
  });

  it('adds to a T-switch row that is already there', () => {
    const collection = defaultCollection();
    collection.products.find(({ typeId }) => typeId === 'switch_t')!.quantity = 1;
    collection.products.push({
      id: 'generic.switch_t_left',
      name: 'Left T-switch',
      typeId: 'switch_t_left',
      quantity: 2,
      variant: 'generic',
    });
    const doc = saveAndLoad(emptyLayout(), collection);
    expect(
      doc.collection.products.filter(({ typeId }) => typeId.startsWith('switch_t')),
    ).toEqual([expect.objectContaining({ id: 'generic.switch_t', quantity: 3 })]);
  });

  it('loads the files saved with old collection rows', () => {
    for (const name of ['one-piece', 'deck-only']) {
      const raw: unknown = JSON.parse(
        readFileSync(`tests/fixtures/lifting-bridge-${name}.json`, 'utf8'),
      );
      expect(JSON.stringify(raw)).toContain('switch_t_left');
      const doc = parseWorkspace(raw);
      const types = doc.collection.products.map(({ typeId }) => typeId);
      expect(types.filter((id) => id.startsWith('switch_t'))).toEqual(['switch_t']);
    }
  });
});

describe('layouts with the T-switch', () => {
  const uses = (layout: Layout) => layout.pieces.map(({ typeId }) => typeId);

  it.each(['farm-line', 'whole-island'])(
    '%s has two T-switches joined at their branches',
    (id) => {
      const layout = DESTINATION_LAYOUTS.find((item) => item.id === id)!.build();
      expect(validateConnections(layout)).toEqual([]);
      const tees = layout.pieces.filter(({ typeId }) => typeId === 'switch_t');
      expect(tees).toHaveLength(2);
      for (const tee of tees) {
        for (const end of ['stem', 'main', 'diverge']) {
          expect(
            layout.connections.some(
              (joint) =>
                (joint.aPieceId === tee.id && joint.aConnectorId === end) ||
                (joint.bPieceId === tee.id && joint.bConnectorId === end),
            ),
            `${tee.id}.${end}`,
          ).toBe(true);
        }
      }
      // The branches point at each other, one from each side of the table.
      const [a, b] = tees.map(
        (tee) =>
          worldConnectors(tee, geometryOf(tee)).find(
            ({ connectorId }) => connectorId === 'diverge',
          )!.heading,
      );
      expect(Math.abs(Math.cos(a! - b!) + 1)).toBeLessThan(1e-6);
    },
  );

  it('no ready-made layout uses the first T-switches', () => {
    for (const ready of READY_LAYOUTS) {
      const layout = ready.build();
      for (const id of OLD) expect(uses(layout), ready.name).not.toContain(id);
    }
  });
});
