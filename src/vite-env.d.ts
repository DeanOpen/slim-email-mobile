/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_VERSION?: string;
  readonly VITE_MOCK?: string;
  /** "1" shows the unfinished connection to your own server. */
  readonly VITE_SERVER?: string;
}
