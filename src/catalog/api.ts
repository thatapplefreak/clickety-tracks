// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * Public catalog API for the UI collection-by-product panel and for MCP.
 *
 * Import from `src/catalog/api` or `src/catalog/catalog`. Do not read
 * `products.json` directly: the loader validates types, sets, wiki URLs, and
 * the ban on images and logos.
 */
import { CATALOG, getPieceType, listPieceTypes, tryGetPieceType } from './catalog';
import { matchCatalogQuery, type MatchResult } from './match';
import { parseCollectionPaste, type PasteImportResult } from './paste';
import {
  getCatalogProduct,
  getCatalogSet,
  listCatalogProducts,
  listCatalogSets,
} from './products';
import type { CatalogProduct, CatalogSet, CatalogSetPiece, PieceType } from './types';

export type {
  CatalogProduct,
  CatalogSet,
  CatalogSetPiece,
  MatchResult,
  PasteImportResult,
};

export {
  CATALOG,
  getCatalogProduct,
  getCatalogSet,
  getPieceType,
  listCatalogProducts,
  listCatalogSets,
  listPieceTypes,
  matchCatalogQuery,
  parseCollectionPaste,
  tryGetPieceType,
};

export interface ExpandedSetPiece {
  typeId: string;
  quantity: number;
  productId?: string;
  name: string;
}

/** Expand a boxed set into generic piece counts, optionally multiplying copies. */
export function expandCatalogSet(setId: string, copies = 1): ExpandedSetPiece[] {
  const set = getCatalogSet(setId);
  if (!set) throw new Error(`Unknown catalog set ${setId}.`);
  if (!Number.isInteger(copies) || copies < 1) {
    throw new Error('Set copies must be a whole number of 1 or more.');
  }
  return set.pieces.map((piece) => expandPiece(piece, copies));
}

export function productsForMaker(maker: string): CatalogProduct[] {
  const needle = maker.trim().toLowerCase();
  return listCatalogProducts().filter((product) =>
    product.maker.toLowerCase().includes(needle),
  );
}

export function setsForMaker(maker: string): CatalogSet[] {
  const needle = maker.trim().toLowerCase();
  return listCatalogSets().filter((set) => set.maker.toLowerCase().includes(needle));
}

export function pieceTypeOrThrow(typeId: string): PieceType {
  return getPieceType(typeId);
}

function expandPiece(piece: CatalogSetPiece, copies: number): ExpandedSetPiece {
  const type = getPieceType(piece.typeId);
  const expanded: ExpandedSetPiece = {
    typeId: piece.typeId,
    quantity: piece.quantity * copies,
    name: type.name,
  };
  // One item number can cover both hands of a switch. Keep the piece type then, so
  // the other hand is not stored as the product's own type.
  if (piece.productId && getCatalogProduct(piece.productId)?.typeId === piece.typeId) {
    expanded.productId = piece.productId;
  }
  return expanded;
}
