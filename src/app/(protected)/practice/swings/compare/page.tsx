export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { sb, getClip, type SwingClip } from '@/lib/swings-server'
import { AREA_LABEL } from '@/lib/swings'
import SwingCompare from '@/components/swings/SwingCompare'

const label = (c: SwingClip) => `${c.club ?? (c.area ? AREA_LABEL[c.area] : 'Swing')}, ${new Date(c.recorded_on).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ a?: string; b?: string }> }) {
  const { a, b } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const service = sb()
  const [ca, cb] = await Promise.all([getClip(service, a ?? ''), getClip(service, b ?? '')])
  if (!ca || !cb || ca.user_id !== user.id || cb.user_id !== user.id) notFound()
  return (
    <div className="px-4 py-6 max-w-3xl mx-auto pb-28">
      <Link href="/practice/swings" className="text-sm" style={{ color: '#9A9DB0' }}>← Swing videos</Link>
      <h1 className="text-xl font-bold mt-3 mb-2" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>Side by side</h1>
      <SwingCompare a={{ videoUrl: ca.videoUrl, drawings: ca.drawings, label: label(ca) }} b={{ videoUrl: cb.videoUrl, drawings: cb.drawings, label: label(cb) }} />
    </div>
  )
}
