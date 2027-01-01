// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { EditorRuntime } from '../editor/runtime';
import { createPageApi } from './page-api';
import type { AgentTool, LoadTools } from './types';
import { registerWebMcp } from './webmcp';

/**
 * Let AI agents use the open editor, through WebMCP and `window.clicketyTracks`. Nothing
 * leaves the browser. Returns a function that takes both away.
 */
export function startAgentAccess(app: EditorRuntime): () => void {
  let loading: Promise<AgentTool[]> | undefined;
  const load: LoadTools = () => {
    loading ??= import('./tools')
      .then(({ createAgentTools }) => createAgentTools(app))
      .catch((error: unknown) => {
        // Try again at the next call, as the network may be back by then.
        loading = undefined;
        throw error;
      });
    return loading;
  };
  const controller = new AbortController();
  const api = createPageApi(load, `${import.meta.env.BASE_URL}llms.txt`);
  window.clicketyTracks = api;
  void registerWebMcp(load, controller.signal);
  return () => {
    controller.abort();
    if (window.clicketyTracks === api) delete window.clicketyTracks;
  };
}
