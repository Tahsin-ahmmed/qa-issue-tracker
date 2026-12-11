/** Public (browser-safe) configuration. Never put service-role secrets here. */
export const env = {
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '',
  supabaseKey: (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? '',
}

export const isSupabaseConfigured = Boolean(env.supabaseUrl && env.supabaseKey)
