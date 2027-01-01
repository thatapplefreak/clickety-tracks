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

## What a result contains

Each `LayoutSuggestion` has `layout` (app `Layout`), `workspace` (v2 document), `score`, `breakdown`, `used` counts, and `features`.

Joints use the same peg/socket genders and 3 mm / 5° flex as the editor. Adapters are consumed as owned pieces. Open connectors are rejected; spurs end in buffer stops or shed track.

## Worker

`handleSuggestRequest({ id, collection, constraints })` returns `{ id, result }` or `{ id, error }`.
`src/suggest/worker.ts` is an optional Worker entry that posts that response. The UI owns spawning the worker.

## MCP

Call `suggest(collection, { table, seed, goals })` and write `result.layouts[0].workspace` through the existing workspace import path. Unlock adds are type ids and counts the catalog already knows.
