// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { BATCH_1_VEHICLES } from './batch-1';
import { BATCH_2_VEHICLES } from './batch-2';
import { BATCH_3_VEHICLES } from './batch-3';
import { BATCH_4_VEHICLES } from './batch-4';
import { BATCH_5_VEHICLES } from './batch-5';
import { BATCH_6_VEHICLES } from './batch-6';
import { BATCH_7_VEHICLES } from './batch-7';
import { BATCH_8_VEHICLES } from './batch-8';
import { BATCH_9_VEHICLES } from './batch-9';
import type { CatalogRole, CatalogVehicle } from './types';

/** Each batch by number, for tools that work on one batch at a time. */
export const VEHICLE_BATCHES: Readonly<Record<number, readonly CatalogVehicle[]>> = {
  1: BATCH_1_VEHICLES,
  2: BATCH_2_VEHICLES,
  3: BATCH_3_VEHICLES,
  4: BATCH_4_VEHICLES,
  5: BATCH_5_VEHICLES,
  6: BATCH_6_VEHICLES,
  7: BATCH_7_VEHICLES,
  8: BATCH_8_VEHICLES,
  9: BATCH_9_VEHICLES,
};

/** Every catalog vehicle, batch by batch. The first of two with one id wins. */
export const VEHICLE_CATALOG: readonly CatalogVehicle[] = uniqueById(
  Object.values(VEHICLE_BATCHES).flat(),
);

export const CATALOG_VEHICLES_BY_ID: ReadonlyMap<string, CatalogVehicle> = new Map(
  VEHICLE_CATALOG.map((vehicle) => [vehicle.id, vehicle]),
);

function uniqueById(list: CatalogVehicle[]): CatalogVehicle[] {
  const seen = new Set<string>();
  return list.filter((vehicle) => !seen.has(vehicle.id) && !!seen.add(vehicle.id));
}

/** The vehicle with this id, or undefined for a missing or unknown one. */
export function getCatalogVehicle(id: string | undefined): CatalogVehicle | undefined {
  return id ? CATALOG_VEHICLES_BY_ID.get(id) : undefined;
}

/** The vehicles in the collection. */
export function getOwnedCatalogVehicles(
  catalog: readonly CatalogVehicle[] = VEHICLE_CATALOG,
): CatalogVehicle[] {
  return catalog.filter((vehicle) => vehicle.ownedQuantity > 0);
}

/** Whether a vehicle of this role is an engine or runs as a car. */
export function catalogKind(role: CatalogRole): 'engine' | 'car' {
  return role === 'engine' ? 'engine' : 'car';
}
