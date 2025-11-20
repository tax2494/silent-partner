// supabase/functions/plaid-webhook/index.ts
import { serve } from 'https://deno.land/std@0.200.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.1'
import { Webhook } from 'https://esm.sh/plaid@14.0.0'

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } }
)

serve(async (req: Request) => {
  try {
    const body = await req.text()
    const headers = Object.fromEntries(req.headers.entries())

    // 1. verify Plaid signature (optional in sandbox)
    const webhook = new Webhook(Deno.env.get('PLAID_WEBHOOK_SECRET')!)
    if (!webhook.verify(body, headers)) {
      return new Response('Invalid signature', { status: 401 })
    }

    const payload = JSON.parse(body)

    // 2. insert raw payload for audit
    const { error } = await supabase.from('plaid_webhooks').insert({
      type: payload.webhook_type,
      code: payload.webhook_code,
      payload
    })
    if (error) throw error

    // 3. todo: call Veryfi / OpenAI, update txns, etc.

    return new Response('ok', { status: 200 })
  } catch (err: any) {
    console.error(err)
    return new Response(`Server error: ${err.message}`, { status: 500 })
  }
})
