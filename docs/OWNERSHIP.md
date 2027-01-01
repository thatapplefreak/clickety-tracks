# Ownership

`cursor/wooden-train-table-prototype-46c6` is the integration branch behind PR #1. Byron reviews that PR. Nothing merges to `main` from this swarm. The repository is <https://github.com/thatapplefreak/clickety-tracks>.

Each agent works on its own feature branch off the integration branch and opens a PR into the integration branch. After that PR has been green in CI, a later clean rebase with no conflicts may merge immediately when local typecheck, lint, and tests pass. Wait for a fresh CI run only when the rebase had conflicts. Integration CI still runs after the merge, and every merge deploys to <https://clicketytracks.app/>.

## Agents and paths

| Agent                | Branch                | Owns                                                                                            |
| -------------------- | --------------------- | ----------------------------------------------------------------------------------------------- |
| Core / 2D simulation | `feature/core-sim`    | `src/layout`, `src/geometry`, `src/train`, `src/commands`, `src/persist`, the 2D scene renderer |
| 3D view              | `feature/3d-view`     | `src/render3d`                                                                                  |
| UI                   | `feature/ui`          | Toolbar, palette, panels, layout management, styling                                            |
| MCP and catalog      | `feature/mcp-catalog` | `mcp/`, `src/catalog`                                                                           |
| Suggestions          | `feature/suggestions` | `src/suggest`                                                                                   |

The branches above are where each area started. Later work uses a new `feature/` or `fix/` branch for each change.

The 2D renderer lives in `src/editor/scene.ts`, with its marks in `src/editor/plan-marks.ts` and shared shapes in `src/editor/plan-shapes.ts`. The 3D view lives in `src/render3d`, and `src/editor/scene3d.ts` re-exports it for the editor. MCP tools live in `mcp/tools/`, one module per group, registered by `registerTools` in `mcp/server.ts`; a new tool goes in the matching module. Editor wiring in `src/editor/app.ts` stays with core until the UI agent takes toolbar and panel ownership.

## Shared core APIs

Other agents consume these. Treat them as the contract.

### Workspace and layout types

`src/layout/types.ts`

- `WorkspaceDocument`, `Layout`, `PlacedPiece`, `Connection`, `Collection`
- `TrainDef` is saved. `TrainState` is runtime-only.
- `TrainMotion`: `running`, `stopped`, `derailing`, `crashing`, `toppled`
- `WreckPose`: view-agnostic topple pose (`x`, `y`, `z`, `heading`, `roll`, `yaw`, `sideOffsetMm`, `squash`)

Table object presets are in `src/layout/object-presets.ts`; placing and attaching objects is in `src/layout/objects.ts`.

`src/layout/document.ts` parses, migrates, and serializes the v2 workspace. Saves store one catalog snapshot and rehydrate piece geometry on load.

### Command layer

`src/commands/workspace.ts` and `src/commands/undo.ts`

Mutations used by the editor and MCP: `placePiece`, `attachPiece`, `deletePiece`, `updatePiece`, `toggleSwitch`, `closeActiveLoop`, `replaceLayout`, `setCollectionQuantity`, `setCollectionBulk`.

Undo is scoped. A layout undo restores one layout. A collection undo restores the collection. Redo has the same scope. Revisions move forward.

### Geometry and pose

`src/geometry/pose.ts`

- `worldConnector` / `worldConnectors`
- `worldZ`
- `localPoint`, `localHeading`
- `transformSegments`

Units are millimetres. Layout XY is the table plane. `z` is elevation.

### Train state

`src/train/sim.ts`, `src/train/follower.ts`, `src/train/wreck.ts`

- `createTrainsOnLayout`, `stepTrains`, `stepSimulation`, `poseOnTrain`, `consistPoses`
- `addTrain`, `removeTrain`, `setTrainSpeed`, `setTrainDirection` in `src/train/roster.ts`
- Each `TrainState` may carry `speedMmS` and `targetSpeedMmS`. Speed approaches the target, slows uphill, and runs faster downhill.
- Open ends derail. A buffer stop halts a train.
- Two trains crash on contact, including overlapping bodies on a level 4-way crossing. A grade-separated pass does not crash.
- `rerailTrain` and `rerailAll` put toppled trains back on the nearest track.
- Facing switch moves follow the set route. Trailing moves follow the entered branch and spring the switch to that branch. `switchMode: 'alternate'` flips the switch after a train leaves it.
- `TrainDef.routing` lets a train choose its own branch at facing switches. `Layout.safeRunning` makes trains wait for each other.
- `trainStatus` in `src/train/roster.ts` gives the label to show: a motion, or `at station`, `waiting`, `parked`.
- Renderers read `TrainState.motion` and `WreckPose`. They do not invent a second simulation.

### Simulation events

`stepSimulation` returns `events` for the 3D view:

- `derail`: `trainId`, `speedMmS`, `direction`, `impact` (`x`, `y`, `z`, `heading`)
- `crash`: `trainIds`, `speedMmS`, `impact`, and each train's speed and pose
- `topple`: `trainId` and the settled `WreckPose` list
- `couple`: `trainId` of the train that carries on and `joinedId` of the one that is gone. The layout's `trains` and the `histories` array passed in are updated to match. The 3D view does not use it.

`stepTrains` stays available and returns only the next train list.

### Layout validation

`validateLayout(layout, collection?)` in `src/layout/validate.ts` returns issues with `code`, `message`, `x`, `y`, `z`, and optional `pieceId` / `connectorId` / `typeId`. Codes: `open_end`, `gender_mismatch`, `unsupported_elevated`, `overlap`, `off_table`, `shortfall`. UI, MCP, and suggestions should call this rather than inventing a second checker. Grade-separated pieces are not overlaps. The full issue shape is in `docs/VALIDATION.md`.

`levelMarks(layout)` in `src/layout/elevation.ts` is the 2D level helper: each piece's height, whether it is elevated, whether it is supported, and the riser ids holding it. A descending ramp is a flipped ramp; see `docs/VALIDATION.md`.

### Persistence

`src/persist/store.ts`: `WorkspaceStore`, IndexedDB primary store, corrupt saves left unchanged.

## Catalog and MCP additions on the integration branch

The MCP/catalog agent added optional piece categories `bridge`, `riser`, `turntable`, and `station`. Workspace parsing accepts those categories. Existing categories and type IDs are unchanged.

Small compatible core helpers:

- `upsertCollectionProduct` and `upsertProduct` insert a catalog-backed collection row
- `setActiveLayout` switches the active layout
- Buffer detection uses category `buffer`, so engine-shed track and 40 mm buffers stop trains
- Ramp flip is allowed. A flipped ramp is a descent: connector `z` becomes `rise - z`.
- Turntable routing honours `main` / `diverge`

## Changing a core API

A core API change must be small, documented in this file or the pull request, and backward compatible.

- Add optional fields. Do not rename or remove a field other agents already read.
- Keep existing function names and argument order. Add a new function if the behavior changes.
- If a break is unavoidable, land the compatible shim on the integration branch first, then move consumers.
- Catalog type IDs and connector IDs are part of the saved workspace. Do not reuse an ID for a different shape.

## Deployment

The integration branch deploys automatically to <https://clicketytracks.app/>, so a merge is a release. See [DEPLOY.md](DEPLOY.md).
