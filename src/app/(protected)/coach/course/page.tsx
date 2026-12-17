export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { isAdminEmail } from '@/lib/admin-email'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import CoachCourse from '@/components/coach/CoachCourse'
import { COURSE_DISCLAIMER, COURSE_MODULES, COURSE_NAME, EMPTY_LISTING, PASS_MARK, parseListing } from '@/lib/coach-course'
import { publicQuestions } from '@/lib/coach-course-check'

// The TM Stats Coach course: six short modules and a ten question check, for approved coaches.
export default async function CoachCoursePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // Same rule as the coach page: an approved coach is on the team plan
  const { data: profile } = await supabase.from('users').select('subscription_status, name').eq('id', user.id).single()
  // The admin account can open it too, to read and try the course
  if (profile?.subscription_status !== 'team' && !isAdminEmail(user.email)) redirect('/coach')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = createServiceClient() as any

  // The pass and the listing. The table may not be installed yet: the course still reads fine without it.
  let passed: { passedAt: string; certificateId: string } | null = null
  let listed = false
  let listing = EMPTY_LISTING
  try {
    const { data: row } = await service.from('coach_course')
      .select('passed_at, certificate_id, listed, listing').eq('user_id', user.id).maybeSingle()
    if (row?.passed_at && row?.certificate_id) {
      passed = { passedAt: row.passed_at, certificateId: row.certificate_id }
      listed = row.listed === true
      listing = parseListing(row.listing)
    }
  } catch {
    // Not installed yet
  }

  // Offered as a starting point in the listing form. Never published unless the coach saves it.
  let teamName = ''
  try {
    const { data: team } = await service.from('teams').select('name').eq('coach_user_id', user.id).limit(1).maybeSingle()
    teamName = typeof team?.name === 'string' ? team.name : ''
  } catch {
    // No team yet
  }

  return (
    <div className="px-4 py-6 max-w-lg mx-auto">
      <Link href="/coach" className="text-sm mb-4 inline-flex items-center" style={{ color: '#9A9DB0', minHeight: '44px' }}>← Coach</Link>
      <p className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: '#CC2222' }}>Free for coaches</p>
      <h1 className="text-2xl font-bold mb-2" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>{COURSE_NAME}</h1>
      <p className="text-sm mb-2" style={{ color: '#9A9DB0', lineHeight: 1.6 }}>
        Six short reads on coaching with numbers in TM Stats, then a quick check. About 15 minutes all in. Pass and you get a certificate to print, and you can choose to appear on our public coaches page.
      </p>
      <p className="text-xs mb-5" style={{ color: '#9A9DB0', lineHeight: 1.6 }}>{COURSE_DISCLAIMER}</p>

      <CoachCourse
        modules={COURSE_MODULES}
        questions={publicQuestions()}
        passMark={PASS_MARK}
        passed={passed}
        listed={listed}
        listing={listing}
        suggestedName={typeof profile?.name === 'string' ? profile.name : ''}
        suggestedClub={teamName}
      />
    </div>
  )
}
