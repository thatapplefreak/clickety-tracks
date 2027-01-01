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
`suggest()` also returns `unlocks`: a few extra pieces that enable a higher-scoring layout.

Collection may be a `Collection`, a `typeId → quantity` map, or `{ typeId, quantity }[]`.

## Constraints

- `table.widthMm` / `table.depthMm` — layout is centred and rejected if track leaves the table
- `seed` — same seed rebuilds the same poses and ids
- `goals` — weights for loops, figure-eights, hills, destinations, switches, piece usage, simplicity
- `timeBudgetMs` — soft cap for extra motif variants (default 80)

A large figure-eight needs roughly 860 mm on the short side. On the default 1200×800 mm table the engine keeps compact loops, sidings, and hills, and emits the figure-eight when the table is large enough.

## What a result contains

Each `LayoutSuggestion` has `layout` (app `Layout`), `workspace` (v2 document), `score`, `breakdown`, `used` counts, and `features`.

Joints use the same peg/socket genders and 3 mm / 5° flex as the editor. Adapters are consumed as owned pieces. Open connectors are rejected; spurs end in buffer stops or shed track.

## Worker

`handleSuggestRequest({ id, collection, constraints })` returns `{ id, result }` or `{ id, error }`.
`src/suggest/worker.ts` is an optional Worker entry that posts that response. The UI owns spawning the worker.

## MCP

Call `suggest(collection, { table, seed, goals })` and write `result.layouts[0].workspace` through the existing workspace import path. Unlock adds are type ids and counts the catalog already knows.
