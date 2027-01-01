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

## Paste import

The collection dialog and MCP share one parser, in `src/catalog/paste.ts`:

- `splitPaste(text)` splits a paste into items.
- `resolvePasteLine(item, maker?)` reads the quantity and finds the catalog entry.
- `parseCollectionPaste(text, maker?)` runs both and returns `{ matched, unmatched }`. MCP's `import_pasted_collection` uses it. It throws above 20,000 characters or 200 items.
- `matchPaste(text)` in `src/ui/collection-model.ts` runs both for the dialog, and `applyPasteMatches` adds the result to the collection.

### Items

Each line is an item, and commas split a line into several. Leading `-`, `*`, and `•` bullets are dropped. A line that starts with `#` is a note and is skipped whole, including anything after a comma.

### Quantities

| Item                  | Quantity | Looked up as      |
| --------------------- | -------- | ----------------- |
| `large curve`         | 1        | `large curve`     |
| `12 long straight`    | 12       | `long straight`   |
| `4x large curve`      | 4        | `large curve`     |
| `2 x 33341`           | 2        | `33341`           |
| `BRIO 33342 x8`       | 8        | `BRIO 33342`      |
| `8 inch straight`     | 1        | `8 inch straight` |
| `3 x 8 inch straight` | 3        | `8 inch straight` |

A count has one to three digits. A leading number with no `x` stays part of the name only when that gives a closer match, as in `8 inch straight`. After a leading `x` there must be a space: `4x33341` does not match.

### Boxed sets

An item that names a boxed set, such as `33773` or `Railway Starter Set A`, matches with a `setId` in place of a `typeId` and `productId`. The quantity is the number of boxes. The parser does not expand the set. Call `expandCatalogSet(setId, quantity)` for its pieces, as `applyPasteMatches` does, so `2 x 33773` adds 24 large curves along with the rest of two boxes.

One ordinary word such as `bridge` never names a set.

### Ambiguous items

An item matches only when the best score is at least 0.72 and either 0.08 ahead of the next candidate or at least 0.95. Otherwise it stays unmatched. `2 brio switch` and `4 curve` are unmatched because several pieces fit equally well.

- `matched[]` has `line`, `quantity`, `query`, `score`, and either `typeId` (with `productId` for a branded product) or `setId`.
- `unmatched[]` has `line`, `quantity`, `query`, `reason`, and up to five `candidates`, best first.

Show unmatched items for the user to fix. Do not pick a candidate or invent a product id for them. The dialog adds the matched items, leaves only the unmatched ones in the text box, and names the closest candidate for each.

`matchCatalogQuery(query, maker?)` looks up a single name with no quantity. It does not find boxed sets.
