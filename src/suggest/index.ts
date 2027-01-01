// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { CATALOG_REVISION } from '../catalog/geometry';
import type { Collection, Layout, TableSize, WorkspaceDocument } from '../layout/types';
import type { BuilderIds } from './builder';
import {
  collectionFromInventory,
  inventoryFromCollection,
  usedCounts,
} from './inventory';
import { buildClassicSets, reportClassicSets } from './classic';
import { officialCredit } from './official';
import { figureEightRequirement, generateMotifs } from './motifs';
import { repairAndPack } from './search';
import { createIdFactory, createRng, normalizeSeed, shuffleInPlace } from './rng';
import { scoreLayout } from './score';
import { buildTemplates } from './templates';
import {
  DEFAULT_GOALS,
  DEFAULT_TABLE,
  type CollectionInput,
  type GoalWeights,
  type Inventory,
  type LayoutSuggestion,
  type SuggestConstraints,
  type SuggestResult,
  type TableNote,
  type UnlockSuggestion,
} from './types';
import { rankUnlocks } from './unlock';
import { layoutIsValid } from './validate';

export type {
  CollectionInput,
  GoalWeights,
  Inventory,
  LayoutFeatures,
  LayoutIssue,
  LayoutSuggestion,
  OfficialCredit,
  ScoreBreakdown,
  SuggestConstraints,
  SuggestResult,
  TableNote,
  UnlockAdd,
  UnlockSuggestion,
  ClassicSetReport,
} from './types';
export { DEFAULT_GOALS, DEFAULT_TABLE } from './types';
export { inventoryFromCollection, collectionFromInventory } from './inventory';
export { layoutExtent, layoutIsValid, validateSuggestedLayout } from './validate';

export { layoutToSvg } from './svg';
export { TEMPLATES } from './templates';
export { CLASSIC_SETS, reportClassicSets } from './classic';
export { OFFICIAL_LAYOUTS } from './official-layouts';
export { buildOfficialLayout } from './official';
export { analyzeLayout } from './score';
export { handleSuggestRequest } from './worker-api';
export type { SuggestWorkerRequest, SuggestWorkerResponse } from './worker-api';

/**
 * Rank closed, buildable layouts for a collection and table.
 * Pure and deterministic for a given seed; safe to run in a Web Worker.
 */
export function suggestLayouts(
  collection: CollectionInput,
  constraints: SuggestConstraints = {},
): LayoutSuggestion[] {
  return suggest(collection, constraints).layouts;
}

export function suggestUnlocks(
  collection: CollectionInput,
  constraints: SuggestConstraints = {},
): UnlockSuggestion[] {
  return suggest(collection, constraints).unlocks;
}

export function suggest(
  collection: CollectionInput,
  constraints: SuggestConstraints = {},
): SuggestResult {
  const seed = normalizeSeed(constraints.seed);
  const inventory = inventoryFromCollection(collection);
  const ranked = generateRanked(inventory, constraints, seed, collection);
  const unlocks = rankUnlocks(
    inventory,
    ranked.layouts[0],
    constraints,
    (next, nextConstraints) =>
      generateRanked(next, nextConstraints, seed, collectionFromInventory(next)).layouts,
  );
  return {
    seed,
    layouts: ranked.layouts,
    setLayouts: ranked.setLayouts,
    unlocks,
    classicSets: reportClassicSets(inventory),
    tableNotes: ranked.tableNotes,
  };
}

export function suggestionWorkspace(
  collection: CollectionInput,
  suggestion: LayoutSuggestion,
): WorkspaceDocument {
  return suggestion.workspace ?? layoutToWorkspace(collection, suggestion.layout);
}

export function layoutToWorkspace(
  collection: CollectionInput,
  layout: Layout,
): WorkspaceDocument {
  const inventory = inventoryFromCollection(collection);
  const resolved: Collection = isCollection(collection)
    ? collection
    : collectionFromInventory(inventory);
  return {
    format: 'train-table-builder',
    version: 2,
    catalogRevision: CATALOG_REVISION,
    revision: 1,
    collection: resolved,
    layouts: [layout],
    activeLayoutId: layout.id,
  };
}

function generateRanked(
  inventory: Inventory,
  constraints: SuggestConstraints,
  seed: number,
  collection: CollectionInput,
): Pick<SuggestResult, 'layouts' | 'setLayouts' | 'tableNotes'> {
  const table = constraints.table ?? DEFAULT_TABLE;
  const goals: GoalWeights = { ...DEFAULT_GOALS, ...constraints.goals };
  const maxResults = constraints.maxResults ?? 8;
  const budget = constraints.timeBudgetMs ?? 120;
  const deadline = Date.now() + Math.max(10, budget);
  const ids = { next: createIdFactory(seed) };
  const rng = createRng(seed);

  const raw = [
    ...(constraints.includeTemplates === false
      ? []
      : buildTemplates(inventory, table, ids)),
    ...(constraints.includeTemplates === false
      ? []
      : buildClassicSets(inventory, table, ids, deadline)),
    ...generateMotifs(inventory, table, ids, deadline),
  ];
  const motifs = repairAndPack(
    raw,
    inventory,
    table,
    ids,
    deadline,
    goals.pieceUsage >= 1.5,
  );

  const seen = new Set<string>();
  const ranked: LayoutSuggestion[] = [];
  for (const motif of motifs) {
    if (!layoutIsValid(motif.layout, inventory)) continue;
    const signature = layoutSignature(motif);
    if (seen.has(signature)) continue;
    seen.add(signature);
    const { breakdown, features } = scoreLayout(motif.layout, inventory, goals);
    const suggestion: LayoutSuggestion = {
      id: ids.next('sug'),
      name: motif.name,
      layout: motif.layout,
      workspace: layoutToWorkspace(collection, motif.layout),
      score: breakdown.total,
      breakdown,
      used: usedCounts(motif.layout.pieces.map((piece) => piece.typeId)),
      features,
    };
    if (motif.templateId) suggestion.templateId = motif.templateId;
    const official = officialCredit(motif.templateId);
    if (official) suggestion.official = official;
    ranked.push(suggestion);
  }

  shuffleInPlace(ranked, rng);
  ranked.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return {
    layouts: ranked.slice(0, maxResults),
    setLayouts: ranked.slice(maxResults).filter((item) => item.official),
    tableNotes: tableNotesFor(inventory, table, ids, ranked),
  };
}

function tableNotesFor(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  ranked: LayoutSuggestion[],
): TableNote[] {
  if (ranked.some((item) => item.features.figure8s > 0)) return [];
  const needed = figureEightRequirement(inventory, ids);
  if (!needed) return [];
  if (needed.widthMm <= table.widthMm && needed.depthMm <= table.depthMm) return [];
  return [
    {
      code: 'table-too-small',
      layoutName: 'Figure eight',
      needed,
      message: `Figure eight needs about ${needed.widthMm}×${needed.depthMm} mm; the table is ${table.widthMm}×${table.depthMm} mm`,
    },
  ];
}

function layoutSignature(motif: {
  name: string;
  layout: Layout;
  templateId?: string;
}): string {
  const used = usedCounts(motif.layout.pieces.map((piece) => piece.typeId));
  const counts = Object.entries(used)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([typeId, quantity]) => `${typeId}:${quantity}`)
    .join(',');
  // One set can have several official layouts that use the same pieces.
  const official = officialCredit(motif.templateId) ? `|${motif.templateId}` : '';
  return `${counts}|${motif.layout.pieces.length}${official}`;
}

function isCollection(input: CollectionInput): input is Collection {
  return (
    typeof input === 'object' &&
    input !== null &&
    'products' in input &&
    Array.isArray(input.products)
  );
}
