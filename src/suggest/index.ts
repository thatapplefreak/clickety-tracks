import { CATALOG_REVISION } from '../catalog/geometry';
import type { Collection, Layout, WorkspaceDocument } from '../layout/types';
import {
  collectionFromInventory,
  inventoryFromCollection,
  usedCounts,
} from './inventory';
import { generateMotifs } from './motifs';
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
  ScoreBreakdown,
  SuggestConstraints,
  SuggestResult,
  UnlockAdd,
  UnlockSuggestion,
} from './types';
export { DEFAULT_GOALS, DEFAULT_TABLE } from './types';
export { inventoryFromCollection, collectionFromInventory } from './inventory';
export { layoutIsValid, validateSuggestedLayout } from './validate';

export { layoutToSvg } from './svg';
export { TEMPLATES } from './templates';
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
  const layouts = generateRanked(inventory, constraints, seed, collection);
  const unlocks = rankUnlocks(
    inventory,
    layouts[0],
    constraints,
    (next, nextConstraints) =>
      generateRanked(next, nextConstraints, seed, collectionFromInventory(next)),
  );
  return { seed, layouts, unlocks };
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
): LayoutSuggestion[] {
  const table = constraints.table ?? DEFAULT_TABLE;
  const goals: GoalWeights = { ...DEFAULT_GOALS, ...constraints.goals };
  const maxResults = constraints.maxResults ?? 8;
  const budget = constraints.timeBudgetMs ?? 80;
  const deadline = Date.now() + Math.max(10, budget);
  const ids = { next: createIdFactory(seed) };
  const rng = createRng(seed);

  const motifs = [
    ...(constraints.includeTemplates === false
      ? []
      : buildTemplates(inventory, table, ids)),
    ...generateMotifs(inventory, table, ids, deadline),
  ];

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
    ranked.push(suggestion);
  }

  shuffleInPlace(ranked, rng);
  ranked.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return ranked.slice(0, maxResults);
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
  return `${counts}|${motif.layout.pieces.length}`;
}

function isCollection(input: CollectionInput): input is Collection {
  return (
    typeof input === 'object' &&
    input !== null &&
    'products' in input &&
    Array.isArray(input.products)
  );
}
