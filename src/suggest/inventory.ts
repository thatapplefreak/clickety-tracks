// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { tryGetPieceType } from '../catalog/catalog';
import { currentTypeId } from '../catalog/geometry';
import type { Collection } from '../layout/types';
import type { CollectionInput, Inventory } from './types';

export function inventoryFromCollection(input: CollectionInput): Inventory {
  const inventory: Inventory = {};
  if (Array.isArray(input)) {
    for (const item of input) {
      addCount(inventory, item.typeId, item.quantity);
    }
    return inventory;
  }
  if (isCollection(input)) {
    for (const product of input.products) {
      addCount(inventory, product.typeId, product.quantity);
    }
    return inventory;
  }
  for (const [typeId, quantity] of Object.entries(input)) {
    addCount(inventory, typeId, quantity);
  }
  return inventory;
}

export function collectionFromInventory(inventory: Inventory, revision = 1): Collection {
  return {
    revision,
    products: Object.entries(inventory)
      .filter(([, quantity]) => quantity > 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([typeId, quantity]) => ({
        id: `generic.${typeId}`,
        name: tryGetPieceType(typeId)?.name ?? typeId,
        typeId,
        quantity,
        variant: 'generic',
      })),
  };
}

export function countOf(inventory: Inventory, typeId: string): number {
  return inventory[typeId] ?? 0;
}

export function takePiece(inventory: Inventory, typeId: string): boolean {
  const have = countOf(inventory, typeId);
  if (have < 1) return false;
  inventory[typeId] = have - 1;
  return true;
}

export function addPieces(
  inventory: Inventory,
  typeId: string,
  quantity: number,
): Inventory {
  return {
    ...inventory,
    [typeId]: countOf(inventory, typeId) + quantity,
  };
}

export function usedCounts(typeIds: string[]): Inventory {
  const used: Inventory = {};
  for (const typeId of typeIds) {
    used[typeId] = (used[typeId] ?? 0) + 1;
  }
  return used;
}

export function exceedsInventory(used: Inventory, owned: Inventory): string | null {
  for (const [typeId, quantity] of Object.entries(used)) {
    if (quantity > countOf(owned, typeId)) {
      return `${typeId} uses ${quantity} but only ${countOf(owned, typeId)} are owned`;
    }
  }
  return null;
}

export function totalPieces(inventory: Inventory): number {
  return Object.values(inventory).reduce((sum, quantity) => sum + quantity, 0);
}

function addCount(inventory: Inventory, oldTypeId: string, quantity: number): void {
  const typeId = currentTypeId(oldTypeId);
  if (!tryGetPieceType(typeId)) return;
  if (!Number.isFinite(quantity) || quantity <= 0) return;
  inventory[typeId] = countOf(inventory, typeId) + Math.floor(quantity);
}

function isCollection(input: CollectionInput): input is Collection {
  return (
    typeof input === 'object' &&
    input !== null &&
    'products' in input &&
    Array.isArray(input.products)
  );
}
