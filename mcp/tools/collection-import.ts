// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Helpers that resolve imported and pasted rows into collection changes. */
import { expandCatalogSet } from '../../src/catalog/api';
import { tryGetPieceType } from '../../src/catalog/catalog';
import { currentTypeId } from '../../src/catalog/geometry';
import { matchCatalogQuery } from '../../src/catalog/match';
import { getCatalogProduct } from '../../src/catalog/products';
import {
  setCollectionQuantity,
  upsertCollectionProduct,
} from '../../src/commands/workspace';
import type { WorkspaceDocument } from '../../src/layout/types';
import { catalogProductRow } from '../../src/ui/collection-model';

export function applyMatchedRow(
  doc: WorkspaceDocument,
  row: { typeId?: string; productId?: string; quantity: number },
  mode: 'set' | 'add',
): WorkspaceDocument {
  if (row.productId) {
    const product = getCatalogProduct(row.productId);
    if (!product) throw new Error(`Unknown product ${row.productId}`);
    const existing =
      doc.collection.products.find((item) => item.id === product.id)?.quantity ?? 0;
    const quantity = mode === 'add' ? existing + row.quantity : row.quantity;
    const nextProduct = catalogProductRow(product.id, quantity)!;
    return upsertCollectionProduct(doc, nextProduct);
  }
  if (!row.typeId) throw new Error('Matched row needs a typeId');
  // Generic row only: counting branded pieces here would copy them into it.
  const current = existingQuantity(doc, { typeId: row.typeId });
  const quantity = mode === 'add' ? current + row.quantity : row.quantity;
  return setCollectionQuantity(doc, row.typeId, quantity);
}

export function applySetToCollection(
  doc: WorkspaceDocument,
  setId: string,
  copies: number,
  mode: 'set' | 'add',
): WorkspaceDocument {
  if (copies < 1) return doc;
  let current = doc;
  for (const piece of expandCatalogSet(setId, copies)) {
    current = applyMatchedRow(
      current,
      {
        typeId: piece.typeId,
        quantity: piece.quantity,
        ...(piece.productId ? { productId: piece.productId } : {}),
      },
      mode,
    );
  }
  return current;
}

export function existingQuantity(
  doc: WorkspaceDocument,
  resolved: { typeId: string; product?: { id: string } | undefined },
): number {
  if (resolved.product) {
    return (
      doc.collection.products.find((product) => product.id === resolved.product?.id)
        ?.quantity ?? 0
    );
  }
  return doc.collection.products
    .filter(
      (product) => product.typeId === resolved.typeId && product.variant === 'generic',
    )
    .reduce((sum, product) => sum + product.quantity, 0);
}

export function resolveImportItem(item: {
  query?: string | undefined;
  maker?: string | undefined;
  itemNumber?: string | undefined;
  typeId?: string | undefined;
  productId?: string | undefined;
}):
  | { ok: true; typeId: string; product?: ReturnType<typeof getCatalogProduct> }
  | {
      ok: false;
      query: string;
      reason: string;
      candidates: ReturnType<typeof matchCatalogQuery>['candidates'];
    } {
  if (item.productId) {
    const product = getCatalogProduct(item.productId);
    if (!product) {
      return {
        ok: false,
        query: item.productId,
        reason: 'Unknown productId',
        candidates: [],
      };
    }
    return { ok: true, typeId: product.typeId, product };
  }
  if (item.typeId) {
    // A retired type that has a successor, such as the first T-switches, counts as that.
    const typeId = currentTypeId(item.typeId);
    if (!tryGetPieceType(typeId)) {
      return {
        ok: false,
        query: item.typeId,
        reason: 'Unknown typeId',
        candidates: [],
      };
    }
    return { ok: true, typeId };
  }
  const query = item.itemNumber ?? item.query;
  if (!query) {
    return {
      ok: false,
      query: '',
      reason: 'Need query, itemNumber, typeId, or productId',
      candidates: [],
    };
  }
  const match = matchCatalogQuery(query, item.maker);
  if (!match.matched || !match.typeId) {
    return {
      ok: false,
      query,
      reason: 'No unique catalog match',
      candidates: match.candidates,
    };
  }
  const product = match.productId ? getCatalogProduct(match.productId) : undefined;
  return product
    ? { ok: true, typeId: match.typeId, product }
    : { ok: true, typeId: match.typeId };
}
