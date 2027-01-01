import {
  DEFAULT_GOALS,
  layoutToSvg,
  suggest,
  type GoalWeights,
  type SuggestResult,
} from '../suggest';
import type { Collection, TableSize } from '../layout/types';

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
    timeBudgetMs: 120,
  });
}

export function previewSvg(layoutSvgSource: Parameters<typeof layoutToSvg>[0]): string {
  return layoutToSvg(layoutSvgSource, 24);
}

export function breakdownLines(
  breakdown: SuggestResult['layouts'][number]['breakdown'],
): string[] {
  return GOAL_SLIDERS.map((goal) => `${goal.label} ${breakdown[goal.key].toFixed(2)}`);
}
