// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** A tool as it is shown to an agent. `inputSchema` is JSON Schema. */
export interface AgentToolInfo {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** True when the tool changes nothing. */
  readOnly: boolean;
}

export interface AgentTool extends AgentToolInfo {
  /** Checks the input, then acts on the open editor. Rejects with a readable error. */
  run(input?: unknown): Promise<unknown>;
}

/** Fetches the tools' code the first time. */
export type LoadTools = () => Promise<AgentTool[]>;
