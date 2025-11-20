// supabase/functions/audit-pack/index.ts
import { serve } from 'https://deno.land/std@0.200.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.1'
import JSZip from 'https://esm.sh/jszip@3.10.1'
import PDFDocument from 'https://esm.sh/pdfkit@0.14.0'

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } }
)

serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const { user_id, year = '2025' } = await req.json()
  if (!user_id) return new Response('Missing user_id', { status: 400 })

  // 1. fetch txns + receipts
  const { data: txns, error } = await supabase
    .from('txns')
    .select('id,merchant,date,amount,is_deductible,receipt_url,sch_c_line')
    .eq('user_id', user_id)
    .like('date', `${year}%`)
    .not('receipt_url', 'is', null)
    .order('date', { ascending: false })

  if (error) throw error

  // 2. build zip
  const zip = new JSZip()
  const pdf = new PDFDocument({ margin: 50 })
  const pdfBlob = zip.folder('audit')!.file('summary.pdf', pdf, { binary: true })

  pdf.text(`Schedule-C Audit Pack – ${year}`, 50, 50)
  pdf.text(`User: ${user_id}`, 50, 80)
  pdf.text(`Total deductible txns: ${txns.filter(t => t.is_deductible).length}`, 50, 110)

  for (const t of txns) {
    pdf.addPage().text(`${t.date}  ${t.merchant}  $${(t.amount / 100).toFixed(2)}  Line: ${t.sch_c_line}`)
    if (t.receipt_url) {
      const { data: img } = await supabase.storage.from('receipts').download(t.receipt_url.replace(/.*\//, ''))
      if (img) zip.folder('receipts')!.file(`${t.id}.jpg`, img, { binary: true })
    }
  }
  pdf.end()

  // 3. return zip
  const content = await zip.generateAsync({ type: 'nodebuffer' })
  return new Response(content, {
    headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="audit-${year}.zip"` },
    status: 200,
  })
})