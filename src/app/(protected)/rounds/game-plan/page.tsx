export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import type { HoleRow, RoundRow, ShotEntry } from '@/lib/types'
import { calculateHoleSG, handicapToSkillLevel, normalizeSkillLevel, type SkillLevel } from '@/lib/sg-engine'
import { levelPhrase } from '@/lib/level-phrase'
import { hasPro, hasElite } from '@/lib/plan'
import { buildGamePlan, courseKey, fmtAvgToPar, listCourses, type HolePlan, type PlanRoundInput } from '@/lib/game-plan'
import { fmtDate } from '@/lib/report'
import { loadHolesForRounds } from '@/lib/holes-loader'
import PrintButton from '@/components/ui/PrintButton'
import PrintStyles from '@/components/ui/PrintStyles'

// The most recent rounds at a course that go into its plan
const MAX_ROUNDS = 60

const mono = { fontFamily: 'var(--font-dm-mono)' } as const

function toParColor(n: number): string {
  if (n < -0.05) return '#22C55E'
  if (n >= 0.75) return '#EF4444'
  if (n >= 0.4) return '#F59E0B'
  return '#F0F0F0'
}

function sgColor(n: number): string {
  if (Math.abs(n) < 0.05) return '#9A9DB0'
  return n > 0 ? '#22C55E' : '#EF4444'
}

function fmtSg(n: number): string {
  if (Math.abs(n) < 0.05) return '0.0'
  return n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1)
}

const pct = (n: number | null) => (n === null ? '-' : `${Math.round(n)}%`)

function missWords(h: HolePlan): string | null {
  const parts: string[] = []
  if (h.teeMiss) parts.push(`Tee shots usually miss ${h.teeMiss}`)
  if (h.greenMiss) {
    const where = h.greenMiss === 'short' || h.greenMiss === 'long' ? `finish ${h.greenMiss}` : `miss ${h.greenMiss}`
    parts.push(`${parts.length ? 'shots into the green' : 'Shots into the green'} usually ${where}`)
  }
  return parts.length ? `${parts.join(', ')}.` : null
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-4 py-6 max-w-lg mx-auto print-sheet">
      <PrintStyles />
      <Link href="/rounds" className="no-print inline-flex items-center text-sm mb-2" style={{ color: '#9A9DB0', minHeight: '44px' }}>
        ‹ Rounds
      </Link>
      {children}
    </div>
  )
}

function HeadlineCard({ title, color, holes, empty }: { title: string; color: string; holes: HolePlan[]; empty: string }) {
  return (
    <div className="p-4 rounded-xl mb-4" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
      <p className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color }}>{title}</p>
      {holes.length === 0 ? (
        <p className="text-sm" style={{ color: '#9A9DB0' }}>{empty}</p>
      ) : (
        <div className="space-y-3">
          {holes.map(h => (
            <div key={h.holeNumber} className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold" style={{ color: '#F0F0F0' }}>
                  Hole {h.holeNumber} <span className="font-normal" style={{ color: '#9A9DB0' }}>· Par {h.par}</span>
                </p>
                <p className="text-xs mt-0.5" style={{ color: '#9A9DB0' }}>
                  {h.plan ?? `Average ${h.avgScore.toFixed(1)} over ${h.plays} rounds.`}
                </p>
              </div>
              <span className="text-lg font-semibold shrink-0" style={{ ...mono, color: toParColor(h.avgToPar) }}>
                {fmtAvgToPar(h.avgToPar)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide" style={{ color: '#9A9DB0' }}>{label}</p>
      <p className="text-sm" style={{ ...mono, color: '#F0F0F0' }}>{value}</p>
    </div>
  )
}

export default async function GamePlanPage({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { course: courseParam } = await searchParams

  const [{ data: profile }, { data: roundsRaw }] = await Promise.all([
    supabase.from('users').select('handicap, sg_baseline, subscription_status').eq('id', user.id).single(),
    supabase.from('rounds').select('*').eq('user_id', user.id).order('date', { ascending: false }).order('created_at', { ascending: false }),
  ])

  const isPro = hasPro(profile?.subscription_status)
  const isElite = hasElite(profile?.subscription_status)
  const skillLevel: SkillLevel = normalizeSkillLevel(profile?.sg_baseline) ?? handicapToSkillLevel(profile?.handicap ?? null)

  // Rounds still waiting for their stats have no fairways, greens or putts yet
  const roundList: RoundRow[] = (roundsRaw ?? []).filter((r: RoundRow) => !r.stats_pending)
  const courses = listCourses(roundList.map(r => ({ courseName: r.course_name, date: r.date })))

  if (courses.length === 0) {
    return (
      <Shell>
        <h1 className="text-2xl font-bold mb-6" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>Course game plan</h1>
        <div className="text-center py-12 px-4 rounded-xl" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
          <h2 className="text-lg font-semibold mb-2" style={{ color: '#F0F0F0' }}>Two rounds at the same course</h2>
          <p className="text-sm mb-6" style={{ color: '#9A9DB0' }}>
            Your game plan appears once you have logged two rounds at the same course. It shows which holes cost you shots, which ones you score on, and what to do about each.
          </p>
          <Link href="/rounds/new" className="inline-flex items-center px-6 rounded-xl font-semibold" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '48px' }}>
            Log a round
          </Link>
        </div>
      </Shell>
    )
  }

  const course = courses.find(c => c.key === courseKey(courseParam)) ?? courses[0]
  const courseRounds = roundList.filter(r => courseKey(r.course_name) === course.key).slice(0, MAX_ROUNDS)
  const holesRaw = await loadHolesForRounds(supabase, courseRounds.map(r => r.id))

  const holesMap = new Map<string, HoleRow[]>()
  for (const h of holesRaw) {
    if (!holesMap.has(h.round_id)) holesMap.set(h.round_id, [])
    holesMap.get(h.round_id)!.push(h)
  }

  let fullRounds = 0
  const planRounds: PlanRoundInput[] = courseRounds
    .filter(r => (holesMap.get(r.id)?.length ?? 0) > 0)
    .map(r => {
      const full = r.input_mode === 'full'
      if (full) fullRounds++
      return {
        id: r.id,
        date: r.date,
        courseName: r.course_name,
        holes: (holesMap.get(r.id) ?? []).map(h => {
          const shots = Array.isArray(h.shots) ? (h.shots as unknown as ShotEntry[]) : null
          // Strokes Gained is Pro, the same as on the stats page
          const sg = isPro && full && shots ? calculateHoleSG(h.hole_number, h.par, shots, skillLevel) : null
          return {
            holeNumber: h.hole_number,
            par: h.par,
            score: h.score,
            fir: h.par === 3 ? null : h.fir,
            gir: h.gir,
            putts: h.putts,
            sg: sg ? { offTee: sg.sgOffTee, approach: sg.sgApproach, aroundGreen: sg.sgAroundGreen, putting: sg.sgPutt, total: sg.sgTotal } : null,
            // Where shots finished is Elite, the same as shot patterns
            shots: isElite ? shots : null,
          }
        }),
      }
    })

  const plan = buildGamePlan(planRounds)
  const thinHoles = plan.holes.filter(h => !h.enoughData).length

  return (
    <Shell>
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>Course game plan</h1>
          <p className="text-sm mt-1" style={{ color: '#9A9DB0' }}>
            {course.name} · {plan.rounds} round{plan.rounds !== 1 ? 's' : ''}
            {plan.lastPlayed ? ` · last played ${fmtDate(plan.lastPlayed)}` : ''}
          </p>
        </div>
      </div>

      {courses.length > 1 && (
        <div className="no-print flex flex-wrap gap-2 mb-4">
          {courses.map(c => {
            const on = c.key === course.key
            return (
              <Link
                key={c.key}
                href={`/rounds/game-plan?course=${encodeURIComponent(c.key)}`}
                className="px-3 rounded-lg text-sm font-medium inline-flex items-center"
                style={{
                  minHeight: '44px',
                  backgroundColor: on ? '#CC2222' : '#1A1D27',
                  color: on ? '#F0F0F0' : '#9A9DB0',
                  border: `1px solid ${on ? '#CC2222' : '#2E3247'}`,
                }}
              >
                {c.name} <span className="ml-1.5 text-xs" style={mono}>{c.rounds}</span>
              </Link>
            )
          })}
        </div>
      )}

      {plan.holes.length === 0 ? (
        <div className="p-4 rounded-xl" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
          <p className="text-sm" style={{ color: '#9A9DB0' }}>No hole scores saved for these rounds yet.</p>
        </div>
      ) : (
        <>
          <div className="no-print mb-4">
            <PrintButton label="Print for the bag or save as PDF" />
          </div>

          {/* ── On screen ─────────────────────────────────────────────── */}
          <div className="no-print">
            <HeadlineCard title="Costing you most" color="#CC2222" holes={plan.costly} empty="No hole is playing over par for you here. Nothing to fix." />
            <HeadlineCard title="Where you score best" color="#22C55E" holes={plan.scoring} empty="Play a few more rounds here and your best holes will show." />

            {!isPro && fullRounds > 0 && (
              <div className="mb-4 p-4 rounded-xl" style={{ backgroundColor: '#1A1D27', border: '1px solid #CC222240' }}>
                <p className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: '#CC2222' }}>Strokes Gained by hole · Pro</p>
                <p className="text-sm font-semibold mb-1" style={{ color: '#F0F0F0' }}>See which shot costs you on each hole</p>
                <p className="text-xs mb-3" style={{ color: '#9A9DB0' }}>
                  Pro adds Strokes Gained to every hole here: tee shot, approach, short game and putting, from your shot by shot rounds.
                </p>
                <Link href="/upgrade" className="inline-flex items-center px-4 rounded-lg text-xs font-semibold" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '44px' }}>
                  See Pro
                </Link>
              </div>
            )}

            <h2 className="text-sm font-semibold uppercase tracking-wide mt-6 mb-3" style={{ color: '#9A9DB0' }}>Hole by hole</h2>
            {plan.hasSG && (
              <p className="text-xs mb-3" style={{ color: '#9A9DB0' }}>
                Strokes Gained is the average per play against {levelPhrase(skillLevel)}. Plus is better.{thinHoles === plan.holes.length ? ' Each hole gets its own plan line after three rounds on it.' : ''}
              </p>
            )}
            <div className="space-y-3">
              {plan.holes.map(h => {
                const miss = missWords(h)
                return (
                  <div key={h.holeNumber} className="p-4 rounded-xl" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-base font-semibold" style={{ color: '#F0F0F0' }}>
                        Hole {h.holeNumber} <span className="text-sm font-normal" style={{ color: '#9A9DB0' }}>· Par {h.par}</span>
                      </p>
                      <div className="text-right">
                        <span className="text-xl font-semibold" style={{ ...mono, color: toParColor(h.avgToPar) }}>{fmtAvgToPar(h.avgToPar)}</span>
                        <p className="text-[11px]" style={{ color: '#9A9DB0' }}>average to par</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-x-3 gap-y-3">
                      <Stat label="Rounds" value={String(h.plays)} />
                      <Stat label="Best" value={String(h.best)} />
                      <Stat label="Worst" value={String(h.worst)} />
                      <Stat label="Fairways" value={h.par === 3 ? '-' : pct(h.firPct)} />
                      <Stat label="Greens" value={pct(h.girPct)} />
                      <Stat label="Putts" value={h.avgPutts === null ? '-' : h.avgPutts.toFixed(1)} />
                    </div>
                    {h.sg && (
                      <div className="grid grid-cols-4 gap-2 mt-3 pt-3" style={{ borderTop: '1px solid #2E3247' }}>
                        {([['Tee', h.sg.offTee, h.par === 3], ['Approach', h.sg.approach, false], ['Short', h.sg.aroundGreen, false], ['Putting', h.sg.putting, false]] as const).map(([label, v, na]) => (
                          <div key={label}>
                            <p className="text-[11px] uppercase tracking-wide" style={{ color: '#9A9DB0' }}>{label}</p>
                            <p className="text-sm" style={{ ...mono, color: na ? '#9A9DB0' : sgColor(v) }}>{na ? '-' : fmtSg(v)}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    {miss && <p className="text-xs mt-3" style={{ color: '#9A9DB0' }}>{miss}</p>}
                    {!h.enoughData ? (
                      // When no hole has a plan yet, one note above says so instead of 18 of these
                      thinHoles === plan.holes.length ? null : <p className="text-xs mt-3" style={{ color: '#9A9DB0' }}>Not enough rounds yet for a plan on this hole.</p>
                    ) : h.plan ? (
                      <p className="text-sm mt-3 pl-3" style={{ color: '#F0F0F0', borderLeft: '3px solid #CC2222' }}>{h.plan}</p>
                    ) : null}
                  </div>
                )
              })}
            </div>
            {thinHoles > 0 && (
              <p className="text-xs mt-4" style={{ color: '#9A9DB0' }}>
                A hole gets a plan after three rounds on it. The plan lines come straight from your numbers.
              </p>
            )}
          </div>

          {/* ── On paper: one sheet for the bag ───────────────────────── */}
          <div className="print-only">
            {(plan.costly.length > 0 || plan.scoring.length > 0) && (
              <p style={{ fontSize: '11px', margin: '6px 0 8px' }}>
                {plan.costly.length > 0 && <>Costing most: {plan.costly.map(h => `${h.holeNumber} (${fmtAvgToPar(h.avgToPar)})`).join(', ')}. </>}
                {plan.scoring.length > 0 && <>Scoring best: {plan.scoring.map(h => `${h.holeNumber} (${fmtAvgToPar(h.avgToPar)})`).join(', ')}.</>}
              </p>
            )}
            <table>
              <thead>
                <tr>
                  <th>Hole</th><th>Par</th><th>Avg</th><th>Best</th><th>Fwy</th><th>Green</th><th>Putts</th><th>Plan</th>
                </tr>
              </thead>
              <tbody>
                {plan.holes.map(h => (
                  <tr key={h.holeNumber}>
                    <td style={mono}>{h.holeNumber}</td>
                    <td style={mono}>{h.par}</td>
                    <td style={mono}>{fmtAvgToPar(h.avgToPar)}</td>
                    <td style={mono}>{h.best}</td>
                    <td style={mono}>{h.par === 3 ? '-' : pct(h.firPct)}</td>
                    <td style={mono}>{pct(h.girPct)}</td>
                    <td style={mono}>{h.avgPutts === null ? '-' : h.avgPutts.toFixed(1)}</td>
                    <td>{!h.enoughData ? (thinHoles === plan.holes.length ? '' : 'Not enough rounds yet.') : h.plan ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="print-muted" style={{ fontSize: '9px', marginTop: '6px' }}>
              Avg is your average score to par on the hole. TM Stats, tmstatsgolf.com
            </p>
          </div>
        </>
      )}
    </Shell>
  )
}
