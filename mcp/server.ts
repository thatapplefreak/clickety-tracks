/**
 * MCP tool factory. Importing this module does not start stdio.
 * The stdio entry point is mcp/stdio.ts.
 *
 * createServer(store) is transport-agnostic: stdio, tests, and a future
 * Cloudflare Worker Streamable HTTP handler all share this factory.
 */
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { CATALOG, listPieceTypes, tryGetPieceType } from '../src/catalog/catalog';
import { DIMENSION_SOURCES } from '../src/catalog/dimensions';
import { matchCatalogQuery } from '../src/catalog/match';
import { getCatalogProduct, listCatalogProducts } from '../src/catalog/products';
import {
  attachPiece,
  closeActiveLoop,
  createEmptyWorkspace,
  deletePiece,
  importWorkspaceJson,
  placePiece,
  replaceLayout,
  setActiveLayout,
  setCollectionBulk,
  setSwitch,
  toggleSwitch,
  upsertCollectionProduct,
  validateWorkspace,
} from '../src/commands/workspace';
import { usageRows } from '../src/layout/collection';
import { activeLayout, emptyLayout } from '../src/layout/document';
import { unusedConnectors } from '../src/layout/graph';
import { geometryOf } from '../src/catalog/geometry';
import type { WorkspaceStore } from '../src/persist/store';
import type { CollectionProduct, WorkspaceDocument } from '../src/layout/types';
import { MemoryPlaybackStore, type PlaybackStore } from './playback';

const MAX_IMPORT_ITEMS = 200;
const MAX_QUERY = 200;

export interface ServerOptions {
  playback?: PlaybackStore;
}

function text(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

function error(message: string) {
  return { ...text({ error: message }), isError: true };
}

async function loadOrCreate(store: WorkspaceStore): Promise<WorkspaceDocument> {
  const loaded = await store.load();
  if (loaded.status === 'ok' && loaded.document) return loaded.document;
  if (loaded.status === 'corrupt') {
    throw new Error(
      `Stored workspace is corrupt and was not overwritten: ${loaded.error}`,
    );
  }
  const created = createEmptyWorkspace();
  await store.save(created);
  return created;
}

async function mutate(
  store: WorkspaceStore,
  mutator: (document: WorkspaceDocument) => WorkspaceDocument,
): Promise<WorkspaceDocument> {
  const fileStore = store as WorkspaceStore & {
    update?: (
      fn: (document: WorkspaceDocument) => WorkspaceDocument,
    ) => Promise<WorkspaceDocument>;
  };
  if (fileStore.update) return fileStore.update(mutator);
  const next = mutator(await loadOrCreate(store));
  await store.save(next);
  return next;
}

function inferMovingConnector(typeId: string, targetGender: 'male' | 'female'): string {
  const type = tryGetPieceType(typeId);
  if (!type) throw new Error(`Unknown piece type ${typeId}`);
  const match = type.connectors.find((connector) => connector.gender !== targetGender);
  if (!match) {
    throw new Error(`No opposite-gender connector on ${typeId}; add an adapter`);
  }
  return match.id;
}

export function createServer(
  store: WorkspaceStore,
  options: ServerOptions = {},
): McpServer {
  const playback = options.playback ?? new MemoryPlaybackStore();
  const server = new McpServer(
    { name: 'train-table-builder', version: '0.3.0' },
    { maxToolInputElements: 8_000 },
  );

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
        'Bulk, idempotent collection import from a messy list. Each row is fuzzy-matched to a catalog product or generic type. Matched rows set owned quantity. Unmatched rows are returned so the caller can resolve them with match_products or a typeId. Re-running with the same rows leaves quantities unchanged.',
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
      annotations: { idempotentHint: true },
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
              const product: CollectionProduct = {
                id: resolved.product.id,
                name: resolved.product.name,
                typeId: resolved.product.typeId,
                quantity,
                brand: resolved.product.maker,
                sku: resolved.product.itemNumber,
                variant: 'catalog',
              };
              if (resolved.product.measured) {
                product.measured = {
                  ...(resolved.product.measured.lengthMm !== undefined
                    ? { lengthMm: resolved.product.measured.lengthMm }
                    : {}),
                  ...(resolved.product.measured.radiusMm !== undefined
                    ? { radiusMm: resolved.product.measured.radiusMm }
                    : {}),
                  ...(resolved.product.measured.notes
                    ? { notes: resolved.product.measured.notes }
                    : {}),
                };
              }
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

  server.registerTool(
    'get_layout',
    {
      title: 'Get layout',
      description: 'Read the active layout, or a named layout id.',
      inputSchema: z.object({ layoutId: z.string().optional() }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ layoutId }) => {
      try {
        const doc = await loadOrCreate(store);
        const layout = layoutId
          ? doc.layouts.find((item) => item.id === layoutId)
          : activeLayout(doc);
        if (!layout) return error('Layout not found');
        return text(layout);
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not read layout');
      }
    },
  );

  server.registerTool(
    'list_layouts',
    {
      title: 'List layouts',
      description: 'List layout ids and names, and which one is active.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async () => {
      try {
        const doc = await loadOrCreate(store);
        return text({
          activeLayoutId: doc.activeLayoutId,
          layouts: doc.layouts.map((layout) => ({
            id: layout.id,
            name: layout.name,
            pieces: layout.pieces.length,
          })),
        });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not list layouts');
      }
    },
  );

  server.registerTool(
    'create_layout',
    {
      title: 'Create layout',
      description:
        'Create a new empty layout and make it active. Does not delete other layouts.',
      inputSchema: z.object({ name: z.string().min(1).max(80) }),
    },
    async ({ name }) => {
      try {
        const loaded = await store.load();
        if (loaded.status === 'ok') await store.backup?.('before-create-layout');
        const layout = emptyLayout(name);
        await mutate(store, (doc) => replaceLayout(doc, layout));
        return text(layout);
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not create layout');
      }
    },
  );

  server.registerTool(
    'switch_layout',
    {
      title: 'Switch layout',
      description: 'Make an existing layout the active layout.',
      inputSchema: z.object({ layoutId: z.string().min(1) }),
      annotations: { idempotentHint: true },
    },
    async ({ layoutId }) => {
      try {
        const next = await mutate(store, (doc) => setActiveLayout(doc, layoutId));
        return text({
          activeLayoutId: next.activeLayoutId,
          layout: activeLayout(next),
        });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not switch layout');
      }
    },
  );

  server.registerTool(
    'list_open_connectors',
    {
      title: 'List open connectors',
      description:
        'List unused connectors on the active layout so attach_piece can join without coordinates.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async () => {
      try {
        const layout = activeLayout(await loadOrCreate(store));
        const open = unusedConnectors(layout).map((item) => {
          const piece = layout.pieces.find((entry) => entry.id === item.pieceId);
          const connector = piece
            ? geometryOf(piece).connectors.find((entry) => entry.id === item.connectorId)
            : undefined;
          return {
            pieceId: item.pieceId,
            typeId: piece?.typeId,
            connectorId: item.connectorId,
            gender: connector?.gender,
          };
        });
        return text({ open });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not list connectors');
      }
    },
  );

  server.registerTool(
    'place_piece',
    {
      title: 'Place piece',
      description:
        'Place a piece. x and y are optional: omit them to drop the first piece at the table origin, or to snap near 0,0. Prefer attach_piece once a layout has open connectors.',
      inputSchema: z.object({
        typeId: z.string(),
        x: z.number().finite().optional(),
        y: z.number().finite().optional(),
        rotation: z.number().finite().optional(),
        flipped: z.boolean().optional(),
      }),
    },
    async ({ typeId, x, y, rotation, flipped }) => {
      try {
        const next = await mutate(store, (doc) =>
          placePiece(doc, typeId, x ?? 0, y ?? 0, rotation ?? 0, flipped ?? false),
        );
        return text(activeLayout(next));
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not place piece');
      }
    },
  );

  server.registerTool(
    'attach_piece',
    {
      title: 'Attach piece',
      description:
        'Attach a new piece to a specific open connector. Male only joins female. movingConnectorId is optional: the first opposite-gender connector is used. No coordinates are required.',
      inputSchema: z.object({
        typeId: z.string(),
        targetPieceId: z.string(),
        targetConnectorId: z.string(),
        movingConnectorId: z.string().optional(),
        flipped: z.boolean().optional(),
      }),
    },
    async (args) => {
      try {
        const next = await mutate(store, (doc) => {
          const layout = activeLayout(doc);
          const target = layout.pieces.find((piece) => piece.id === args.targetPieceId);
          if (!target) throw new Error('Target piece not found');
          const targetConnector = geometryOf(target).connectors.find(
            (connector) => connector.id === args.targetConnectorId,
          );
          if (!targetConnector) throw new Error('Unknown connector');
          const movingConnectorId =
            args.movingConnectorId ??
            inferMovingConnector(args.typeId, targetConnector.gender);
          return attachPiece(
            doc,
            args.typeId,
            args.targetPieceId,
            args.targetConnectorId,
            movingConnectorId,
            args.flipped ?? false,
          );
        });
        return text(activeLayout(next));
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not attach piece');
      }
    },
  );

  server.registerTool(
    'remove_piece',
    {
      title: 'Remove piece',
      description: 'Remove a piece from the active layout.',
      inputSchema: z.object({ pieceId: z.string() }),
      annotations: { destructiveHint: true },
    },
    async ({ pieceId }) => {
      try {
        const loaded = await store.load();
        if (loaded.status === 'ok') await store.backup?.('before-remove-piece');
        const next = await mutate(store, (doc) => deletePiece(doc, pieceId));
        return text(activeLayout(next));
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not remove piece');
      }
    },
  );

  server.registerTool(
    'set_switch',
    {
      title: 'Set switch',
      description:
        'Set a switch or turntable to an explicit state: main/diverge for curved switches and the 4-way turntable, left/right for a Y switch.',
      inputSchema: z.object({
        pieceId: z.string(),
        state: z.enum(['main', 'diverge', 'left', 'right']),
      }),
      annotations: { idempotentHint: true },
    },
    async ({ pieceId, state }) => {
      try {
        const next = await mutate(store, (doc) => setSwitch(doc, pieceId, state));
        const piece = activeLayout(next).pieces.find((item) => item.id === pieceId);
        return text({ pieceId, switchState: piece?.switchState });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not set switch');
      }
    },
  );

  server.registerTool(
    'attach_chain',
    {
      title: 'Attach chain',
      description:
        'Attach a sequence of pieces by connector, starting from an open connector or the first unused connector on the active layout. No coordinates are required.',
      inputSchema: z.object({
        typeIds: z.array(z.string()).min(1).max(40),
        targetPieceId: z.string().optional(),
        targetConnectorId: z.string().optional(),
      }),
    },
    async ({ typeIds, targetPieceId, targetConnectorId }) => {
      try {
        const next = await mutate(store, (doc) => {
          let current = doc;
          let pieceId = targetPieceId;
          let connectorId = targetConnectorId;
          if (!pieceId || !connectorId) {
            const open = unusedConnectors(activeLayout(current))[0];
            if (!open) throw new Error('No open connector to start the chain');
            pieceId = open.pieceId;
            connectorId = open.connectorId;
          }
          for (const typeId of typeIds) {
            const layout = activeLayout(current);
            const target = layout.pieces.find((piece) => piece.id === pieceId);
            if (!target) throw new Error('Target piece not found');
            const targetConnector = geometryOf(target).connectors.find(
              (connector) => connector.id === connectorId,
            );
            if (!targetConnector) throw new Error('Unknown connector');
            current = attachPiece(
              current,
              typeId,
              pieceId,
              connectorId,
              inferMovingConnector(typeId, targetConnector.gender),
            );
            const placed = activeLayout(current).pieces.at(-1);
            if (!placed) throw new Error('Attach failed');
            const open = unusedConnectors(activeLayout(current)).find(
              (item) => item.pieceId === placed.id,
            );
            if (!open) break;
            pieceId = placed.id;
            connectorId = open.connectorId;
          }
          return current;
        });
        return text(activeLayout(next));
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not attach chain');
      }
    },
  );

  server.registerTool(
    'toggle_switch',
    {
      title: 'Toggle switch',
      description:
        'Toggle a switch or turntable on the active layout. Curved switches flip main/diverge; Y switches flip left/right; the 4-way turntable flips east-west / north-south.',
      inputSchema: z.object({ pieceId: z.string() }),
    },
    async ({ pieceId }) => {
      try {
        const next = await mutate(store, (doc) => toggleSwitch(doc, pieceId));
        const piece = activeLayout(next).pieces.find((item) => item.id === pieceId);
        return text({
          pieceId,
          switchState: piece?.switchState,
          layout: activeLayout(next),
        });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not toggle switch');
      }
    },
  );

  server.registerTool(
    'close_loop',
    {
      title: 'Close loop',
      description: 'Close a nearly meeting loop using recorded joint flex.',
      inputSchema: z.object({}),
    },
    async () => {
      try {
        const next = await mutate(store, (doc) => closeActiveLoop(doc));
        return text(activeLayout(next));
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not close loop');
      }
    },
  );

  server.registerTool(
    'get_usage',
    {
      title: 'Get usage',
      description: 'Compare pieces used on the active layout with owned quantities.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async () => {
      try {
        const doc = await loadOrCreate(store);
        return text(usageRows(doc.collection, activeLayout(doc)));
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not read usage');
      }
    },
  );

  server.registerTool(
    'validate_layout',
    {
      title: 'Validate layout',
      description:
        'Validate the active layout, or a named layout: stored connections, genders, and joint flex.',
      inputSchema: z.object({ layoutId: z.string().optional() }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ layoutId }) => {
      try {
        const doc = await loadOrCreate(store);
        const layout = layoutId
          ? doc.layouts.find((item) => item.id === layoutId)
          : activeLayout(doc);
        if (!layout) return error('Layout not found');
        const errors = validateWorkspace({ ...doc, layouts: [layout] });
        return text({ ok: errors.length === 0, errors, layoutId: layout.id });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not validate layout');
      }
    },
  );

  server.registerTool(
    'validate_workspace',
    {
      title: 'Validate workspace',
      description:
        'Validate stored connections, genders, and joint flex on every layout.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async () => {
      try {
        const errors = validateWorkspace(await loadOrCreate(store));
        return text({ ok: errors.length === 0, errors });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not validate');
      }
    },
  );

  server.registerTool(
    'run_trains',
    {
      title: 'Run trains',
      description:
        'Mark trains as running. In local dev the open editor reads this playback flag from the MCP data directory.',
      inputSchema: z.object({}),
      annotations: { idempotentHint: true },
    },
    async () => {
      try {
        const current = await playback.load();
        const next = { running: true, revision: current.revision + 1 };
        await playback.save(next);
        return text(next);
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not run trains');
      }
    },
  );

  server.registerTool(
    'stop_trains',
    {
      title: 'Stop trains',
      description:
        'Mark trains as stopped. In local dev the open editor pauses when this flag is written.',
      inputSchema: z.object({}),
      annotations: { idempotentHint: true },
    },
    async () => {
      try {
        const current = await playback.load();
        const next = { running: false, revision: current.revision + 1 };
        await playback.save(next);
        return text(next);
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not stop trains');
      }
    },
  );

  server.registerTool(
    'get_playback',
    {
      title: 'Get playback',
      description: 'Read whether MCP has asked trains to run or stop.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async () => {
      try {
        return text(await playback.load());
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not read playback');
      }
    },
  );

  server.registerTool(
    'import_workspace',
    {
      title: 'Import workspace',
      description: 'Replace the stored workspace from a validated JSON document.',
      inputSchema: z.object({ json: z.string().max(1_500_000) }),
      annotations: { destructiveHint: true },
    },
    async ({ json }) => {
      try {
        const parsed = importWorkspaceJson(json);
        await store.backup?.('before-import');
        await store.save(parsed);
        return text({ ok: true, revision: parsed.revision });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Import failed');
      }
    },
  );

  server.registerTool(
    'export_workspace',
    {
      title: 'Export workspace',
      description: 'Return the full workspace JSON for import into the browser editor.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async () => {
      try {
        return text(await loadOrCreate(store));
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not export');
      }
    },
  );

  return server;
}

function existingQuantity(
  doc: WorkspaceDocument,
  resolved: { typeId: string; product?: { id: string } | undefined },
): number {
  if (resolved.product) {
    return (
      doc.collection.products.find((product) => product.id === resolved.product?.id)
        ?.quantity ?? 0
    );
  }
  return doc.collection.products
    .filter(
      (product) => product.typeId === resolved.typeId && product.variant === 'generic',
    )
    .reduce((sum, product) => sum + product.quantity, 0);
}

function resolveImportItem(item: {
  query?: string | undefined;
  maker?: string | undefined;
  itemNumber?: string | undefined;
  typeId?: string | undefined;
  productId?: string | undefined;
}):
  | { ok: true; typeId: string; product?: ReturnType<typeof getCatalogProduct> }
  | {
      ok: false;
      query: string;
      reason: string;
      candidates: ReturnType<typeof matchCatalogQuery>['candidates'];
    } {
  if (item.productId) {
    const product = getCatalogProduct(item.productId);
    if (!product) {
      return {
        ok: false,
        query: item.productId,
        reason: 'Unknown productId',
        candidates: [],
      };
    }
    return { ok: true, typeId: product.typeId, product };
  }
  if (item.typeId) {
    if (!tryGetPieceType(item.typeId)) {
      return {
        ok: false,
        query: item.typeId,
        reason: 'Unknown typeId',
        candidates: [],
      };
    }
    return { ok: true, typeId: item.typeId };
  }
  const query = item.itemNumber ?? item.query;
  if (!query) {
    return {
      ok: false,
      query: '',
      reason: 'Need query, itemNumber, typeId, or productId',
      candidates: [],
    };
  }
  const match = matchCatalogQuery(query, item.maker);
  if (!match.matched || !match.typeId) {
    return {
      ok: false,
      query,
      reason: 'No unique catalog match',
      candidates: match.candidates,
    };
  }
  const product = match.productId ? getCatalogProduct(match.productId) : undefined;
  return product
    ? { ok: true, typeId: match.typeId, product }
    : { ok: true, typeId: match.typeId };
}
