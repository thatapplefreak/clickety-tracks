import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface PlaybackState {
  running: boolean;
  revision: number;
}

export interface PlaybackStore {
  load(): Promise<PlaybackState>;
  save(state: PlaybackState): Promise<void>;
}

export class MemoryPlaybackStore implements PlaybackStore {
  constructor(private state: PlaybackState = { running: true, revision: 1 }) {}

  async load(): Promise<PlaybackState> {
    return { ...this.state };
  }

  async save(state: PlaybackState): Promise<void> {
    this.state = { ...state };
  }
}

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
