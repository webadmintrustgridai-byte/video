export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

/** Kept apart from the client, so the visitor apps do not have to load it. */
export function getEnvSupabaseConfig(): SupabaseConfig {
  // Named one by one: reading the whole object copies every setting in .env into the public build.
  return {
    url: (import.meta.env.VITE_SUPABASE_URL ?? "").trim(),
    // Lovable uses the newer name for the same public key.
    anonKey: (
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      ""
    ).trim(),
  };
}

/** Optional default site link code so the main visitor app links connect directly to Supabase. */
export function getDefaultVisitorLinkCode(): string {
  return String(import.meta.env["VITE_DEFAULT_VISITOR_LINK_CODE"] ?? "").trim();
}
