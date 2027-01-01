// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { AgentTool, LoadTools } from './types';

/**
 * WebMCP lets a browser's own agent call a page's tools. The draft has changed its entry
 * point more than once, so this looks for each and uses the first:
 *
 * 1. `document.modelContext`, with `registerTool(tool, { signal })`
 * 2. `navigator.modelContext`, the same thing in its older place
 * 3. `window.toolManager`, in the draft of 29 December 2026, with `registerTool(tool)`
 *
 * See https://webmachinelearning.github.io/webmcp/
 */
interface ModelContext {
  registerTool(tool: object, options: { signal: AbortSignal }): unknown;
}

interface ToolManager {
  registerTool(tool: object): unknown;
  waitForToolsUntil?(promise: Promise<unknown>): void;
}

export interface WebMcpPage {
  document: object;
  navigator: object;
  toolManager?: unknown;
}

const canRegister = (value: unknown): value is { registerTool: unknown } =>
  typeof (value as { registerTool?: unknown } | null | undefined)?.registerTool ===
  'function';

type Register = (tool: AgentTool, signal: AbortSignal) => unknown;

function findRegister(page: WebMcpPage): Register | null {
  const context = [page.document, page.navigator]
    .map((owner) => (owner as { modelContext?: unknown }).modelContext)
    .find(canRegister) as ModelContext | undefined;
  if (context) {
    return (tool, signal) =>
      context.registerTool(
        {
          name: tool.name,
          title: tool.title,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: { readOnlyHint: tool.readOnly },
          execute: (input: unknown) => tool.run(input),
        },
        { signal },
      );
  }
  if (!canRegister(page.toolManager)) return null;
  const manager = page.toolManager as ToolManager;
  return (tool, signal) =>
    manager.registerTool({
      name: tool.name,
      execute: (input: unknown) => tool.run(input),
      naturalLanguageProperties: {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        // Required there. The results are plain JSON, and differ from tool to tool.
        outputSchema: {},
        annotations: { effectHint: tool.readOnly ? 'none' : 'modifies' },
      },
      signal,
    });
}

/**
 * Register every tool, if the browser has WebMCP. Abort `signal` to take them away. Never
 * rejects: the page must work the same when this does not.
 */
export async function registerWebMcp(
  load: LoadTools,
  signal: AbortSignal,
  page: WebMcpPage = window as unknown as WebMcpPage,
): Promise<number> {
  const register = findRegister(page);
  if (!register) return 0;
  const registerAll = async (): Promise<number> => {
    let count = 0;
    for (const tool of await load()) {
      if (signal.aborted) break;
      try {
        await register(tool, signal);
        count += 1;
      } catch (error) {
        if (!signal.aborted) console.warn(`WebMCP refused ${tool.name}`, error);
      }
    }
    return count;
  };
  const done = registerAll().catch((error: unknown) => {
    console.warn('The WebMCP tools did not load', error);
    return 0;
  });
  try {
    // Tells the browser that tools are on their way.
    (page.toolManager as ToolManager | undefined)?.waitForToolsUntil?.(done);
  } catch {
    // It may refuse in a page that is closing. The tools still register.
  }
  return done;
}
