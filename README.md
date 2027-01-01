# Train Table

Browser-based 2D builder and simulator for **40 mm wooden train track**. Snap peg-and-socket track on a top-down table, keep a local collection, and run a train around the layout.

The long-term product is a 2D/3D editor. This prototype stays local-only: no accounts, no backend, no cloud sync.

## Requirements

- Node.js 22.12 or later (Vitest 5 requires this)
- npm

## Setup

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

| Script             | What it does                       |
| ------------------ | ---------------------------------- |
| `npm run dev`      | Start the editor                   |
| `npm run build`    | Typecheck and build the static app |
| `npm run preview`  | Preview the production build       |
| `npm test`         | Run unit tests                     |
| `npm run test:e2e` | Run browser tests (see below)      |
| `npm run lint`     | ESLint                             |
| `npm run format`   | Prettier                           |
| `npm run mcp`      | Start the local stdio MCP server   |

The browser tests need Chromium. Install it once with `npx playwright install chromium`. They start their own server, so `npm run dev` can stay open.

## Using the editor

1. An empty table shows sample layouts: oval, figure-8, ramp rise, ramp to bridge, over and under, tunnel under bridge, or a blank table. Replacing a layout asks for confirmation.
2. Search or filter the piece palette, then click a piece and click the table. Thumbnails show peg and socket ends. A peg snaps only to a socket. Male-male or female-female needs an adapter.
3. Select a piece to drag, rotate 45°, reverse ends, flip, or delete. **Flip** turns the piece over and keeps the peg on the same end. **Reverse ends** swaps which gender faces a neighbour. Double-click a switch, or press `T`, to toggle it.
4. If a loop almost meets, click **Close loop**.
5. Pan by dragging empty space. Zoom with the wheel or a pinch. Two-finger twist rotates the selected piece.
6. The train dock has **Play / Pause**, speed, add/remove train, and **Re-rail**. A new layout starts two trains. Open ends derail; a buffer stop halts a train. Trains stop for a few seconds at station track. Each train has a speed (slow, normal, fast), a choice of how it takes switches, and **Uncouple last car**. **Safe running** makes trains wait for each other instead of crashing. An engine that is uncoupled stays parked until you set its speed or reverse it.
   - With **Safe running** off, nothing keeps trains apart. A train that stops at a station can be hit from behind by the next one, so turn **Safe running** on, or leave plenty of room, when you use station track.
   - **Safe running** holds whole pieces of track: a train waits until the next piece is clear. With too many trains for the track, or two that meet head-on with no siding, every train can end up waiting for good. Six trains on the 12-piece oval do this; five keep moving. The editor shows a message when it happens. Remove or reverse a train to free the others.
7. Use the **2D / 3D** toggle. The 3D view mounts in `#view3d-slot`. Select, drag, snap-place, rotate, and delete pieces there; 2D and 3D stay in sync.
8. Place a station, shed, or stop from **Table objects**. Placement outside the table is refused.
9. The collection panel shows used versus owned counts and warns when the layout uses more than you own.
10. Create, rename, duplicate, and delete layouts from the toolbar. Table width and depth are in the inspector.
11. Work saves to IndexedDB. **Export** / **Import** move a workspace. **Undo** and **Redo** are on the toolbar.
12. **Reload MCP** loads `data/workspace.json` while the dev server is running.

Keyboard shortcuts are ignored while a field is focused. Press `?` for the full list: `R` rotate, `F` flip, `T` switch, `Delete` remove, `Esc` cancel placement, Space play/pause, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z redo.

## MCP server

```bash
npm run mcp
npm run mcp:http
```

The stdio server reads and writes `data/workspace.json` (override with `TRAIN_TABLE_DATA_DIR`). Importing `mcp/server.ts` does not start stdio. `npm run mcp:http` starts the local Streamable HTTP scaffold with `wrangler dev` at `/mcp`. That Worker is not deployed.

Tools include `list_catalog`, `list_products`, `list_sets`, `match_products`, `import_collection`, `import_pasted_collection`, `add_set_to_collection`, `get_collection`, `set_collection`, `list_layouts`, `get_layout`, `create_layout`, `switch_layout`, `list_open_connectors`, `place_piece`, `attach_piece`, `attach_chain`, `remove_piece`, `toggle_switch`, `set_switch`, `close_loop`, `get_usage`, `validate_layout`, `validate_workspace`, `suggest_layouts`, `load_suggestion`, `run_trains`, `stop_trains`, `get_playback`, `uncouple_train`, `import_workspace`, and `export_workspace`.

`import_collection` fuzzy-matches messy product names and returns unmatched rows. `import_pasted_collection` accepts a pasted list such as `4x large curve, 2 brio switch`. `attach_piece` joins by connector id, so coordinates are optional. Collection-by-product lookups live in `src/catalog/api.ts` and `src/catalog/README.md`.

During `npm run dev`, MCP writes to `data/workspace.json` and `data/playback.json` reach the open editor automatically through a file watch with an mtime poll fallback. **Reload MCP file** remains available.

## Track geometry

Dimensions are millimetres from the public 40 mm wooden-track module. Peg and socket drawing sizes, sources, and assumptions are in `src/catalog/dimensions.ts` and `ARCHITECTURE.md`. Real maker names and item numbers live in `src/catalog/products.json` as plain text with wiki links.

The default crossing is the 108 mm short-straight cross. 116 mm and 45° crossings are also in the catalog, along with inch lengths, bridges, risers, tunnels, and a 4-way turntable. Boxed sets live beside the product rows in `src/catalog/products.json`.

## License

LGPL-3.0-only. See `LICENSE`. The GPL text incorporated by LGPL-3 is in `COPYING`.
