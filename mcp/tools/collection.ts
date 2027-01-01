// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Collection tools: read, set, and bulk-import owned pieces. */
import * as z from 'zod/v4';
import type { WorkspaceStore } from '../../src/persist/store';
import { setCollectionBulk, upsertCollectionProduct } from '../../src/commands/workspace';
import { catalogProductRow } from '../../src/ui/collection-model';
import { existingQuantity, resolveImportItem } from './collection-import';
import {
  error,
  loadOrCreate,
  MAX_IMPORT_ITEMS,
  MAX_QUERY,
  mutate,
  text,
  type ToolServer,
} from './helpers';

export function registerCollectionTools(server: ToolServer, store: WorkspaceStore): void {
  server.registerTool(
    'get_collection',
    {
      title: 'Get collection',
      description:
        'Read collection products, including brand, SKU, variant, and measurements.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async () => {
      try {
        return text((await loadOrCreate(store)).collection);
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not read collection');
      }
    },
  );

  server.registerTool(
    'set_collection',
    {
      title: 'Set collection',
      description:
        'Idempotently set quantities for generic types or existing collection product ids.',
      inputSchema: z.object({
        items: z
          .array(
            z.object({
              typeId: z.string().optional(),
              productId: z.string().optional(),
              quantity: z.number().int().min(0).max(999),
            }),
          )
          .min(1)
          .max(MAX_IMPORT_ITEMS),
      }),
      annotations: { idempotentHint: true },
    },
    async ({ items }) => {
      try {
        const next = await mutate(store, (doc) => setCollectionBulk(doc, items));
        return text(next.collection);
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not set collection');
      }
    },
  );

  server.registerTool(
    'import_collection',
    {
      title: 'Import collection',
      description:
        'Bulk collection import from a messy list. Each row is fuzzy-matched to a catalog product or generic type. Matched rows set owned quantity. Unmatched rows are returned so the caller can resolve them with match_products or a typeId. Re-running with the same rows leaves quantities unchanged in set mode; add mode adds them again.',
      inputSchema: z.object({
        items: z
          .array(
            z.object({
              query: z.string().min(1).max(MAX_QUERY).optional(),
              maker: z.string().max(80).optional(),
              itemNumber: z.string().max(80).optional(),
              typeId: z.string().max(80).optional(),
              productId: z.string().max(80).optional(),
              quantity: z.number().int().min(0).max(999),
            }),
          )
          .min(1)
          .max(MAX_IMPORT_ITEMS),
        mode: z
          .enum(['set', 'add'])
          .optional()
          .describe('set replaces quantity; add increments. Default set.'),
      }),
      annotations: { idempotentHint: false },
    },
    async ({ items, mode }) => {
      try {
        const unmatched: unknown[] = [];
        const matched: unknown[] = [];
        const next = await mutate(store, (doc) => {
          let current = doc;
          for (const item of items) {
            const resolved = resolveImportItem(item);
            if (!resolved.ok) {
              unmatched.push(resolved);
              continue;
            }
            const quantity =
              mode === 'add'
                ? existingQuantity(current, resolved) + item.quantity
                : item.quantity;
            if (resolved.product) {
              // The product was just looked up by this id, so the row is never null.
              const product = catalogProductRow(resolved.product.id, quantity)!;
              current = upsertCollectionProduct(current, product);
            } else {
              current = setCollectionBulk(current, [
                { typeId: resolved.typeId, quantity },
              ]);
            }
            matched.push({
              query: item.query ?? item.productId ?? item.typeId ?? item.itemNumber,
              typeId: resolved.typeId,
              productId: resolved.product?.id,
              quantity,
            });
          }
          return current;
        });
        return text({
          collection: next.collection,
          matched,
          unmatched,
        });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not import collection');
      }
    },
  );
}
