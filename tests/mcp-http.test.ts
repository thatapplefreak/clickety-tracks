import { describe, expect, it } from 'vitest';
import { handleMcpHttpRequest } from '../mcp/http';
import { MemoryPlaybackStore } from '../mcp/playback';
import { MemoryStore } from '../src/persist/store';

async function mcpPost(body: unknown): Promise<Response> {
  const store = new MemoryStore();
  const playback = new MemoryPlaybackStore();
  return handleMcpHttpRequest(
    new Request('http://127.0.0.1/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify(body),
    }),
    store,
    { playback },
  );
}

describe('Streamable HTTP MCP', () => {
  it('serves initialize and tools/list on /mcp', async () => {
    const initialized = await mcpPost({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'http-test', version: '0' },
      },
    });
    expect(initialized.status).toBe(200);
    const initBody = await readRpc(initialized);
    expect(initBody.result).toBeTruthy();

    const listed = await mcpPost({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    });
    expect(listed.status).toBe(200);
    const listBody = await readRpc(listed);
    const tools = (listBody.result as { tools?: { name: string }[] }).tools ?? [];
    const names = tools.map((tool) => tool.name);
    expect(names).toContain('suggest_layouts');
    expect(names).toContain('import_pasted_collection');
    expect(names).toContain('add_set_to_collection');
    expect(names).toContain('load_suggestion');
  });

  it('rejects unknown paths', async () => {
    const store = new MemoryStore();
    const response = await handleMcpHttpRequest(
      new Request('http://127.0.0.1/nope'),
      store,
    );
    expect(response.status).toBe(404);
  });
});

async function readRpc(response: Response): Promise<{ result?: unknown }> {
  const text = await response.text();
  const jsonLine = text
    .split('\n')
    .map((line) => line.replace(/^data:\s*/, '').trim())
    .find((line) => line.startsWith('{'));
  return JSON.parse(jsonLine ?? text) as { result?: unknown };
}
