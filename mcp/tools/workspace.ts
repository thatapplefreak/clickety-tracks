// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Workspace tools: import and export the whole workspace. */
import * as z from 'zod/v4';
import type { WorkspaceStore } from '../../src/persist/store';
import { importWorkspaceJson } from '../../src/commands/workspace';
import { error, loadOrCreate, text, type ToolServer } from './helpers';

export function registerWorkspaceTools(server: ToolServer, store: WorkspaceStore): void {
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
}
