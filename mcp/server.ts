// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * MCP tool factory. Importing this module does not start stdio.
 * The stdio entry point is mcp/stdio.ts.
 *
 * createServer(store) is transport-agnostic: stdio, tests, and a future
 * Cloudflare Worker Streamable HTTP handler all share this factory.
 */
import { McpServer } from '@modelcontextprotocol/server';
import type { WorkspaceStore } from '../src/persist/store';
import { MemoryPlaybackStore, type PlaybackStore } from './playback';
import { registerCatalogTools } from './tools/catalog';
import { registerCollectionTools } from './tools/collection';
import { registerLayoutTools } from './tools/layouts';
import { registerObjectTools } from './tools/objects';
import { registerPieceTools } from './tools/pieces';
import { registerReadyLayoutTools } from './tools/ready';
import { registerSetTools } from './tools/sets';
import { registerSuggestTools } from './tools/suggest';
import { registerTrackTools } from './tools/track';
import { registerTrainTools } from './tools/trains';
import { registerValidateTools } from './tools/validate';
import { registerWorkspaceTools } from './tools/workspace';
import type { ToolServer } from './tools/helpers';

export interface ServerOptions {
  playback?: PlaybackStore;
}

export function createServer(
  store: WorkspaceStore,
  options: ServerOptions = {},
): McpServer {
  const server = new McpServer(
    {
      name: 'clickety-tracks',
      title: 'Clickety Tracks',
      description: 'Build and run wooden train layouts',
      version: '0.4.0',
    },
    { maxToolInputElements: 8_000 },
  );
  registerTools(server, store, options);
  return server;
}

/**
 * The tool definitions. The browser registers the same ones, see src/agent/tools.ts.
 * Tools register in a fixed order, which clients see as the tool list order.
 */
export function registerTools(
  server: ToolServer,
  store: WorkspaceStore,
  options: ServerOptions = {},
): void {
  const playback = options.playback ?? new MemoryPlaybackStore();
  registerCatalogTools(server);
  registerCollectionTools(server, store);
  registerLayoutTools(server, store);
  registerPieceTools(server, store);
  registerObjectTools(server, store);
  registerTrackTools(server, store);
  registerValidateTools(server, store);
  registerTrainTools(server, store, playback);
  registerWorkspaceTools(server, store);
  registerSetTools(server, store);
  registerSuggestTools(server, store);
  registerReadyLayoutTools(server, store);
}
