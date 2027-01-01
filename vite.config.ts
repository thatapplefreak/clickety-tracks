import { readFileSync, watch, type FSWatcher } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

function dataDir(): string {
  return process.env.TRAIN_TABLE_DATA_DIR ?? path.resolve('data');
}

function readOptional(file: string): string | null {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function mcpLiveBridge(): Plugin {
  let watcher: FSWatcher | undefined;
  return {
    name: 'mcp-live-bridge',
    apply: 'serve',
    configureServer(server) {
      const dir = dataDir();
      const workspaceFile = path.join(dir, 'workspace.json');
      const playbackFile = path.join(dir, 'playback.json');

      server.middlewares.use('/mcp-workspace.json', (_req, res) => {
        const raw = readOptional(workspaceFile);
        if (!raw) {
          res.statusCode = 404;
          res.end('No MCP workspace file');
          return;
        }
        res.setHeader('Content-Type', 'application/json');
        res.end(raw);
      });

      server.middlewares.use('/mcp-playback.json', (_req, res) => {
        const raw = readOptional(playbackFile) ?? '{"running":true,"revision":1}';
        res.setHeader('Content-Type', 'application/json');
        res.end(raw);
      });

      const notify = (event: string) => {
        server.ws.send({ type: 'custom', event, data: { at: Date.now() } });
      };

      try {
        watcher = watch(dir, (_event, filename) => {
          if (filename === 'workspace.json') notify('mcp-workspace');
          if (filename === 'playback.json') notify('mcp-playback');
        });
      } catch {
        // data/ may not exist until the MCP server writes a file.
      }

      server.httpServer?.once('close', () => {
        watcher?.close();
      });
    },
  };
}

export default defineConfig({
  root: '.',
  publicDir: 'public',
  server: {
    port: 5173,
    strictPort: true,
  },
  plugins: [
    {
      name: 'dev-csp',
      transformIndexHtml(html, ctx) {
        if (!ctx.server) return html;
        return html.replace("connect-src 'self'", "connect-src 'self' ws: wss:");
      },
    },
    mcpLiveBridge(),
  ],
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
