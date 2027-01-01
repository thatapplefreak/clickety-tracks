// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { CATALOG, listPieceTypes } from '../catalog/catalog';
import { newId } from './ids';
import type { Collection, CollectionProduct, Layout } from './types';

export function emptyCollection(): Collection {
  return {
    revision: 1,
    products: listPieceTypes().map((piece) => ({
      id: newId('prod'),
      name: piece.name,
      typeId: piece.id,
      quantity: 0,
      variant: 'generic',
    })),
  };
}

export function defaultCollection(): Collection {
  const quantities: Record<string, number> = {
    straight_long: 12,
    straight_medium: 12,
    straight_short: 16,
    straight_mini: 8,
    curve_large: 24,
    curve_small: 12,
    switch_left: 2,
    switch_right: 2,
    switch_y: 2,
    crossing: 2,
    crossing_116: 1,
    adapter_male_male: 4,
    adapter_female_female: 4,
    ramp_ascending: 4,
    buffer_stop: 4,
  };
  return {
    revision: 1,
    products: listPieceTypes().map((piece) => ({
      id: `generic.${piece.id}`,
      name: piece.name,
      typeId: piece.id,
      quantity: quantities[piece.id] ?? 0,
      variant: 'generic',
    })),
  };
}

export function quantityOf(collection: Collection, typeId: string): number {
  return collection.products
    .filter((product) => product.typeId === typeId)
    .reduce((sum, product) => sum + product.quantity, 0);
}

export function setQuantity(
  collection: Collection,
  typeId: string,
  quantity: number,
): Collection {
  if (!Number.isFinite(quantity) || quantity < 0) {
    throw new Error('A quantity must be a number that is 0 or more.');
  }
  const next = Math.floor(quantity);
  const existing = collection.products.find(
    (product) => product.typeId === typeId && product.variant === 'generic',
  );
  const products = collection.products.filter((product) => product.id !== existing?.id);
  const product: CollectionProduct = existing
    ? { ...existing, quantity: next }
    : {
        id: newId('prod'),
        name: typeId,
        typeId,
        quantity: next,
        variant: 'generic',
      };
  products.push(product);
  return { revision: collection.revision + 1, products };
}

export function setProductQuantity(
  collection: Collection,
  productId: string,
  quantity: number,
): Collection {
  if (!Number.isFinite(quantity) || quantity < 0) {
    throw new Error('A quantity must be a number that is 0 or more.');
  }
  if (!collection.products.some((product) => product.id === productId)) {
    throw new Error(`Unknown product ${productId}.`);
  }
  return {
    revision: collection.revision + 1,
    products: collection.products.map((product) =>
      product.id === productId ? { ...product, quantity: Math.floor(quantity) } : product,
    ),
  };
}

/** Insert a catalog-backed product, or replace its quantity if the id exists. */
export function upsertProduct(
  collection: Collection,
  product: CollectionProduct,
): Collection {
  if (!Number.isFinite(product.quantity) || product.quantity < 0) {
    throw new Error('A quantity must be a number that is 0 or more.');
  }
  const next = { ...product, quantity: Math.floor(product.quantity) };
  const exists = collection.products.some((item) => item.id === product.id);
  return {
    revision: collection.revision + 1,
    products: exists
      ? collection.products.map((item) => (item.id === product.id ? next : item))
      : [...collection.products, next],
  };
}

export function addQuantity(
  collection: Collection,
  typeId: string,
  delta: number,
): Collection {
  if (!Number.isFinite(delta)) {
    throw new Error('The change in quantity must be a number.');
  }
  const next = quantityOf(collection, typeId) + delta;
  if (next < 0) {
    throw new Error('Quantity cannot go below zero.');
  }
  return setQuantity(collection, typeId, next);
}

export function usedCounts(layout: Layout): Record<string, number> {
  const used: Record<string, number> = {};
  for (const piece of layout.pieces) {
    used[piece.typeId] = (used[piece.typeId] ?? 0) + 1;
  }
  return used;
}

export function usageRows(collection: Collection, layout: Layout) {
  const used = usedCounts(layout);
  const types = CATALOG.pieceTypes.filter((piece) => !piece.retired || used[piece.id]);
  return types.map((piece) => ({
    typeId: piece.id,
    name: piece.name,
    used: used[piece.id] ?? 0,
    owned: quantityOf(collection, piece.id),
  }));
}
