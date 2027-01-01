# Architecture

Track Table is a local-first TypeScript app. The browser editor, the geometry library, and the MCP server share one catalog, one command layer, and one workspace JSON format.

## Goals

- Edit a 40 mm wooden-track layout with geometrically valid peg/socket snaps
- Keep a data-driven piece catalog and a personal collection
- Run trains on the resulting track graph
- Persist locally and exchange JSON
- Let an AI inspect and change the same data through MCP

## Module layout

```
src/
  catalog/       Piece types, connectors, documented dimensions, geometry snapshots
  geometry/      Vectors, poses, path sampling
  layout/        Pieces, snapping, connections, graph, samples, objects
  commands/      Shared mutations used by the editor and MCP
  train/         Path follower, path history, grade and collision helpers
  persist/       Async store interface, localStorage, IndexedDB
  editor/        DOM shell, 2D scene, view-only 3D scene, app wiring
  main.ts        Browser entry
mcp/
  server.ts      createServer(store) tool factory
  stdio.ts       Stdio entry point
  store.ts       Atomic file-backed workspace
```

## Data model

Placed pieces store a frozen geometry snapshot, a 3D pose (`x/y/z`, rotation, pitch, flip), and optional switch state. Connections are stored explicitly and record residual flex. A layout also stores table size, scene objects, and train definitions. Live train pose stays in editor memory.

Collection products can carry brand, SKU, variant, and measured dimensions mapped to generic geometry.

Workspace version 2 migrates version 1 documents on import. IDs are full UUIDs.

## Joints

A male peg only mates with a female socket. Connections also require connector heights to match within 2 mm, so a ramp's high end cannot join flat track at table height.

The 2D view draws a peg with a visible neck and outline, and a socket as a dark hole with a rim. A joined peg sits in the socket so the male/female pair still reads at normal zoom.

## Ramps and elevation

Ramp connectors store z and pitch. The 2D view shades the ramp from low to high and labels both ends. A climbing train runs at about 55% speed; a descending train runs a little faster.

## 3D view

**3D view** switches to a view-only Three.js scene of the same millimetre poses: table, track boxes with grooves, pegs and sockets, ramps with real rise, buildings, and the running trains. OrbitControls rotate and zoom. Editing stays in the 2D view.

Engines are generic blocks with a plain grey front. No faces, logos, or brand marks.

## Trains

A new layout starts with two consists. Each train follows the track graph and records a path history so cars keep their own heading. An open end derails the train: it runs off, tips onto its side, and the cars jackknife. Only a buffer stop halts a train cleanly at a dead end. Two trains crash and topple when they meet, including when their bodies overlap on a level 4-way crossing. A grade-separated pass does not crash. Toppled trains stay put until Re-rail or a click puts them back on the nearest track.

## Table objects

Station, engine shed, and stop can be placed on the table. Placement is refused outside the table bounds, and the table rectangle is drawn in the 2D view.

## MCP and persistence

See the previous sections of this file's history in git for the command list. The browser and MCP share workspace JSON. **Reload MCP file** loads `data/workspace.json` during `npm run dev`.

A future Worker MCP would keep `createServer(store)`, use HTTP, OAuth, and per-user storage. Open code must not import a closed sync module.

## Review fixes

Close loop now checks gender, heading, and height, spreads the gap along the connected chain, and reports failure unless the joint exists. Path history records sub-millimetre steps. Undo restores either the layout or the collection, not both, and does not rewind revisions. Version 1 migration starts from an empty collection, keeps stored connections, and validates the result. MCP writes are serialized and validated. IndexedDB saves no longer also fill localStorage. Geometry is stored once in a catalog snapshot.

## Known limits

- 3D is view-only
- Collision avoidance stops the trailing train; it does not reroute
- Measured collection dimensions are stored, not yet meshed
- Close loop nudges pieces rather than solving a full flex system
