// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { buildPieceTypes } from './build';
import { loadProductFile } from './products';
import type {
  BrandMapping,
  Catalog,
  CatalogProduct,
  CatalogSet,
  PieceType,
} from './types';

function brandMappingsFrom(products: CatalogProduct[]): BrandMapping[] {
  return products.map((product) => {
    const mapping: BrandMapping = {
      brand: product.maker,
      sku: product.itemNumber,
      typeId: product.typeId,
    };
    if (product.notes) mapping.notes = product.notes;
    return mapping;
  });
}

const productFile = loadProductFile();
const products = productFile.products;
const sets = productFile.sets;

/**
 * Data-driven catalog of generic 40 mm wooden track types plus a product
 * layer that maps real maker names and item numbers onto those types.
 * Brand names and item numbers are plain text. Wiki links are optional
 * references; the catalog stores no logos or images.
 */
export const CATALOG: Catalog = {
  version: 1,
  trackFamily: '40mm-wooden',
  pieceTypes: buildPieceTypes(),
  brandMappings: brandMappingsFrom(products),
  products,
  sets,
};

const byId = new Map(CATALOG.pieceTypes.map((piece) => [piece.id, piece]));

export function getPieceType(typeId: string): PieceType {
  const piece = byId.get(typeId);
  if (!piece) {
    throw new Error(`Unknown piece type ${typeId}.`);
  }
  return piece;
}

export function tryGetPieceType(typeId: string): PieceType | undefined {
  return byId.get(typeId);
}

/** Piece types to choose from. Retired ones are only in `CATALOG` and `getPieceType`. */
export function listPieceTypes(): PieceType[] {
  return CATALOG.pieceTypes.filter((piece) => !piece.retired);
}

export function listCatalogProducts(): CatalogProduct[] {
  return CATALOG.products;
}

export function listCatalogSets(): CatalogSet[] {
  return CATALOG.sets;
}
