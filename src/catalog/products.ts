// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { buildPieceTypes } from './build';
import raw from './products.json';
import type { CatalogProduct, CatalogSet } from './types';

const TYPE_IDS = new Set(buildPieceTypes().map((piece) => piece.id));

export interface ProductFile {
  version: 1;
  products: CatalogProduct[];
  sets: CatalogSet[];
}

export function loadProductFile(data: unknown = raw): ProductFile {
  const errors = validateProductFile(data);
  if (errors.length > 0) {
    throw new Error(`Product catalog is invalid: ${errors[0]}`);
  }
  const file = data as { version: 1; products: CatalogProduct[]; sets?: CatalogSet[] };
  return { version: 1, products: file.products, sets: file.sets ?? [] };
}

export function listCatalogProducts(): CatalogProduct[] {
  return loadProductFile().products;
}

export function getCatalogProduct(id: string): CatalogProduct | undefined {
  return listCatalogProducts().find((product) => product.id === id);
}

export function listCatalogSets(): CatalogSet[] {
  return loadProductFile().sets;
}

export function getCatalogSet(id: string): CatalogSet | undefined {
  return listCatalogSets().find((set) => set.id === id);
}

const IMAGE_HINT = /\.(png|jpe?g|gif|webp|svg)(\?|$)/i;

export function validateProductFile(data: unknown): string[] {
  const errors: string[] = [];
  if (!data || typeof data !== 'object') {
    return ['Product file must be an object'];
  }
  const file = data as Record<string, unknown>;
  if (file.version !== 1) errors.push('Product file version must be 1');
  if (!Array.isArray(file.products)) {
    errors.push('Product file needs a products array');
    return errors;
  }
  if (file.products.length > 2000) {
    errors.push('Product file exceeds 2000 entries');
  }
  const ids = new Set<string>();
  for (const [index, entry] of file.products.entries()) {
    errors.push(...validateProductEntry(entry, `products[${index}]`, ids));
  }
  if (file.sets !== undefined) {
    if (!Array.isArray(file.sets)) {
      errors.push('Product file sets must be an array');
      return errors;
    }
    if (file.sets.length > 500) {
      errors.push('Product file exceeds 500 sets');
    }
    const setIds = new Set<string>();
    for (const [index, entry] of file.sets.entries()) {
      errors.push(...validateSetEntry(entry, `sets[${index}]`, setIds, ids));
    }
  }
  return errors;
}

function validateProductEntry(
  entry: unknown,
  prefix: string,
  ids: Set<string>,
): string[] {
  const errors: string[] = [];
  if (!entry || typeof entry !== 'object') {
    return [`${prefix} must be an object`];
  }
  const product = entry as Record<string, unknown>;
  for (const key of ['id', 'maker', 'name', 'itemNumber', 'typeId']) {
    if (typeof product[key] !== 'string' || product[key].trim() === '') {
      errors.push(`${prefix}.${key} must be a non-empty string`);
    }
  }
  if (typeof product.id === 'string') {
    if (ids.has(product.id)) errors.push(`Duplicate product id ${product.id}`);
    ids.add(product.id);
  }
  if (typeof product.typeId === 'string' && !TYPE_IDS.has(product.typeId)) {
    errors.push(`${prefix} maps to unknown type ${product.typeId}`);
  }
  errors.push(...validateWikiUrl(product.wikiUrl, prefix));
  errors.push(...validateAliases(product.aliases, prefix));
  if (product.measured !== undefined) {
    if (!product.measured || typeof product.measured !== 'object') {
      errors.push(`${prefix}.measured must be an object`);
    }
  }
  errors.push(...bannedFields(product, prefix));
  return errors;
}

function validateSetEntry(
  entry: unknown,
  prefix: string,
  setIds: Set<string>,
  productIds: Set<string>,
): string[] {
  const errors: string[] = [];
  if (!entry || typeof entry !== 'object') {
    return [`${prefix} must be an object`];
  }
  const set = entry as Record<string, unknown>;
  for (const key of ['id', 'maker', 'name', 'itemNumber']) {
    if (typeof set[key] !== 'string' || set[key].trim() === '') {
      errors.push(`${prefix}.${key} must be a non-empty string`);
    }
  }
  if (typeof set.id === 'string') {
    if (setIds.has(set.id) || productIds.has(set.id)) {
      errors.push(`Duplicate set id ${set.id}`);
    }
    setIds.add(set.id);
  }
  errors.push(...validateWikiUrl(set.wikiUrl, prefix));
  errors.push(...validateAliases(set.aliases, prefix));
  errors.push(...bannedFields(set, prefix));
  if (set.unconfirmed !== undefined && typeof set.unconfirmed !== 'boolean') {
    errors.push(`${prefix}.unconfirmed must be true or false when present`);
  }
  if (set.unconfirmed === true) {
    if (typeof set.notes !== 'string' || set.notes.trim() === '') {
      errors.push(`${prefix}.notes must say what is unconfirmed`);
    }
  }
  if (!Array.isArray(set.pieces) || set.pieces.length === 0) {
    errors.push(`${prefix}.pieces must be a non-empty array`);
    return errors;
  }
  for (const [index, piece] of set.pieces.entries()) {
    const piecePrefix = `${prefix}.pieces[${index}]`;
    if (!piece || typeof piece !== 'object') {
      errors.push(`${piecePrefix} must be an object`);
      continue;
    }
    const row = piece as Record<string, unknown>;
    if (typeof row.typeId !== 'string' || !TYPE_IDS.has(row.typeId)) {
      errors.push(`${piecePrefix}.typeId must be a known piece type`);
    }
    if (
      typeof row.quantity !== 'number' ||
      !Number.isInteger(row.quantity) ||
      row.quantity < 1
    ) {
      errors.push(`${piecePrefix}.quantity must be an integer >= 1`);
    }
    if (row.productId !== undefined) {
      if (typeof row.productId !== 'string' || !productIds.has(row.productId)) {
        errors.push(`${piecePrefix}.productId must name a catalog product`);
      }
    }
  }
  return errors;
}

function validateWikiUrl(wikiUrl: unknown, prefix: string): string[] {
  if (wikiUrl === undefined) return [];
  if (typeof wikiUrl !== 'string' || wikiUrl.trim() === '') {
    return [`${prefix}.wikiUrl must be a non-empty string when present`];
  }
  const errors: string[] = [];
  if (!/^https:\/\//.test(wikiUrl)) {
    errors.push(`${prefix}.wikiUrl must be an https URL`);
  }
  if (IMAGE_HINT.test(wikiUrl)) {
    errors.push(`${prefix}.wikiUrl must link to a page, not an image`);
  }
  return errors;
}

function validateAliases(aliases: unknown, prefix: string): string[] {
  if (aliases === undefined) return [];
  if (!Array.isArray(aliases) || aliases.some((alias) => typeof alias !== 'string')) {
    return [`${prefix}.aliases must be strings`];
  }
  return [];
}

function bannedFields(entry: Record<string, unknown>, prefix: string): string[] {
  const errors: string[] = [];
  for (const banned of ['image', 'logo', 'photo', 'thumbnail']) {
    if (banned in entry) {
      errors.push(`${prefix} must not include ${banned}`);
    }
  }
  return errors;
}
