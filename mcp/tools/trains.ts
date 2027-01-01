// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Train tools: running, stopping, playback, and uncoupling. */
import * as z from 'zod/v4';
import type { WorkspaceStore } from '../../src/persist/store';
import type { WorkspaceDocument } from '../../src/layout/types';
import { activeLayout, replaceActiveLayout } from '../../src/layout/document';
import { uncoupleDef } from '../../src/train/couple';
import { setSafeRunning, setTrainOptions } from '../../src/train/roster';
import type { PlaybackStore } from '../playback';
import {
  error,
  loadOrCreate,
  mutate,
  runningOptions,
  text,
  type ToolServer,
} from './helpers';

export function registerTrainTools(
  server: ToolServer,
  store: WorkspaceStore,
  playback: PlaybackStore,
): void {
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
}
