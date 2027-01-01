// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { handleSuggestRequest, type SuggestWorkerRequest } from './worker-api';

/** Optional Worker entry. The UI can spawn this without importing editor code. */
const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<SuggestWorkerRequest>) => void) | null;
  postMessage: (message: unknown) => void;
};

workerScope.onmessage = (event) => {
  workerScope.postMessage(handleSuggestRequest(event.data));
};
