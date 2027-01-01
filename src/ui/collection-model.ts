// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  getCatalogProduct,
  getCatalogSet,
  listCatalogProducts,
} from '../catalog/products';
import {
  expandCatalogSet,
  listCatalogSets,
  type CatalogSet,
  type MatchResult,
} from '../catalog/api';
import { resolvePasteLine, splitPaste } from '../catalog/paste';
import { tryGetPieceType } from '../catalog/catalog';
import { setQuantity, upsertProduct } from '../layout/collection';
import type { Collection, CollectionProduct } from '../layout/types';
import { foldText } from './palette-model';

export interface ProductRow {
  productId: string;
  maker: string;
  name: string;
  itemNumber: string;
  typeId: string;
  wikiUrl?: string;
  quantity: number;
}

/** Example lines for the paste box. Each one must match a single piece or set. */
export const PASTE_EXAMPLE = '12 long straight\n4 large curve\n2 x 33341';

export interface PasteLine {
  raw: string;
  quantity: number;
  query: string;
}

export interface PasteMatch {
  line: PasteLine;
  match: MatchResult;
  /** Boxed set named by the line. Used instead of `match` when present. */
  setId?: string;
}

export function productRows(collection: Collection, search = ''): ProductRow[] {
  const owned = new Map(
    collection.products
      .filter((product) => product.variant === 'catalog' || product.brand)
      .map((product) => [product.id, product.quantity]),
  );
  const needle = foldText(search.trim());
  return listCatalogProducts()
    .filter((product) => {
      if (!needle) return (owned.get(product.id) ?? 0) > 0;
      const hay = `${product.maker} ${product.name} ${product.itemNumber} ${product.typeId}`;
      return foldText(hay).includes(needle);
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

export interface SetRow {
  setId: string;
  maker: string;
  name: string;
  itemNumber: string;
  pieceCount: number;
  /** Such as "12 Large curve, 2 Long straight". */
  contents: string;
  wikiUrl?: string;
  /** What the source leaves open. Only on sets flagged unconfirmed. */
  unconfirmedNote?: string;
}

/** Boxed sets where every word of the search matches. All sets when it is empty. */
export function setRows(search = ''): SetRow[] {
  const words = foldText(search.trim()).split(/\s+/).filter(Boolean);
  return listCatalogSets()
    .filter((set) => {
      const hay = [set.maker, set.name, set.itemNumber, ...(set.aliases ?? [])].join(' ');
      const folded = foldText(hay);
      return words.every((word) => folded.includes(word));
    })
    .map(setRow);
}

function setRow(set: CatalogSet): SetRow {
  const pieces = expandCatalogSet(set.id);
  const row: SetRow = {
    setId: set.id,
    maker: set.maker,
    name: set.name,
    itemNumber: set.itemNumber,
    pieceCount: pieces.reduce((sum, piece) => sum + piece.quantity, 0),
    contents: pieces.map((piece) => `${piece.quantity} ${piece.name}`).join(', '),
  };
  if (set.wikiUrl) row.wikiUrl = set.wikiUrl;
  const note = unconfirmedNote(set.id);
  if (note) row.unconfirmedNote = note;
  return row;
}

/** Why a set is flagged unconfirmed, or undefined when it is not. */
export function unconfirmedNote(setId: string): string | undefined {
  const set = getCatalogSet(setId);
  if (!set?.unconfirmed) return undefined;
  return set.notes ?? 'The contents of this set are not confirmed.';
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
    matched: rows.filter(isMatched),
    unmatched: rows.filter((row) => !isMatched(row)),
  };
}

function isMatched(row: PasteMatch): boolean {
  return row.setId !== undefined || row.match.matched;
}

/** Lines still to fix, in the form the user typed them. */
export function unmatchedPasteText(unmatched: PasteMatch[]): string {
  return unmatched.map((row) => row.line.raw).join('\n');
}

function resolvePaste(text: string): PasteMatch[] {
  return splitPaste(text).map((raw) => {
    const row = resolvePasteLine(raw);
    const item: PasteMatch = {
      line: { raw, quantity: row.quantity, query: row.query },
      match: row.match,
    };
    if (row.set) item.setId = row.set.id;
    return item;
  });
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
  return storePieces(collection, matches.flatMap(pastedPieces), mode);
}

/** Add every piece of a boxed set to what is already owned. */
export function addCatalogSet(collection: Collection, setId: string): Collection {
  return storePieces(collection, expandCatalogSet(setId), 'add');
}

function storePieces(
  collection: Collection,
  pieces: { typeId: string; productId?: string; quantity: number }[],
  mode: 'set' | 'add',
): Collection {
  let next = collection;
  for (const piece of pieces) {
    const { productId, typeId } = piece;
    if (productId) {
      const owned = next.products.find((product) => product.id === productId)?.quantity;
      const quantity = (mode === 'add' ? (owned ?? 0) : 0) + piece.quantity;
      next = setCatalogQuantity(next, productId, quantity);
    } else if (tryGetPieceType(typeId)) {
      const quantity = (mode === 'add' ? genericOwned(next, typeId) : 0) + piece.quantity;
      next = setQuantity(next, typeId, quantity);
    }
  }
  return next;
}

function pastedPieces(
  item: PasteMatch,
): { typeId: string; productId?: string; quantity: number }[] {
  const { quantity } = item.line;
  if (item.setId) return quantity > 0 ? expandCatalogSet(item.setId, quantity) : [];
  const { matched, typeId, productId } = item.match;
  if (!matched || !typeId) return [];
  return [{ typeId, quantity, ...(productId ? { productId } : {}) }];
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
  return tryGetPieceType(typeId)?.name ?? typeId;
}
