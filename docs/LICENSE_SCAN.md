# License scan

Scanned on 2027-01-01, with the versions in `package-lock.json`.

**Result: no LGPL, GPL, AGPL or unknown packages.** Everything from others in the site is MIT.

## In the site

The build finds these from the modules that end up in `dist/`. The site build generates `dist/THIRD_PARTY_LICENSES.txt` from their full license texts. The file is linked from `/legal/licenses/` and is not checked into the repository.

| Package  | Version | License | Why it is there                                         |
| -------- | ------- | ------- | ------------------------------------------------------- |
| three    | 0.188.0 | MIT     | 3D view, including a few modules from `three/examples/` |
| zod      | 4.6.7   | MIT     | Checks saved and imported layouts                       |
| vite     | 8.4.6   | MIT     | Small loading helper that the build adds                |
| rolldown | 1.6.0   | MIT     | Small module helper that the build adds                 |

| Kind             | Packages |
| ---------------- | -------- |
| LGPL, GPL, AGPL  | None     |
| MPL              | None     |
| Unknown, missing | None     |

Three.js marks its license comment, and it is kept in both minified Three.js files. The bundled files of the other packages have no marked license comments, so only the licenses page and the text file carry their notices.

## Production dependencies that are not in the site

These are used only by the MCP server. Each has a license file.

| Package                      | Version | License    |
| ---------------------------- | ------- | ---------- |
| @modelcontextprotocol/server | 2.6.0   | Apache-2.0 |
| @modelcontextprotocol/core   | 2.6.0   | Apache-2.0 |
| @opentelemetry/api           | 1.9.1   | Apache-2.0 |

## What this does not cover

- Development tools, which are not shipped.
- Code or data that was copied into `src/` by hand. The scan sees only npm packages.
- The app's own license. The repository is public under the LGPL-3.0.

## Running it again

`npm run build:site` repeats the scan of the site. It stops on a package with no license or license file, or with a license that `build/licenses.ts` does not allow, such as GPL or AGPL. It warns about LGPL and MPL. For the rest, list the production packages with `npm ls --omit=dev --all`.
