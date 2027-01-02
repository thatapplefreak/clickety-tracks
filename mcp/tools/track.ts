// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Track tools: switches, signals, chains of pieces, and closing loops. */
import * as z from 'zod/v4';
import type { WorkspaceStore } from '../../src/persist/store';
import {
  attachPiece,
  closeActiveLoop,
  setSwitch,
  toggleSwitch,
} from '../../src/commands/workspace';
import { setSignal } from '../../src/commands/signal';
import { geometryOf } from '../../src/catalog/geometry';
import { worldConnector } from '../../src/geometry/pose';
import { activeLayout } from '../../src/layout/document';
import { unusedConnectors } from '../../src/layout/graph';
import { signalState } from '../../src/layout/signal';
import { error, inferMovingConnector, mutate, text, type ToolServer } from './helpers';

export function registerTrackTools(server: ToolServer, store: WorkspaceStore): void {
  server.registerTool(
    'set_switch',
    {
      title: 'Set switch',
      description:
        'Set a switch or turntable to an explicit state: main/diverge for curved switches and the 4-way turntable, left/right for a Y switch, and main/left/right for the T-switch (main joins stem and main by the straight, left joins stem and diverge, right joins main and diverge).',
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
    'set_signal',
    {
      title: 'Set signal',
      description:
        'Set a Stop & Go station (dest_signal_house) to stop or go. At stop, trains from either end wait just short of it; at go, they run through. In get_layout, a signal at stop has raised: true, and one at go has no raised field.',
      inputSchema: z.object({
        pieceId: z.string(),
        state: z.enum(['stop', 'go']),
      }),
      annotations: { idempotentHint: true },
    },
    async ({ pieceId, state }) => {
      try {
        const next = await mutate(store, (doc) => setSignal(doc, pieceId, state));
        const piece = activeLayout(next).pieces.find((item) => item.id === pieceId);
        return text({ pieceId, signal: piece ? signalState(piece) : null });
      } catch (err) {
        return error(err instanceof Error ? err.message : 'Could not set signal');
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
        'Toggle a switch or turntable on the active layout. Curved switches flip main/diverge; Y switches flip left/right; the T-switch goes main, left, right, then main again; the 4-way turntable flips east-west / north-south.',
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
}
