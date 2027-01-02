// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { CarBody, EngineBody } from '../train/designs';
import type { Part } from './parts';

/** What a catalog vehicle is in a train. Tenders and road vehicles run as cars. */
export type CatalogRole = 'engine' | 'tender' | 'car' | 'vehicle';

/** Shape of the flat, side-on drawing used by the 2D plan and the train builder. */
export type SilhouetteShape =
  'engine' | 'tender' | 'coach' | 'flat' | 'tanker' | 'caboose' | 'vehicle';

export interface Silhouette2d {
  /** Main colour as `#rrggbb`. */
  bodyColor: string;
  /** Stripe or lining colour as `#rrggbb`. */
  accentColor?: string;
  /** Roof or cab top colour as `#rrggbb`. */
  roofColor?: string;
  shape?: SilhouetteShape;
}

/**
 * One real wooden railway vehicle, modelled for the table in 40 mm wooden railway
 * scale. Vehicles are added in the `batch-N.ts` files and listed by `registry.ts`.
 *
 * A batch file may import only `./types`, `./parts`, `./families` and `../paint` (and
 * types from elsewhere). `./parts` and `./families` draw nothing until the 3D view has
 * loaded, which keeps the 3D code out of the page's first load; `buildParts` is only
 * ever called by the 3D view. Vehicles of one shape are drawn from a family in
 * `./families`, in their own paint and with their own details.
 */
export interface CatalogVehicle {
  /** Stable id, kebab or snake case, matching the collection manifest: `james_engine`. */
  id: string;
  /** Descriptive public name. */
  name: string;
  role: CatalogRole;
  /**
   * Builder body to fall back on: an engine body for an engine, a car body for the
   * rest. A saved train still runs with this body on a version without the vehicle.
   */
  baseBody: EngineBody | CarBody;
  /** Paint colour as `#rrggbb`, given when the vehicle is picked. */
  defaultColor: string;
  /** Coupler face to coupler face. Engines are about 62–105, cars and tenders 54–78. */
  lengthMm: number;
  /** About 32–34. */
  widthMm: number;
  /** Rail top to the highest point, about 26–48. */
  heightMm: number;
  maker: string;
  itemNumber?: string;
  productInfo: string;
  era?: string;
  /** How many are in the collection. 0 when none are owned. */
  ownedQuantity: number;
  /** Collection sheet rows this vehicle stands for. */
  sourceItemIds: string[];
  /**
   * The model, in the style of the builder bodies: plain painted blocks, no faces, a
   * plain grey front where a face would be, and a magnet at each end. X runs along
   * the vehicle with the front at +X, Y is up from the rail, Z is across.
   * `tintColor` is 0xRRGGBB; missing means `defaultColor`.
   */
  buildParts: (tintColor?: number) => Part[];
  silhouette2d?: Silhouette2d;
}
