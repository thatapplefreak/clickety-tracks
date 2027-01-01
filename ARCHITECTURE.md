# Architecture

Track Table is a local-first TypeScript app. The browser editor, the geometry library, and the MCP server share one catalog, one command layer, and one workspace JSON format.

This document describes the current v2 model and how later 3D, catalog branding, and closed cloud sync should attach.

## Goals

- Edit a 40 mm wooden-track layout with geometrically valid peg/socket snaps
- Keep a data-driven piece catalog and a personal collection
- Run a train on the resulting track graph
- Persist locally and exchange JSON
- Let an AI inspect and change the same data through MCP

Out of scope for this prototype: accounts, a hosted backend, full 3D editing, branded SKU art, and multi-level physics.

## Module layout

```
src/
  catalog/       Piece types, connectors, documented dimensions, geometry snapshots
  geometry/      Vectors, poses, path sampling
  layout/        Pieces, snapping, connections, graph, samples, close-loop
  commands/      Shared mutations used by the editor and MCP
  train/         Path follower and consist path history
  persist/       Async store interface, localStorage, IndexedDB
  editor/        DOM shell, UI rendering, Three.js scene, app wiring
  main.ts        Browser entry
mcp/
  server.ts      createServer(store) tool factory; importing it does not start stdio
  stdio.ts       Stdio entry point
  store.ts       Atomic file-backed workspace
tests/           Geometry, snap, graph, document, MCP, storage
```

The important split: **catalog + geometry + layout + commands + train have no DOM**. The editor and MCP server are two clients of that core.

## Data model

### Piece type

A `PieceType` is generic, not branded:

- `id`, `name`, `category`
- `connectors[]`: local `x/y/z`, outward `heading`, `pitch`, `male | female`
- `routes[]`: centreline paths from one connector to another
- `switchable` and optional `riseMm`

A placed piece stores a frozen `geometry` snapshot. A later catalog edit cannot silently reshape a saved layout.

### Connector

Wooden track is directional. A male peg only mates with a female socket. Headings are outward, so a valid joint has opposite headings. Like-gender ends do not connect; the catalog includes male-male and female-female adapters.

Drawn sizes follow the sources in `src/catalog/dimensions.ts`: peg head 11.5 mm, neck 7 mm, socket 16 mm.

Flipping a piece turns it over. The curve hand changes, and the peg stays on the same physical end. **Reverse ends** rotates 180° so the opposite gender faces a neighbour.

Switch ends: stem female, both exits male. Crossing ends: west female, east male, south male, north female. The 108 mm crossing is the common short-straight cross. A 116 mm variant is also in the catalog.

### Layout

A `Layout` has a table size, pieces, explicit stored connections, optional scene objects, and train definitions.

Each connection records the two connectors plus residual flex. Joints may keep up to 3 mm and 5° of play, matching published wooden-track stretch.

Runtime train pose is not part of the synced document. The layout stores the consist definition; the editor keeps live distance and path history in memory.

### Collection

`Collection.products[]` can name a generic type, brand, SKU, variant, and measured dimensions. Byron’s inch-based or odd-length pieces can be stored as measured products mapped to generic geometry. The palette still counts by generic `typeId`.

### Workspace document

Version 2 stores multiple layouts, a collection revision, and `activeLayoutId`. Version 1 documents migrate on import: one layout, collection items become products, and geometry snapshots are filled from the current catalog.

IDs are full UUIDs.

## Track geometry

Internal units are millimetres. Sources and assumptions live in `src/catalog/dimensions.ts`.

| Piece             | Model                                            |
| ----------------- | ------------------------------------------------ |
| Straights         | 54 / 108 / 144 / 216 mm                          |
| Large curve       | 45°, centreline radius 202 mm                    |
| Small curve       | 45°, centreline radius 110 mm                    |
| Left/right switch | 144 mm straight + 202 mm curve                   |
| Y switch          | two 110 mm curves                                |
| Crossing          | 108 mm arms; 116 mm variant also catalogued      |
| Adapters          | 54 mm male-male and female-female                |
| Ramp              | 216 mm, 64 mm rise, connector z and pitch stored |

Inch names such as “8 inch” are labels. The mesh uses the metric module so mixed 40 mm track stays consistent.

## Snapping and connections

1. Transform connectors into world space, including z.
2. Ignore occupied connectors.
3. Keep candidates with opposite gender, distance ≤ 22 mm, and headings opposite within 14°.
4. Solve the pose that mates the moving connector, including elevation.
5. Store the connection and any residual flex.

Connection search uses a spatial hash. Like-gender near-misses are drawn as red rings.

**Close loop** looks for open opposite-gender ends within 28 mm and nudges the layout so the joint can be stored inside flex. Sample figure-8 layouts still spread the usual ~5.7 mm leftover across each lobe; a hand-built chain can use Close loop.

## Track graph

Each piece is a small graph. Facing the stem, a switch takes the selected branch. Trailing in from a branch returns to the stem.

`nextHop` follows the stored connection at the exit connector.

## Train following

The runtime train state is `(pieceId, routeId, distanceMm, direction)`.

Cars are placed from a recorded path history, each with the heading of the pose it occupies. That keeps cars aligned on the figure-8 and avoids jumping when a switch changes after the engine has already passed.

At a dead end the train reverses.

## Editor and Three.js

The 2D scene draws wood ribbons, grooves, pegs, sockets, and the consist. Track meshes rebuild only when the layout or selection changes. Picking uses distance to sampled centrelines, so the ends of long pieces are selectable.

A ramp stores rise and draws height ticks at each end. A later 3D view can reuse the same poses, including `z` and `pitch`.

## MCP design

`createServer(store)` builds the tool server. `mcp/stdio.ts` is the only stdio entry point.

Tools:

- `list_catalog`, `get_collection`, `set_collection` (bulk, idempotent)
- `list_layouts`, `get_layout`, `create_layout`
- `place_piece`, `attach_piece`, `remove_piece`, `toggle_switch`, `close_loop`
- `get_usage`, `validate_workspace`
- `import_workspace`, `export_workspace`

Handlers go through the shared command layer and the injected store. Destructive tools write a backup first. Corrupt files are not overwritten.

### Getting MCP edits into the browser

1. MCP writes `data/workspace.json`.
2. In `npm run dev`, **Reload MCP file** fetches `/mcp-workspace.json`, which the Vite middleware serves from that file.
3. Or export JSON from MCP and use **Import JSON** in the editor.

The browser still keeps its own IndexedDB/localStorage copy. The two stores are the same document format, not a live multi-writer database.

### Moving to a Cloudflare Worker

Keep `createServer(store)`. Replace stdio with an HTTP MCP transport. The Worker store should be per-user (D1 or R2), behind OAuth. The open editor stays local-first: it can import/export the same workspace JSON, and a later closed sync service may upload that document. Open code must not import a closed sync module; ESLint enforces that boundary.

A remote MCP cannot see IndexedDB. The practical bridge is the workspace JSON: the user exports from the browser, or a future sync service copies the document after the user signs in.

## Persistence

- browser: IndexedDB with localStorage fallback and a backup key
- files: JSON import/export with size limits and visible errors
- MCP: atomic temp-file + rename, serialized writes, backups

A parse error does not replace the saved file with a default workspace. Destructive editor actions ask for confirmation. Undo keeps recent workspace snapshots.

## Open-core boundary

This repository is the open core under LGPL-3.0. The GPL text that LGPL-3 incorporates is in `COPYING`.

Future **closed** cloud sync can live in a separate private service. The open editor must keep working with local JSON if that service is absent.

## Known limits

- Ramp rise is stored and shown with height ticks; the 2D view is still top-down
- One runtime train
- Scene objects and destinations are in the schema, with no placement UI yet
- Collection measured-dimension overrides are stored, not yet applied as custom meshes
- Close loop nudges pieces; it does not yet solve a full constrained flex system
