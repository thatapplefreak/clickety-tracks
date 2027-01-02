// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { tryGetPieceType } from '../catalog/catalog';
import { OLD_T_SWITCHES, geometryFromTypeId } from '../catalog/geometry';
import { worldConnectors } from '../geometry/pose';
import { gendersMate } from './connections';
import type { Collection, CollectionProduct, Layout, PlacedPiece } from './types';

const T_SWITCH = 'switch_t';
const GENERIC_T_SWITCH = `generic.${T_SWITCH}`;

function isOld(typeId: string): boolean {
  return OLD_T_SWITCHES.includes(typeId);
}

/**
 * Turn the first T-switches, a left and a right hand with one curve each, into the BRIO
 * T-switch with both curves. A left one keeps its pose. A right one is the left one
 * mirrored, so it is flipped, which keeps all three ends where they were. A switch set
 * for its curve is set for the stem's curve. The branch end is a socket now, not a peg,
 * so a joint from it to another socket is dropped and both pieces stay where they are.
 */
export function upgradeTSwitches(layout: Layout, products = new Map<string, string>()) {
  const old = new Set(
    layout.pieces.filter(({ typeId }) => isOld(typeId)).map(({ id }) => id),
  );
  const renamed = layout.pieces.some(
    ({ productId }) => productId !== undefined && products.has(productId),
  );
  if (old.size === 0 && !renamed) return layout;
  const pieces = layout.pieces.map((piece): PlacedPiece => {
    const productId =
      piece.productId && (products.get(piece.productId) ?? piece.productId);
    const kept = productId ? { ...piece, productId } : piece;
    if (!old.has(piece.id)) return kept;
    return {
      ...kept,
      typeId: T_SWITCH,
      flipped: piece.typeId === 'switch_t_right' ? !piece.flipped : piece.flipped,
      switchState: piece.switchState === 'diverge' ? 'left' : 'main',
      geometry: geometryFromTypeId(T_SWITCH),
    };
  });
  const byId = new Map(pieces.map((piece) => [piece.id, piece]));
  const end = (pieceId: string, connectorId: string) => {
    const piece = byId.get(pieceId);
    return (
      piece &&
      worldConnectors(piece, piece.geometry).find(
        (connector) => connector.connectorId === connectorId,
      )
    );
  };
  const connections = layout.connections.filter((joint) => {
    const onBranch =
      (old.has(joint.aPieceId) && joint.aConnectorId === 'diverge') ||
      (old.has(joint.bPieceId) && joint.bConnectorId === 'diverge');
    if (!onBranch) return true;
    const a = end(joint.aPieceId, joint.aConnectorId);
    const b = end(joint.bPieceId, joint.bConnectorId);
    return !a || !b || gendersMate(a, b);
  });
  return { ...layout, pieces, connections };
}

/**
 * Count the first T-switches of a collection as T-switches. Their generic rows join the
 * generic T-switch row; other rows just change type. Returns the ids of rows that went,
 * with the row that took their count, so placed pieces can follow.
 */
export function upgradeTSwitchCollection(collection: Collection): {
  collection: Collection;
  renamed: Map<string, string>;
} {
  const renamed = new Map<string, string>();
  if (!collection.products.some(({ typeId }) => isOld(typeId))) {
    return { collection, renamed };
  }
  const generic = (product: CollectionProduct) =>
    product.variant === 'generic' || (!product.brand && !product.sku);
  const name = tryGetPieceType(T_SWITCH)?.name ?? T_SWITCH;
  const products: CollectionProduct[] = [];
  let target: CollectionProduct | undefined = collection.products.find(
    (product) => product.typeId === T_SWITCH && generic(product),
  );
  let added = 0;
  for (const product of collection.products) {
    if (!isOld(product.typeId)) {
      products.push(product);
      continue;
    }
    if (!generic(product)) {
      products.push({ ...product, typeId: T_SWITCH });
      continue;
    }
    added += product.quantity;
    if (!target) {
      target = {
        id: collection.products.some(({ id }) => id === GENERIC_T_SWITCH)
          ? product.id
          : GENERIC_T_SWITCH,
        name,
        typeId: T_SWITCH,
        quantity: 0,
        variant: 'generic',
      };
      products.push(target);
    }
    if (product.id !== target.id) renamed.set(product.id, target.id);
  }
  const merged = target && { ...target, quantity: target.quantity + added };
  return {
    collection: {
      ...collection,
      products: products.map((product) => (product === target ? merged! : product)),
    },
    renamed,
  };
}
