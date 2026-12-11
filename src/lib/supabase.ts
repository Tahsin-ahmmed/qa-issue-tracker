import { createClient } from '@supabase/supabase-js'
import { env, isSupabaseConfigured } from './env'

/**
 * The single Supabase client used by the whole app. All access is done with the
 * publishable (anon) key plus the user's session; authorization is enforced by
 * Postgres RLS and trusted RPC functions, never by the client.
 */
export const supabase = createClient(
  isSupabaseConfigured ? env.supabaseUrl : 'http://localhost:54321',
  isSupabaseConfigured ? env.supabaseKey : 'missing-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
)

export const EVIDENCE_BUCKET = 'qa-evidence'
