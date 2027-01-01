/**
 * Local stdio MCP server for Track Table.
 *
 * stdout is reserved for JSON-RPC. Log only to stderr.
 *
 * Later this same tool surface can move to a Cloudflare Worker that speaks
 * MCP over HTTP, with the workspace stored in D1 or R2 instead of a local file.
 */
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { CATALOG, listPieceTypes, tryGetPieceType } from '../src/catalog/catalog';
import { addQuantity, setQuantity } from '../src/layout/collection';
import { createWorkspace, parseWorkspace } from '../src/layout/document';
import { rebuildConnections } from '../src/layout/connections';
import { readStore, storePath, writeStore } from './store';

function text(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

function createServer(): McpServer {
  const server = new McpServer({ name: 'train-table-builder', version: '0.1.0' });

  server.registerTool(
    'list_catalog',
    {
      description:
        'List generic 40 mm wooden track piece types and connector definitions.',
      inputSchema: z.object({}),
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
      description: 'Read the current collection inventory.',
      inputSchema: z.object({}),
    },
    async () => text((await readStore()).collection),
  );

  server.registerTool(
    'set_collection_item',
    {
      description: 'Set the owned quantity of one piece type.',
      inputSchema: z.object({
        typeId: z.string(),
        quantity: z.number().int().min(0),
      }),
    },
    async ({ typeId, quantity }) => {
      if (!tryGetPieceType(typeId)) {
        return { ...text({ error: `Unknown piece type ${typeId}` }), isError: true };
      }
      const store = await readStore();
      store.collection = setQuantity(store.collection, typeId, quantity);
      await writeStore(store);
      return text(store.collection);
    },
  );

  server.registerTool(
    'add_to_collection',
    {
      description: 'Add to the owned quantity of one piece type.',
      inputSchema: z.object({
        typeId: z.string(),
        delta: z.number().int(),
      }),
    },
    async ({ typeId, delta }) => {
      if (!tryGetPieceType(typeId)) {
        return { ...text({ error: `Unknown piece type ${typeId}` }), isError: true };
      }
      const store = await readStore();
      store.collection = addQuantity(store.collection, typeId, delta);
      await writeStore(store);
      return text(store.collection);
    },
  );

  server.registerTool(
    'get_layout',
    {
      description: 'Read the current layout, including pieces and rebuilt connections.',
      inputSchema: z.object({}),
    },
    async () => text((await readStore()).layout),
  );

  server.registerTool(
    'create_layout',
    {
      description:
        'Replace the current layout with a new named layout and optional pieces.',
      inputSchema: z.object({
        name: z.string(),
        pieces: z
          .array(
            z.object({
              id: z.string(),
              typeId: z.string(),
              x: z.number(),
              y: z.number(),
              rotation: z.number(),
              flipped: z.boolean(),
              switchState: z.enum(['main', 'diverge', 'left', 'right']).optional(),
            }),
          )
          .optional(),
      }),
    },
    async ({ name, pieces }) => {
      const store = await readStore();
      const placed = (pieces ?? []).map((piece) => {
        const nextPiece = {
          id: piece.id,
          typeId: piece.typeId,
          x: piece.x,
          y: piece.y,
          rotation: piece.rotation,
          flipped: piece.flipped,
        };
        return piece.switchState
          ? { ...nextPiece, switchState: piece.switchState }
          : nextPiece;
      });
      const next = createWorkspace(
        {
          id: store.layout.id,
          name,
          pieces: placed,
          connections: rebuildConnections(placed),
          train: null,
        },
        store.collection,
      );
      await writeStore(next);
      return text(next.layout);
    },
  );

  server.registerTool(
    'import_workspace',
    {
      description:
        'Replace the stored workspace from a train-table-builder JSON document.',
      inputSchema: z.object({
        json: z.string(),
      }),
    },
    async ({ json }) => {
      const parsed = parseWorkspace(JSON.parse(json) as unknown);
      await writeStore(parsed);
      return text({ ok: true, path: storePath() });
    },
  );

  return server;
}

void serveStdio(createServer);
console.error(`train-table-builder MCP server listening on stdio (${storePath()})`);
