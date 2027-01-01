// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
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
