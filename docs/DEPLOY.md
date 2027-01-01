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

The pages in `legal/` are static and are built into `dist/legal/`. The contact address on all of them is `legal@clicketytracks.app`.

One placeholder is left, `TODO-LEGAL LICENSE-PATH` in `legal/licenses/index.html`. It waits for the owner to decide whether the repository goes public or the LGPL claim is removed. The build leaves the note out of the site. `npm test` fails if any other placeholder appears. To check that none at all is left, run `LEGAL_RELEASE=1 npx vitest run tests/legal.test.ts`.

- `public/_redirects` sends `/privacy`, `/terms`, `/licenses`, `/trademarks` and `/copyright` to the pages. Cloudflare reads it, and `npx wrangler dev` does too. Vite does not.
- `public/.well-known/security.txt` has an `Expires` date, 2027-12-31. Renew it before then.
- When the wording of the privacy notice or the terms changes, change the effective date too.
- The `email_off` comments stop Cloudflare from replacing the email address with a script, which the pages' security policy would block.

The build lists every bundled package on `/legal/licenses/` and in `THIRD_PARTY_LICENSES.txt`. It fails if a package has no license, or one that `build/licenses.ts` does not allow. LGPL and MPL packages are allowed with a warning. License comments in the packages are kept in the minified files. The last scan is in [LICENSE_SCAN.md](LICENSE_SCAN.md).

## Serving from a folder

`npm run build:subfolder` builds for `/clickety-tracks/` and writes to `dist/clickety-tracks/`. Assets are matched against the full URL path, so the folder must have the same name as the path. To open it, run `npm run preview -- --base /clickety-tracks/ --outDir dist/clickety-tracks`. For another folder, set `BASE_PATH`, such as `BASE_PATH=/trains/ npm run build -- --outDir dist/trains`.

## MCP Worker

The MCP Worker, `clickety-tracks-mcp`, is separate and is not deployed. It has no sign-in yet, and everyone would share one workspace. Its config is `mcp/wrangler.jsonc`, so every command for it needs `-c`, such as `npx wrangler deploy -c mcp/wrangler.jsonc --dry-run`.
