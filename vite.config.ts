import { mkdirSync, readFileSync, statSync, watch, type FSWatcher } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { thirdPartyLicenses } from './build/licenses.ts';

function dataDir(): string {
  // The second name is from before the app was renamed. mcp/store.ts reads both too.
  return (
    process.env.CLICKETY_TRACKS_DATA_DIR ??
    process.env.TRAIN_TABLE_DATA_DIR ??
    path.resolve('data')
  );
}

/** The folder the app is served from, such as `/clickety-tracks/`. */
function basePath(): string {
  const folder = (process.env.BASE_PATH ?? '').replace(/^\/+|\/+$/g, '');
  return folder ? `/${folder}/` : '/';
}

function readOptional(file: string): string | null {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function mtimeMs(file: string): number {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

function mcpLiveBridge(): Plugin {
  let watcher: FSWatcher | undefined;
  let poll: ReturnType<typeof setInterval> | undefined;
  return {
    name: 'mcp-live-bridge',
    apply: 'serve',
    configureServer(server) {
      // These run before Vite strips the base from the URL.
      const { base } = server.config;
      const dir = dataDir();
      mkdirSync(dir, { recursive: true });
      const workspaceFile = path.join(dir, 'workspace.json');
      const playbackFile = path.join(dir, 'playback.json');

      server.middlewares.use(`${base}mcp-workspace.json`, (_req, res) => {
        const raw = readOptional(workspaceFile);
        if (!raw) {
          res.statusCode = 404;
          res.end('No MCP workspace file');
          return;
        }
        res.setHeader('Content-Type', 'application/json');
        res.end(raw);
      });

      server.middlewares.use(`${base}mcp-playback.json`, (_req, res) => {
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
        // Polling below still notices writes if watch is unavailable.
      }

      let lastWorkspace = mtimeMs(workspaceFile);
      let lastPlayback = mtimeMs(playbackFile);
      poll = setInterval(() => {
        const workspaceMtime = mtimeMs(workspaceFile);
        const playbackMtime = mtimeMs(playbackFile);
        if (workspaceMtime !== lastWorkspace) {
          lastWorkspace = workspaceMtime;
          notify('mcp-workspace');
        }
        if (playbackMtime !== lastPlayback) {
          lastPlayback = playbackMtime;
          notify('mcp-playback');
        }
      }, 750);

      server.httpServer?.once('close', () => {
        watcher?.close();
        if (poll) clearInterval(poll);
      });
    },
  };
}

export default defineConfig({
  root: '.',
  base: basePath(),
  publicDir: 'public',
  // The e2e server sets its own, so it can run beside `npm run dev`.
  cacheDir: process.env.CLICKETY_TRACKS_VITE_CACHE_DIR ?? 'node_modules/.vite',
  server: {
    port: 5173,
    strictPort: true,
  },
  plugins: [
    {
      name: 'dev-csp',
      transformIndexHtml(html, ctx) {
        if (!ctx.server) return html;
        // The legal pages have no script of their own, but Vite adds its client.
        return html
          .replace("connect-src 'self'", "connect-src 'self' ws: wss:")
          .replace(
            "default-src 'none'",
            "default-src 'none'; script-src 'self'; connect-src 'self' ws: wss:",
          );
      },
    },
    mcpLiveBridge(),
    thirdPartyLicenses(),
  ],
  build: {
    outDir: 'dist',
    // `build:site` turns these off.
    sourcemap: true,
    rolldownOptions: {
      // Cloudflare serves 404.html for a path that does not exist.
      input: [
        'index.html',
        '404.html',
        'legal/index.html',
        'legal/privacy/index.html',
        'legal/terms/index.html',
        'legal/trademarks/index.html',
        'legal/copyright/index.html',
        'legal/licenses/index.html',
      ],
      output: {
        // Vite drops these when it minifies. MIT and others require the notice to stay.
        comments: { legal: true },
        // Libraries change less often than the app, so browsers can keep them cached
        // between releases. The 2D table needs these too. Code that only the 3D view
        // uses, including Three.js extras, stays with that view. See PERFORMANCE.md.
        codeSplitting: {
          groups: [
            {
              name: 'three-core',
              test: /node_modules[\\/]three[\\/]build[\\/]three\.core\.js$/,
              priority: 2,
            },
            {
              name: 'three-renderer',
              test: /node_modules[\\/]three[\\/]build[\\/]three\.module\.js$/,
              priority: 1,
            },
            { name: 'zod', test: /node_modules[\\/]zod[\\/]/ },
          ],
        },
      },
    },
  },
});
