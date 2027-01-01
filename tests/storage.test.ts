// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { createWorkspace, MAX_IMPORT_BYTES, parseWorkspace } from '../src/layout/document';
import { readWorkspaceFile } from '../src/persist/storage';

const file = (text: string) => new File([text], 'layout.json', { type: 'application/json' });
const NOT_JSON = 'This file is not a Clickety Tracks workspace: it is not valid JSON.';

describe('readWorkspaceFile', () => {
  it.each(['xyz', '', '{"version": 1'])('explains that %j is not valid JSON', async (text) => {
    await expect(readWorkspaceFile(file(text))).rejects.toThrow(NOT_JSON);
  });

  it('gives the size limit in MB', async () => {
    const big = file(' '.repeat(MAX_IMPORT_BYTES + 1));
    await expect(readWorkspaceFile(big)).rejects.toThrow('This file is larger than 1.5 MB.');
  });

  it('keeps the validation message for JSON that is not a workspace', async () => {
    let message = '';
    try {
      parseWorkspace([]);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toBe('');
    await expect(readWorkspaceFile(file('[]'))).rejects.toThrow(message);
  });

  it('reads a valid workspace', async () => {
    const doc = createWorkspace();
    expect(await readWorkspaceFile(file(JSON.stringify(doc)))).toEqual(parseWorkspace(doc));
  });
});
