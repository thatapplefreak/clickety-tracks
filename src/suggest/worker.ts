import { handleSuggestRequest, type SuggestWorkerRequest } from './worker-api';

/** Optional Worker entry. The UI can spawn this without importing editor code. */
const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<SuggestWorkerRequest>) => void) | null;
  postMessage: (message: unknown) => void;
};

workerScope.onmessage = (event) => {
  workerScope.postMessage(handleSuggestRequest(event.data));
};
