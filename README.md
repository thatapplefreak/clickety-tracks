# Track Table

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

| Script            | What it does                       |
| ----------------- | ---------------------------------- |
| `npm run dev`     | Start the editor                   |
| `npm run build`   | Typecheck and build the static app |
| `npm run preview` | Preview the production build       |
| `npm test`        | Run unit tests                     |
| `npm run lint`    | ESLint                             |
| `npm run format`  | Prettier                           |
| `npm run mcp`     | Start the local stdio MCP server   |

## Using the editor

1. Click **Load oval**, **Load figure-8**, or **Load ramp**. Destructive loads ask for confirmation.
2. Click a palette piece, then click the table. A peg snaps only to a socket. Male-male or female-female needs an adapter.
3. Select a piece to drag, rotate 45°, reverse ends, flip, or delete. **Flip** turns the piece over and keeps the peg on the same end. **Reverse ends** swaps which gender faces a neighbour.
4. If a loop almost meets, click **Close loop**.
5. Pan by dragging empty space. Zoom with the wheel.
6. **Play / Pause** and the speed slider control the trains. A new layout starts two trains; a trailing train stops if another engine is close ahead. Climbing a ramp slows the train.
7. Click **3D view** for a view-only orbit of the same layout.
8. Place a station, shed, or stop from **Table objects**. Placement outside the table is refused.
9. The collection panel shows used versus owned counts.
10. Work saves to IndexedDB, with a localStorage fallback. **Export JSON** / **Import JSON** move a workspace. Import errors appear in the status bar.
11. **Reload MCP file** loads `data/workspace.json` while the dev server is running.

Keyboard shortcuts are ignored while a quantity field is focused: `R` rotate, `F` flip, `Delete` remove, `Esc` cancel placement, Ctrl/Cmd+Z undo.

## MCP server

```bash
npm run mcp
```

The stdio server reads and writes `data/workspace.json` (override with `TRAIN_TABLE_DATA_DIR`). Importing `mcp/server.ts` does not start stdio.

Tools: `list_catalog`, `get_collection`, `set_collection`, `list_layouts`, `get_layout`, `create_layout`, `place_piece`, `attach_piece`, `remove_piece`, `toggle_switch`, `close_loop`, `get_usage`, `validate_workspace`, `import_workspace`, `export_workspace`.

To bring MCP edits into the editor, click **Reload MCP file** or import the exported JSON.

## Track geometry

Dimensions are millimetres from the public 40 mm wooden-track module. Peg and socket drawing sizes, sources, and assumptions are in `src/catalog/dimensions.ts` and `ARCHITECTURE.md`.

The default crossing is the 108 mm short-straight cross. A 116 mm crossing variant is also in the catalog.

## License

LGPL-3.0-only. See `LICENSE`. The GPL text incorporated by LGPL-3 is in `COPYING`.
