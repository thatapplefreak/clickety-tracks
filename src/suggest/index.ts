// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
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
export {
  suggestLayouts,
  suggestUnlocks,
  suggest,
  suggestionWorkspace,
  layoutToWorkspace,
} from './engine';
