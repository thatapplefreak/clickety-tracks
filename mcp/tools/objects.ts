// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Table object tools: buildings, stops, signs, trees, and hills. */
import * as z from 'zod/v4';
import type { WorkspaceStore } from '../../src/persist/store';
import {
  moveObject,
  OBJECT_PRESETS,
  placeObject,
  removeObject,
  setObjectRotation,
} from '../../src/layout/objects';
import { activeLayout, replaceActiveLayout } from '../../src/layout/document';
import { error, loadOrCreate, mutate, objectRow, text, type ToolServer } from './helpers';

export function registerObjectTools(server: ToolServer, store: WorkspaceStore): void {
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
}
