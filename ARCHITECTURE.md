# Architecture

Clickety Tracks is a local-first TypeScript app. The browser editor, the geometry library, and the MCP server share one catalog, one command layer, and one workspace JSON format.

## Goals

- Edit a 40 mm wooden-track layout with geometrically valid peg/socket snaps
- Keep a data-driven piece catalog and a personal collection
- Run trains on the resulting track graph
- Persist locally and exchange JSON
- Let an AI inspect and change the same data through MCP

## Module layout

```
src/
  catalog/       Piece types, connectors, documented dimensions, product mappings
    factories/   Piece-type builders by family, assembled by build.ts
  geometry/      Vectors, poses, path sampling
  layout/        Pieces, snapping, connections, graph, samples, objects
  presets/       Ready-made layouts, and the track runs they are built from
  commands/      Shared mutations used by the editor and MCP
  train/         Path follower, path history, grade and collision helpers
  persist/       Async store interface, localStorage, IndexedDB
  editor/        2D scene, 3D mount, app wiring
  render3d/      Three.js 3D view: track meshes, trains, camera, 3D editing
  suggest/       Layout suggestions; engine.ts is the search, worker-api.ts the Worker face
  agent/         Tools for AI agents in the browser, WebMCP, the AI dialog
  ui/            Toolbar, palette, inspector, dialogs, theme, layout chrome
  main.ts        Browser entry
mcp/
  server.ts      createServer(store) and registerTools
  tools/         One module per tool group; helpers.ts has what they share
  stdio.ts       Stdio entry point
  http.ts        Streamable HTTP handler for the Worker scaffold
  worker.ts      Cloudflare Worker entry (local wrangler only)
  store.ts       Atomic file-backed workspace
  data-dir.ts    The data directory, shared by store.ts and vite.config.ts
  playback.ts    Run/stop flag shared with the local editor
  file-playback.ts  The flag in a file, apart as the browser cannot load it
tests/
  helpers.ts     Shared fixtures such as layoutOf and workspaceOf
  fakes/         Stand-ins for the 2D and 3D editor scenes
```

Some modules are split so that no two import each other:

- `src/catalog/build.ts` assembles `buildPieceTypes` from `factories/` (`straight-curve`, `switches`, `crossings`, `elevation`, `facilities`, and `shared` helpers). `tests/catalog-build-golden.test.ts` pins its output.
- `src/suggest/engine.ts` has `suggest` and `suggestLayouts`. `src/suggest/index.ts` re-exports it, and `worker-api.ts` imports it directly.
- `src/editor/rotate.ts` has `ROTATE_STEP` and `src/editor/toolbar-actions.ts` the toolbar's actions, so `toolbar.ts`, `runtime.ts`, and `input.ts` share them without a cycle.
- `src/editor/plan-shapes.ts` has the flat Three.js shapes that `scene.ts`, `lift-span.ts`, and `sawmill-plan.ts` share. `plan-marks.ts` has the marks `scene.ts` draws with them: ends, joints, building grounds, ramp shading, and height labels.
- `src/ui/shell.ts` keeps the shell state and events; `shell-dom.ts` builds its static DOM and `shell-render.ts` redraws its panels.
- `src/render3d/view.ts` is the 3D view; `lighting.ts` adds its lights and `resources.ts` frees the caches shared by every view.
- `src/layout/object-presets.ts` lists the table objects; `objects.ts` places, moves, and attaches them.
- `src/layout/switch-routes.ts` finds the route each switch, T-switch, and turntable is set for, from `chooseRoute` in `graph.ts`. `src/ui/switch-overlay.ts` draws it for both views when Show switch directions is on, and keeps each piece's marks until that piece changes.
- `src/presets/destination-plans.ts` has the destination layouts as data; `destinations.ts` builds them.

## Data model

Placed pieces store a frozen geometry snapshot, a 3D pose (`x/y/z`, rotation, pitch, flip), optional switch state, and `raised` on a lifting bridge that is up. Connections are stored explicitly and record residual flex. A layout also stores table size, scene objects, and train definitions. Live train pose stays in editor memory.

Collection products can carry brand, SKU, variant, and measured dimensions mapped to generic geometry.

Workspace version 2 migrates version 1 documents on import. IDs are full UUIDs.

## Catalog

`src/catalog` owns generic 40 mm geometry and a product layer.

- Piece types cover the common metric family plus inch and maker-specific lengths that differ by more than joint play: 2", 4", 5 3/4", 6", 8", 8.5", and IKEA 50 / 100 / 146 / 205 / 240 mm.
- Curves include left and right 45° pieces, an IKEA 185 mm inner large curve, and a 22.5° half curve.
- Switches include full-size and short curved switches plus the Y switch. Each also comes with its ends swapped (`…_sockets`): a peg on the single end and sockets on the branches, for two switches that face each other. Crossings include 108 mm, 116 mm, and 144 mm 45° criss-cross.
- Bridges are deck spans of 144, 216, 324, and 360 mm. The arched stone bridge (360 mm) starts and ends at table height. A hill (216 mm) is an arch with a socket at both ends, 18 mm up, and needs a short end ramp (72 mm) at each: `ramp_hill_end` has pegs at both ends, and `ramp_hill_end_female` takes the peg of flat track. No published sizes were found for these pieces: the lengths and the 18 mm rise are estimated from photos, and the hill's top (45 mm) is calculated from the ramp's slope. The notes at `HILL_LENGTH_MM` in `dimensions.ts` explain how. Risers and the lifting bridge hold their deck at 64 mm. The lifting bridge is one piece with a second route, `lower`, that crosses under the deck on the table, with a socket at each end (`a_lower`, `b_lower`); its sizes are estimated from photos, as the notes in `dimensions.ts` explain. As on the real piece, its deck has the peg at the hut's end (`a`) and the socket at the small pier (`b`). Bridges placed before catalog revision `40mm-wooden-2027-01-g` had them the other way round and keep them: their saved geometry is kept, one saved without geometry gets the old ends, and the upgrade of a deck-only bridge keeps its ends (`src/layout/bridgeUpgrade.ts`). The 4-way turntable uses the published 162 mm deck.
- The red water tower, Stop & Go station (4" each), and grain loader (144 mm, a socket at both ends) are `dest_…` pieces in the `station` category: a building made in one piece with a straight. `src/catalog/destinations.ts` has the ground beside their track, for both views and thumbnails. Their older table objects are `retired`: they load and draw, but are not in the palette.
- The cargo crane (two 108 mm lanes, all sockets) and the sawmill (two pegs side by side on the left end, on the table, and a 180 mm track with sockets at 64 mm) are `dest_…` pieces in the `station` category, each with several tracks that never meet. `hasSeparateTracks` tells them, and the lifting bridge, from switches and crossings: each track has its own height, and trains may stand on different ones at once. Behind each of the sawmill's pegs is 10 mm of track that stops at the saw: its route ends at `DEAD_END`, which is no connector, and trains halt there as at a buffer. The right end of the saw has none. Sawmills saved when one track ran along the whole front, with a peg at each end, get the present shape when opened (`src/layout/upgrade.ts`): only the joint at the right peg is dropped, and no piece moves. Their older table objects are `retired`: they load and draw, but are not in the palette.
- Station track is a 144 mm straight. Engine-shed track is a 144 mm dead end that stops a train like a buffer.

Dimensions and citations live in `src/catalog/dimensions.ts`. Product rows live in `src/catalog/products.json` and are checked by `validateProductFile`. Each product stores maker, item name, and item number as plain text, optional measured sizes, and an https wiki URL. Logos, brand fonts, and images are not stored.

Existing type IDs are unchanged so saved layouts keep their geometry snapshots. A type marked `retired`, like the first hill (`ramp_hill`), still loads but is not in the palette or the catalog lists.

## Joints

A male peg only mates with a female socket. Connections also require connector heights to match within 2 mm, so a ramp's high end cannot join flat track at table height.

The 2D view draws a peg with a visible neck and outline, and a socket as a dark hole with a rim. A joined peg sits in the socket so the male/female pair still reads at normal zoom.

In the 2D scene, z is height above the table in millimetres, so the depth test draws higher track and trains on top. Table objects are drawn a little above their own height (`OBJECT_LIFT_MM`): over track on the table, under trains and raised track. Trains and track under higher track, and track under an object, are drawn a second time, faded, with a depth test that passes only where they are hidden. Where tracks cross, a click picks the top one. A piece with a `footprint` in the catalog, such as the cargo crane, the sawmill, or the lifting bridge, also gets its building's ground drawn under its track. `buildingGrounds` in `src/catalog/geometry.ts` gives the ground of every building with its own track, from a `footprint` or from `destinations.ts`: a click there picks the piece, and magnets and copies keep off it.

## Ramps and elevation

A ramp is a smooth S-curve, level at both ends, and the arched stone bridge is a smooth bump with its `peakMm` in the middle. A hill and its end ramps (`steepJoint`) are parabolas that meet at the same slope, so together they are one bump. `geometry/profile.ts` has the curve, and trains, the 3D wood, and the 2D shading all use it. Ramp connectors store z. A descending ramp is the same piece flipped: connector `z` becomes `rise - z`. The 2D view shades the ramp from low to high and labels both ends from the world heights. A climbing train runs at about 55% speed; a descending train runs a little faster. Bridges, risers, and tunnels use the same joint height check. Grade-separated crossings do not count as crashes, or as overlaps unless the lower track runs through the solid foot of the upper piece. `validateLayout` reports open ends, gender mismatches, unsupported elevated pieces, overlaps, off-table pieces, and collection shortfalls; the issue shape is in `docs/VALIDATION.md`.

## 3D view

**3D view** switches to a Three.js scene of the same millimetre poses: table, grooved 40 mm track with pegs and sockets, ramps, risers, and bridges with real elevation, buildings, and the running trains. Its code is a separate chunk that `EditorRuntime` imports the first time 3D is opened, so `scene3d` is null until then (see `PERFORMANCE.md`). Orbit, pan, and zoom use OrbitControls, held above the table. The default view fits the layout to the canvas shape and fits it again on resize until the user moves it, and whenever the table size changes (`camera.ts`). Shadows are drawn again only when track, scenery, the ghost, or a train changes.

Toy models are code, not files. `model.ts` merges painted wooden parts into one geometry with vertex colours; `scenery.ts` has the table objects, `buildings.ts` those shaped after real accessories, `parts.ts` the painted details they share, `structures.ts` what belongs to a track piece (tunnels, bridge sides, riser blocks, platforms, sheds, and the crane that stands over its own tracks), `sawmill.ts` and `sawmillMoves.ts` the sawmill and its moving parts, and `trainMesh.ts` the vehicles. Everything solid shares one material with a generated grain texture, and models are cached by shape. `batch.ts` draws equal meshes as instances, while the hidden per-piece meshes only answer to picking. Table objects are listed in `src/layout/object-presets.ts`; each entry needs a model of the same id in `scenery.ts` or `buildings.ts`. Models carry no lettering, logos, or faces.

Pieces can be selected, moved, snap-placed, rotated, and deleted in 3D through the shared command layer. Topple animation follows `TrainState.motion` and `WreckPose`, and uses derail/crash impact speed when the host passes simulation events. A toppled vehicle comes to rest on the table beside table-level track, or on top of the piece when the track is elevated (`src/render3d/topplePose.ts`).

Engines are generic blocks with a plain grey front. No faces, logos, or brand marks.

## Trains

A new layout starts with two consists. Each train follows the track graph and records a path history so cars keep their own heading. An open end derails the train: it runs off, tips onto its side, and the cars jackknife. Only a buffer stop, engine-shed track, or the saw of the sawmill halts a train cleanly at a dead end. Two trains crash and topple when they meet, including when their bodies overlap on a level 4-way crossing. A grade-separated pass does not crash. Toppled trains stay put until Re-rail or a click puts them back on the nearest track.

Each frame, `driveTrain` in `src/train/sim.ts` walks the track ahead and picks a speed the train can still stop from.

- **Stations.** A train stops near the end of station track for 3 seconds. Station pieces joined end to end are one stop.
- **Speed.** Slow is 45 mm/s, normal 90, fast 150. Trains ease up and down, and brake for stations, waits, and buffers.
- **Switches.** `TrainDef.routing` is `set` (follow the switch), `alternate`, or `random`. The last two throw the switch as the train reaches it, and skip a branch that only leads to a buffer or an open end.
- **Lifting bridge.** `PlacedPiece.raised` says where the bridge should be, and is left out when it is down. `BridgeLifts` (`src/train/lifts.ts`) holds how far up it is now, which is not saved. Both views draw from it, and a bridge counts as open until it is all the way down. An open bridge is a gap in the track (`src/train/gap.ts`): a train runs off the edge and derails as at an open end, and one with any vehicle over the span when it rises derails too. With safe running on, a train waits at the stop sign on its side, or 15 mm short of the edge when it is already past the sign. `LIFTING_BRIDGE_SIGNS` says where the signs stand, for both views and for the trains: on the right of a train coming onto the bridge. Their arms swing across the track as the bridge rises. The lower track is never closed. Bridges saved before they had a lower track are handled in `src/layout/bridgeUpgrade.ts`: on loading, one gets the lower track unless other track or an object is in its opening. Otherwise it keeps its saved shape, and its base is drawn with the opening left free.
- **Sawmill.** Part of the sawmill's high track is a tray that tips. A train with an engine and a car stops with its first car in it (`src/train/tray.ts`), and that, a click in 3D, a double-click in 2D, `T`, or **Tip a log** starts a run in `SawmillRuns` (`src/train/sawmill.ts`): the log rolls down the chute, the pusher takes it through the blade, and each half drops at its own peg, into a train's car that stands there or else into a log car that the sawmill brings. Runs are not saved. `src/layout/sawmill.ts` has the whole motion as functions of time, and both views draw from it. Trains wait while the tray is tipped.
- **Safe running.** `Layout.safeRunning` is off by default. When on, a train waits for any piece another train stands on or is cleared for, and waits before a switch or crossing if a train is coming the other way on the track beyond. A self-routing train takes the free branch of a siding. Two trains already facing each other on one track both stop and stay there. Wrecks and loose cars also hold their track.
- **Coupling.** A train at 60 mm/s or less that runs into the back of a standing train couples to it; a faster one crashes. Cars with no engine can be met from either end. `uncoupleTrain` splits off the last vehicle, which rolls to a stop.

## Table objects

Stations, sheds, stops, trees, and hills can be placed on the table. Placement is refused outside the table bounds, and the table rectangle is drawn in the 2D view.

Pieces and objects share `EditorRuntime.selectedIds`: any number of pieces, or one object. `selectedId` is the one picked last, and setting it selects that item alone. `selectedPiece()` is null while several are selected, so tools for one piece do nothing then. In 2D, `pickAt` in `src/editor/pick.ts` compares the same heights, so an object is picked over track on the table and raised track over an object, as they are drawn. In 3D the nearest mesh under the pointer wins. `src/editor/objects.ts` has the object edits and `src/editor/selection.ts` the delete and duplicate of track, each one undo step. `duplicateTrack` in `src/layout/duplicate.ts` keeps the joints inside the copied group and looks for a free spot beside it. When the selected item goes, nothing is selected, so a held Delete takes one item.

An object whose preset has `attachMode: 'trackside-magnet'` (the yellow water tower) snaps to the side of track when it is placed or dragged within 70 mm of the middle of a piece's first route, and comes off when it is pulled more than 85 mm away or turned. It does not snap where it would stand in a building that has its own track. `SceneObject.attachedTo` saves the piece, the side, and the distance along it; saves without it load as before. `syncAllAttachedObjects` in `src/layout/objects.ts` runs at the end of every track command, and `syncAttachedObjects` during a drag or twist, so attached objects follow their piece. Deleting the piece stands them on the table. `addScenery` places ready-made scenery exactly where it is listed and attaches nothing.

Trains ignore objects. Tunnels are track pieces, not objects: one laid over joined track leaves the joints as they were, so trains still run through (`rebuildConnections` keeps joints that hold). `validateLayout` does not report the tunnel's own ends or its overlap there (`tunnelsOverTrack`).

## MCP and persistence

`createServer(store)` in `mcp/server.ts` calls `registerTools`, which registers each group from `mcp/tools/` in a fixed order, and does not start a transport. Local stdio uses `mcp/stdio.ts`. Tests call the same tools through an in-memory client.

Useful tools for an AI loading a collection:

- `import_collection` fuzzy-matches messy names and returns unmatched rows
- `import_pasted_collection` parses a pasted list such as `4x large curve, 2 brio switch`
- `match_products` / `list_products` / `list_sets` / `list_catalog`
- `add_set_to_collection` expands a boxed set into owned piece counts
- `create_layout`, `list_layouts`, `switch_layout`
- `place_piece`, `attach_piece`, and `attach_chain` (connector ids, no coordinates required)
- `list_objects`, `place_object`, `move_object`, `rotate_object`, `remove_object` for table objects
- `toggle_switch`, `set_switch`, `set_signal`, `get_usage`
- `validate_layout` calls core `validateLayout` and returns located issues
- `suggest_layouts` / `load_suggestion` go through `handleSuggestRequest`
- `list_ready_layouts` / `load_ready_layout` use `READY_LAYOUTS` in `src/presets/ready.ts`: the official set layouts from `src/suggest/official-layouts.ts`, then the plans in `src/presets/destination-plans.ts`, built by `src/presets/destinations.ts`
- `run_trains` (also sets speed, routing, and safe running) / `stop_trains` / `uncouple_train`

The browser and MCP share workspace JSON. During `npm run dev`, Vite watches `data/workspace.json` and `data/playback.json`, polls mtimes as a fallback, and pushes updates to the open editor. **Reload MCP file** still works as a manual fallback.

### Agents in the browser

`src/agent/tools.ts` calls `registerTools` from `mcp/server.ts` with a `LiveStore`, which reads and commits `EditorRuntime.workspace`. So the browser tools have the names and schemas of the MCP tools. Each change is checked with `parseWorkspace` first, as in the file store, and gets one undo step: of a layout, the collection, or, when layouts are added or replaced, the whole workspace.

The tools are in their own chunk. It loads when WebMCP is present, or at the first use of `window.clicketyTracks`. `mcp/server.ts` imports the MCP SDK, which the build leaves out of the browser. Keep imports of Node modules out of `mcp/server.ts`, `mcp/tools/`, and `mcp/playback.ts`.

### Remote Cloudflare Worker MCP

The open server stays transport-agnostic so the same `createServer(store)` factory can sit behind Streamable HTTP later. A remote deployment would:

1. Keep `createServer(store)` as the tool factory. Do not start stdio from that module. Pass a per-user `WorkspaceStore` and `PlaybackStore`.
2. Serve it with `createMcpHandler(() => createServer(storeFor(user)))` on a Cloudflare Worker. The local scaffold is `mcp/worker.ts` plus `mcp/wrangler.jsonc`. `npm run mcp:http` starts `wrangler dev` with that config and serves Streamable HTTP at `/mcp`. The handler is stateless: each request builds a fresh server. `POST /mcp` carries JSON-RPC; the Worker does not keep an MCP session. Local wrangler uses an in-memory store. This repository does not deploy that Worker.
3. Put OAuth 2.1 in front of that handler with Workers OAuth Provider. MCP clients discover the authorization server from the `401`, sign the user in, and retry with a bearer token. Tools read the signed-in user from the request auth context. Tokens are bound to the exact `/mcp` resource URL.
4. Store each user's workspace and playback flag in a Durable Object, D1, or KV keyed by the authenticated user id, not by an MCP session id. Corrupt saves stay unchanged. Writes stay serialized per user.
5. Keep a live link to the open browser: the Worker store publishes workspace and playback revisions, and the signed-in editor subscribes over an authenticated WebSocket or Server-Sent Events channel on the same user id. Locally that link is the Vite file watch plus mtime poll. The open editor never imports a closed sync module; it only consumes workspace JSON.

This repository does not deploy that Worker.

## Review fixes

Placing or moving a piece runs `autoConnect` (`src/layout/closeLoop.ts`), which checks gender, heading, and height, spreads a gap of up to 3 mm a joint along the connected chain, and changes nothing unless the new joint forms and every old one holds. The editor has no Close loop button; the MCP keeps `close_loop`. Path history records sub-millimetre steps. Undo restores either the layout or the collection, not both, and does not rewind revisions. Version 1 migration starts from an empty collection, keeps stored connections, and validates the result. MCP writes are serialized and validated. IndexedDB saves no longer also fill localStorage. Geometry is stored once in a catalog snapshot.

## Known limits

- Safe running does not plan ahead, so trains that follow set switches can block each other
- Measured collection dimensions are stored, not yet meshed
- Auto-connect nudges pieces rather than solving a full flex system
- The 4-way turntable models two alignments, not a seven-way deck
- IKEA and inch lengths are separate types; mixed loops still depend on joint play
