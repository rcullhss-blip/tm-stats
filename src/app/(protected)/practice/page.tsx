export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { redirect } from 'next/navigation'
import PracticeHub from '@/components/practice/PracticeHub'
import { courseShotsFor, weakestArea } from '@/lib/practice-server'
import { handicapToSkillLevel, normalizeSkillLevel } from '@/lib/sg-engine'
import { hasPro } from '@/lib/plan'
import { seesNewFeature } from '@/lib/new-features'

export default async function PracticePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { tab } = await searchParams

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = createServiceClient() as any
  const { data: me } = await sb.from('users').select('*').eq('id', user.id).maybeSingle()
  const level = normalizeSkillLevel(me?.sg_baseline) ?? handicapToSkillLevel(me?.handicap ?? null)
  // Practice against the course needs Strokes Gained from rounds, which is a Pro feature
  const pro = hasPro(me?.subscription_status, me?.promo_expires_at)
  const [{ data: results }, { data: sessions }, suggestion, courseShots] = await Promise.all([
    sb.from('practice_test_results').select('test_key, score, detail, taken_on, created_at').eq('user_id', user.id).order('taken_on', { ascending: true }).limit(1000),
    sb.from('practice_sessions').select('date').eq('user_id', user.id).order('date', { ascending: false }).limit(200),
    weakestArea(user.id).catch(() => null),
    pro ? courseShotsFor(user.id, level).catch(() => []) : Promise.resolve([]),
  ])

  return (
    <PracticeHub
      initialTab={tab === 'log' ? 'log' : 'tests'}
      results={results ?? []}
      sessionDates={(sessions ?? []).map((s: { date: string }) => s.date)}
      handicap={me?.handicap ?? null}
      suggestion={suggestion}
      level={level}
      pro={pro}
      courseShots={courseShots}
      showSwings={seesNewFeature(user.email)}
    />
  )
}
