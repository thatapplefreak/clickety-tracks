# Track Table

Browser-based 2D builder and simulator for **40 mm wooden train track**. This is the first working prototype: snap track on a top-down table, keep a local collection, and run a train around the layout.

The long-term product is a 2D/3D editor. This v1 stays local-only: no accounts, no backend, no cloud sync.

## Requirements

- Node.js 20 or later
- npm

## Setup

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

Other scripts:

| Script            | What it does                            |
| ----------------- | --------------------------------------- |
| `npm run dev`     | Start the editor                        |
| `npm run build`   | Typecheck and build the static app      |
| `npm run preview` | Preview the production build            |
| `npm test`        | Run geometry, snapping, and graph tests |
| `npm run lint`    | ESLint                                  |
| `npm run format`  | Prettier                                |
| `npm run mcp`     | Start the local stdio MCP server        |

## Using the editor

1. Click **Load oval** or **Load figure-8** to see a closed layout and a running train.
2. Or click a palette piece, then click the table. Nearby open connectors snap when the genders match (peg to hole) and the ends face each other.
3. Select a piece to drag, rotate 45°, flip, or delete. Click **Toggle switch** to change a switch route.
4. Pan by dragging empty space. Zoom with the wheel.
5. **Play / Pause** and the speed slider control the train. On a loop it keeps going. At a dead end it reverses.
6. The collection panel shows used versus owned counts. Edit owned quantities there.
7. Layouts save to `localStorage`. Use **Export JSON** / **Import JSON** to move a workspace, including to the MCP server file format.

Keyboard: `R` rotate, `F` flip, `Delete` remove, `Esc` cancel placement.

## MCP server

The stdio server reads and writes `data/workspace.json` (override with `TRAIN_TABLE_DATA_DIR`).

```bash
npm run mcp
```

Tools:

- `list_catalog`
- `get_collection`
- `set_collection_item`
- `add_to_collection`
- `get_layout`
- `create_layout`
- `import_workspace`

The browser app and the MCP server share the same JSON document format. v1 does not live-sync the open browser tab; export/import or point both at the same file workflow. A later Cloudflare Worker can host the same tools over HTTP.

## Track geometry

Dimensions are millimetres from the public 40 mm wooden-track module (216 / 144 / 108 / 54 mm straights, 45° curves). Sources and assumptions are in `src/catalog/dimensions.ts` and `ARCHITECTURE.md`.

Inch nicknames in the palette (~8 in, ~6 in, …) are common labels only. The model uses the metric lengths.

## License

LGPL-3.0-only. See `LICENSE`.
