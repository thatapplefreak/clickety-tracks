// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { buildPieceTypes } from '../src/catalog/build';

test('the complete catalog matches the pre-split output byte for byte', () => {
  const pieces = buildPieceTypes();
  expect(pieces).toHaveLength(70);
  // Hash the entire array without sorting or filtering any fields.
  expect(createHash('sha256').update(JSON.stringify(pieces)).digest('hex')).toBe(
    '4be6602bcbf96fa5ae0c237aa01e489040eca6a9ceac9a254f420c0ef4fbb3ad',
  );
});
