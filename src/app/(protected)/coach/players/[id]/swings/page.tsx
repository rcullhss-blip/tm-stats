export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { sb, coachesPlayer, listClips } from '@/lib/swings-server'
import { seesNewFeature } from '@/lib/new-features'
import SwingLibrary from '@/components/swings/SwingLibrary'

export default async function CoachPlayerSwingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: playerId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  if (!seesNewFeature(user.email)) notFound()
  const service = sb()
  if (!(await coachesPlayer(service, user.id, playerId))) notFound()
  const [{ data: player }, { clips, installed }] = await Promise.all([
    service.from('users').select('name').eq('id', playerId).maybeSingle(),
    listClips(service, playerId),
  ])
  return (
    <div className="px-4 py-6 max-w-lg mx-auto pb-28">
      <Link href={`/coach/players/${playerId}`} className="text-sm" style={{ color: '#9A9DB0' }}>← {player?.name ?? 'Player'}</Link>
      <h1 className="text-2xl font-bold mt-3 mb-4" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>Swing videos</h1>
      <SwingLibrary
        clips={clips.map(c => ({ id: c.id, thumbUrl: c.thumbUrl, club: c.club, area: c.area, note: c.note, coach_note: c.coach_note, recorded_on: c.recorded_on, drawings: c.drawings }))}
        base={`/coach/players/${playerId}/swings`}
        mode="coach"
        installed={installed}
      />
    </div>
  )
}
