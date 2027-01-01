import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createServer } from '../mcp/server';
import { MemoryStore } from '../src/persist/store';
import { createWorkspace } from '../src/layout/document';
import { buildOvalLayout } from '../src/layout/samples';
import { defaultCollection } from '../src/layout/collection';

function rpc(
  child: ReturnType<typeof spawn>,
  id: number,
  method: string,
  params: unknown,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      const lines = chunk.toString('utf8').split('\n').filter(Boolean);
      for (const line of lines) {
        const message = JSON.parse(line) as {
          id?: number;
          result?: unknown;
          error?: unknown;
        };
        if (message.id === id) {
          child.stdout?.off('data', onData);
          if (message.error) reject(message.error);
          else resolve(message.result);
        }
      }
    };
    child.stdout?.on('data', onData);
    child.stdin?.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), 8000);
  });
}

describe('MCP tools', () => {
  it('creates a server without starting stdio', async () => {
    const store = new MemoryStore();
    const server = createServer(store);
    expect(server).toBeTruthy();
    await store.save(createWorkspace(buildOvalLayout(), defaultCollection()));
    expect((await store.load()).status).toBe('ok');
  });

  it('invokes list_catalog and set_collection over stdio', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'ttb-mcp-'));
    const child = spawn('npx', ['tsx', 'mcp/stdio.ts'], {
      cwd: path.resolve('.'),
      env: { ...process.env, TRAIN_TABLE_DATA_DIR: dir },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    try {
      await rpc(child, 1, 'initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '0' },
      });
      child.stdin?.write(
        `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
      );
      const catalog = (await rpc(child, 2, 'tools/call', {
        name: 'list_catalog',
        arguments: {},
      })) as { content: { text: string }[] };
      expect(catalog.content[0]?.text).toContain('adapter_male_male');

      const updated = (await rpc(child, 3, 'tools/call', {
        name: 'set_collection',
        arguments: { items: [{ typeId: 'curve_large', quantity: 3 }] },
      })) as { content: { text: string }[] };
      expect(updated.content[0]?.text).toContain('"quantity": 3');
    } finally {
      child.kill();
    }
  });

  it('leaves a corrupt store unchanged', async () => {
    const store = new MemoryStore();
    store.setRaw('{"nope":true}');
    expect((await store.load()).status).toBe('corrupt');
  });
});
