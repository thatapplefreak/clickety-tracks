// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Boxed set tools, and importing a pasted inventory. */
import * as z from 'zod/v4';
import type { WorkspaceStore } from '../../src/persist/store';
import { expandCatalogSet } from '../../src/catalog/api';
import { parseCollectionPaste } from '../../src/catalog/paste';
import { getCatalogSet, listCatalogSets } from '../../src/catalog/products';
import { applyMatchedRow, applySetToCollection } from './collection-import';
import { error, mutate, text, type ToolServer } from './helpers';

export function registerSetTools(server: ToolServer, store: WorkspaceStore): void {
  server.registerTool(
    'list_sets',
    {
      title: 'List sets',
      description:
        'List boxed sets and expansion packs. Each set expands into generic piece counts.',
      inputSchema: z.object({
        maker: z.string().max(80).optional().describe('Optional maker filter'),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ maker }) => {
      const sets = listCatalogSets().filter((set) =>
        maker ? set.maker.toLowerCase().includes(maker.toLowerCase()) : true,
      );
      return text({ sets });
    },
  );

  server.registerTool(
    'import_pasted_collection',
    {
      title: 'Import pasted collection',
      description:
        "Parse a pasted inventory such as '4x large curve, 2 brio switch', add matched rows to the collection, and return unmatched lines.",
      inputSchema: z.object({
        text: z.string().min(1).max(20_000),
        maker: z.string().max(80).optional(),
        mode: z.enum(['set', 'add']).optional(),
      }),
      annotations: { idempotentHint: false },
    },
    async ({ text: paste, maker, mode }) => {
      try {
        const parsed = parseCollectionPaste(paste, maker);
        const next = await mutate(store, (doc) => {
          let current = doc;
          for (const row of parsed.matched) {
            if (row.setId) {
              current = applySetToCollection(
                current,
                row.setId,
                row.quantity,
                mode ?? 'set',
              );
              continue;
            }
            current = applyMatchedRow(current, row, mode ?? 'set');
          }
          return current;
        });
        return text({
          collection: next.collection,
          matched: parsed.matched,
          unmatched: parsed.unmatched,
        });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not import pasted list');
      }
    },
  );

  server.registerTool(
    'add_set_to_collection',
    {
      title: 'Add set to collection',
      description:
        'Expand a boxed set into piece counts and add those quantities to the collection.',
      inputSchema: z.object({
        setId: z.string().min(1).max(80),
        quantity: z.number().int().min(1).max(99).optional(),
        mode: z.enum(['set', 'add']).optional(),
      }),
      annotations: { idempotentHint: false },
    },
    async ({ setId, quantity, mode }) => {
      try {
        if (!getCatalogSet(setId)) return error(`Unknown catalog set ${setId}`);
        const copies = quantity ?? 1;
        const next = await mutate(store, (doc) =>
          applySetToCollection(doc, setId, copies, mode ?? 'add'),
        );
        return text({
          setId,
          quantity: copies,
          expanded: expandCatalogSet(setId, copies),
          collection: next.collection,
        });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not add set');
      }
    },
  );
}
