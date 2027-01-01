import { EditorRuntime } from './runtime';
import { createTestHook } from './test-hook';

export async function startApp(root: HTMLElement): Promise<void> {
  const runtime = await EditorRuntime.create(root);
  runtime.start();
  // Vite drops this from production builds unless VITE_TEST_HOOK=1 is set for the build.
  if (import.meta.env.DEV || import.meta.env.VITE_TEST_HOOK === '1') {
    window.__trainTable = createTestHook(runtime);
  }
}
