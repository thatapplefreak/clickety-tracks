# Layout suggestions

`src/suggest` is a pure, worker-friendly module. It does not touch the DOM, storage, or MCP.

## Call from the UI or MCP

```ts
import { suggest, suggestLayouts, handleSuggestRequest, layoutToSvg } from '../suggest';

const result = suggest(workspace.collection, {
  table: layout.table,
  seed: 1,
  goals: { figure8s: 2, hills: 1, simplicity: 0.4 },
  maxResults: 8,
});

// Load a result in the editor:
replaceLayout(workspace, result.layouts[0].layout);
// or import the v2 workspace:
parseWorkspace(result.layouts[0].workspace);
```

`suggestLayouts(collection, constraints)` returns the ranked layouts only.
`suggest()` also returns `unlocks`, `classicSets` with missing pieces for each starter-set layout, and `tableNotes` when a figure-eight does not fit.

Collection may be a `Collection`, a `typeId → quantity` map, or `{ typeId, quantity }[]`.

## Constraints

- `table.widthMm` / `table.depthMm` — layout is centred and rejected if track leaves the table
- `seed` — same seed rebuilds the same poses and ids
- `goals` — weights for loops, figure-eights, hills, destinations, switches, piece usage, simplicity
- `timeBudgetMs` — soft cap for extra motif variants (default 80)

Figure-eights try a compact lobe when the large layout does not fit. If none fit, `tableNotes` reports the needed width and depth.

## Core request

Hills now prefer a flipped descending ramp and no longer need adapters. Core snap and pose already place a flipped ramp at the right height. `updatePiece` still refuses changing `flipped` on a ramp after it is placed, so the core agent should allow editing a saved descending ramp.

## Classic sets

`CLASSIC_SETS` in `classic.ts` lists layouts seen on common set boxes. `required` is the exact piece list, and building from those pieces alone must give a valid layout. Builders for the newer entries are in `set-motifs.ts`.

`examples/classic-*.svg` shows each of those newer layouts. `tests/classic-sets.test.ts` checks them; run `npx vitest run tests/classic-sets.test.ts -u` after changing a builder.

## Official set layouts

`OFFICIAL_LAYOUTS` in `official-layouts.ts` lists layouts that the maker pictured for one boxed set: on the box, on the instruction sheet, or in its product photo. They are part of `CLASSIC_SETS`, so **Load a set** then **Suggest layouts** offers them, and so does MCP. **Ready-made layouts** and the MCP tool `list_ready_layouts` also list them, whatever is in the collection.

- `first` and `runs` spell out the track in order. `official.ts` lays it and closes each loop with the least play per joint. The normal 3 mm / 5° limits still apply.
- `setIds` are the catalog sets that hold every piece. `source` is the page it was read from and the date. Link to a page, never to an image, and never copy box art into the repo.
- `unconfirmed: true` marks a layout with a detail that is not clear in the picture or had to change. `notes` must say which, and the suggestion card shows it.
- Those that rank below `maxResults` are returned in `setLayouts`, so a large collection does not hide them.
- A suggestion built from one carries `official` with the set name, link, and any doubt.

Sets with two switches facing each other usually need one switch with a peg on its single end and sockets on its two branches (labelled FFM or MFF by Thomas Wooden Railway). The catalog has these as `switch_left_sockets`, `switch_right_sockets`, `switch_left_short_sockets`, `switch_right_short_sockets` and `switch_y_sockets`. The real wood is two-sided, so the hand of a boxed switch follows the track plan.

- Give a step a `name` when another run starts or ends at it, and write that end as `name.end` in `from` or `closes`. Loops that share track are then closed together by `settle.ts`, with the same normal limits.
- `turnDeg` turns the layout to lie the way it is pictured. `under` draws a lower track to the middle of a named bridge, where the opening is.

Still left out, with the reason:

- Deluxe Mountain Quarry (LC98542): the sizes of its long mountain incline and three mountain risers are not published, and the loop does not close with the nearest pieces.
- Quarry Mine Tunnel Set (LC99566) and Sodor Crane and Quarry Set (LC09971): two large curves stand on loose support blocks. Here a raised curve needs a riser track beside it, which the sets do not have. The destination layout `quarry-line` has the same idea: two switches and a crane siding.
- Tidmouth Sheds Deluxe Set (LC99544, Y4474), Knapford Station Set (LC99651) and Talking Railway Series Knapford Station Set (LC98754): the pages show photos, not a track plan, and the joints cannot all be read. The destination layouts `tidmouth-sheds` and `knapford-station` are our own.
- Really Useful Work Set (LC09891): the box photos do not show where its two switches join.

`examples/official-*.svg` shows each layout. Run `npx vitest run tests/official-layouts.test.ts -u` after changing one.

## What a result contains

Each `LayoutSuggestion` has `layout` (app `Layout`), `workspace` (v2 document), `score`, `breakdown`, `used` counts, and `features`.

Joints use the same peg/socket genders and 3 mm / 5° flex as the editor. Adapters are consumed as owned pieces. Open connectors are rejected; spurs end in buffer stops or shed track.

## Worker

`handleSuggestRequest({ id, collection, constraints })` returns `{ id, result }` or `{ id, error }`.
It lives in `worker-api.ts`, which imports `suggest` from `engine.ts`. `src/suggest/worker.ts` is an optional Worker entry that posts that response. The UI owns spawning the worker.

## MCP

Call `suggest(collection, { table, seed, goals })` and write `result.layouts[0].workspace` through the existing workspace import path. Unlock adds are type ids and counts the catalog already knows.
