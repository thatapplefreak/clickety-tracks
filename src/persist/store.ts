// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { parseWorkspace, serializeWorkspace } from '../layout/document';
import type { WorkspaceDocument } from '../layout/types';

/**
 * `unreadable` means storage failed, so a save may exist that was not seen. Nothing may
 * be written over it. An older copy can come with it as `document`.
 */
export type LoadStatus = 'empty' | 'ok' | 'corrupt' | 'unreadable';

export interface LoadResult {
  status: LoadStatus;
  document?: WorkspaceDocument;
  error?: string;
  raw?: string;
}

export interface WorkspaceStore {
  load(): Promise<LoadResult>;
  save(document: WorkspaceDocument): Promise<void>;
  backup?(label: string): Promise<void>;
}

export function parseStored(raw: string): LoadResult {
  try {
    return {
      status: 'ok',
      document: parseWorkspace(JSON.parse(raw) as unknown, raw.length),
      raw,
    };
  } catch (error) {
    return {
      status: 'corrupt',
      error: error instanceof Error ? error.message : 'Could not parse workspace',
      raw,
    };
  }
}

// These keys keep the app's first name, so saves from before the rename still load.
const STORAGE_KEY = 'train-table-builder.workspace.v2';
const BACKUP_KEY = 'train-table-builder.workspace.backup';

export class LocalStorageStore implements WorkspaceStore {
  async load(): Promise<LoadResult> {
    const raw =
      localStorage.getItem(STORAGE_KEY) ??
      localStorage.getItem('train-table-builder.workspace.v1');
    if (!raw) return { status: 'empty' };
    return parseStored(raw);
  }

  async save(document: WorkspaceDocument): Promise<void> {
    const text = serializeWorkspace(document);
    if (text.length > 1_500_000) {
      throw new Error('Workspace is larger than the 1.5 MB save limit');
    }
    const current = localStorage.getItem(STORAGE_KEY);
    if (current) localStorage.setItem(BACKUP_KEY, current);
    localStorage.setItem(STORAGE_KEY, text);
  }

  async backup(label: string): Promise<void> {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current) localStorage.setItem(`${BACKUP_KEY}.${label}`, current);
  }
}

/** IndexedDB-ready store. Falls back to localStorage if IndexedDB is missing. */
export class IndexedDbStore implements WorkspaceStore {
  constructor(private readonly fallback = new LocalStorageStore()) {}

  async load(): Promise<LoadResult> {
    if (typeof indexedDB === 'undefined') return this.fallback.load();
    try {
      const raw = await idbGet();
      if (!raw) return this.fallback.load();
      return parseStored(raw);
    } catch (error) {
      const result: LoadResult = {
        status: 'unreadable',
        error: error instanceof Error ? error.message : 'Browser storage failed',
      };
      // Saves go to IndexedDB, so a copy found here may be older than the one it holds.
      const older = await this.fallback.load().catch(() => null);
      if (older?.document) result.document = older.document;
      return result;
    }
  }

  async save(document: WorkspaceDocument): Promise<void> {
    const text = serializeWorkspace(document);
    if (text.length > 1_500_000) {
      throw new Error('Workspace is larger than the 1.5 MB save limit');
    }
    if (typeof indexedDB === 'undefined') {
      await this.fallback.save(document);
      return;
    }
    await idbSet(text);
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('train-table-builder', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('workspace');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbGet(): Promise<string | null> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('workspace', 'readonly');
      const request = tx.objectStore('workspace').get('current');
      request.onsuccess = () => resolve((request.result as string | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

async function idbSet(value: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('workspace', 'readwrite');
      tx.objectStore('workspace').put(value, 'current');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export class MemoryStore implements WorkspaceStore {
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private value: string | null = null) {}

  async load(): Promise<LoadResult> {
    if (this.value === null) return { status: 'empty' };
    return parseStored(this.value);
  }

  async save(document: WorkspaceDocument): Promise<void> {
    const run = this.chain.then(() => {
      this.value = serializeWorkspace(document);
    });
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
      const { createEmptyWorkspace } = await import('../commands/workspace');
      const current =
        loaded.status === 'ok' && loaded.document
          ? loaded.document
          : createEmptyWorkspace();
      const next = await mutator(current);
      this.value = serializeWorkspace(next);
      return next;
    });
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  setRaw(raw: string): void {
    this.value = raw;
  }
}
