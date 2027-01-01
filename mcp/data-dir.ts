// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import path from 'node:path';

export function resolveDataDir(): string {
  // The second name is from before the app was renamed.
  return (
    process.env.CLICKETY_TRACKS_DATA_DIR ??
    process.env.TRAIN_TABLE_DATA_DIR ??
    path.resolve('data')
  );
}
