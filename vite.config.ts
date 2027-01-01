import { readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  publicDir: 'public',
  server: {
    port: 5173,
    strictPort: true,
  },
  plugins: [
    {
      name: 'mcp-workspace-file',
      configureServer(server) {
        server.middlewares.use('/mcp-workspace.json', (_req, res) => {
          try {
            const file = path.resolve('data/workspace.json');
            res.setHeader('Content-Type', 'application/json');
            res.end(readFileSync(file));
          } catch {
            res.statusCode = 404;
            res.end('No MCP workspace file');
          }
        });
      },
    },
  ],
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
