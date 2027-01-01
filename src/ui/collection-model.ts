import { listCatalogProducts, getCatalogProduct } from '../catalog/products';
import { matchCatalogQuery, type MatchResult } from '../catalog/match';
import { listPieceTypes, tryGetPieceType } from '../catalog/catalog';
import { upsertProduct } from '../layout/collection';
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
    .filter((product) => product.typeId === typeId && product.variant !== 'catalog')
    .reduce((sum, product) => sum + product.quantity, 0);
}

export function parseCollectionPaste(text: string): PasteLine[] {
  const lines: PasteLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const leading = trimmed.match(/^(\d{1,2})\s*[x×]?\s+(.+)$/i);
    const trailing = trimmed.match(/^(.+?)\s+[x×]\s*(\d{1,3})$/i);
    if (leading) {
      lines.push({
        raw: trimmed,
        quantity: Number(leading[1]),
        query: leading[2]!.trim(),
      });
    } else if (trailing) {
      lines.push({
        raw: trimmed,
        quantity: Number(trailing[2]),
        query: trailing[1]!.trim(),
      });
    } else {
      lines.push({ raw: trimmed, quantity: 1, query: trimmed });
    }
  }
  return lines;
}

export function matchPaste(text: string): {
  matched: PasteMatch[];
  unmatched: PasteMatch[];
} {
  const matched: PasteMatch[] = [];
  const unmatched: PasteMatch[] = [];
  for (const line of parseCollectionPaste(text)) {
    const match = matchCatalogQuery(line.query);
    const row = { line, match };
    if (match.matched) matched.push(row);
    else unmatched.push(row);
  }
  return { matched, unmatched };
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
        (product) => product.typeId === typeId && product.variant !== 'catalog',
      );
      if (generic) {
        next = {
          revision: next.revision + 1,
          products: next.products.map((product) =>
            product.id === generic.id ? { ...product, quantity } : product,
          ),
        };
      }
    }
  }
  return next;
}

export function pieceName(typeId: string): string {
  return listPieceTypes().find((piece) => piece.id === typeId)?.name ?? typeId;
}
