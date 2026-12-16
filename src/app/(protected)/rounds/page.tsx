export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import RoundsView from '@/components/rounds/RoundsView'
import StatsPendingCard from '@/components/rounds/StatsPendingCard'
import type { RoundRow } from '@/lib/types'
import UnfinishedRoundBanner from '@/components/rounds/UnfinishedRoundBanner'

export default async function RoundsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: rounds } = await supabase
    .from('rounds')
    .select('*')
    .eq('user_id', user.id)
    .order('date', { ascending: false }).order('created_at', { ascending: false })

  const roundList: RoundRow[] = rounds ?? []

  return (
    <div className="px-4 py-6 max-w-lg mx-auto">
      <UnfinishedRoundBanner />
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>
          Rounds
        </h1>
        <div className="flex items-center gap-2">
          {roundList.length >= 2 && (
            <Link
              href="/rounds/compare"
              className="px-4 py-2 rounded-lg font-medium text-sm"
              style={{ backgroundColor: '#1A1D27', color: '#9A9DB0', border: '1px solid #2E3247', minHeight: '44px', display: 'flex', alignItems: 'center' }}
            >
              Compare
            </Link>
          )}
          <Link
            href="/rounds/new"
            className="px-4 py-2 rounded-lg font-semibold text-sm"
            style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '44px', display: 'flex', alignItems: 'center' }}
          >
            + New
          </Link>
        </div>
      </div>

      {roundList.filter(r => !r.stats_pending).length >= 2 && (
        <Link
          href="/rounds/game-plan"
          className="flex items-center justify-between gap-3 px-4 rounded-xl mb-4"
          style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247', minHeight: '56px' }}
        >
          <span>
            <span className="block text-sm font-semibold" style={{ color: '#F0F0F0' }}>Course game plan</span>
            <span className="block text-xs" style={{ color: '#9A9DB0' }}>How you play each hole at the courses you know</span>
          </span>
          <span aria-hidden="true" style={{ color: '#9A9DB0' }}>›</span>
        </Link>
      )}

      {roundList.filter(r => r.stats_pending).map(r => (
        <StatsPendingCard key={r.id} roundId={r.id} title={r.notes || r.course_name} subtitle={r.notes ? r.course_name : undefined} score={r.score_total} />
      ))}

      {roundList.length === 0 ? (
        <div className="text-center py-16">
          <h2 className="text-lg font-semibold mb-2" style={{ color: '#F0F0F0' }}>No rounds yet</h2>
          <p className="text-sm mb-6" style={{ color: '#9A9DB0' }}>
            Log your first round to start tracking your game.
          </p>
          <Link
            href="/rounds/new"
            className="inline-block px-6 py-4 rounded-xl font-semibold"
            style={{ backgroundColor: '#CC2222', color: '#F0F0F0' }}
          >
            Log a round
          </Link>
        </div>
      ) : (
        <RoundsView rounds={roundList} />
      )}
    </div>
  )
}
