// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * Streamable HTTP face for the same createServer(store) factory used by stdio.
 * Importing this module does not start wrangler or bind a port.
 */
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { WorkspaceStore } from '../src/persist/store';
import { MemoryPlaybackStore, type PlaybackStore } from './playback';
import { createServer } from './server';

export interface HttpHandlerOptions {
  playback?: PlaybackStore;
}

export function createHttpHandler(
  store: WorkspaceStore,
  options: HttpHandlerOptions = {},
) {
  const playback = options.playback ?? new MemoryPlaybackStore();
  return createMcpHandler(() => createServer(store, { playback }));
}

export async function handleMcpHttpRequest(
  request: Request,
  store: WorkspaceStore,
  options: HttpHandlerOptions = {},
): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === '/' || url.pathname === '') {
    return new Response('Clickety Tracks MCP. POST Streamable HTTP to /mcp.\n', {
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  if (url.pathname !== '/mcp' && url.pathname !== '/mcp/') {
    return new Response('Not found', { status: 404 });
  }
  return createHttpHandler(store, options).fetch(request);
}
