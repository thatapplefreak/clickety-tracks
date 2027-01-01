import { EditorRuntime } from './runtime';

export async function startApp(root: HTMLElement): Promise<void> {
  const runtime = await EditorRuntime.create(root);
  runtime.start();
}
