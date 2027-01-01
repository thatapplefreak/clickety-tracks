import { listCatalogProducts, getCatalogProduct } from '../catalog/products';
import { matchCatalogQuery, type MatchResult } from '../catalog/match';
import { listPieceTypes, tryGetPieceType } from '../catalog/catalog';
import { setQuantity, upsertProduct } from '../layout/collection';
import { newId } from '../layout/ids';
import type { Collection, CollectionProduct } from '../layout/types';

export interface ProductRow {
  productId: string;
  maker: string;
  name: string;
  itemNumber: string;
  typeId: string;
  wikiUrl?: string;
  quantity: number;
}

export interface PasteLine {
  raw: string;
  quantity: number;
  query: string;
}

export interface PasteMatch {
  line: PasteLine;
  match: MatchResult;
}

export function productRows(collection: Collection, search = ''): ProductRow[] {
  const owned = new Map(
    collection.products
      .filter((product) => product.variant === 'catalog' || product.brand)
      .map((product) => [product.id, product.quantity]),
  );
  const needle = search.trim().toLowerCase();
  return listCatalogProducts()
    .filter((product) => {
      if (!needle) return (owned.get(product.id) ?? 0) > 0;
      const hay =
        `${product.maker} ${product.name} ${product.itemNumber} ${product.typeId}`.toLowerCase();
      return hay.includes(needle);
    })
    .map((product) => {
      const row: ProductRow = {
        productId: product.id,
        maker: product.maker,
        name: product.name,
        itemNumber: product.itemNumber,
        typeId: product.typeId,
        quantity: owned.get(product.id) ?? 0,
      };
      if (product.wikiUrl) row.wikiUrl = product.wikiUrl;
      return row;
    });
}

export function genericOwned(collection: Collection, typeId: string): number {
  return collection.products
    .filter((product) => product.typeId === typeId && product.variant === 'generic')
    .reduce((sum, product) => sum + product.quantity, 0);
}

export function parseCollectionPaste(text: string): PasteLine[] {
  return resolvePaste(text).map((row) => row.line);
}

export function matchPaste(text: string): {
  matched: PasteMatch[];
  unmatched: PasteMatch[];
} {
  const rows = resolvePaste(text);
  return {
    matched: rows.filter((row) => row.match.matched),
    unmatched: rows.filter((row) => !row.match.matched),
  };
}

/** Lines still to fix, in the form the user typed them. */
export function unmatchedPasteText(unmatched: PasteMatch[]): string {
  return unmatched.map((row) => row.line.raw).join('\n');
}

function resolvePaste(text: string): PasteMatch[] {
  return text
    .split(/\r?\n/)
    .map((raw) => raw.trim())
    .filter((raw) => raw && !raw.startsWith('#'))
    .map(resolvePasteLine);
}

function resolvePasteLine(raw: string): PasteMatch {
  const asRow = (quantity: number, query: string): PasteMatch => ({
    line: { raw, quantity, query },
    match: matchCatalogQuery(query),
  });
  const times =
    raw.match(/^(?<count>\d{1,3})\s*[x×]\s+(?<query>.+)$/i) ??
    raw.match(/^(?<query>.+?)\s+[x×]\s*(?<count>\d{1,3})$/i);
  if (times?.groups) {
    return asRow(Number(times.groups.count), times.groups.query!.trim());
  }
  const whole = asRow(1, raw);
  const leading = raw.match(/^(\d{1,3})\s+(.+)$/);
  if (!leading) return whole;
  const counted = asRow(Number(leading[1]), leading[2]!.trim());
  // The number belongs to the name ("8 inch straight") only when keeping it gives
  // the closer match; "3 BRIO 33341" scores the same either way and means three.
  if (whole.match.matched && whole.match.score > counted.match.score) return whole;
  if (!counted.match.matched && whole.match.matched) {
    return { line: counted.line, match: whole.match };
  }
  return counted;
}

export function catalogProductRow(
  productId: string,
  quantity: number,
): CollectionProduct | null {
  const product = getCatalogProduct(productId);
  if (!product) return null;
  const row: CollectionProduct = {
    id: product.id,
    name: product.name,
    typeId: product.typeId,
    quantity,
    brand: product.maker,
    sku: product.itemNumber,
    variant: 'catalog',
  };
  if (product.measured) {
    row.measured = {
      ...(product.measured.lengthMm !== undefined
        ? { lengthMm: product.measured.lengthMm }
        : {}),
      ...(product.measured.radiusMm !== undefined
        ? { radiusMm: product.measured.radiusMm }
        : {}),
      ...(product.measured.notes ? { notes: product.measured.notes } : {}),
    };
  }
  return row;
}

export function setCatalogQuantity(
  collection: Collection,
  productId: string,
  quantity: number,
): Collection {
  const existing = collection.products.find((product) => product.id === productId);
  if (existing) {
    return {
      revision: collection.revision + 1,
      products: collection.products.map((product) =>
        product.id === productId
          ? { ...product, quantity: Math.max(0, Math.floor(quantity)) }
          : product,
      ),
    };
  }
  const row = catalogProductRow(productId, quantity);
  if (!row) throw new Error(`Unknown product ${productId}`);
  return upsertProduct(collection, row);
}

export function applyPasteMatches(
  collection: Collection,
  matches: PasteMatch[],
  mode: 'set' | 'add' = 'set',
): Collection {
  let next = collection;
  for (const item of matches) {
    if (!item.match.matched) continue;
    const current = item.match.productId
      ? (next.products.find((product) => product.id === item.match.productId)?.quantity ??
        0)
      : genericOwned(next, item.match.typeId ?? '');
    const quantity = mode === 'add' ? current + item.line.quantity : item.line.quantity;
    if (item.match.productId) {
      next = setCatalogQuantity(next, item.match.productId, quantity);
    } else if (item.match.typeId && tryGetPieceType(item.match.typeId)) {
      const typeId = item.match.typeId;
      const generic = next.products.find(
        (product) => product.typeId === typeId && product.variant === 'generic',
      );
      if (generic) {
        next = {
          revision: next.revision + 1,
          products: next.products.map((product) =>
            product.id === generic.id ? { ...product, quantity } : product,
          ),
        };
      } else {
        next = upsertProduct(next, {
          id: newId('prod'),
          name: typeId,
          typeId,
          quantity,
          variant: 'generic',
        });
      }
    }
  }
  return next;
}

/** Add generic pieces. Branded entries of the same type are left alone. */
export function addGenericPieces(
  collection: Collection,
  adds: { typeId: string; quantity: number }[],
): Collection {
  let next = collection;
  for (const add of adds) {
    next = setQuantity(next, add.typeId, genericOwned(next, add.typeId) + add.quantity);
  }
  return next;
}

export function pieceName(typeId: string): string {
  return listPieceTypes().find((piece) => piece.id === typeId)?.name ?? typeId;
}
