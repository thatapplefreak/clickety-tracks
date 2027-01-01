// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { expandCatalogSet } from '../src/catalog/api';
import { getPieceType } from '../src/catalog/catalog';
import { addQuantity, setProductQuantity } from '../src/layout/collection';

describe('error messages shown to the user', () => {
  const empty = { revision: 0, products: [] };

  it.each([
    [() => addQuantity(empty, 'straight-144', -1), 'Quantity cannot go below zero.'],
    [() => setProductQuantity(empty, 'nope', 1), 'Unknown product nope.'],
    [() => expandCatalogSet('nope'), 'Unknown catalog set nope.'],
    [() => getPieceType('nope'), 'Unknown piece type nope.'],
  ])('reads as a full sentence: %#', (run, message) => {
    expect(run).toThrow(new Error(message));
  });
});
