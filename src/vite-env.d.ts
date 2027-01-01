/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set to `1` to expose `window.__trainTable` in a production build. */
  readonly VITE_TEST_HOOK?: string;
}
