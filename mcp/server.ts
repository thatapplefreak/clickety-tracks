// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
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
import { expandCatalogSet } from '../src/catalog/api';
import { matchCatalogQuery } from '../src/catalog/match';
import { parseCollectionPaste } from '../src/catalog/paste';
import {
  getCatalogProduct,
  getCatalogSet,
  listCatalogProducts,
  listCatalogSets,
} from '../src/catalog/products';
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
  setCollectionQuantity,
  setSwitch,
  toggleSwitch,
  upsertCollectionProduct,
  validateWorkspace,
} from '../src/commands/workspace';
import { usageRows } from '../src/layout/collection';
import {
  coversTrack,
  moveObject,
  OBJECT_PRESETS,
  placeObject,
  presetOf,
  removeObject,
  setObjectRotation,
} from '../src/layout/objects';
import { activeLayout, emptyLayout, replaceActiveLayout } from '../src/layout/document';
import { unusedConnectors } from '../src/layout/graph';
import { validateLayout } from '../src/layout/validate';
import { geometryOf } from '../src/catalog/geometry';
import {
  worldConnector,
  worldConnectors,
  type WorldConnector,
} from '../src/geometry/pose';
import { makePlacedPiece } from '../src/layout/piece';
import { READY_LAYOUTS } from '../src/presets/ready';
import { handleSuggestRequest, type LayoutSuggestion } from '../src/suggest';
import { uncoupleDef } from '../src/train/couple';
import { setSafeRunning, setTrainOptions, speedName } from '../src/train/roster';
import type { WorkspaceStore } from '../src/persist/store';
import type { CollectionProduct, Layout, WorkspaceDocument } from '../src/layout/types';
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

/** The running options of a layout, as the train tools report them. */
function runningOptions(layout: Layout) {
  return {
    safeRunning: layout.safeRunning ?? false,
    trains: layout.trains.map((train) => ({
      id: train.id,
      name: train.name,
      cars: train.cars.map((car) => car.kind),
      speed: speedName(train.speedMmS ?? 90) ?? 'custom',
      routing: train.routing ?? 'set',
    })),
  };
}

/** An angle in degrees from 0 up to 360, to 0.01. Rounding comes first, as it can reach 360. */
function reportedDegrees(radians: number): number {
  return (Math.round((radians * 18_000) / Math.PI) / 100) % 360;
}

/** A table object as the object tools report it. */
function objectRow(layout: Layout, objectId: string) {
  const object = layout.objects.find((item) => item.id === objectId);
  if (!object) throw new Error('Object not found');
  const { widthMm, depthMm } = presetOf(object);
  return {
    id: object.id,
    name: object.name,
    kind: object.kind,
    x: object.x,
    y: object.y,
    rotationDeg: reportedDegrees(object.rotation),
    widthMm,
    depthMm,
    coversTrack: coversTrack(layout, object),
    ...(object.attachedTo ? { attachedToPieceId: object.attachedTo.pieceId } : {}),
  };
}

/**
 * First opposite-gender end, or the one at the target's height when a piece has several,
 * so a short ramp goes up to a hill with its high end and out to flat track with its low.
 */
function inferMovingConnector(
  typeId: string,
  target: WorldConnector,
  flipped = false,
): string {
  const type = tryGetPieceType(typeId);
  if (!type) throw new Error(`Unknown piece type ${typeId}`);
  const piece = makePlacedPiece(typeId, { x: 0, y: 0, flipped });
  const gapOf = (end: WorldConnector) => Math.abs(end.z - target.z);
  const match = worldConnectors(piece, type)
    .filter((end) => end.gender !== target.gender)
    .reduce<WorldConnector | null>(
      (best, end) => (best && gapOf(best) <= gapOf(end) ? best : end),
      null,
    );
  if (!match) {
    throw new Error(`No opposite-gender connector on ${typeId}; add an adapter`);
  }
  return match.connectorId;
}

export function createServer(
  store: WorkspaceStore,
  options: ServerOptions = {},
): McpServer {
  const server = new McpServer(
    {
      name: 'clickety-tracks',
      title: 'Clickety Tracks',
      description: 'Build and run wooden train layouts',
      version: '0.4.0',
    },
    { maxToolInputElements: 8_000 },
  );
  registerTools(server, store, options);
  return server;
}

/** The tool definitions. The browser registers the same ones, see src/agent/tools.ts. */
export function registerTools(
  server: Pick<McpServer, 'registerTool'>,
  store: WorkspaceStore,
  options: ServerOptions = {},
): void {
  const playback = options.playback ?? new MemoryPlaybackStore();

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
        'Place a piece. x and y are optional: omit them to drop the first piece at the table origin, or to snap near 0,0. Prefer attach_piece once a layout has open connectors. Open ends that then meet within joint play are joined too, so the last piece closes a loop.',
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
        'Attach a new piece to a specific open connector. Male only joins female. movingConnectorId is optional: the first opposite-gender connector is used, or the one at the same height on a short hill ramp. A hill needs an end ramp at each end: ramp_hill_end is male at both ends, and ramp_hill_end_female joins a male end of flat track. No coordinates are required. Other open ends that then meet are joined too.',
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
            inferMovingConnector(
              args.typeId,
              worldConnector(target, targetConnector),
              args.flipped,
            );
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
    'list_objects',
    {
      title: 'List table objects',
      description:
        'List the buildings, stops, signs, trees, and hills on the active layout, or a named layout id. x and y are the middle in millimetres from the table centre. coversTrack is true when an object stands on track. attachedToPieceId is the track that an object with magnets holds on to and moves with.',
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
        return text({
          layoutId: layout.id,
          table: layout.table,
          objects: layout.objects.map((object) => objectRow(layout, object.id)),
        });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not list objects');
      }
    },
  );

  server.registerTool(
    'place_object',
    {
      title: 'Place table object',
      description:
        'Place a building, stop, sign, tree, or hill on the active layout with its middle at x, y, in millimetres from the table centre. rotationDeg is counter-clockwise and defaults to 0. A point off the table is refused. Standing on track is allowed and reported as coversTrack. The yellow water tower has magnets: within 70 mm of the middle of a track it moves to the side of that track, faces it, and stays attached, and rotationDeg is not used. Objects are not part of the collection. Returns the new object with its id.',
      inputSchema: z.object({
        model: z.enum(OBJECT_PRESETS.map((preset) => preset.id)),
        x: z.number(),
        y: z.number(),
        rotationDeg: z.number().min(-360).max(360).optional(),
      }),
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    async ({ model, x, y, rotationDeg }) => {
      try {
        const rotation = ((rotationDeg ?? 0) * Math.PI) / 180;
        const next = await mutate(store, (doc) => {
          const placed = placeObject(activeLayout(doc), model, x, y);
          const { id } = placed.objects.at(-1)!;
          // Track decides the angle of an object that attached to it.
          if (placed.objects.at(-1)!.attachedTo) return replaceActiveLayout(doc, placed);
          return replaceActiveLayout(doc, setObjectRotation(placed, id, rotation));
        });
        const layout = activeLayout(next);
        return text(objectRow(layout, layout.objects.at(-1)!.id));
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not place object');
      }
    },
  );

  server.registerTool(
    'move_object',
    {
      title: 'Move table object',
      description:
        'Move a table object on the active layout so that its middle is at x, y, in millimetres from the table centre. A point off the table is refused. The yellow water tower attaches to track within 70 mm and comes off when moved clear of it. Ids come from list_objects.',
      inputSchema: z.object({
        objectId: z.string(),
        x: z.number(),
        y: z.number(),
      }),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async ({ objectId, x, y }) => {
      try {
        const next = await mutate(store, (doc) =>
          replaceActiveLayout(doc, moveObject(activeLayout(doc), objectId, x, y)),
        );
        return text(objectRow(activeLayout(next), objectId));
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not move object');
      }
    },
  );

  server.registerTool(
    'rotate_object',
    {
      title: 'Rotate table object',
      description:
        'Turn a table object on the active layout to an angle in degrees, counter-clockwise. The angle is absolute, not added to the current one. Turning an object that is attached to track takes it off.',
      inputSchema: z.object({
        objectId: z.string(),
        rotationDeg: z.number().min(-360).max(360),
      }),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async ({ objectId, rotationDeg }) => {
      try {
        const rotation = (rotationDeg * Math.PI) / 180;
        const next = await mutate(store, (doc) =>
          replaceActiveLayout(
            doc,
            setObjectRotation(activeLayout(doc), objectId, rotation),
          ),
        );
        return text(objectRow(activeLayout(next), objectId));
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not rotate object');
      }
    },
  );

  server.registerTool(
    'remove_object',
    {
      title: 'Remove table object',
      description: 'Remove a table object from the active layout.',
      inputSchema: z.object({ objectId: z.string() }),
      annotations: { destructiveHint: true },
    },
    async ({ objectId }) => {
      try {
        const loaded = await store.load();
        if (loaded.status === 'ok') await store.backup?.('before-remove-object');
        const next = await mutate(store, (doc) =>
          replaceActiveLayout(doc, removeObject(activeLayout(doc), objectId)),
        );
        const layout = activeLayout(next);
        return text({
          removed: objectId,
          objects: layout.objects.map((object) => objectRow(layout, object.id)),
        });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not remove object');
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
              inferMovingConnector(typeId, worldConnector(target, targetConnector)),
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
      description:
        'Close a nearly meeting loop using joint flex. Placing and attaching pieces already does this, so it is rarely needed.',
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
        'Validate the active layout, or a named layout, with the core validateLayout API. Issues include open ends, gender mismatches, unsupported elevated pieces, overlaps, off-table pieces, and collection shortfalls.',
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
        const issues = validateLayout(layout, doc.collection);
        const connectionErrors = validateWorkspace({ ...doc, layouts: [layout] });
        const errors = [...issues.map((issue) => issue.message), ...connectionErrors];
        return text({
          ok: issues.length === 0 && connectionErrors.length === 0,
          layoutId: layout.id,
          source: 'core',
          issues,
          errors,
        });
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
        'Mark trains as running, and optionally change how they run on the active layout. In local dev the open editor reads this from the MCP data directory; changed options put the trains back at their starting places. Use get_playback for train ids. Trains always stop for a short time at station track.',
      inputSchema: z.object({
        safeRunning: z
          .boolean()
          .optional()
          .describe(
            'true: trains wait for track held by another train. false: trains can crash.',
          ),
        trains: z
          .array(
            z.object({
              trainId: z.string(),
              speed: z.enum(['slow', 'normal', 'fast']).optional(),
              routing: z
                .enum(['set', 'alternate', 'random'])
                .optional()
                .describe(
                  'Branch to take at facing switches: as the switch is set, each in turn, or random.',
                ),
            }),
          )
          .max(50)
          .optional(),
      }),
      annotations: { idempotentHint: false },
    },
    async ({ safeRunning, trains = [] }) => {
      try {
        const change = (doc: WorkspaceDocument) => {
          let layout = activeLayout(doc);
          for (const { trainId, ...options } of trains) {
            layout = setTrainOptions(layout, trainId, options);
          }
          if (safeRunning !== undefined) layout = setSafeRunning(layout, safeRunning);
          return replaceActiveLayout(doc, layout);
        };
        const changed = safeRunning !== undefined || trains.length > 0;
        const doc = changed ? await mutate(store, change) : await loadOrCreate(store);
        const current = await playback.load();
        const next = { running: true, revision: current.revision + 1 };
        await playback.save(next);
        return text({ ...next, ...runningOptions(activeLayout(doc)) });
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
      description:
        'Read whether MCP has asked trains to run or stop, and the running options of each train on the active layout.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async () => {
      try {
        const options = runningOptions(activeLayout(await loadOrCreate(store)));
        return text({ ...(await playback.load()), ...options });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not read playback');
      }
    },
  );

  server.registerTool(
    'uncouple_train',
    {
      title: 'Uncouple train',
      description:
        'Split the last vehicle off a train on the active layout. Cars with no engine stand still; a slow train that runs into them from behind couples to them.',
      inputSchema: z.object({ trainId: z.string() }),
      annotations: { idempotentHint: false },
    },
    async ({ trainId }) => {
      try {
        let splitId = '';
        const next = await mutate(store, (doc) => {
          const result = uncoupleDef(activeLayout(doc), trainId);
          splitId = result.split.id;
          return replaceActiveLayout(doc, result.layout);
        });
        return text({ splitTrainId: splitId, ...runningOptions(activeLayout(next)) });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not uncouple train');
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

  server.registerTool(
    'list_ready_layouts',
    {
      title: 'List ready-made layouts',
      description:
        'List ready-made layouts in two groups. official-set: layouts pictured for a boxed set, with the track they use (requiredPieces), the catalog sets that hold it (setIds), and the source page (official). destination: layouts built around classic destinations, with any pieces to add. Load one with load_ready_layout.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    () =>
      text({
        layouts: READY_LAYOUTS.map(({ build: _build, ...item }) => item),
      }),
  );

  server.registerTool(
    'load_ready_layout',
    {
      title: 'Load ready-made layout',
      description:
        'Add a ready-made layout to the workspace and make it the active one. Other layouts stay.',
      inputSchema: z.object({ id: z.string().min(1).max(80) }),
      annotations: { idempotentHint: false },
    },
    async ({ id }) => {
      try {
        const ready = READY_LAYOUTS.find((item) => item.id === id);
        if (!ready) return error(`Unknown ready-made layout ${id}`);
        const next = await mutate(store, (doc) => replaceLayout(doc, ready.build()));
        return text({ id, layout: activeLayout(next) });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not load the layout');
      }
    },
  );
}

function applyMatchedRow(
  doc: WorkspaceDocument,
  row: { typeId?: string; productId?: string; quantity: number },
  mode: 'set' | 'add',
): WorkspaceDocument {
  if (row.productId) {
    const product = getCatalogProduct(row.productId);
    if (!product) throw new Error(`Unknown product ${row.productId}`);
    const existing =
      doc.collection.products.find((item) => item.id === product.id)?.quantity ?? 0;
    const quantity = mode === 'add' ? existing + row.quantity : row.quantity;
    const nextProduct: CollectionProduct = {
      id: product.id,
      name: product.name,
      typeId: product.typeId,
      quantity,
      brand: product.maker,
      sku: product.itemNumber,
      variant: 'catalog',
    };
    if (product.measured) {
      nextProduct.measured = {
        ...(product.measured.lengthMm !== undefined
          ? { lengthMm: product.measured.lengthMm }
          : {}),
        ...(product.measured.radiusMm !== undefined
          ? { radiusMm: product.measured.radiusMm }
          : {}),
        ...(product.measured.notes ? { notes: product.measured.notes } : {}),
      };
    }
    return upsertCollectionProduct(doc, nextProduct);
  }
  if (!row.typeId) throw new Error('Matched row needs a typeId');
  // Generic row only: counting branded pieces here would copy them into it.
  const current = existingQuantity(doc, { typeId: row.typeId });
  const quantity = mode === 'add' ? current + row.quantity : row.quantity;
  return setCollectionQuantity(doc, row.typeId, quantity);
}

function applySetToCollection(
  doc: WorkspaceDocument,
  setId: string,
  copies: number,
  mode: 'set' | 'add',
): WorkspaceDocument {
  if (copies < 1) return doc;
  let current = doc;
  for (const piece of expandCatalogSet(setId, copies)) {
    current = applyMatchedRow(
      current,
      {
        typeId: piece.typeId,
        quantity: piece.quantity,
        ...(piece.productId ? { productId: piece.productId } : {}),
      },
      mode,
    );
  }
  return current;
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
