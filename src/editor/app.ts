// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { EditorRuntime } from './runtime';
import { createTestHook } from './test-hook';

export async function startApp(root: HTMLElement): Promise<void> {
  const runtime = await EditorRuntime.create(root);
  runtime.start();
  // Vite drops this from production builds. CI checks that it is gone.
  if (import.meta.env.DEV) {
    window.__trainTable = createTestHook(runtime);
  }
}
