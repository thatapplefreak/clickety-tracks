// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Catalog tools: generic track types and maker products. */
import * as z from 'zod/v4';
import { CATALOG, listPieceTypes } from '../../src/catalog/catalog';
import { DIMENSION_SOURCES } from '../../src/catalog/dimensions';
import { matchCatalogQuery } from '../../src/catalog/match';
import { listCatalogProducts } from '../../src/catalog/products';
import { MAX_IMPORT_ITEMS, MAX_QUERY, text, type ToolServer } from './helpers';

export function registerCatalogTools(server: ToolServer): void {
  server.registerTool(
    'list_catalog',
    {
      title: 'List catalog',
      description:
        'List generic 40 mm track types: straights, curves, switches, crossings, bridges, ramps, risers, adapters, buffers, turntables, and station or engine-shed track. Includes connector ids for attach_piece.',
      inputSchema: z.object({
        category: z
          .enum([
            'straight',
            'curve',
            'switch',
            'crossing',
            'ramp',
            'adapter',
            'buffer',
            'bridge',
            'riser',
            'turntable',
            'station',
            'tunnel',
          ])
          .optional()
          .describe('Optional category filter'),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ category }) =>
      text({
        trackFamily: CATALOG.trackFamily,
        sources: DIMENSION_SOURCES,
        pieceTypes: listPieceTypes()
          .filter((piece) => !category || piece.category === category)
          .map((piece) => ({
            id: piece.id,
            name: piece.name,
            shortName: piece.shortName,
            aka: piece.aka,
            category: piece.category,
            connectors: piece.connectors.map((connector) => ({
              id: connector.id,
              gender: connector.gender,
            })),
            switchable: piece.switchable,
          })),
      }),
  );

  server.registerTool(
    'list_products',
    {
      title: 'List products',
      description:
        'List real maker products mapped onto generic geometry. Names and item numbers are plain text. wikiUrl is a page link, never an image.',
      inputSchema: z.object({
        maker: z.string().max(80).optional().describe('Optional maker filter'),
        query: z.string().max(MAX_QUERY).optional().describe('Optional fuzzy search'),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ maker, query }) => {
      const products = listCatalogProducts().filter((product) => {
        if (maker && !product.maker.toLowerCase().includes(maker.toLowerCase())) {
          return false;
        }
        if (!query) return true;
        return matchCatalogQuery(query, maker).candidates.some(
          (candidate) => candidate.productId === product.id,
        );
      });
      return text({ products });
    },
  );

  server.registerTool(
    'match_products',
    {
      title: 'Match products',
      description:
        'Fuzzy-match messy product names, item numbers, or generic type ids. Use this before import_collection when a source list is noisy. Unmatched rows include the top candidates.',
      inputSchema: z.object({
        queries: z
          .array(
            z.object({
              query: z.string().min(1).max(MAX_QUERY),
              maker: z.string().max(80).optional(),
            }),
          )
          .min(1)
          .max(MAX_IMPORT_ITEMS),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ queries }) =>
      text({
        results: queries.map((item) => matchCatalogQuery(item.query, item.maker)),
      }),
  );
}
