export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { sb, swingAccess, listClips } from '@/lib/swings-server'
import { weakestArea } from '@/lib/practice-server'
import { AREA_LABEL } from '@/lib/swings'
import SwingLibrary from '@/components/swings/SwingLibrary'
import { seesNewFeature } from '@/lib/new-features'

export default async function SwingsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const service = sb()
  const access = await swingAccess(service, user.id, user.email)

  if (!seesNewFeature(user.email)) redirect('/practice')
  if (!access.allowed) {
    return (
      <div className="px-4 py-6 max-w-lg mx-auto">
        <Link href="/practice" className="text-sm" style={{ color: '#9A9DB0' }}>← Practice</Link>
        <p className="text-xs font-semibold uppercase tracking-widest mt-4 mb-1" style={{ color: '#CC2222' }}>Elite</p>
        <h1 className="text-2xl font-bold mb-2" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>Swing videos</h1>
        <p className="text-sm mb-4" style={{ color: '#9A9DB0', lineHeight: 1.6 }}>
          Film your swing with your phone and keep it beside your numbers. Watch it in slow motion, draw lines and angles on it, add a shot tracer, and put two swings side by side. If you are on a coach&apos;s team, your coach can draw on it and leave you a note.
        </p>
        <Link href="/upgrade" className="flex items-center justify-center w-full rounded-xl font-semibold text-base" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '52px' }}>See Elite →</Link>
      </div>
    )
  }

  const [{ clips, installed }, weak] = await Promise.all([listClips(service, user.id), weakestArea(user.id).catch(() => null)])
  return (
    <div className="px-4 py-6 max-w-lg mx-auto pb-28">
      <Link href="/practice" className="text-sm" style={{ color: '#9A9DB0' }}>← Practice</Link>
      <h1 className="text-2xl font-bold mt-3 mb-1" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>Swing videos</h1>
      <p className="text-sm mb-4" style={{ color: '#9A9DB0', lineHeight: 1.5 }}>Slow motion, lines, angles, a shot tracer and side by side. Keep up to 20 clips.</p>
      <SwingLibrary
        clips={clips.map(c => ({ id: c.id, thumbUrl: c.thumbUrl, club: c.club, area: c.area, note: c.note, coach_note: c.coach_note, recorded_on: c.recorded_on, drawings: c.drawings }))}
        base="/practice/swings"
        mode="player"
        installed={installed}
        suggestedArea={weak?.category ?? null}
        suggestedWhy={weak ? `Your numbers say ${AREA_LABEL[weak.category].toLowerCase()} costs you most, so it is picked to start with.` : null}
      />
    </div>
  )
}
