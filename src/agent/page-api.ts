// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { AgentToolInfo, LoadTools } from './types';

/** `window.clicketyTracks`, for agents that run JavaScript in the page. */
export interface PageApi {
  /** Where the guide for agents is. */
  readonly docs: string;
  /** Every tool, with its input as JSON Schema. */
  tools(): Promise<AgentToolInfo[]>;
  /** Run a tool. Rejects with an `Error` that says what was wrong. */
  call(name: string, input?: unknown): Promise<unknown>;
}

declare global {
  interface Window {
    clicketyTracks?: PageApi;
  }
}

export function createPageApi(load: LoadTools, docs: string): PageApi {
  return Object.freeze({
    docs,
    async tools() {
      return (await load()).map(({ run: _run, ...info }) => structuredClone(info));
    },
    async call(name: string, input: unknown = {}) {
      const tools = await load();
      const tool = tools.find((item) => item.name === name);
      if (!tool) {
        const names = tools.map((item) => item.name).join(', ');
        throw new Error(`Unknown tool "${String(name)}". Tools: ${names}`);
      }
      return tool.run(input);
    },
  });
}
