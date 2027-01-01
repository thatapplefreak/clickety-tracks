// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { parseWorkspace, serializeWorkspace } from '../layout/document';
import type { WorkspaceDocument } from '../layout/types';
import { MAX_IMPORT_BYTES } from '../layout/document';

const MAX_FILE_NAME_LENGTH = 80;
/** Some browsers cancel the download if its URL is revoked right after the click. */
const REVOKE_DELAY_MS = 1000;

/** Turns a layout name into a safe file name, without the extension. */
export function layoutFileName(name: string): string {
  // Combining marks count only after a letter or digit. Emoji variation selectors
  // are marks too, so drop them first.
  const words = name
    .toLowerCase()
    .normalize('NFC')
    .replace(/[\u{FE00}-\u{FE0F}]/gu, '')
    .match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu);
  const safe = Array.from((words ?? []).join('-'))
    .slice(0, MAX_FILE_NAME_LENGTH)
    .join('')
    .replace(/-$/, '');
  return safe || 'layout';
}

export function downloadWorkspace(doc: WorkspaceDocument): void {
  const blob = new Blob([serializeWorkspace(doc)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const layout = doc.layouts.find((item) => item.id === doc.activeLayoutId);
  link.download = `${layoutFileName(layout?.name ?? '')}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

export async function readWorkspaceFile(file: File): Promise<WorkspaceDocument> {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error(`This file is larger than ${MAX_IMPORT_BYTES / 1_000_000} MB.`);
  }
  const text = await file.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(
      'This file is not a Clickety Tracks workspace: it is not valid JSON.',
      {
        cause: error,
      },
    );
  }
  return parseWorkspace(data, text.length);
}
