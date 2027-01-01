# Catalog API

`src/catalog` owns generic 40 mm geometry and the product layer the UI uses for collection-by-product. The short UI handoff is in `src/catalog/UI.md`.

Brand names and item numbers are plain text. Wiki links are optional https pages. The catalog stores no logos, brand fonts, or images.

## Import

```ts
import {
  listPieceTypes,
  listCatalogProducts,
  listCatalogSets,
  getCatalogProduct,
  getCatalogSet,
  expandCatalogSet,
  matchCatalogQuery,
  parseCollectionPaste,
  productsForMaker,
  setsForMaker,
} from '../catalog/api';
```

`src/catalog/catalog.ts` still exports `CATALOG`, `getPieceType`, and `listPieceTypes` for geometry. Prefer `api.ts` for product and set lookups.

## Products

Each product maps one maker item onto a generic `typeId`.

| Field        | Meaning                              |
| ------------ | ------------------------------------ |
| `id`         | Stable catalog id, e.g. `brio.33342` |
| `maker`      | Plain-text maker name                |
| `name`       | Plain-text product name              |
| `itemNumber` | Plain-text SKU                       |
| `typeId`     | Generic piece type                   |
| `wikiUrl`    | Optional https page                  |
| `aliases`    | Extra matcher strings                |
| `measured`   | Optional millimetre notes            |

`listCatalogProducts()`, `getCatalogProduct(id)`, and `productsForMaker(maker)` are the collection-panel lookups.

## Sets

A set is a boxed pack. `pieces` lists generic types and counts. `expandCatalogSet(setId, copies)` returns those counts multiplied by `copies`.

`wikiUrl` on a set is the page its piece list came from. `unconfirmed: true` marks a set whose source leaves counts, sizes or switch hands open, and `notes` must then say which. Notes also name any boxed track that has no generic type and was left out.

`listCatalogSets()`, `getCatalogSet(id)`, and `setsForMaker(maker)` feed an "add set" control.

Adding a set to a saved collection is a command-layer write. MCP exposes `add_set_to_collection`. The UI should call the same expansion, then `upsertCollectionProduct` / quantity helpers.

## Fuzzy matching

`matchCatalogQuery(query, maker?)` scores products and generic types.

`parseCollectionPaste(text)` splits a pasted list such as `4x large curve, 2 brio switch` and returns `{ matched, unmatched }`. Unmatched lines keep the original text and the top candidates. Lines starting with `#` are skipped. A set name or number such as `33773` returns a `setId` to expand with `expandCatalogSet`. The collection dialog and MCP both read quantities through `resolvePasteLine`.

## Data files

- `products.json` — products and sets
- `validateProductFile` — schema, known `typeId`s, https wiki URLs, no image fields
- `dimensions.ts` — sourced millimetre geometry
- `build.ts` — assembles the piece types from the builders in `factories/`; `tests/catalog-build-golden.test.ts` checks its output

To extend the catalog, add a JSON row and run `npm test`. Do not put an ordinary piece phrase such as "curved track" in a set name or alias, because pasted lists would then match the whole set. Do not reuse a `typeId` or product `id` for a different shape.
