// Supabase Edge Function: sends a Supabase Auth invitation email.
//
// Security model:
//   * The caller's JWT is verified (verify_jwt = true in config.toml, and again here).
//   * The invitation row must already exist (created by the invite_member RPC,
//     which checks the caller is an org admin), and the caller must be an admin
//     of that organization. This function never creates memberships itself.
//   * The service-role key is read from the function environment and never
//     leaves the server.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const SITE_URL = Deno.env.get('SITE_URL') ?? ''

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

Deno.serve(async (req) => {
  const headers = { ...corsHeaders(req.headers.get('origin')), 'Content-Type': 'application/json' }
  const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers })

  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return reply(405, { error: 'Method not allowed' })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) return reply(401, { error: 'Not authenticated' })

  let body: { organization_id?: string; email?: string; redirect_to?: string }
  try {
    body = await req.json()
  } catch {
    return reply(400, { error: 'Invalid JSON body' })
  }
  const orgId = body.organization_id ?? ''
  const email = (body.email ?? '').trim().toLowerCase()
  if (!UUID.test(orgId) || !EMAIL.test(email)) return reply(400, { error: 'Invalid organization or email' })

  // Client acting as the caller: RLS applies.
  const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData.user) return reply(401, { error: 'Not authenticated' })

  const { data: isAdmin, error: adminError } = await userClient.rpc('is_org_admin', { p_org: orgId })
  if (adminError || isAdmin !== true) return reply(403, { error: 'Only admins can invite members' })

  // RLS lets admins read their organization's invitations only.
  const { data: invitation } = await userClient
    .from('invitations')
    .select('id')
    .eq('organization_id', orgId)
    .eq('email', email)
    .is('accepted_at', null)
    .maybeSingle()
  if (!invitation) return reply(404, { error: 'No pending invitation for this email' })

  // Only redirect back to the configured site (prevents open redirects).
  let redirectTo: string | undefined
  try {
    const candidate = body.redirect_to ? new URL(body.redirect_to) : null
    const site = SITE_URL ? new URL(SITE_URL) : null
    if (candidate && (!site || candidate.origin === site.origin)) redirectTo = candidate.toString()
    else if (site) redirectTo = new URL('/set-password?mode=invite', site).toString()
  } catch {
    redirectTo = undefined
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo })
  if (inviteError) {
    // An account may have been created meanwhile; the invitation will be
    // claimed automatically when that email is confirmed.
    const already = /already (been )?registered|exists/i.test(inviteError.message)
    return reply(already ? 409 : 502, { error: already ? 'A user with this email already exists' : 'Could not send the invitation email' })
  }
  return reply(200, { ok: true })
})
