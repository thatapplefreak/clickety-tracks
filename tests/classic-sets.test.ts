import { describe, expect, it } from 'vitest';
import { tryGetPieceType } from '../src/catalog/catalog';
import {
  CLASSIC_SETS,
  layoutToSvg,
  reportClassicSets,
  suggest,
  validateSuggestedLayout,
  type Inventory,
} from '../src/suggest';
import { buildClassicSet } from '../src/suggest/classic';
import { createIdFactory } from '../src/suggest/rng';
import { SET_BUILDERS } from '../src/suggest/set-motifs';
import { usedCounts } from '../src/suggest/inventory';

const TABLE = { widthMm: 1400, depthMm: 1000 };

function requiredPieces(set: (typeof CLASSIC_SETS)[number]): Inventory {
  return Object.fromEntries(set.required.map((item) => [item.typeId, item.quantity]));
}

function build(set: (typeof CLASSIC_SETS)[number]) {
  const ids = { next: createIdFactory(1) };
  return buildClassicSet(set.id, requiredPieces(set), TABLE, ids, Infinity);
}

describe('classic sets', () => {
  it('has unique ids and a listed set for every builder', () => {
    const ids = CLASSIC_SETS.map((set) => set.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of Object.keys(SET_BUILDERS)) expect(ids).toContain(id);
  });

  it.each(CLASSIC_SETS)('builds $id from exactly its required pieces', (set) => {
    const owned = requiredPieces(set);
    for (const typeId of Object.keys(owned)) expect(tryGetPieceType(typeId)).toBeTruthy();
    const motif = build(set);
    expect(motif).not.toBeNull();
    expect(motif!.templateId).toBe(set.id);
    expect(validateSuggestedLayout(motif!.layout, owned)).toEqual([]);
    expect(usedCounts(motif!.layout.pieces.map((piece) => piece.typeId))).toEqual(owned);
  });

  it.each(CLASSIC_SETS.filter((set) => set.id in SET_BUILDERS))(
    'matches the example drawing for $id',
    async (set) => {
      await expect(layoutToSvg(build(set)!.layout)).toMatchFileSnapshot(
        `../src/suggest/examples/classic-${set.id}.svg`,
      );
    },
  );

  it('carries the over-under figure eight across itself on the bridge', () => {
    const { layout } = build(CLASSIC_SETS.find((set) => set.id === 'over-under-eight')!)!;
    const bridge = layout.pieces.find((piece) => piece.typeId === 'bridge_arch')!;
    const long = layout.pieces.filter((piece) => piece.typeId === 'straight_long');
    expect(bridge.z).toBe(64);
    for (const piece of long) {
      expect(piece.z).toBe(0);
      expect(Math.hypot(piece.x - bridge.x, piece.y - bridge.y)).toBeLessThan(130);
    }
  });

  it('offers a set layout through suggest and reports it as buildable', () => {
    const set = CLASSIC_SETS.find((item) => item.id === 'shortcut-loop')!;
    const owned = requiredPieces(set);
    const result = suggest(owned, {
      seed: 1,
      table: TABLE,
      timeBudgetMs: 600,
      maxResults: 20,
    });
    expect(result.layouts.map((item) => item.templateId)).toContain('shortcut-loop');
    const report = reportClassicSets(owned).find((item) => item.id === set.id);
    expect(report).toMatchObject({ buildable: true, missing: [] });
  });
});
