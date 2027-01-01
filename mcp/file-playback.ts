// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { PlaybackState, PlaybackStore } from './playback';

/** Apart from playback.ts, as the browser loads that one and has no file system. */
export class FilePlaybackStore implements PlaybackStore {
  constructor(private readonly filePath: string) {}

  async load(): Promise<PlaybackState> {
    try {
      const raw = JSON.parse(await readFile(this.filePath, 'utf8')) as PlaybackState;
      return {
        running: Boolean(raw.running),
        revision: Number.isFinite(raw.revision) ? raw.revision : 1,
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return { running: true, revision: 1 };
      }
      throw error;
    }
  }

  async save(state: PlaybackState): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const temp = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    await rename(temp, this.filePath);
  }
}
