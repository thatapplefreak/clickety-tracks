// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { parseWorkspace, serializeWorkspace } from '../layout/document';
import type { WorkspaceDocument } from '../layout/types';
import { MAX_IMPORT_BYTES } from '../layout/document';

export function downloadWorkspace(doc: WorkspaceDocument): void {
  const blob = new Blob([serializeWorkspace(doc)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const layout = doc.layouts.find((item) => item.id === doc.activeLayoutId);
  link.download = `${(layout?.name ?? 'layout').replace(/\s+/g, '-').toLowerCase()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function readWorkspaceFile(file: File): Promise<WorkspaceDocument> {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error(`File is larger than ${MAX_IMPORT_BYTES} bytes`);
  }
  const text = await file.text();
  return parseWorkspace(JSON.parse(text) as unknown, text.length);
}
