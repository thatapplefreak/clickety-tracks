// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createWorkspace,
  emptyLayout,
  MAX_IMPORT_BYTES,
  parseWorkspace,
} from '../src/layout/document';
import {
  downloadWorkspace,
  layoutFileName,
  readWorkspaceFile,
} from '../src/persist/storage';

const file = (text: string) =>
  new File([text], 'layout.json', { type: 'application/json' });
const NOT_JSON = 'This file is not a Clickety Tracks workspace: it is not valid JSON.';

describe('readWorkspaceFile', () => {
  it.each(['xyz', '', '{"version": 1'])(
    'explains that %j is not valid JSON',
    async (text) => {
      await expect(readWorkspaceFile(file(text))).rejects.toThrow(NOT_JSON);
    },
  );

  it('gives the file size limit in MB', async () => {
    const big = file(' '.repeat(MAX_IMPORT_BYTES + 1));
    await expect(readWorkspaceFile(big)).rejects.toThrow(
      'This file is larger than 1.5 MB.',
    );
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
    expect(await readWorkspaceFile(file(JSON.stringify(doc)))).toEqual(
      parseWorkspace(doc),
    );
  });
});

describe('parseWorkspace messages', () => {
  it.each([null, 'text', [], {}, { format: 'other', version: 2 }])(
    'says plainly that %j is not a workspace',
    (raw) => {
      expect(() => parseWorkspace(raw)).toThrow(
        /^This file is not a Clickety Tracks workspace\.$/,
      );
    },
  );

  it('gives the parse size limit in MB', () => {
    expect(() => parseWorkspace({}, MAX_IMPORT_BYTES + 1)).toThrow(
      /^This file is larger than 1\.5 MB\.$/,
    );
  });
});

describe('layoutFileName', () => {
  it.each([
    ['My Big  Layout', 'my-big-layout'],
    ['a/b\\c:d?e*f"g\'h', 'a-b-c-d-e-f-g-h'],
    ['../..hidden.', 'hidden'],
    ['Café Zürich 2', 'café-zürich-2'],
    ['Cafe\u0301', 'café'],
    ['木の線路', '木の線路'],
    ['हिन्दी', 'हिन्दी'],
    ['🚂 Loop ❤️', 'loop'],
    ['🚂❤️', 'layout'],
    ['  -- ', 'layout'],
    ['', 'layout'],
  ])('turns %j into %j', (name, expected) => {
    expect(layoutFileName(name)).toBe(expected);
  });

  it('limits the length without leaving a trailing dash', () => {
    expect(layoutFileName('x'.repeat(200))).toBe('x'.repeat(80));
    expect(layoutFileName(`${'x'.repeat(79)} tail`)).toBe('x'.repeat(79));
  });
});

describe('downloadWorkspace', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('uses the safe name and revokes the URL only after a delay', () => {
    vi.useFakeTimers();
    const link = { href: '', download: '', click: vi.fn() };
    vi.stubGlobal('document', { createElement: () => link });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    downloadWorkspace(createWorkspace(emptyLayout('Up/Down: 1?')));

    expect(link.download).toBe('up-down-1.json');
    expect(link.click).toHaveBeenCalledOnce();
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(revoke).toHaveBeenCalledWith('blob:test');
  });
});
