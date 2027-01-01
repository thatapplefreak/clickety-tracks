// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  DEFAULT_GOALS,
  layoutExtent,
  layoutToSvg,
  suggest,
  type GoalWeights,
  type SuggestResult,
} from '../suggest';
import type { Collection, Layout, TableSize } from '../layout/types';

export const GOAL_SLIDERS: { key: keyof GoalWeights; label: string }[] = [
  { key: 'loops', label: 'Loops' },
  { key: 'figure8s', label: 'Figure 8s' },
  { key: 'hills', label: 'Hills' },
  { key: 'destinations', label: 'Destinations' },
  { key: 'switches', label: 'Switches' },
  { key: 'pieceUsage', label: 'Use everything' },
  { key: 'simplicity', label: 'Simplicity' },
];

export function defaultGoals(): GoalWeights {
  return { ...DEFAULT_GOALS };
}

export function runSuggestions(
  collection: Collection,
  table: TableSize,
  goals: GoalWeights,
  seed = 1,
): SuggestResult {
  return suggest(collection, {
    table,
    goals,
    seed,
    maxResults: 6,
    timeBudgetMs: 800,
  });
}

export interface SuggestionFit {
  fits: boolean;
  /** Table to use when the suggestion is loaded. */
  table: TableSize;
  note: string;
}

/** Compare a suggestion with the table being edited, not the size searched for. */
export function suggestionFit(layout: Layout, current: TableSize): SuggestionFit {
  const needed = layoutExtent(layout);
  const size = `Needs about ${needed.widthMm}×${needed.depthMm} mm.`;
  if (needed.widthMm <= current.widthMm && needed.depthMm <= current.depthMm) {
    return { fits: true, table: { ...current }, note: `${size} Fits your table.` };
  }
  const table = {
    widthMm: Math.max(current.widthMm, layout.table.widthMm),
    depthMm: Math.max(current.depthMm, layout.table.depthMm),
  };
  return {
    fits: false,
    table,
    note: `${size} Does not fit your ${current.widthMm}×${current.depthMm} mm table. Loading it changes the table to ${table.widthMm}×${table.depthMm} mm.`,
  };
}

export function previewSvg(layoutSvgSource: Parameters<typeof layoutToSvg>[0]): string {
  return layoutToSvg(layoutSvgSource, 24);
}

export function breakdownLines(
  breakdown: SuggestResult['layouts'][number]['breakdown'],
): string[] {
  return GOAL_SLIDERS.map((goal) => `${goal.label} ${breakdown[goal.key].toFixed(2)}`);
}
