import { isAdminEmail } from '@/lib/admin-email'
import { randomInt } from 'crypto'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { withinDailyLimit } from '@/lib/rate-limit'
import { contactHref, makeCertificateId, parseListing } from '@/lib/coach-course'
import { scoreCheck } from '@/lib/coach-course-check'

// TM Stats Coach course, for approved coaches only.
//   { action: 'check', answers: { q1: 2, ... } }  marks the ten question check
//       here on the server (the answers never go to the browser) and records a pass.
//   { action: 'listing', listed, listing: {...} } switches the coach's public
//       listing on or off and saves what they chose to show. Off by default.
// The coach_course table may not be installed yet. Nothing here throws if so:
// the coach is told plainly that the result could not be saved yet.

const NOT_SAVED = 'Could not save your result yet. Try again shortly.'
const LISTING_NOT_SAVED = 'Could not save your listing yet. Try again shortly.'

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase.from('users').select('subscription_status').eq('id', user.id).single()
  // The admin account may take the check to try it, but only a real coach can be listed
  const isCoach = profile?.subscription_status === 'team'
  if (!isCoach && !isAdminEmail(user.email)) return NextResponse.json({ error: 'Coach account required' }, { status: 403 })

  if (!(await withinDailyLimit(request, 'coach_course', 60))) {
    return NextResponse.json({ error: 'That is a lot of tries for one day. Come back tomorrow.' }, { status: 429 })
  }

  const body = await request.json().catch(() => ({}))
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = createServiceClient() as any

  if (body?.action === 'check') {
    const result = scoreCheck(body.answers)
    // Never send back which option was right: only the score and what to reread
    if (!result.passed) return NextResponse.json({ passed: false, score: result.score, total: result.total, revisit: result.revisit })

    const base = { passed: true, score: result.score, total: result.total }
    try {
      const { data: existing, error: readError } = await service.from('coach_course')
        .select('passed_at, certificate_id').eq('user_id', user.id).maybeSingle()
      if (readError) return NextResponse.json({ ...base, saved: false, error: NOT_SAVED })
      // Already passed: a retake keeps the first date and certificate id
      if (existing?.passed_at && existing?.certificate_id) {
        return NextResponse.json({ ...base, saved: true, passedAt: existing.passed_at, certificateId: existing.certificate_id })
      }

      const passedAt = new Date().toISOString()
      // Two tries, in case the id is already taken by another coach
      for (let attempt = 0; attempt < 2; attempt++) {
        const certificateId = makeCertificateId(() => randomInt(0, 1_000_000) / 1_000_000)
        const { error } = await service.from('coach_course')
          .upsert({ user_id: user.id, passed_at: passedAt, certificate_id: certificateId, updated_at: passedAt }, { onConflict: 'user_id' })
        if (!error) return NextResponse.json({ ...base, saved: true, passedAt, certificateId })
        if (error.code !== '23505') break
      }
      return NextResponse.json({ ...base, saved: false, error: NOT_SAVED })
    } catch {
      return NextResponse.json({ ...base, saved: false, error: NOT_SAVED })
    }
  }

  if (body?.action === 'listing') {
    const listed = body.listed === true
    if (listed && !isCoach) {
      return NextResponse.json({ error: 'Only a coach account can go on the coaches page.' }, { status: 403 })
    }
    const raw = body.listing && typeof body.listing === 'object' ? body.listing : {}
    const listing = parseListing(raw)
    if (contactHref(raw.contact) === undefined) {
      return NextResponse.json({ error: 'That contact does not look like a web link or an email address.' }, { status: 400 })
    }
    if (listed && !listing.displayName) {
      return NextResponse.json({ error: 'Add the name you want shown before switching your listing on.' }, { status: 400 })
    }

    try {
      const { data: row, error: readError } = await service.from('coach_course')
        .select('passed_at').eq('user_id', user.id).maybeSingle()
      if (readError) return NextResponse.json({ error: LISTING_NOT_SAVED }, { status: 503 })
      if (!row?.passed_at) return NextResponse.json({ error: 'Pass the course check first, then you can add a listing.' }, { status: 403 })

      const { error } = await service.from('coach_course')
        .update({ listed, listing, updated_at: new Date().toISOString() }).eq('user_id', user.id)
      if (error) return NextResponse.json({ error: LISTING_NOT_SAVED }, { status: 503 })
      return NextResponse.json({ ok: true, listed, listing })
    } catch {
      return NextResponse.json({ error: LISTING_NOT_SAVED }, { status: 503 })
    }
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
