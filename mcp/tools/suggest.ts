// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Suggestion tools: rank layouts for the collection and load one. */
import * as z from 'zod/v4';
import type { WorkspaceStore } from '../../src/persist/store';
import { replaceLayout } from '../../src/commands/workspace';
import { activeLayout } from '../../src/layout/document';
import { handleSuggestRequest, type LayoutSuggestion } from '../../src/suggest';
import { error, loadOrCreate, mutate, text, type ToolServer } from './helpers';

export function registerSuggestTools(server: ToolServer, store: WorkspaceStore): void {
  server.registerTool(
    'suggest_layouts',
    {
      title: 'Suggest layouts',
      description:
        'Rank layouts for the current collection through handleSuggestRequest. setLayouts holds layouts pictured for boxed sets that ranked below the rest. Pass the returned seed to load_suggestion, with its templateId as suggestionId for one of setLayouts.',
      inputSchema: z.object({
        seed: z.number().int().optional(),
        maxResults: z.number().int().min(1).max(12).optional(),
        timeBudgetMs: z.number().int().min(10).max(500).optional(),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ seed, maxResults, timeBudgetMs }) => {
      try {
        const doc = await loadOrCreate(store);
        const layout = activeLayout(doc);
        const response = handleSuggestRequest({
          id: 'mcp-suggest',
          collection: doc.collection,
          constraints: {
            table: layout.table,
            ...(seed !== undefined ? { seed } : {}),
            ...(maxResults !== undefined ? { maxResults } : {}),
            ...(timeBudgetMs !== undefined ? { timeBudgetMs } : {}),
          },
        });
        if (response.error || !response.result) {
          return error(response.error ?? 'Suggestion failed');
        }
        return text({
          seed: response.result.seed,
          layouts: response.result.layouts.map(suggestionSummary),
          setLayouts: response.result.setLayouts.map(suggestionSummary),
          unlocks: response.result.unlocks,
        });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not suggest layouts');
      }
    },
  );

  server.registerTool(
    'load_suggestion',
    {
      title: 'Load suggestion',
      description:
        'Rebuild suggestions with the same seed and load one result by index. Suggestion ids from an earlier call may change if the time budget differs; prefer index, or a templateId as suggestionId.',
      inputSchema: z.object({
        seed: z.number().int(),
        index: z.number().int().min(0).max(11).optional(),
        suggestionId: z.string().max(80).optional(),
        maxResults: z.number().int().min(1).max(12).optional(),
        timeBudgetMs: z.number().int().min(10).max(500).optional(),
      }),
      annotations: { idempotentHint: true },
    },
    async ({ seed, index, suggestionId, maxResults, timeBudgetMs }) => {
      try {
        const doc = await loadOrCreate(store);
        const layout = activeLayout(doc);
        const response = handleSuggestRequest({
          id: 'mcp-load-suggestion',
          collection: doc.collection,
          constraints: {
            table: layout.table,
            seed,
            maxResults: maxResults ?? 8,
            ...(timeBudgetMs !== undefined ? { timeBudgetMs } : {}),
          },
        });
        if (response.error || !response.result) {
          return error(response.error ?? 'Suggestion failed');
        }
        const chosen = suggestionId
          ? [...response.result.layouts, ...response.result.setLayouts].find(
              (item) => item.id === suggestionId || item.templateId === suggestionId,
            )
          : response.result.layouts[index ?? 0];
        if (!chosen) return error('Suggestion not found for that seed');
        const next = await mutate(store, (current) =>
          replaceLayout(current, chosen.layout),
        );
        return text({
          seed: response.result.seed,
          suggestionId: chosen.id,
          name: chosen.name,
          layout: activeLayout(next),
        });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not load suggestion');
      }
    },
  );
}

function suggestionSummary(suggestion: LayoutSuggestion) {
  return {
    id: suggestion.id,
    name: suggestion.name,
    score: suggestion.score,
    used: suggestion.used,
    features: suggestion.features,
    templateId: suggestion.templateId,
    official: suggestion.official,
  };
}
