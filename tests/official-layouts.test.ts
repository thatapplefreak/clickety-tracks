import { describe, expect, it } from 'vitest';
import { expandCatalogSet, getCatalogSet } from '../src/catalog/api';
import { FLEX_DISTANCE_MM, FLEX_HEADING_RAD } from '../src/catalog/dimensions';
import type { Layout } from '../src/layout/types';
import { validateLayout } from '../src/layout/validate';
import {
  OFFICIAL_LAYOUTS,
  buildOfficialLayout,
  layoutToSvg,
  suggest,
  validateSuggestedLayout,
  type Inventory,
} from '../src/suggest';
import { usedCounts } from '../src/suggest/inventory';
import { createIdFactory } from '../src/suggest/rng';
import { createTrainsOnLayout } from '../src/train/follower';
import { ENGINE, CAR, Table, trainAt } from './train-layouts';

const TABLE = { widthMm: 1200, depthMm: 900 };
type Official = (typeof OFFICIAL_LAYOUTS)[number];

function requiredPieces(entry: Official): Inventory {
  return Object.fromEntries(entry.required.map((item) => [item.typeId, item.quantity]));
}

function setPieces(setId: string): Inventory {
  return Object.fromEntries(
    expandCatalogSet(setId).map((piece) => [piece.typeId, piece.quantity]),
  );
}

function build(entry: Official, owned = requiredPieces(entry)): Layout {
  const ids = { next: createIdFactory(1) };
  const motif = buildOfficialLayout(entry.id, owned, TABLE, ids);
  expect(motif, entry.id).not.toBeNull();
  return motif!.layout;
}

describe('official set layouts', () => {
  it('lists enough layouts, each with its own id and name', () => {
    expect(OFFICIAL_LAYOUTS.length).toBeGreaterThanOrEqual(15);
    for (const key of ['id', 'name'] as const) {
      const values = OFFICIAL_LAYOUTS.map((entry) => entry[key]);
      expect(new Set(values).size).toBe(values.length);
    }
  });

  it.each(OFFICIAL_LAYOUTS)('names the page $id was read from', (entry) => {
    expect(entry.source.url).toMatch(/^https:\/\//);
    expect(entry.source.url).not.toMatch(/\.(png|jpe?g|gif|webp|svg)(\?|$)/i);
    expect(entry.source.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    if (entry.unconfirmed) expect(entry.notes).toBeTruthy();
  });

  it.each(OFFICIAL_LAYOUTS)('builds $id from the track in its set', (entry) => {
    expect(entry.setIds.length).toBeGreaterThan(0);
    for (const setId of entry.setIds) {
      expect(getCatalogSet(setId), setId).toBeTruthy();
      const owned = setPieces(setId);
      const layout = build(entry, owned);
      expect(validateSuggestedLayout(layout, owned)).toEqual([]);
      expect(usedCounts(layout.pieces.map((piece) => piece.typeId))).toEqual(
        requiredPieces(entry),
      );
    }
  });

  it.each(OFFICIAL_LAYOUTS)('passes the editor checks for $id', (entry) => {
    const layout = build(entry);
    expect(layout.table).toEqual(TABLE);
    expect(validateLayout(layout)).toEqual([]);
    for (const joint of layout.connections) {
      expect(joint.flexMm).toBeLessThanOrEqual(FLEX_DISTANCE_MM);
      expect(joint.flexRad).toBeLessThanOrEqual(FLEX_HEADING_RAD);
    }
  });

  it.each(OFFICIAL_LAYOUTS)('matches the example drawing for $id', async (entry) => {
    await expect(layoutToSvg(build(entry))).toMatchFileSnapshot(
      `../src/suggest/examples/${entry.id}.svg`,
    );
  });

  const loops = OFFICIAL_LAYOUTS.flatMap((entry) => {
    let next = 1;
    return entry.runs.flatMap((run, index) => {
      const start = next;
      next += run.steps.length;
      // A run from a named switch is a branch of another loop. It has its own test.
      const branch = entry.runs.some((item) => item.steps.some((step) => step.name));
      return run.closes && !(branch && index > 0)
        ? [{ id: entry.id, entry, run, index, start }]
        : [];
    });
  });

  it('has a loop in every layout', () => {
    expect(new Set(loops.map((loop) => loop.id)).size).toBe(OFFICIAL_LAYOUTS.length);
  });

  it.each(loops)('runs a train around $id, run $index', ({ entry, run, start }) => {
    const layout = build(entry);
    const track = layout.pieces.slice(start, start + run.steps.length);
    // Point a switch along the loop, and hold it there to follow one way round.
    const first = layout.pieces[0]!;
    if (run.from === 'diverge') first.switchState = 'diverge';
    first.switchMode = 'manual';
    const table = new Table(layout, [
      trainAt('t', track[2]!.id, 20, { cars: [ENGINE, CAR] }),
    ]);
    const wanted = new Set([first.id, ...track.map((piece) => piece.id)]);
    const seen = new Set<string>();
    const passes: string[] = [];
    table.run(60, () => {
      const { pieceId } = table.train('t');
      seen.add(pieceId);
      if (passes.at(-1) !== pieceId) passes.push(pieceId);
    });
    expect(table.events).toEqual([]);
    expect(seen).toEqual(wanted);
    // Back over the first piece at least twice: a full lap, not just one pass.
    expect(passes.filter((id) => id === first.id).length).toBeGreaterThan(1);
  });

  const branches = OFFICIAL_LAYOUTS.flatMap((entry) =>
    entry.runs.flatMap((run, index) =>
      index > 0 && run.closes && entry.runs[0]!.steps.some((step) => step.name)
        ? [{ id: entry.id, entry, run, index }]
        : [],
    ),
  );

  it('has a second way round in each two-switch set', () => {
    expect(branches.map(({ id }) => id)).toEqual([
      'official-mail-delivery',
      'official-edward-great',
      'official-stories-of-sodor',
      'official-60th-anniversary',
      'official-jeremy-airfield',
    ]);
  });

  it.each(branches)(
    'runs a train by the other way round $id',
    ({ entry, run, index }) => {
      const layout = build(entry);
      const before = entry.runs.slice(0, index).flatMap((item) => item.steps);
      const start = 1 + before.length;
      const track = layout.pieces.slice(start, start + run.steps.length);
      // Every train leaves the switch by this branch.
      const [name, exit] = run.from.includes('.') ? run.from.split('.') : ['', run.from];
      const at = name ? 1 + before.findIndex((step) => step.name === name) : 0;
      const fork = layout.pieces[at]!;
      fork.switchState = exit as NonNullable<typeof fork.switchState>;
      const table = new Table(layout, [
        trainAt('t', track[2]!.id, 20, { cars: [ENGINE, CAR] }),
      ]);
      const seen = new Set<string>();
      const passes: string[] = [];
      table.run(60, () => {
        const { pieceId } = table.train('t');
        seen.add(pieceId);
        if (passes.at(-1) !== pieceId) passes.push(pieceId);
      });
      expect(table.events).toEqual([]);
      for (const piece of track) expect(seen).toContain(piece.id);
      expect(passes.filter((id) => id === fork.id).length).toBeGreaterThan(1);
      // No open end: the train never goes down the siding or misses the other switch.
      expect(table.train('t').motion).toBe('running');
    },
  );

  const alternating = ['official-edward-great', 'official-60th-anniversary'];

  /** The official layout suggested to someone who owns the set it comes from. */
  function suggested(entry: Official): Layout {
    const result = suggest(setPieces(entry.setIds[0]!), {
      seed: 1,
      table: TABLE,
      timeBudgetMs: 800,
      maxResults: 6,
    });
    const found = [...result.layouts, ...result.setLayouts].find(
      (item) => item.templateId === entry.id,
    );
    expect(found, entry.id).toBeTruthy();
    return found!.layout;
  }

  it('marks only the layouts whose first switch splits the loop to alternate', () => {
    const marked = OFFICIAL_LAYOUTS.filter((entry) => entry.alternateFirst);
    expect(marked.map((entry) => entry.id)).toEqual(alternating);
  });

  it.each(OFFICIAL_LAYOUTS.filter((entry) => entry.alternateFirst))(
    'suggests $id with its one train taking both ways round in turn',
    (entry) => {
      const layout = suggested(entry);
      const fork = layout.pieces[0]!;
      expect(fork.switchMode).toBe('alternate');
      expect(layout.safeRunning).toBeUndefined();
      expect(layout.trains).toHaveLength(1);
      // The first piece past the switch on each way round.
      const ways = (['main', 'diverge'] as const).map((exit) => {
        const joint = layout.connections.find(
          (item) =>
            (item.aPieceId === fork.id && item.aConnectorId === exit) ||
            (item.bPieceId === fork.id && item.bConnectorId === exit),
        )!;
        return joint.aPieceId === fork.id ? joint.bPieceId : joint.aPieceId;
      });
      const table = new Table(layout, createTrainsOnLayout(layout));
      const last = new Map(table.trains.map((train) => [train.id, train.pieceId]));
      const taken = new Set<string>();
      table.run(120, () => {
        for (const train of table.trains) {
          if (last.get(train.id) === fork.id && train.pieceId !== fork.id) {
            taken.add(train.pieceId);
          }
          last.set(train.id, train.pieceId);
        }
      });
      expect(table.events).toEqual([]);
      for (const train of table.trains) expect(train.motion).toBe('running');
      // The train leaves the switch by both ways round, taking turns.
      for (const way of ways) expect(taken).toContain(way);
    },
  );

  it.each(OFFICIAL_LAYOUTS.filter((entry) => !entry.alternateFirst))(
    'suggests $id with its switches left as they are',
    (entry) => {
      const layout = suggested(entry);
      for (const piece of layout.pieces) expect(piece.switchMode).toBeUndefined();
      expect(layout.safeRunning).toBeUndefined();
      expect(layout.trains).toHaveLength(1);
      expect(layout.trains.map((train) => train.direction)).toEqual(
        build(entry).trains.map((train) => train.direction),
      );
    },
  );

  it('offers every layout of a set that has several with the same pieces', () => {
    const wanted = OFFICIAL_LAYOUTS.filter((entry) =>
      entry.setIds.includes('thomas.lc98517'),
    );
    expect(wanted).toHaveLength(5);
    const result = suggest(setPieces('thomas.lc98517'), {
      seed: 1,
      table: TABLE,
      timeBudgetMs: 5000,
      maxResults: 12,
    });
    const offered = result.layouts.map((item) => item.templateId);
    expect(offered).toEqual(expect.arrayContaining(wanted.map((entry) => entry.id)));
    const kinked = result.layouts.find(
      (item) => item.templateId === 'official-up-around-figure-8',
    );
    expect(kinked?.official).toMatchObject({
      url: 'https://thomaswoodenrailway.fandom.com/wiki/5-in-1_Up_and_Around_Set',
      unconfirmed: expect.stringContaining('kink'),
    });
  });

  const owners = OFFICIAL_LAYOUTS.flatMap((entry) =>
    entry.setIds.map((setId) => ({ id: entry.id, setId })),
  );

  it.each(owners)('suggests $id to someone who owns only $setId', ({ id, setId }) => {
    // The same search the suggestions dialog runs.
    const result = suggest(setPieces(setId), {
      seed: 1,
      table: TABLE,
      timeBudgetMs: 800,
      maxResults: 6,
    });
    expect(result.layouts.map((item) => item.templateId)).toContain(id);
  });

  it('gives each copy its own pieces and ids', () => {
    const entry = OFFICIAL_LAYOUTS[0]!;
    const ids = { next: createIdFactory(1) };
    const copy = () =>
      buildOfficialLayout(entry.id, requiredPieces(entry), TABLE, ids)!.layout;
    const [a, b] = [copy(), copy()];
    const all = [...a.pieces, ...b.pieces].map((piece) => piece.id);
    expect(new Set(all).size).toBe(all.length);
    a.pieces[0]!.x += 50;
    expect(copy().pieces[0]!.x).toBe(b.pieces[0]!.x);
  });

  it('returns nothing when a piece is missing or the table is too small', () => {
    const entry = OFFICIAL_LAYOUTS[0]!;
    const ids = { next: createIdFactory(1) };
    const short = { ...requiredPieces(entry), curve_large: 13 };
    expect(buildOfficialLayout(entry.id, short, TABLE, ids)).toBeNull();
    const small = { widthMm: 400, depthMm: 400 };
    expect(buildOfficialLayout(entry.id, requiredPieces(entry), small, ids)).toBeNull();
    expect(buildOfficialLayout('starter-oval', {}, TABLE, ids)).toBeNull();
  });
});
