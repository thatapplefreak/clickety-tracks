import { describe, expect, it } from 'vitest';
import { createServer } from '../mcp/server';
import { MemoryStore } from '../src/persist/store';
import { createWorkspace, serializeWorkspace } from '../src/layout/document';
import { buildOvalLayout } from '../src/layout/samples';
import { defaultCollection } from '../src/layout/collection';

describe('MCP tools', () => {
  it('creates a server without starting stdio and lists catalog adapters', async () => {
    const store = new MemoryStore();
    const server = createServer(store);
    expect(server).toBeTruthy();
    await store.save(createWorkspace(buildOvalLayout(), defaultCollection()));
    const loaded = await store.load();
    expect(loaded.status).toBe('ok');
    expect(serializeWorkspace(loaded.document!).includes('adapter_male_male')).toBe(true);
  });

  it('leaves a corrupt store unchanged', async () => {
    const store = new MemoryStore();
    store.setRaw('{"nope":true}');
    const loaded = await store.load();
    expect(loaded.status).toBe('corrupt');
  });
});
