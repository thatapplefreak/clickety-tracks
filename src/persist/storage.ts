import { createWorkspace, parseWorkspace, serializeWorkspace } from '../layout/document';
import type { WorkspaceDocument } from '../layout/types';

const STORAGE_KEY = 'train-table-builder.workspace.v1';

export function loadWorkspace(): WorkspaceDocument | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return parseWorkspace(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function saveWorkspace(doc: WorkspaceDocument): void {
  localStorage.setItem(STORAGE_KEY, serializeWorkspace(doc));
}

export function downloadWorkspace(doc: WorkspaceDocument): void {
  const blob = new Blob([serializeWorkspace(doc)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${doc.layout.name.replace(/\s+/g, '-').toLowerCase() || 'layout'}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function readWorkspaceFile(file: File): Promise<WorkspaceDocument> {
  const text = await file.text();
  return parseWorkspace(JSON.parse(text) as unknown);
}

export function freshWorkspace(): WorkspaceDocument {
  return createWorkspace();
}
