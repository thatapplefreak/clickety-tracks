// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { describe, expect, it, vi } from 'vitest';
import { emptyCollection } from '../src/layout/collection';
import { emptyLayout } from '../src/layout/document';
import { productRows, setRows } from '../src/ui/collection-model';
import { paletteRows } from '../src/ui/palette-model';

// The catalog has no accented names yet, so give one entry of each list one.
vi.mock('../src/catalog/catalog', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/catalog/catalog')>();
  return {
    ...original,
    listPieceTypes: () =>
      original
        .listPieceTypes()
        .map((piece) =>
          piece.id === 'curve_large' ? { ...piece, name: 'Zürich Café' } : piece,
        ),
  };
});
vi.mock('../src/catalog/products', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/catalog/products')>();
  return {
    ...original,
    listCatalogProducts: () =>
      original
        .listCatalogProducts()
        .map((product) =>
          product.id === 'brio.33341' ? { ...product, name: 'Zürich Café' } : product,
        ),
  };
});
vi.mock('../src/catalog/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/catalog/api')>();
  return {
    ...original,
    listCatalogSets: () =>
      original
        .listCatalogSets()
        .map((set) => (set.id === 'hape.e3777' ? { ...set, name: 'Zürich Café' } : set)),
  };
});

const pieces = (search: string) =>
  paletteRows(emptyLayout('Test'), emptyCollection(), {
    search,
    category: 'all',
    ownedOnly: false,
  }).map((row) => row.piece.id);
const products = (search: string) =>
  productRows(emptyCollection(), search).map((row) => row.productId);
const sets = (search: string) => setRows(search).map((row) => row.setId);

describe('search ignores accents', () => {
  it.each(['zurich', 'cafe', 'ZÜRICH', 'Zu\u0308rich', 'zurich café'])(
    'finds accented names with "%s"',
    (search) => {
      expect(pieces(search)).toEqual(['curve_large']);
      expect(products(search)).toEqual(['brio.33341']);
      expect(sets(search)).toEqual(['hape.e3777']);
    },
  );

  it('finds plain names with an accented search', () => {
    expect(pieces('cürve')).toEqual(pieces('curve'));
    expect(pieces('cürve').length).toBeGreaterThan(0);
    expect(products('brìo')).toEqual(products('brio'));
    expect(products('brìo').length).toBeGreaterThan(0);
  });

  it('splits words only in the set search', () => {
    expect(sets('cafe zurich')).toEqual(['hape.e3777']);
    expect(pieces('cafe zurich')).toEqual([]);
    expect(products('cafe zurich')).toEqual([]);
  });
});
