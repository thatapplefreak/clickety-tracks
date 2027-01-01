import { listPieceTypes } from '../catalog/catalog';
import type { Collection, Layout } from './types';

export function emptyCollection(): Collection {
  return {
    items: listPieceTypes().map((piece) => ({ typeId: piece.id, quantity: 0 })),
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
    ramp_ascending: 4,
  };
  return {
    items: listPieceTypes().map((piece) => ({
      typeId: piece.id,
      quantity: quantities[piece.id] ?? 0,
    })),
  };
}

export function quantityOf(collection: Collection, typeId: string): number {
  return collection.items.find((item) => item.typeId === typeId)?.quantity ?? 0;
}

export function setQuantity(
  collection: Collection,
  typeId: string,
  quantity: number,
): Collection {
  const next = Math.max(0, Math.floor(quantity));
  const items = collection.items.filter((item) => item.typeId !== typeId);
  items.push({ typeId, quantity: next });
  return { items };
}

export function addQuantity(
  collection: Collection,
  typeId: string,
  delta: number,
): Collection {
  return setQuantity(collection, typeId, quantityOf(collection, typeId) + delta);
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
  return listPieceTypes().map((piece) => ({
    typeId: piece.id,
    name: piece.name,
    used: used[piece.id] ?? 0,
    owned: quantityOf(collection, piece.id),
  }));
}
