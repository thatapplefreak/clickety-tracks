// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { buildPieceTypes } from '../src/catalog/build';

test('the complete catalog matches the pre-split output byte for byte', () => {
  const pieces = buildPieceTypes();
  expect(pieces).toHaveLength(71);
  // Hash the entire array without sorting or filtering any fields.
  expect(createHash('sha256').update(JSON.stringify(pieces)).digest('hex')).toBe(
    'fd6734db82559439c933a1b912ab76f62ecd51cd4a7cb3bed213862604c701c3',
  );
});
