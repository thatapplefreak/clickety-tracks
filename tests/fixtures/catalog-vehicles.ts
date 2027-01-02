// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  block,
  BODY_WIDTH,
  GREY_FRONT,
  hexToColor,
  PAINT,
  QUARTER,
  runningGear,
  turned,
} from '../../src/vehicles/parts';
import type { CatalogVehicle } from '../../src/vehicles/types';

/** Made-up catalog vehicles, one of each role, for tests that mock a batch file. */
export const TEST_ENGINE: CatalogVehicle = {
  id: 'test_tank_engine',
  name: 'Test tank engine',
  role: 'engine',
  baseBody: 'tank',
  defaultColor: '#2b7cb3',
  lengthMm: 70,
  widthMm: 32,
  heightMm: 38,
  maker: 'Test Maker',
  itemNumber: 'T-100',
  productInfo: 'A small blue tank engine for tests.',
  era: '2020s',
  ownedQuantity: 2,
  sourceItemIds: ['sheet-1'],
  buildParts: (tint) => {
    const color = tint ?? hexToColor('#2b7cb3');
    return [
      ...runningGear(70, [-20, 0, 20]),
      block([60, 4, 28], color, { y: 12 }),
      turned(10.8, 38, color, { rz: QUARTER, x: 10, y: 21 }, 24),
      turned(9.6, 3, GREY_FRONT, { rz: QUARTER, x: 30, y: 21 }, 24),
      block([20, 22, 28], color, { x: -22, y: 23 }),
      block([24, 3.4, BODY_WIDTH], PAINT.dark, { x: -22, y: 35 }),
    ];
  },
  silhouette2d: {
    bodyColor: '#2b7cb3',
    accentColor: '#c23b2c',
    roofColor: '#26282b',
    shape: 'engine',
  },
};

export const TEST_TENDER: CatalogVehicle = {
  id: 'test_tender',
  name: 'Test tender',
  role: 'tender',
  baseBody: 'coal',
  defaultColor: '#2b7cb3',
  lengthMm: 54,
  widthMm: 32,
  heightMm: 28,
  maker: 'Test Maker',
  productInfo: 'Coal tender.',
  ownedQuantity: 0,
  sourceItemIds: [],
  buildParts: (tint) => [
    ...runningGear(54, [-14, 14]),
    block([50, 14, 29], tint ?? hexToColor('#2b7cb3'), { y: 16 }),
  ],
};

export const TEST_COACH: CatalogVehicle = {
  id: 'test_coach',
  name: 'Test coach',
  role: 'car',
  baseBody: 'coach',
  defaultColor: '#a33a2c',
  lengthMm: 72,
  widthMm: 32,
  heightMm: 34,
  maker: 'Other Maker',
  productInfo: 'Red coach.',
  ownedQuantity: 1,
  sourceItemIds: ['sheet-2', 'sheet-3'],
  buildParts: (tint) => [
    ...runningGear(72, [-24, 24]),
    block([68, 20, 29], tint ?? hexToColor('#a33a2c'), { y: 21 }),
  ],
  silhouette2d: { bodyColor: '#a33a2c', shape: 'coach' },
};

export const TEST_BUS: CatalogVehicle = {
  id: 'test-rail-bus',
  name: 'Test rail bus',
  role: 'vehicle',
  baseBody: 'log',
  defaultColor: '#f3bd2b',
  lengthMm: 60,
  widthMm: 33,
  heightMm: 30,
  maker: 'Test Maker',
  productInfo: 'Yellow bus on rails.',
  ownedQuantity: 0,
  sourceItemIds: [],
  buildParts: (tint) => [
    ...runningGear(60, [-18, 18]),
    block([56, 18, 30], tint ?? hexToColor('#f3bd2b'), { y: 20 }),
  ],
};

/** Shares the coach's id, so the registry must keep the first one. */
export const TEST_COACH_DUPLICATE: CatalogVehicle = {
  ...TEST_COACH,
  name: 'Duplicate coach',
};

export const TEST_CATALOG = [TEST_ENGINE, TEST_TENDER, TEST_COACH, TEST_BUS];
