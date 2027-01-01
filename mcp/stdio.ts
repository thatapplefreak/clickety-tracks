// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import path from 'node:path';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { FilePlaybackStore } from './file-playback';
import { createServer } from './server';
import { FileWorkspaceStore, storePath } from './store';

const store = new FileWorkspaceStore();
const playback = new FilePlaybackStore(
  path.join(path.dirname(storePath()), 'playback.json'),
);
void serveStdio(() => createServer(store, { playback }));
console.error(`clickety-tracks MCP server listening on stdio (${storePath()})`);
