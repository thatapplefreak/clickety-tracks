// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * Plain colour values shared by the 2D plan, the 3D view and the vehicle catalog. No
 * imports, so any module can use it without pulling the 3D view into the first load.
 */

/** Paint colours of the toy buildings and plants. */
export const PAINT = {
  cream: 0xf2e3c2,
  red: 0xc23b2c,
  brick: 0xb0543a,
  blue: 0x2f639c,
  slate: 0x56697a,
  stone: 0xb9b2a4,
  stoneLight: 0xd8d0bf,
  glass: 0xa9d3e4,
  white: 0xf7f3e8,
  dark: 0x33291f,
  wood: 0xd9ad72,
  woodDark: 0x8d5f38,
  leaf: 0x5f9a3c,
  leafLight: 0x83b84e,
  pine: 0x2c6b46,
  pineLight: 0x3b8257,
  grass: 0x7fae4c,
  grassDark: 0x5d8f3c,
  beech: 0xe7c48e,
  beechDark: 0xc79a62,
  roofGreen: 0x17704c,
  board: 0x1f7a4d,
  barn: 0xb3242c,
  black: 0x26282b,
  signRed: 0xcf2130,
  yellow: 0xf3bd2b,
  steel: 0x7d858e,
  silver: 0xc4c9cd,
  brickRed: 0xa9333c,
  mortar: 0xe2cfc0,
  stoneLine: 0x4b4036,
  siding: 0xf1efe6,
  sidingLine: 0xb4b1a6,
  sky: 0x3d78b8,
} as const;

/** The plain grey every front is painted, where a face would be. */
export const GREY_FRONT = 0x9aa0a6;
/** Boiler bands, domes and wheel hubs. */
export const BRASS = 0xd9a93f;
/** The round magnet at each end of a vehicle. */
export const MAGNET = 0xc3c7cb;
