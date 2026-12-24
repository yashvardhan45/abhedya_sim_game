/// <reference types="vite/client" />

// Online accounts are optional: without these the game runs entirely on the device (see README).
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  /** the project's publishable key (sb_publishable_…); safe in the browser, protected by row-level security */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** older projects call the same key the anon key */
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
