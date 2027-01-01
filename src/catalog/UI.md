# Note for the UI agent

Collection-by-product should call `src/catalog/api.ts`. Do not read `products.json` directly.

## Product API

```ts
import {
  listCatalogProducts,
  getCatalogProduct,
  productsForMaker,
  listCatalogSets,
  getCatalogSet,
  setsForMaker,
  expandCatalogSet,
  matchCatalogQuery,
  parseCollectionPaste,
} from '../catalog/api';
```

- `listCatalogProducts()` / `productsForMaker(maker)` feed the product picker. Each row has `id`, `maker`, `name`, `itemNumber`, `typeId`, optional `wikiUrl`, `aliases`, and `measured`.
- `listCatalogSets()` / `setsForMaker(maker)` feed an add-set control. `expandCatalogSet(setId, copies)` returns `{ typeId, quantity, name, productId? }[]`.
- Persist owned counts through the command layer (`upsertCollectionProduct` or quantity helpers). The catalog API is read-only.

Brand names and item numbers are plain text. Show `wikiUrl` as a link when present. Do not load logos, brand fonts, or images.

## Import matcher

`parseCollectionPaste(text, maker?)` accepts a pasted list such as `4x large curve, 2 brio switch`.

It returns `{ matched, unmatched }`:

- `matched[]`: `line`, `quantity`, `query`, `score`, and either `productId` + `typeId` or `setId`
- `unmatched[]`: original `line`, parsed `quantity` / `query`, `reason`, and top `candidates`

`matchCatalogQuery(query, maker?)` is the single-row matcher. A match is unique only when the top score is high enough and clearly ahead of the next candidate.

Show unmatched lines for the user to resolve. Do not invent a product id for a failed match.

MCP uses the same functions: `import_pasted_collection` and `add_set_to_collection`.
