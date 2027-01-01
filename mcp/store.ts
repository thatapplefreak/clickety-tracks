import { mkdir, open, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseStored, type LoadResult, type WorkspaceStore } from '../src/persist/store';
import {
  parseWorkspace,
  serializeWorkspace,
  workspaceByteLength,
} from '../src/layout/document';
import type { WorkspaceDocument } from '../src/layout/types';

// The second name is from before the app was renamed. vite.config.ts reads both too.
const DATA_DIR =
  process.env.CLICKETY_TRACKS_DATA_DIR ??
  process.env.TRAIN_TABLE_DATA_DIR ??
  path.resolve('data');
const WORKSPACE_PATH = path.join(DATA_DIR, 'workspace.json');

export class FileWorkspaceStore implements WorkspaceStore {
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly filePath = WORKSPACE_PATH) {}

  path(): string {
    return this.filePath;
  }

  async load(): Promise<LoadResult> {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      return parseStored(raw);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') return { status: 'empty' };
      return {
        status: 'corrupt',
        error: error instanceof Error ? error.message : 'Could not read workspace',
      };
    }
  }

  async save(document: WorkspaceDocument): Promise<void> {
    const run = this.chain.then(() => this.writeAtomic(document));
    this.chain = run.catch(() => undefined);
    await run;
  }

  async update(
    mutator: (
      document: WorkspaceDocument,
    ) => Promise<WorkspaceDocument> | WorkspaceDocument,
  ): Promise<WorkspaceDocument> {
    const run = this.chain.then(async () => {
      const loaded = await this.load();
      if (loaded.status === 'corrupt') {
        throw new Error(
          `Stored workspace is corrupt and was not overwritten: ${loaded.error}`,
        );
      }
      const { createEmptyWorkspace } = await import('../src/commands/workspace');
      const current =
        loaded.status === 'ok' && loaded.document
          ? loaded.document
          : createEmptyWorkspace();
      const next = await mutator(current);
      await this.writeAtomic(next);
      return next;
    });
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async backup(label: string): Promise<void> {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      await mkdir(path.dirname(this.filePath), { recursive: true });
      await writeFile(`${this.filePath}.${label}.bak`, raw, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  private async writeAtomic(document: WorkspaceDocument): Promise<void> {
    parseWorkspace(document, workspaceByteLength(document));
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const temp = `${this.filePath}.${process.pid}.tmp`;
    const handle = await open(temp, 'w');
    try {
      await handle.writeFile(serializeWorkspace(document), 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temp, this.filePath);
  }
}

export function storePath(): string {
  return WORKSPACE_PATH;
}

export function dataDir(): string {
  return DATA_DIR;
}

export async function readStore(): Promise<WorkspaceDocument> {
  const store = new FileWorkspaceStore();
  const loaded = await store.load();
  if (loaded.status === 'ok' && loaded.document) return loaded.document;
  if (loaded.status === 'corrupt') {
    throw new Error(`Workspace file is corrupt and was left unchanged: ${loaded.error}`);
  }
  throw new Error('No workspace file yet');
}
