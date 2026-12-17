export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { sb, getClip } from '@/lib/swings-server'
import { AREA_LABEL } from '@/lib/swings'
import SwingViewer from '@/components/swings/SwingViewer'

export default async function SwingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const clip = await getClip(sb(), id)
  if (!clip || clip.user_id !== user.id) notFound()

  const date = new Date(clip.recorded_on).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  return (
    <div className="px-4 py-6 max-w-lg mx-auto pb-28">
      <Link href="/practice/swings" className="text-sm" style={{ color: '#9A9DB0' }}>← Swing videos</Link>
      <div className="mt-3">
        <SwingViewer
          id={clip.id}
          videoUrl={clip.videoUrl}
          initialDrawings={clip.drawings}
          role="owner"
          coachNote={clip.coach_note}
          coachNoteAt={clip.coach_note_at}
          title={clip.club ?? (clip.area ? AREA_LABEL[clip.area] : 'Swing')}
          subtitle={[date, clip.club && clip.area ? AREA_LABEL[clip.area] : null].filter(Boolean).join(' · ')}
          note={clip.note}
          backHref="/practice/swings"
        />
      </div>
    </div>
  )
}
