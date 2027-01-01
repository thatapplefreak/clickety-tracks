import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createServer } from './server';
import { FileWorkspaceStore, storePath } from './store';

const store = new FileWorkspaceStore();
void serveStdio(() => createServer(store));
console.error(`train-table-builder MCP server listening on stdio (${storePath()})`);
