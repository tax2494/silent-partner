import { serve } from 'https://deno.land/std@0.200.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.1'
import { Configuration, PlaidApi, PlaidEnvironments } from 'https://esm.sh/plaid@14.0.0'

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } }
)

const plaid = new PlaidApi(
  new Configuration({
    basePath: PlaidEnvironments.sandbox,
    baseOptions: {
      headers: {
        'PLAID-CLIENT-ID': Deno.env.get('PLAID_CLIENT_ID'),
        'PLAID-SECRET': Deno.env.get('PLAID_SECRET'),
      },
    },
  })
)

serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  const { public_token, user_id } = await req.json()
  if (!public_token || !user_id) return new Response('Missing body', { status: 400 })

  // exchange public_token for access_token
  const { data: exchange } = await plaid.itemPublicTokenExchange({ public_token })
  const { access_token, item_id } = exchange

  // pull accounts
  const { data: acctData } = await plaid.accountsGet({ access_token })

  // bulk insert
  const rows = acctData.accounts.map((a: any) => ({
    user_id,
    plaid_account_id: a.account_id,
    name: a.name,
    mask: a.mask || null,
    subtype: a.subtype?.name || null,
    is_active: true,
  }))

  const { error } = await supabase.from('accounts').upsert(rows, { onConflict: 'plaid_account_id' })
  if (error) throw error

  return new Response(JSON.stringify({ accounts: rows.length, item_id }), {
    headers: { 'Content-Type': 'application/json' },
    status: 200,
  })
})