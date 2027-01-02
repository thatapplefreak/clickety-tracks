import { describe, expect, it } from 'vitest';
import { defaultCollection } from '../src/layout/collection';
import { parseWorkspace } from '../src/layout/document';
import { unusedConnectors } from '../src/layout/graph';
import { validateConnections } from '../src/layout/connections';
import { makePlacedPiece } from '../src/layout/piece';
import {
  handleSuggestRequest,
  inventoryFromCollection,
  layoutIsValid,
  suggest,
  suggestLayouts,
  validateSuggestedLayout,
} from '../src/suggest';
import { DEFAULT_TABLE } from '../src/suggest/types';
import { createTrainsOnLayout } from '../src/train/follower';
import { Table } from './train-layouts';

const LARGE_TABLE = { widthMm: 1400, depthMm: 1000 };

describe('layout suggestions', () => {
  it('returns closed layouts that load as a v2 workspace', () => {
    const layouts = suggestLayouts(defaultCollection(), {
      seed: 11,
      table: LARGE_TABLE,
      timeBudgetMs: 600,
      maxResults: 6,
    });
    expect(layouts.length).toBeGreaterThan(2);
    for (const suggestion of layouts) {
      expect(suggestion.features.closed).toBe(true);
      expect(unusedConnectors(suggestion.layout)).toHaveLength(0);
      expect(validateConnections(suggestion.layout)).toEqual([]);
      expect(
        layoutIsValid(suggestion.layout, inventoryFromCollection(defaultCollection())),
      ).toBe(true);
      const parsed = parseWorkspace(suggestion.workspace);
      expect(parsed.version).toBe(2);
      expect(parsed.layouts[0]?.pieces.length).toBe(suggestion.layout.pieces.length);
    }
  });

  it('is deterministic for the same seed', () => {
    const a = suggest(defaultCollection(), {
      seed: 42,
      table: LARGE_TABLE,
      timeBudgetMs: 600,
    });
    const b = suggest(defaultCollection(), {
      seed: 42,
      table: LARGE_TABLE,
      timeBudgetMs: 600,
    });
    expect(a.layouts.map(poseKey)).toEqual(b.layouts.map(poseKey));
    expect(a.layouts.map((item) => item.score)).toEqual(
      b.layouts.map((item) => item.score),
    );
  });

  it('never uses more pieces than the collection owns', () => {
    const owned = {
      curve_large: 8,
      straight_long: 4,
      straight_medium: 2,
    };
    const layouts = suggestLayouts(owned, { seed: 5, timeBudgetMs: 400 });
    expect(layouts.length).toBeGreaterThan(0);
    for (const suggestion of layouts) {
      for (const [typeId, quantity] of Object.entries(suggestion.used)) {
        expect(quantity).toBeLessThanOrEqual(owned[typeId as keyof typeof owned] ?? 0);
      }
    }
  });

  it('starts every suggestion with one train that keeps running', () => {
    const result = suggest(defaultCollection(), {
      seed: 3,
      table: LARGE_TABLE,
      timeBudgetMs: 600,
      maxResults: 8,
    });
    const all = [...result.layouts, ...result.setLayouts];
    expect(all.length).toBeGreaterThan(0);
    for (const { layout, name } of all) {
      expect(layout.trains, name).toHaveLength(1);
      const table = new Table(layout, createTrainsOnLayout(layout));
      table.run(40);
      expect(table.events, name).toEqual([]);
      expect(table.trains[0]!.motion, name).toBe('running');
    }
  });

  it('keeps every suggested piece on the table', () => {
    const table = { widthMm: 900, depthMm: 700 };
    const layouts = suggestLayouts(defaultCollection(), {
      seed: 9,
      table,
      timeBudgetMs: 500,
    });
    expect(layouts.length).toBeGreaterThan(0);
    for (const suggestion of layouts) {
      expect(suggestion.layout.table).toEqual(table);
      const issues = validateSuggestedLayout(
        suggestion.layout,
        inventoryFromCollection(defaultCollection()),
      );
      expect(issues.filter((issue) => issue.code === 'bounds')).toEqual([]);
    }
  });

  it('flags overlapping unconnected straights and a same-gender joint', () => {
    const a = makePlacedPiece('straight_long', { id: 'a', x: 0, y: 0 });
    const b = makePlacedPiece('straight_long', { id: 'b', x: 0, y: 10 });
    const overlapLayout = {
      id: 'overlap',
      name: 'overlap',
      revision: 1,
      table: DEFAULT_TABLE,
      pieces: [a, b],
      connections: [],
      objects: [],
      trains: [],
    };
    expect(
      validateSuggestedLayout(overlapLayout, { straight_long: 2 }).some(
        (issue) => issue.code === 'overlap',
      ),
    ).toBe(true);

    const maleA = makePlacedPiece('straight_long', { id: 'm1', x: 0, y: 0 });
    const maleB = makePlacedPiece('straight_long', {
      id: 'm2',
      x: 216,
      y: 0,
      rotation: Math.PI,
    });
    const genderLayout = {
      ...overlapLayout,
      pieces: [maleA, maleB],
      connections: [
        {
          id: 'bad',
          aPieceId: 'm1',
          aConnectorId: 'b',
          bPieceId: 'm2',
          bConnectorId: 'b',
          flexMm: 0,
          flexRad: 0,
        },
      ],
    };
    expect(
      validateSuggestedLayout(genderLayout, { straight_long: 2 }).some(
        (issue) => issue.code === 'gender',
      ),
    ).toBe(true);
  });

  it('rejects illegal overlaps and accepts a closed oval', () => {
    const layouts = suggestLayouts(
      { curve_large: 8 },
      { seed: 1, table: DEFAULT_TABLE, timeBudgetMs: 300 },
    );
    expect(layouts.length).toBeGreaterThan(0);
    const oval = layouts[0]!;
    expect(oval.layout.pieces).toHaveLength(8);
    expect(
      validateSuggestedLayout(oval.layout, { curve_large: 8 }).filter(
        (issue) => issue.code === 'overlap',
      ),
    ).toEqual([]);
  });

  it('only mates opposite connector genders', () => {
    const layouts = suggestLayouts(defaultCollection(), {
      seed: 4,
      table: LARGE_TABLE,
      timeBudgetMs: 600,
    });
    for (const suggestion of layouts) {
      const issues = validateSuggestedLayout(
        suggestion.layout,
        inventoryFromCollection(defaultCollection()),
      );
      expect(issues.filter((issue) => issue.code === 'gender')).toEqual([]);
      expect(issues.filter((issue) => issue.code === 'flex')).toEqual([]);
    }
  });

  it('builds a figure-eight when the table is large enough', () => {
    const layouts = suggestLayouts(defaultCollection(), {
      seed: 8,
      table: LARGE_TABLE,
      goals: { figure8s: 4, simplicity: 0.1 },
      timeBudgetMs: 800,
      maxResults: 10,
    });
    expect(layouts.some((item) => item.features.figure8s > 0)).toBe(true);
  });

  it('builds a hill loop and a buffer-stop siding from a full collection', () => {
    const layouts = suggestLayouts(defaultCollection(), {
      seed: 6,
      table: DEFAULT_TABLE,
      timeBudgetMs: 600,
      maxResults: 10,
    });
    expect(layouts.some((item) => item.features.hills > 0)).toBe(true);
    expect(layouts.some((item) => item.features.destinations > 0)).toBe(true);
    expect(layouts.some((item) => item.features.switches > 0)).toBe(true);
  });

  it('suggests a few extra pieces when the collection cannot close a loop', () => {
    const result = suggest(
      { curve_large: 4, straight_long: 2 },
      { seed: 2, timeBudgetMs: 500 },
    );
    expect(result.layouts).toHaveLength(0);
    expect(result.unlocks.length).toBeGreaterThan(0);
    expect(result.unlocks[0]?.add.length).toBeGreaterThan(0);
    expect(result.unlocks[0]?.preview.features.closed).toBe(true);
  });

  it('changes ranking when goal weights change', () => {
    const simple = suggestLayouts(defaultCollection(), {
      seed: 3,
      table: LARGE_TABLE,
      timeBudgetMs: 600,
      maxResults: 8,
      goals: {
        simplicity: 6,
        pieceUsage: 0,
        destinations: 0,
        switches: 0,
        hills: 0,
        figure8s: 0,
      },
    });
    const featured = suggestLayouts(defaultCollection(), {
      seed: 3,
      table: LARGE_TABLE,
      timeBudgetMs: 600,
      maxResults: 8,
      goals: {
        simplicity: 0,
        destinations: 5,
        switches: 5,
        figure8s: 5,
        hills: 3,
      },
    });
    expect(simple[0]?.breakdown.simplicity ?? 0).toBeGreaterThan(
      featured[0]?.breakdown.simplicity ?? 0,
    );
    expect(
      (featured[0]?.features.figure8s ?? 0) +
        (featured[0]?.features.destinations ?? 0) +
        (featured[0]?.features.hills ?? 0),
    ).toBeGreaterThan(
      (simple[0]?.features.figure8s ?? 0) +
        (simple[0]?.features.destinations ?? 0) +
        (simple[0]?.features.hills ?? 0),
    );
  });

  it('builds a loop from right-hand curves and a bridge oval when those pieces are owned', () => {
    const right = suggestLayouts(
      { curve_large_right: 8 },
      { seed: 1, timeBudgetMs: 300 },
    );
    expect(right.length).toBeGreaterThan(0);
    expect(
      right[0]?.layout.pieces.every((piece) => piece.typeId === 'curve_large_right'),
    ).toBe(true);

    const bridge = suggestLayouts(
      { curve_large: 8, bridge_arch: 1, straight_long: 1 },
      { seed: 1, timeBudgetMs: 400, maxResults: 8 },
    );
    expect(bridge.some((item) => item.used.bridge_arch === 1)).toBe(true);
  });

  it('handles a worker-style suggestion request', () => {
    const response = handleSuggestRequest({
      id: 'req-1',
      collection: { curve_large: 8 },
      constraints: { seed: 1, timeBudgetMs: 300 },
    });
    expect(response.id).toBe('req-1');
    expect(response.result?.layouts.length).toBeGreaterThan(0);
    expect(response.error).toBeUndefined();
  });

  it('builds a passing loop that rejoins the main line', () => {
    const layouts = suggestLayouts(defaultCollection(), {
      seed: 5,
      table: LARGE_TABLE,
      timeBudgetMs: 800,
      maxResults: 16,
      goals: { switches: 4 },
    });
    expect(layouts.some((item) => item.name === 'Passing loop')).toBe(true);
    const passing = layouts.find((item) => item.name === 'Passing loop')!;
    expect(passing.features.switches).toBeGreaterThanOrEqual(2);
    expect(passing.features.closed).toBe(true);
  });

  it('reports missing pieces for classic starter-set layouts', () => {
    const result = suggest(
      { curve_large: 4 },
      { seed: 1, timeBudgetMs: 300, includeTemplates: true },
    );
    const starter = result.classicSets.find((item) => item.id === 'starter-oval');
    expect(starter?.buildable).toBe(false);
    expect(starter?.missing).toEqual([{ typeId: 'curve_large', quantity: 4 }]);
  });

  it('builds a hill from flipped ramps without requiring adapters', () => {
    const layouts = suggestLayouts(
      {
        curve_large: 8,
        ramp_ascending: 2,
        straight_long: 4,
      },
      { seed: 2, table: LARGE_TABLE, timeBudgetMs: 500, maxResults: 8 },
    );
    const hill = layouts.find((item) => item.features.hills > 0);
    expect(hill).toBeTruthy();
    expect(hill?.used.adapter_male_male ?? 0).toBe(0);
    expect(
      hill?.layout.pieces.some(
        (piece) => piece.flipped && piece.typeId === 'ramp_ascending',
      ),
    ).toBe(true);
  });

  it('auto-scales a figure-eight onto a smaller table when a compact lobe fits', () => {
    const result = suggest(defaultCollection(), {
      seed: 8,
      table: { widthMm: 700, depthMm: 500 },
      timeBudgetMs: 700,
      maxResults: 12,
      goals: { figure8s: 4 },
    });
    expect(result.layouts.some((item) => item.features.figure8s > 0)).toBe(true);
  });

  it('reports when the table is too small for a figure-eight', () => {
    const result = suggest(defaultCollection(), {
      seed: 8,
      table: { widthMm: 500, depthMm: 400 },
      timeBudgetMs: 700,
      goals: { figure8s: 4 },
    });
    expect(result.layouts.every((item) => item.features.figure8s === 0)).toBe(true);
    expect(result.tableNotes.some((note) => note.code === 'table-too-small')).toBe(true);
    expect(result.tableNotes[0]?.needed.depthMm).toBeGreaterThan(400);
  });

  it('returns official-style templates when the collection can build them', () => {
    const layouts = suggestLayouts(defaultCollection(), {
      seed: 1,
      table: LARGE_TABLE,
      timeBudgetMs: 600,
      maxResults: 24,
    });
    const templates = layouts.map((item) => item.templateId).filter(Boolean);
    expect(templates.length).toBeGreaterThan(0);
  });
});

function poseKey(suggestion: {
  layout: { pieces: { typeId: string; x: number; y: number; rotation: number }[] };
}): string {
  return suggestion.layout.pieces
    .map(
      (piece) =>
        `${piece.typeId}:${piece.x.toFixed(3)}:${piece.y.toFixed(3)}:${piece.rotation.toFixed(4)}`,
    )
    .join('|');
}
