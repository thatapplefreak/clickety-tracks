# Architecture

Track Table v1 is a local-first TypeScript app. The browser editor, the geometry library, and the MCP server share one catalog and one workspace JSON format.

This document is written for review. It describes what exists now and how later 3D, catalog branding, and closed cloud sync should attach.

## Goals of v1

- Edit a 2D 40 mm wooden-track layout with geometrically valid snaps
- Keep a data-driven piece catalog and a personal collection
- Run a train on the resulting track graph
- Persist locally and exchange JSON
- Let an AI inspect and change the same data through MCP

Out of scope for v1: accounts, a hosted backend, 3D editing, branded SKU art, and multi-level physics.

## Module layout

```
src/
  catalog/       Piece types, connectors, documented dimensions
  geometry/      Vectors, poses, path sampling
  layout/        Placed pieces, snapping, connections, graph, samples
  train/         Path follower for an engine + cars
  persist/       localStorage and JSON import/export
  editor/        DOM UI and Three.js top-down scene
  main.ts        Browser entry
mcp/
  server.ts      Stdio MCP tools
  store.ts       File-backed workspace
tests/           Geometry, snap, graph, document
```

The important split: **catalog + geometry + layout + train have no DOM**. The editor and MCP server are two clients of that core.

## Data model

### Piece type

A `PieceType` is generic, not branded:

- `id`, `name`, `category`
- `connectors[]`: local `x/y`, outward `heading`, `male | female`
- `routes[]`: centreline paths from one connector to another
- `switchable` and optional `riseMm`

`Catalog.brandMappings` is empty in v1. Later a brand SKU can point at a generic `typeId` without changing snap or train logic.

### Connector

Wooden track is directional. A male peg only mates with a female hole. Headings are outward, so a valid joint has opposite headings and coincident positions.

Connector faces sit on the wooden ends. Peg length is ignored; joined pieces meet end to end.

### Layout

A `Layout` is a list of `PlacedPiece` poses plus derived `connections`:

- pose: `x`, `y`, `rotation`, `flipped`
- optional `switchState`
- optional `train` follower state

`flipped` mirrors local Y. That turns a left curve into a right curve and mirrors switch hands.

### Collection

`Collection.items[]` is `{ typeId, quantity }`. The editor shows used versus owned. Over-building is allowed in v1 but highlighted, so a user can plan a layout they do not fully own yet.

### Workspace document

```json
{
  "format": "train-table-builder",
  "version": 1,
  "catalogVersion": 1,
  "collection": { "items": [] },
  "layout": { "id": "", "name": "", "pieces": [], "connections": [], "train": null }
}
```

The browser stores this in `localStorage`. The MCP server stores the same document in `data/workspace.json`. Import/export uses the same schema.

## Track geometry

Internal units are millimetres. Sources and assumptions live in `src/catalog/dimensions.ts`.

Chosen values:

| Piece             | Model                                 |
| ----------------- | ------------------------------------- |
| Straights         | 54 / 108 / 144 / 216 mm               |
| Large curve       | 45°, centreline radius 202 mm         |
| Small curve       | 45°, centreline radius 110 mm         |
| Left/right switch | 144 mm straight + 202 mm curve        |
| Y switch          | two 110 mm curves                     |
| Crossing          | 108 mm arms, 90°                      |
| Ramp placeholder  | 216 mm, 64 mm rise stored, drawn flat |

Inch names such as “8 inch” are labels. The mesh uses the metric module so mixed 40 mm track stays consistent.

Real joints flex 2–3 mm. Snapping searches within 22 mm and 14°, then writes an exact mate. Sample figure-8 layouts spread a ~5.7 mm closure error across the lobe joints, which is the same kind of flex real tables use.

## Snapping

1. Transform the dragged piece’s connectors into world space.
2. Ignore occupied connectors.
3. Keep candidates with opposite gender, distance ≤ 22 mm, and headings opposite within 14°.
4. Choose the lowest distance + heading score.
5. Solve the unique pose that puts the moving connector on the target with opposite heading.
6. Rebuild connections from poses. Connections are derived, not hand-edited.

This keeps the graph honest: if two ends are not geometrically mated, they are not connected.

## Track graph

Each piece is a small graph:

- straights, curves, ramps: one route
- crossing: two independent through routes
- switches: two routes that share a stem

`chooseRoute(piece, fromConnector)`:

- facing the stem, take the selected branch
- trailing in from a branch, return to the stem even if that branch is not selected

That matches wooden switches: the points aim a train that enters from the stem, but a train can still run back through either branch.

`nextHop` follows the connection at the exit connector and enters the neighbour.

## Train following

The train state is `(pieceId, routeId, distanceMm, direction)`.

- `distanceMm` is measured along the stored route from `from` → `to`
- `direction` +1 / −1 chooses travel sense
- each frame advances by `speed * dt` millimetres
- at a connected exit, hop to the next piece
- at a dead end, reverse
- cars are sampled by walking backward along the same graph

The consist is a generic engine plus two cars. The engine nose is plain grey. No faces, logos, or brand shapes.

## Editor and Three.js

v1 draws a top-down orthographic Three.js scene:

- wood ribbons from sampled centrelines
- groove lines
- open male/female markers
- a simple consist

The layout coordinates are already the X/Y plane. A later 3D view can reuse the same pieces, raise ramps by `riseMm`, and swap ribbon meshes for extruded track. Editing can stay shared: both views read and write `PlacedPiece` poses.

2D picking is intentionally simple in v1 (nearest piece origin). A later pass should raycast the ribbon meshes.

## MCP design

The v1 server is a local TypeScript stdio process using `@modelcontextprotocol/server`.

Tools cover the review requirements:

- list catalog types
- set or add collection quantities
- create or read a layout
- import a full workspace document

The tool handlers call the same parse/validate/rebuild functions as the editor.

### Moving to a Cloudflare Worker

Keep `createServer()` as a factory. Replace `serveStdio` with an HTTP MCP transport on a Worker. Replace `mcp/store.ts` file I/O with D1 or R2. Auth and per-user storage belong on that server, not in the open editor.

Do not put secrets in the static frontend.

## Persistence

v1 is local only:

- browser: `localStorage`
- files: JSON import/export
- MCP: `data/workspace.json`

No accounts. No network writes.

## Open-core boundary

This repository is the open core under LGPL-3.0:

- catalog and geometry
- 2D/3D editor
- simulator
- local persistence
- local MCP server

Future **closed** cloud sync can live in a separate private service:

- hosted accounts
- remote workspace storage
- paid sync across devices
- hosted remote MCP

The open editor should keep working with local JSON if the sync service is absent. Sync should speak the same workspace document, not a proprietary layout model.

## Known v1 limits

- Ramp is a flat placeholder with stored rise only
- No collision or occupancy between trains
- One train
- No undo stack
- Browser and MCP do not live-reload each other
- Switch toggle is a button, not a 3D lever
- Collection over-use is a warning, not a hard block
