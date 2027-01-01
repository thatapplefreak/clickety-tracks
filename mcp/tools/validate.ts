// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Checking tools: usage against the collection, and validation. */
import * as z from 'zod/v4';
import type { WorkspaceStore } from '../../src/persist/store';
import { validateWorkspace } from '../../src/commands/workspace';
import { usageRows } from '../../src/layout/collection';
import { activeLayout } from '../../src/layout/document';
import { validateLayout } from '../../src/layout/validate';
import { error, loadOrCreate, text, type ToolServer } from './helpers';

export function registerValidateTools(server: ToolServer, store: WorkspaceStore): void {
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
}
