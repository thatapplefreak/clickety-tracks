// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { suggest } from './engine';
import type { CollectionInput, SuggestConstraints, SuggestResult } from './types';

export interface SuggestWorkerRequest {
  id: string;
  collection: CollectionInput;
  constraints?: SuggestConstraints;
}

export interface SuggestWorkerResponse {
  id: string;
  result?: SuggestResult;
  error?: string;
}

/** Pure request handler so a Worker, the UI, or MCP can share one entry point. */
export function handleSuggestRequest(
  request: SuggestWorkerRequest,
): SuggestWorkerResponse {
  try {
    if (!request || typeof request.id !== 'string' || request.id.length === 0) {
      return { id: request?.id ?? '', error: 'Suggestion request needs an id' };
    }
    return {
      id: request.id,
      result: suggest(request.collection, request.constraints ?? {}),
    };
  } catch (error) {
    return {
      id: request.id,
      error: error instanceof Error ? error.message : 'Suggestion failed',
    };
  }
}
