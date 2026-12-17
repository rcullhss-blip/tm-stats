export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { sb, coachesPlayer, getClip } from '@/lib/swings-server'
import { AREA_LABEL } from '@/lib/swings'
import { seesNewFeature } from '@/lib/new-features'
import SwingViewer from '@/components/swings/SwingViewer'

export default async function CoachSwingPage({ params }: { params: Promise<{ id: string; clipId: string }> }) {
  const { id: playerId, clipId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  if (!seesNewFeature(user.email)) notFound()
  const service = sb()
  if (!(await coachesPlayer(service, user.id, playerId))) notFound()
  const clip = await getClip(service, clipId)
  if (!clip || clip.user_id !== playerId) notFound()
  const back = `/coach/players/${playerId}/swings`
  const date = new Date(clip.recorded_on).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  return (
    <div className="px-4 py-6 max-w-lg mx-auto pb-28">
      <Link href={back} className="text-sm" style={{ color: '#9A9DB0' }}>← Swing videos</Link>
      <div className="mt-3">
        <SwingViewer
          id={clip.id}
          videoUrl={clip.videoUrl}
          initialDrawings={clip.drawings}
          role="coach"
          coachNote={clip.coach_note}
          coachNoteAt={clip.coach_note_at}
          title={clip.club ?? (clip.area ? AREA_LABEL[clip.area] : 'Swing')}
          subtitle={[date, clip.club && clip.area ? AREA_LABEL[clip.area] : null, clip.under_18 ? 'Under 18' : null].filter(Boolean).join(' · ')}
          note={clip.note}
          backHref={back}
        />
      </div>
    </div>
  )
}
