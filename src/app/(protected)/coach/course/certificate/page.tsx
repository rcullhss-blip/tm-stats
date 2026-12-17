export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { isAdminEmail } from '@/lib/admin-email'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import PrintButton from '@/components/coach/PrintButton'
import { COURSE_COMPLETED, COURSE_DISCLAIMER } from '@/lib/coach-course'

// On paper the certificate is black on white and nothing else on the page prints
// (the app's top bar and bottom nav are hidden with everything else).
const PRINT_CSS = `
@media print {
  @page { size: A4 landscape; margin: 14mm; }
  html, body { background: #FFFFFF !important; }
  body * { visibility: hidden !important; }
  .tm-cert, .tm-cert * { visibility: visible !important; }
  .tm-cert {
    position: absolute !important; left: 0; top: 0; width: 100%;
    background: #FFFFFF !important; border: 2px solid #111111 !important; border-radius: 0 !important;
    padding: 18mm 14mm !important; margin: 0 !important;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .tm-cert .tm-ink { color: #111111 !important; }
  .tm-cert .tm-soft { color: #555555 !important; }
  .tm-cert .tm-rule { background: #CC2222 !important; }
}
`

// A coach's record of completing the TM Stats Coach course. Print it, or save it as a PDF from the print box.
export default async function CoachCertificatePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('users').select('subscription_status, name').eq('id', user.id).single()
  // The admin account can open it too, to read and try the course
  if (profile?.subscription_status !== 'team' && !isAdminEmail(user.email)) redirect('/coach')

  let row: { passed_at: string | null; certificate_id: string | null } | null = null
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (createServiceClient() as any).from('coach_course')
      .select('passed_at, certificate_id').eq('user_id', user.id).maybeSingle()
    row = data ?? null
  } catch {
    // Not installed yet
  }
  // No pass on record: back to the course
  if (!row?.passed_at || !row?.certificate_id) redirect('/coach/course')

  const name = typeof profile?.name === 'string' && profile.name.trim() ? profile.name.trim() : null
  const date = new Date(row.passed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

  return (
    <div className="px-4 py-6 max-w-lg mx-auto">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />
      <Link href="/coach/course" className="text-sm mb-4 inline-flex items-center" style={{ color: '#9A9DB0', minHeight: '44px' }}>← Coach course</Link>

      <div className="tm-cert p-6 rounded-2xl text-center mb-4" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
        <p className="tm-ink text-sm font-bold tracking-widest uppercase mb-6" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>
          TM Stats
        </p>
        <h1 className="tm-ink text-2xl font-bold mb-3" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0', lineHeight: 1.25 }}>
          {COURSE_COMPLETED}
        </h1>
        <div className="tm-rule mx-auto mb-6" style={{ width: '56px', height: '3px', backgroundColor: '#CC2222' }} />

        <p className="tm-soft text-sm mb-2" style={{ color: '#9A9DB0' }}>This records that</p>
        <p className="tm-ink text-3xl font-bold mb-2" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0', lineHeight: 1.2, overflowWrap: 'anywhere' }}>
          {name ?? 'Coach'}
        </p>
        <p className="tm-soft text-sm mb-6" style={{ color: '#9A9DB0', lineHeight: 1.6 }}>
          completed the TM Stats Coach course: six short modules on coaching with Strokes Gained and stats in TM Stats, and a ten question check.
        </p>

        <div className="flex justify-center gap-8 mb-6">
          <div>
            <p className="tm-soft text-xs uppercase tracking-widest mb-1" style={{ color: '#9A9DB0' }}>Date</p>
            <p className="tm-ink text-sm" style={{ fontFamily: 'var(--font-dm-mono)', color: '#F0F0F0' }}>{date}</p>
          </div>
          <div>
            <p className="tm-soft text-xs uppercase tracking-widest mb-1" style={{ color: '#9A9DB0' }}>Certificate id</p>
            <p className="tm-ink text-sm" style={{ fontFamily: 'var(--font-dm-mono)', color: '#F0F0F0' }}>{row.certificate_id}</p>
          </div>
        </div>

        <p className="tm-soft text-xs mx-auto" style={{ color: '#9A9DB0', lineHeight: 1.6, maxWidth: '34rem' }}>{COURSE_DISCLAIMER}</p>
        <p className="tm-soft text-xs mt-3" style={{ color: '#9A9DB0' }}>tmstatsgolf.com</p>
      </div>

      {!name && (
        <p className="text-xs mb-3" style={{ color: '#F59E0B', lineHeight: 1.5 }}>
          Your account has no name yet, so the certificate says Coach. Add your name in <Link href="/profile" style={{ textDecoration: 'underline' }}>Profile</Link> and it will show here.
        </p>
      )}

      <PrintButton />
      <p className="text-xs mt-2 text-center" style={{ color: '#9A9DB0', lineHeight: 1.5 }}>
        To keep a copy, choose Save as PDF in the print box.
      </p>
    </div>
  )
}
