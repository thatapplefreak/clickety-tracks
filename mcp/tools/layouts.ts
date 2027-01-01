// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Layout tools: read, list, create, and switch layouts. */
import * as z from 'zod/v4';
import type { WorkspaceStore } from '../../src/persist/store';
import { replaceLayout, setActiveLayout } from '../../src/commands/workspace';
import { activeLayout, emptyLayout } from '../../src/layout/document';
import { error, loadOrCreate, mutate, text, type ToolServer } from './helpers';

export function registerLayoutTools(server: ToolServer, store: WorkspaceStore): void {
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
}
