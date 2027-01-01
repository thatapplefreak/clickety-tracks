# Deploying the site

The site is static. It runs as an assets-only Cloudflare Worker named `clickety-tracks`, built from this repository by Workers Builds and served at `byronzaharako.dev/clickety-tracks/`.

| Workers Builds setting | Value                 |
| ---------------------- | --------------------- |
| Build command          | `npm run build:site`  |
| Deploy command         | `npx wrangler deploy` |
| Root directory         | `/`                   |

Workers Builds installs the dependencies before the build command. No secrets or environment variables are needed. Building needs Node 22.12 or later, and Wrangler needs 22.19 or later. The default on Workers Builds, Node 24, is fine.

- `build:site` clears `dist/` and writes the site to `dist/clickety-tracks/`. Assets are matched against the full URL path, so the folder must have the same name as the path.
- The root `wrangler.jsonc` uploads `dist/`. `npm run build` writes to `dist/` itself, for serving from `/`, so do not deploy after it.
- Routes are not in `wrangler.jsonc`. Add `byronzaharako.dev/clickety-tracks/*` to the Worker in Cloudflare. That pattern does not match `/clickety-tracks` without the last slash. Add `byronzaharako.dev/clickety-tracks` as a second route, and the Worker redirects it to `/clickety-tracks/`.

To check a build locally, run `npm run build:site`, then `npx wrangler deploy --dry-run`. To open it, run `npm run preview -- --base /clickety-tracks/ --outDir dist/clickety-tracks`.

## MCP Worker

The MCP Worker, `clickety-tracks-mcp`, is separate and is not deployed. It has no sign-in yet, and everyone would share one workspace. Its config is `mcp/wrangler.jsonc`, so every command for it needs `-c`, such as `npx wrangler deploy -c mcp/wrangler.jsonc --dry-run`.
