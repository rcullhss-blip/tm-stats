export const dynamic = 'force-dynamic'

import { cache } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { createServiceClient } from '@/lib/supabase/service'
import { COURSE_NAME, contactLabel, parseListing } from '@/lib/coach-course'

interface ListedCoach {
  name: string
  club: string | null
  town: string | null
  country: string | null
  contact: string | null
  completed: string     // month and year the course was completed
}

// Coaches who passed the course AND switched their listing on. Only the fields
// they chose to show leave the server. Empty if the table is not installed yet.
const listedCoaches = cache(async (): Promise<ListedCoach[]> => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (createServiceClient() as any).from('coach_course')
      .select('passed_at, listing')
      .eq('listed', true)
      .not('passed_at', 'is', null)
      .order('passed_at', { ascending: true })
      .limit(500)
    if (error || !Array.isArray(data)) return []
    const coaches: ListedCoach[] = []
    for (const row of data as { passed_at: string; listing: unknown }[]) {
      const l = parseListing(row.listing)
      if (!l.displayName) continue
      coaches.push({
        name: l.displayName, club: l.club, town: l.town, country: l.country, contact: l.contact,
        completed: new Date(row.passed_at).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
      })
    }
    const key = (c: ListedCoach) => `${c.country ?? '￿'}|${c.town ?? '￿'}|${c.name}`.toLowerCase()
    return coaches.sort((a, b) => key(a).localeCompare(key(b)))
  } catch {
    return []
  }
})

export async function generateMetadata(): Promise<Metadata> {
  const coaches = await listedCoaches()
  return {
    title: 'Golf Coaches Who Use TM Stats | Find a Coach',
    description:
      'Golf coaches who coach with Strokes Gained and stats in TM Stats and have completed the TM Stats Coach course. Each coach chooses to be listed.',
    alternates: { canonical: '/coaches' },
    // Nothing to find here until a coach is listed, so search engines are asked to wait
    robots: coaches.length > 0 ? { index: true, follow: true } : { index: false, follow: true },
  }
}

const card = { backgroundColor: '#1A1D27', border: '1px solid #2E3247' } as const

// Public directory of coaches who completed the TM Stats Coach course and chose to be listed.
export default async function CoachesPage() {
  const coaches = await listedCoaches()

  return (
    <div className="max-w-lg mx-auto px-6 py-12">
      <p className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: '#CC2222' }}>
        Coaches
      </p>
      <h1 className="text-3xl font-bold mb-4" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>
        Coaches who use TM Stats
      </h1>
      <p className="text-base leading-relaxed mb-8" style={{ color: '#9A9DB0' }}>
        These coaches work with their players&apos; Strokes Gained and stats in TM Stats, and have completed the {COURSE_NAME}. Every coach here chose to be listed.
      </p>

      {coaches.length === 0 ? (
        <div className="p-5 rounded-2xl" style={card}>
          <h2 className="text-base font-bold mb-2" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>
            No coaches listed yet
          </h2>
          <p className="text-sm mb-4" style={{ color: '#9A9DB0', lineHeight: 1.6 }}>
            This page is new. If you coach golfers and want to be the first name on it, set up your team on TM Stats, take the short coach course and switch your listing on. The course is free and takes about 15 minutes.
          </p>
          <Link href="/coach/course" className="flex items-center justify-center rounded-xl text-sm font-semibold mb-2" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '48px' }}>
            Take the coach course
          </Link>
          <Link href="/signup" className="flex items-center justify-center rounded-xl text-sm" style={{ color: '#F0F0F0', border: '1px solid #2E3247', minHeight: '48px' }}>
            New to TM Stats? Get started
          </Link>
        </div>
      ) : (
        <>
          <ul className="space-y-3">
            {coaches.map((c, i) => {
              const place = [c.town, c.country].filter(Boolean).join(', ')
              return (
                <li key={i} className="p-4 rounded-xl" style={card}>
                  <h2 className="text-base font-bold" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0', overflowWrap: 'anywhere' }}>{c.name}</h2>
                  {c.club && <p className="text-sm mt-0.5" style={{ color: '#F0F0F0', overflowWrap: 'anywhere' }}>{c.club}</p>}
                  {place && <p className="text-sm mt-0.5" style={{ color: '#9A9DB0', overflowWrap: 'anywhere' }}>{place}</p>}
                  <p className="text-xs mt-2" style={{ color: '#9A9DB0' }}>
                    {COURSE_NAME}: completed <span style={{ fontFamily: 'var(--font-dm-mono)' }}>{c.completed}</span>
                  </p>
                  {c.contact && (
                    <a
                      href={c.contact}
                      rel="nofollow noopener noreferrer"
                      target={c.contact.startsWith('mailto:') ? undefined : '_blank'}
                      className="inline-flex items-center text-sm mt-1"
                      style={{ color: '#F0F0F0', textDecoration: 'underline', minHeight: '44px', overflowWrap: 'anywhere' }}
                    >
                      {contactLabel(c.contact)}
                    </a>
                  )}
                </li>
              )
            })}
          </ul>

          <div className="p-5 rounded-2xl mt-8" style={card}>
            <h2 className="text-base font-bold mb-2" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>
              Are you a coach?
            </h2>
            <p className="text-sm mb-4" style={{ color: '#9A9DB0', lineHeight: 1.6 }}>
              Set up your team on TM Stats, take the short coach course and switch your listing on. The course is free and takes about 15 minutes.
            </p>
            <Link href="/coach/course" className="flex items-center justify-center rounded-xl text-sm font-semibold" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '48px' }}>
              Take the coach course
            </Link>
          </div>
        </>
      )}

      <p className="text-xs mt-8" style={{ color: '#9A9DB0', lineHeight: 1.6 }}>
        What the listing means: the coach has completed TM Stats&apos; own short course on coaching with stats. It is not a coaching qualification, and it is not accredited by the PGA or any golf governing body. TM Stats does not check a coach&apos;s qualifications, insurance or safeguarding checks, so please ask the coach about those yourself.
      </p>
    </div>
  )
}
