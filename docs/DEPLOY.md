# Deploying the site

The site is static. It runs as an assets-only Cloudflare Worker named `clickety-tracks`, built from this repository by Workers Builds and served at <https://clicketytracks.app/>.

| Workers Builds setting | Value                 |
| ---------------------- | --------------------- |
| Build command          | `npm run build:site`  |
| Deploy command         | `npx wrangler deploy` |
| Root directory         | `/`                   |

Workers Builds installs the dependencies before the build command. No secrets or environment variables are needed. Building needs Node 22.12 or later, and Wrangler needs 22.19 or later. The default on Workers Builds, Node 24, is fine.

- `build:site` builds for `/` and writes the site to `dist/`, without source maps. The root `wrangler.jsonc` uploads that folder.
- `npm run build` writes to `dist/` too, with source maps. Do not deploy after it. If that happens, `public/.assetsignore` still keeps `*.map` files from being uploaded.
- `404.html` is served for any path that does not exist.
- Routes and custom domains are not in `wrangler.jsonc`. Set them for the Worker in the Cloudflare dashboard.

To check a build locally, run `npm run build:site`, then `npx wrangler deploy --dry-run`. To open it, run `npm run preview`.

## Legal pages

The pages in `legal/` are static and are built into `dist/legal/`. Text marked `TODO-LEGAL` there and in `src/ui/legal.ts` is a placeholder. To check that none is left before a release, run `LEGAL_RELEASE=1 npx vitest run tests/legal.test.ts`. CI does not run that check yet.

The build lists every bundled package on `/legal/licenses/` and in `THIRD_PARTY_LICENSES.txt`. It fails if a package has no license, or one that `build/licenses.ts` does not allow. LGPL and MPL packages are allowed with a warning.

## Serving from a folder

`npm run build:subfolder` builds for `/clickety-tracks/` and writes to `dist/clickety-tracks/`. Assets are matched against the full URL path, so the folder must have the same name as the path. To open it, run `npm run preview -- --base /clickety-tracks/ --outDir dist/clickety-tracks`. For another folder, set `BASE_PATH`, such as `BASE_PATH=/trains/ npm run build -- --outDir dist/trains`.

## MCP Worker

The MCP Worker, `clickety-tracks-mcp`, is separate and is not deployed. It has no sign-in yet, and everyone would share one workspace. Its config is `mcp/wrangler.jsonc`, so every command for it needs `-c`, such as `npx wrangler deploy -c mcp/wrangler.jsonc --dry-run`.
