import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { defaultCollection } from '../src/layout/collection';
import {
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import type { WorkspaceDocument } from '../src/layout/types';

const DATA_DIR = process.env.TRAIN_TABLE_DATA_DIR ?? path.resolve('data');
const WORKSPACE_PATH = path.join(DATA_DIR, 'workspace.json');

export async function readStore(): Promise<WorkspaceDocument> {
  try {
    const raw = await readFile(WORKSPACE_PATH, 'utf8');
    return parseWorkspace(JSON.parse(raw) as unknown);
  } catch {
    return createWorkspace(emptyLayout('MCP layout'), defaultCollection());
  }
}

export async function writeStore(doc: WorkspaceDocument): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(WORKSPACE_PATH, serializeWorkspace(doc), 'utf8');
}

export function storePath(): string {
  return WORKSPACE_PATH;
}
