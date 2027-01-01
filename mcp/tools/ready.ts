// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Ready-made layout tools. */
import * as z from 'zod/v4';
import type { WorkspaceStore } from '../../src/persist/store';
import { replaceLayout } from '../../src/commands/workspace';
import { activeLayout } from '../../src/layout/document';
import { READY_LAYOUTS } from '../../src/presets/ready';
import { error, mutate, text, type ToolServer } from './helpers';

export function registerReadyLayoutTools(
  server: ToolServer,
  store: WorkspaceStore,
): void {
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
