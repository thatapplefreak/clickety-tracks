// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { CATALOG } from './catalog';
import { validateProductFile } from './products';
import { DEAD_END } from './types';
import raw from './products.json';

export function validateCatalog(): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const piece of CATALOG.pieceTypes) {
    if (ids.has(piece.id)) errors.push(`Duplicate piece type ${piece.id}`);
    ids.add(piece.id);
    if (piece.connectors.length === 0) {
      errors.push(`${piece.id} has no connectors`);
    }
    const connectorIds = new Set(piece.connectors.map((connector) => connector.id));
    for (const route of piece.routes) {
      const deadEnd =
        route.to === DEAD_END || (piece.category === 'buffer' && route.to === 'b');
      if (!connectorIds.has(route.from) || (!deadEnd && !connectorIds.has(route.to))) {
        errors.push(`${piece.id} route ${route.id} names a missing connector`);
      }
    }
    if (piece.switchable && !piece.defaultSwitch) {
      errors.push(`${piece.id} is switchable without a default`);
    }
  }
  errors.push(...validateProductFile(raw));
  const productIds = new Set(CATALOG.products.map((product) => product.id));
  for (const set of CATALOG.sets) {
    for (const piece of set.pieces) {
      if (!ids.has(piece.typeId)) {
        errors.push(`Set ${set.id} maps to unknown type ${piece.typeId}`);
      }
      if (piece.productId && !productIds.has(piece.productId)) {
        errors.push(`Set ${set.id} names unknown product ${piece.productId}`);
      }
    }
  }
  return errors;
}
