/**
 * MCP tool factory. Importing this module does not start stdio.
 * The stdio entry point is mcp/stdio.ts.
 */
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { CATALOG, listPieceTypes } from '../src/catalog/catalog';
import {
  attachPiece,
  closeActiveLoop,
  createEmptyWorkspace,
  deletePiece,
  importWorkspaceJson,
  placePiece,
  replaceLayout,
  setCollectionBulk,
  toggleSwitch,
  validateWorkspace,
} from '../src/commands/workspace';
import { usageRows } from '../src/layout/collection';
import { activeLayout, emptyLayout } from '../src/layout/document';
import type { WorkspaceStore } from '../src/persist/store';
import type { WorkspaceDocument } from '../src/layout/types';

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

export function createServer(store: WorkspaceStore): McpServer {
  const server = new McpServer({ name: 'train-table-builder', version: '0.2.0' });

  server.registerTool(
    'list_catalog',
    {
      description:
        'List generic 40 mm track types, including adapters and both crossings.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async () =>
      text({
        trackFamily: CATALOG.trackFamily,
        pieceTypes: listPieceTypes().map((piece) => ({
          id: piece.id,
          name: piece.name,
          category: piece.category,
          connectors: piece.connectors,
          switchable: piece.switchable,
        })),
      }),
  );

  server.registerTool(
    'get_collection',
    {
      description: 'Read collection products, including brand/SKU/variant when present.',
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
      description:
        'Idempotently set quantities for one or more products or generic types.',
      inputSchema: z.object({
        items: z
          .array(
            z.object({
              typeId: z.string().optional(),
              productId: z.string().optional(),
              quantity: z.number().int().min(0),
            }),
          )
          .min(1)
          .max(100),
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
    'get_layout',
    {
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
      description: 'List layout ids and names.',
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
      description:
        'Create a new empty layout and make it active. Does not delete others.',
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
    'place_piece',
    {
      description: 'Place a piece, snapping to a nearby open opposite-gender connector.',
      inputSchema: z.object({
        typeId: z.string(),
        x: z.number().finite(),
        y: z.number().finite(),
        rotation: z.number().finite().optional(),
        flipped: z.boolean().optional(),
      }),
    },
    async ({ typeId, x, y, rotation, flipped }) => {
      try {
        const next = await mutate(store, (doc) =>
          placePiece(doc, typeId, x, y, rotation ?? 0, flipped ?? false),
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
      description:
        'Attach a new piece to a specific open connector. Male only joins female.',
      inputSchema: z.object({
        typeId: z.string(),
        targetPieceId: z.string(),
        targetConnectorId: z.string(),
        movingConnectorId: z.string(),
        flipped: z.boolean().optional(),
      }),
    },
    async (args) => {
      try {
        const next = await mutate(store, (doc) =>
          attachPiece(
            doc,
            args.typeId,
            args.targetPieceId,
            args.targetConnectorId,
            args.movingConnectorId,
            args.flipped ?? false,
          ),
        );
        return text(activeLayout(next));
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not attach piece');
      }
    },
  );

  server.registerTool(
    'remove_piece',
    {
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
    'toggle_switch',
    {
      description: 'Toggle a switch on the active layout.',
      inputSchema: z.object({ pieceId: z.string() }),
    },
    async ({ pieceId }) => {
      try {
        const next = await mutate(store, (doc) => toggleSwitch(doc, pieceId));
        return text(activeLayout(next));
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not toggle switch');
      }
    },
  );

  server.registerTool(
    'close_loop',
    {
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
    'validate_workspace',
    {
      description: 'Validate stored connections, genders, and joint flex.',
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
    'import_workspace',
    {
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
