# Clickety Tracks

Build and run wooden train layouts in the browser, with **40 mm wooden train track**. Snap peg-and-socket track on a top-down table, keep a local collection, and run a train around the layout.

Try it at <https://clicketytracks.app/>.

It is a 2D and 3D editor. It stays local-only: no accounts, no backend, no cloud sync.

## Requirements

- Node.js 22.12 or later (Vitest 5 requires this)
- npm

## Setup

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

| Script                 | What it does                               |
| ---------------------- | ------------------------------------------ |
| `npm run dev`          | Start the editor                           |
| `npm run build`        | Typecheck and build the static app         |
| `npm run build:site`   | Build the hosted site, without source maps |
| `npm run preview`      | Preview the production build               |
| `npm test`             | Run unit tests                             |
| `npm run test:watch`   | Run unit tests in watch mode               |
| `npm run test:e2e`     | Run browser tests (see below)              |
| `npm run measure:load` | Compare load times (see `PERFORMANCE.md`)  |
| `npm run typecheck`    | Typecheck only                             |
| `npm run lint`         | ESLint                                     |
| `npm run format`       | Prettier                                   |
| `npm run format:check` | Check formatting with Prettier             |
| `npm run mcp`          | Start the local stdio MCP server           |
| `npm run mcp:http`     | Start the local HTTP MCP server            |

The browser tests need Chromium. Install it once with `npx playwright install chromium`. They start their own server, so `npm run dev` can stay open. Run them with `E2E_WIDE_TEXT=1` too after a layout change: it checks that wide system fonts fit. CI runs both.

To serve the app from another folder, set `BASE_PATH` when you build, such as `BASE_PATH=/trains/ npm run build`. It defaults to `/`. Hosting, and a ready-made build for `/clickety-tracks/`, are covered in `docs/DEPLOY.md`.

Bundle sizes and load times are in `PERFORMANCE.md`.

## Using the editor

1. A first visit opens a sample with two trains running and a short welcome card. **Settings** can show the card again. An empty table offers more samples: oval, figure-8, ramp rise, ramp to bridge, over and under, or tunnel under bridge. Replacing a layout asks for confirmation. **Ready-made layouts** in the **Layout** menu opens a layout as a new one, from two groups: 21 pictured for official boxed sets, each with a link to its source, and 15 built around classic destinations, such as a sawmill, a quarry, a big station, or an airfield. Each opens on a 49.5 × 33.5 inch play table.
2. Search or filter the piece palette, then click a piece and click the table. Each click places another one until you press **Done placing** or `Esc`, click the piece in the palette again, or right-click the table. Thumbnails show peg and socket ends. A peg snaps only to a socket. Male-male or female-female needs an adapter.
3. Select a piece to drag, rotate 45°, reverse ends, flip, duplicate (`D` or Ctrl/Cmd+D), or delete. Ctrl/Cmd+click more pieces to duplicate or delete them together; a copy is put in a free spot beside the original. **Flip** turns the piece over and keeps the peg on the same end. **Reverse ends** swaps which gender faces a neighbour. Double-click a switch, or press `T`, to toggle it. The lifting bridge goes up and down the same way in 2D, and with one click in 3D. A train that reaches a raised bridge comes off at the edge, or waits at its stop sign with **Safe running** on. The bridge has a second track of its own underneath, which stays open either way.
4. Ends that meet join by themselves. When the last piece of a loop leaves a small gap, the track shifts a little to share it, as wooden joints do. **Undo** takes back the piece and the shift together.
5. Pan by dragging empty space. Zoom with the wheel or a pinch. Two-finger twist rotates the selected piece or table object.
6. The train dock has **Play / Pause**, speed, add/remove train, and **Re-rail all**. A new layout starts two trains. Open ends derail; a buffer stop halts a train, and so does the saw of the sawmill. Trains stop for a few seconds at station track, and at the buildings with their own track. **Options** on a train's card sets its speed (slow, normal, fast) and how it takes switches, and has **Uncouple last car**. **Safe running** makes trains wait for each other instead of crashing. An engine that is uncoupled stays parked until you set its speed or reverse it.
   - With **Safe running** off, nothing keeps trains apart. A train that stops at a station can be hit from behind by the next one, so turn **Safe running** on, or leave plenty of room, when you use station track.
   - **Safe running** holds whole pieces of track: a train waits until the next piece is clear. With too many trains for the track, or two that meet head-on with no siding, every train can end up waiting for good. Six trains on the 12-piece oval do this; five keep moving. The editor shows a message when it happens. Remove or reverse a train to free the others.
7. Use the **2D / 3D** toggle. The 3D view mounts in `#view3d-slot`, and its code loads the first time you open it. Select, drag, snap-place, rotate, and delete pieces there; 2D and 3D stay in sync.
8. Place buildings, signs, and trees from **Table objects**. The red water tower, the Stop & Go station, the grain loader, the cargo crane, and the sawmill have their own track, so they are under **Stations** in the piece palette; **Flip** puts a building beside the track on the other side. The sawmill's high track takes an ascending ramp at each end, and its two pegs, side by side at one end, each take a track for a car. Click the sawmill in 3D, double-click it in 2D, or press `T`, and its dumper tips a log to the saw, which drops half of it at each peg. A train that brings a car over the high track stops there and has it tipped. Placement outside the table is refused. In either view, click an object to select it, then drag it, rotate it 45°, duplicate it (`D`), or delete it. The yellow water tower has magnets: near a track it snaps to the side and then moves with that piece until you drag it away or rotate it.
9. The collection panel shows used versus owned counts and warns when the layout uses more than you own.
10. **Load a set** adds the track from a boxed set to your collection. An **Unconfirmed** badge marks sets whose contents are not fully known; hover it for the reason. **Suggest layouts** then offers the layout pictured for that set when it is known, with a link to its source.
11. Create, rename, duplicate, clear, and delete layouts from the **Layout** menu. Table width and depth are in the inspector.
12. Work saves to IndexedDB. **Export** / **Import** in the **Layout** menu move a workspace. **Undo** and **Redo** are on the toolbar.
13. **Reload MCP** in the **Layout** menu loads `data/workspace.json` while the dev server is running.

14. **Use with AI** in the **More** menu, and in **Settings**, has a prompt to give to an AI and a box to paste a layout it wrote. See [AI agents in the browser](#ai-agents-in-the-browser).

Keyboard shortcuts are ignored while a field is focused or a dialog is open. Press `?` for the full list: `R` rotate, `F` flip, `T` switch, `D` or Ctrl/Cmd+D duplicate, `Delete` or `Backspace` remove, `Esc` stop placing or close the welcome card, Space play/pause, `1` 2D view, `2` 3D view, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y redo.

## AI agents in the browser

An AI agent that can use your browser can build on the table you have open. This works on the hosted site. It needs no server and no account, and the site sends nothing anywhere. There are two ways in, with the same tools:

- **WebMCP**: if the browser has it, the page registers each tool. It looks for `document.modelContext`, then the older `navigator.modelContext`, then `window.toolManager`, which the draft of 29 December 2026 uses. Nothing happens in a browser without it.
- **`window.clicketyTracks`**: for agents that run JavaScript in the page.

```js
await clicketyTracks.tools(); // names, descriptions, and JSON Schema inputs
await clicketyTracks.call('place_piece', { typeId: 'curve_large' });
```

`call` rejects with an `Error` that says what was wrong. Changes show at once, are saved, and can be taken back with **Undo**. `public/llms.txt`, served at `/llms.txt` and `/agents.md`, is the guide for agents. Keep the two files the same.

An AI that can only chat can write a layout as JSON. Paste it under **More > Use with AI > Paste layout**. It opens as a new layout.

|          | In the browser                                             | Local MCP server                                  |
| -------- | ---------------------------------------------------------- | ------------------------------------------------- |
| Works on | The table open in the tab                                  | `data/workspace.json`, and a dev server beside it |
| Needs    | The site, and an agent that can use the browser            | This repository and Node.js                       |
| Tools    | All the MCP tools, `update_piece`, `import_layout`, `undo` | The list below                                    |
| Undo     | Yes                                                        | No, but it makes backups                          |

The tools are defined once, in `mcp/tools/`, and `registerTools` in `mcp/server.ts` registers them. `src/agent/` points them at the open editor, so a tool added there is in the browser too.

## MCP server

This is for an MCP client on your own computer, such as Claude Code. To use an AI with the site, see above.

```bash
npm run mcp
npm run mcp:http
```

The stdio server reads and writes `data/workspace.json` (override with `CLICKETY_TRACKS_DATA_DIR`). Importing `mcp/server.ts` does not start stdio. `npm run mcp:http` starts the local Streamable HTTP scaffold with `wrangler dev` at `/mcp`. That Worker is not deployed.

Tools include `list_catalog`, `list_products`, `list_sets`, `match_products`, `import_collection`, `import_pasted_collection`, `add_set_to_collection`, `get_collection`, `set_collection`, `list_layouts`, `get_layout`, `create_layout`, `switch_layout`, `list_open_connectors`, `place_piece`, `attach_piece`, `attach_chain`, `remove_piece`, `list_objects`, `place_object`, `move_object`, `rotate_object`, `remove_object`, `toggle_switch`, `set_switch`, `set_signal`, `close_loop`, `get_usage`, `validate_layout`, `validate_workspace`, `suggest_layouts`, `load_suggestion`, `list_ready_layouts`, `load_ready_layout`, `run_trains`, `stop_trains`, `get_playback`, `uncouple_train`, `import_workspace`, and `export_workspace`.

`import_collection` fuzzy-matches messy product names and returns unmatched rows. `import_pasted_collection` accepts a pasted list such as `4x large curve, 2 brio switch`. `attach_piece` joins by connector id, so coordinates are optional. Collection-by-product lookups live in `src/catalog/api.ts` and `src/catalog/README.md`.

During `npm run dev`, MCP writes to `data/workspace.json` and `data/playback.json` reach the open editor automatically through a file watch with an mtime poll fallback. **Reload MCP** remains available.

## Track geometry

Dimensions are millimetres from the public 40 mm wooden-track module. Peg and socket drawing sizes, sources, and assumptions are in `src/catalog/dimensions.ts` and `ARCHITECTURE.md`. Real maker names and item numbers live in `src/catalog/products.json` as plain text with wiki links.

The default crossing is the 108 mm short-straight cross. 116 mm and 45° crossings are also in the catalog, along with inch lengths, bridges, risers, tunnels, and a 4-way turntable. Boxed sets live beside the product rows in `src/catalog/products.json`.

## License

LGPL-3.0-only. See `LICENSE`. The GPL text incorporated by LGPL-3 is in `COPYING`.
