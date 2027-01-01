import { build, type Rolldown } from 'vite';
import { beforeAll, describe, expect, it, vi } from 'vitest';

/** Vite warns about a chunk above this size. */
const MAX_CHUNK_BYTES = 500_000;

type Chunk = Rolldown.OutputChunk;

describe('production bundle', () => {
  let chunks: Chunk[] = [];
  const bytes = (chunk: Chunk) => Buffer.byteLength(chunk.code);

  /** The chunks a first visit downloads: the entry and everything it imports. */
  function firstLoad(): Chunk[] {
    const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
    const found = new Set(chunks.filter((chunk) => chunk.isEntry));
    for (const chunk of found) {
      for (const name of chunk.imports) {
        const next = byName.get(name);
        if (next) found.add(next);
      }
    }
    return [...found];
  }

  beforeAll(async () => {
    // Vitest sets this to `test`, which would put development code in the bundle.
    const mode = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const result = await build({ logLevel: 'error', build: { write: false } });
      const { output } = result as Rolldown.RolldownOutput;
      chunks = output.filter((item) => item.type === 'chunk');
    } finally {
      process.env.NODE_ENV = mode;
    }
  }, 60_000);

  it('keeps every chunk under the size Vite warns about', () => {
    expect(chunks.length).toBeGreaterThan(1);
    const large = chunks.filter((chunk) => bytes(chunk) > MAX_CHUNK_BYTES);
    expect(large.map((chunk) => chunk.fileName)).toEqual([]);
  });

  it('leaves code that only the 3D view uses out of the first load', () => {
    const only3d = /src\/render3d\/|three\/examples\//;
    const modules = (list: Chunk[]) =>
      list.flatMap((chunk) => chunk.moduleIds).filter((id) => only3d.test(id));
    expect(modules(firstLoad())).toEqual([]);
    expect(modules(chunks)).not.toEqual([]);
  });

  it('loads the agent tools on demand, without the MCP SDK', () => {
    const modules = (list: Chunk[]) =>
      list.flatMap((chunk) =>
        Object.entries(chunk.modules)
          .filter(([, module]) => module.renderedLength > 0)
          .map(([id]) => id),
      );
    const tools = (id: string) => /src\/agent\/tools\.ts$|mcp\/server\.ts$/.test(id);
    expect(modules(firstLoad()).filter(tools)).toEqual([]);
    expect(modules(chunks).filter(tools)).toHaveLength(2);
    expect(modules(chunks).filter((id) => id.includes('@modelcontextprotocol'))).toEqual(
      [],
    );
  });

  it('has no test hook', () => {
    for (const chunk of chunks) expect(chunk.code).not.toContain('__trainTable');
  });

  it('loads every file from BASE_PATH when it is set', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('BASE_PATH', '/some/folder');
    try {
      const result = await build({ logLevel: 'error', build: { write: false } });
      const { output } = result as Rolldown.RolldownOutput;
      for (const name of ['index.html', '404.html']) {
        const page = output.find((item) => item.fileName === name);
        const html = page?.type === 'asset' ? String(page.source) : '';
        // The canonical link is always the public address.
        const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
          .map((match) => match[1]!)
          .filter(
            (url) =>
              !/^(https:\/\/(clicketytracks\.app|byronzaharako\.dev)\/$|mailto:)/.test(
                url,
              ),
          );
        expect(urls.length).toBeGreaterThan(2);
        expect(urls.filter((url) => !url.startsWith('/some/folder/'))).toEqual([]);
      }
    } finally {
      vi.unstubAllEnvs();
    }
  }, 60_000);
});
