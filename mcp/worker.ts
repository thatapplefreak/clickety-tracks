// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * Local Cloudflare Worker scaffold for Streamable HTTP MCP.
 * Run with `npm run mcp:http` (`wrangler dev -c mcp/wrangler.jsonc`). Do not deploy from this repo.
 *
 * Workspace state lives in isolate memory for local development. A later
 * remote deployment would swap in a per-user store.
 */
import { MemoryStore } from '../src/persist/store';
import { MemoryPlaybackStore } from './playback';
import { handleMcpHttpRequest } from './http';

const store = new MemoryStore();
const playback = new MemoryPlaybackStore();

export default {
  async fetch(request: Request): Promise<Response> {
    return handleMcpHttpRequest(request, store, { playback });
  },
};
