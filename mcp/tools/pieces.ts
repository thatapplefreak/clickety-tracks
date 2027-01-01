// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Piece tools: open connectors, placing, attaching, and removing track. */
import * as z from 'zod/v4';
import type { WorkspaceStore } from '../../src/persist/store';
import { attachPiece, deletePiece, placePiece } from '../../src/commands/workspace';
import { geometryOf } from '../../src/catalog/geometry';
import { worldConnector } from '../../src/geometry/pose';
import { activeLayout } from '../../src/layout/document';
import { unusedConnectors } from '../../src/layout/graph';
import {
  error,
  inferMovingConnector,
  loadOrCreate,
  mutate,
  text,
  type ToolServer,
} from './helpers';

export function registerPieceTools(server: ToolServer, store: WorkspaceStore): void {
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
}
