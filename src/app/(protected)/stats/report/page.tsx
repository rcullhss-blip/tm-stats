export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import type { HoleRow, RoundRow, ShotEntry } from '@/lib/types'
import { calculateRoundSG, handicapToSkillLevel, normalizeSkillLevel, SKILL_LEVEL_LABELS, type SkillLevel } from '@/lib/sg-engine'
import { hasPro } from '@/lib/plan'
import { bandForLevel } from '@/lib/seo-stats'
import { loadHolesForRounds } from '@/lib/holes-loader'
import {
  AREA_LABELS, PERIODS, areaReport, filterRounds, fmtAvgToPar, fmtDate, fmtToPar, halvesSentence, isCompetitive,
  parsePeriod, periodTitle, sgPhrase, shareLines, yearSummary, type ReportPeriod, type ReportRound,
} from '@/lib/report'
import ReportRadar from '@/components/stats/ReportRadar'
import ShareSummary from '@/components/stats/ShareSummary'
import PrintButton from '@/components/ui/PrintButton'
import PrintStyles from '@/components/ui/PrintStyles'

// The most rounds one report reads. Newest first, so "all time" on a very long
// history covers the latest 300.
const MAX_ROUNDS = 300

const mono = { fontFamily: 'var(--font-dm-mono)' } as const
const card = { backgroundColor: '#1A1D27', border: '1px solid #2E3247' } as const

function sgColor(n: number): string {
  if (Math.abs(n) < 0.05) return '#9A9DB0'
  return n > 0 ? '#22C55E' : '#EF4444'
}

function fmtSg(n: number): string {
  if (Math.abs(n) < 0.05) return '0.0'
  return n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1)
}

function Line({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3" style={{ borderTop: '1px solid #2E3247' }}>
      <p className="text-sm" style={{ color: '#9A9DB0' }}>{label}</p>
      <div className="text-right min-w-0">
        <p className="text-sm font-semibold" style={{ ...mono, color: '#F0F0F0' }}>{value}</p>
        {note && <p className="text-xs mt-0.5" style={{ color: '#9A9DB0' }}>{note}</p>}
      </div>
    </div>
  )
}

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ period?: string; comp?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const params = await searchParams
  const period: ReportPeriod = parsePeriod(params.period)
  const compOnly = params.comp === '1'
  const today = new Date().toISOString().slice(0, 10)
  const year = Number(today.slice(0, 4))

  const [{ data: profile }, { data: roundsRaw }] = await Promise.all([
    supabase.from('users').select('handicap, sg_baseline, subscription_status').eq('id', user.id).single(),
    supabase.from('rounds').select('*').eq('user_id', user.id).order('date', { ascending: false }).order('created_at', { ascending: false }).limit(MAX_ROUNDS + 50),
  ])

  const isPro = hasPro(profile?.subscription_status)
  const skillLevel: SkillLevel = normalizeSkillLevel(profile?.sg_baseline) ?? handicapToSkillLevel(profile?.handicap ?? null)
  const levelLabel = SKILL_LEVEL_LABELS[skillLevel].replace(/\u2013/g, ' to ')

  // A round still waiting for its stats has scores but no fairways, greens or
  // putts, so it is left out, the same as on the stats page.
  const allRounds: RoundRow[] = (roundsRaw ?? []).filter((r: RoundRow) => !r.stats_pending)

  // Narrow to the rounds this report can use before asking for their holes.
  // "Last 10" takes a few spare in case a round has no holes saved.
  let candidates = compOnly ? allRounds.filter(r => isCompetitive(r.round_type)) : allRounds
  if (period === 'thisYear') candidates = candidates.filter(r => r.date.slice(0, 4) === String(year))
  if (period === 'lastYear') candidates = candidates.filter(r => r.date.slice(0, 4) === String(year - 1))
  if (period === 'last10') candidates = candidates.slice(0, 15)
  candidates = candidates.slice(0, MAX_ROUNDS)

  const holesRaw = candidates.length > 0 ? await loadHolesForRounds(supabase, candidates.map(r => r.id)) : []
  const holesMap = new Map<string, HoleRow[]>()
  for (const h of holesRaw) {
    if (!holesMap.has(h.round_id)) holesMap.set(h.round_id, [])
    holesMap.get(h.round_id)!.push(h)
  }

  let fullRounds = 0
  const reportRounds: ReportRound[] = candidates.map(r => {
    const holes = holesMap.get(r.id) ?? []
    const full = r.input_mode === 'full' && holes.length > 0
    // Strokes Gained across rounds is Pro, the same as on the stats page
    const sg = isPro && full
      ? calculateRoundSG(holes.map(h => ({ holeNumber: h.hole_number, par: h.par as 3 | 4 | 5, shots: h.shots as ShotEntry[] | null })), skillLevel)
      : null
    return {
      id: r.id,
      date: r.date,
      courseName: r.course_name,
      roundType: r.round_type,
      holes: holes.map(h => ({
        holeNumber: h.hole_number,
        par: h.par,
        score: h.score,
        fir: h.par === 3 ? null : h.fir,
        gir: h.gir,
        putts: h.putts,
        upAndDown: h.up_and_down,
      })),
      sg: sg ? { total: sg.sgTotal, offTee: sg.sgOffTee, approach: sg.sgApproach, aroundGreen: sg.sgAroundGreen, putting: sg.sgPutt } : null,
    }
  })

  const rounds = filterRounds(reportRounds, period, compOnly, today)
  const usedIds = new Set(rounds.map(r => r.id))
  for (const r of candidates) if (usedIds.has(r.id) && r.input_mode === 'full') fullRounds++

  const area = areaReport(rounds, bandForLevel(skillLevel))
  const y = yearSummary(rounds)
  const title = periodTitle(period, today)
  const isYear = period === 'thisYear' || period === 'lastYear'
  const href = (p: ReportPeriod, comp: boolean) => `/stats/report?period=${p}${comp ? '&comp=1' : ''}`

  return (
    <div className="px-4 py-6 max-w-lg mx-auto print-sheet">
      <PrintStyles />
      <Link href="/stats" className="no-print inline-flex items-center text-sm mb-2" style={{ color: '#9A9DB0', minHeight: '44px' }}>
        ‹ Stats
      </Link>
      <h1 className="text-2xl font-bold" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>
        {compOnly ? 'Tournament report' : 'Report'}
      </h1>
      <p className="text-sm mt-1 mb-4" style={{ color: '#9A9DB0' }}>
        {title}{compOnly ? ' · tournament and competition rounds' : ''} · {rounds.length} round{rounds.length !== 1 ? 's' : ''}
      </p>

      {/* ── Period and round type ─────────────────────────────────────── */}
      <div className="no-print">
        <div className="grid grid-cols-4 gap-2 mb-2">
          {PERIODS.map(p => {
            const on = p.value === period
            return (
              <Link
                key={p.value}
                href={href(p.value, compOnly)}
                className="rounded-lg text-xs font-medium flex items-center justify-center text-center px-1"
                style={{ minHeight: '44px', backgroundColor: on ? '#CC2222' : '#1A1D27', color: on ? '#F0F0F0' : '#9A9DB0', border: `1px solid ${on ? '#CC2222' : '#2E3247'}` }}
              >
                {p.label}
              </Link>
            )
          })}
        </div>
        <div className="grid grid-cols-2 gap-2 mb-4">
          {([[false, 'All rounds'], [true, 'Tournaments only']] as const).map(([comp, label]) => {
            const on = comp === compOnly
            return (
              <Link
                key={label}
                href={href(period, comp)}
                className="rounded-lg text-xs font-medium flex items-center justify-center"
                style={{ minHeight: '44px', backgroundColor: on ? '#22263A' : '#1A1D27', color: on ? '#F0F0F0' : '#9A9DB0', border: `1px solid ${on ? '#9A9DB0' : '#2E3247'}` }}
              >
                {label}
              </Link>
            )
          })}
        </div>
      </div>

      {rounds.length === 0 ? (
        <div className="text-center py-12 px-4 rounded-xl" style={card}>
          <h2 className="text-lg font-semibold mb-2" style={{ color: '#F0F0F0' }}>No rounds here yet</h2>
          <p className="text-sm mb-6" style={{ color: '#9A9DB0' }}>
            {compOnly
              ? 'No tournament or competition rounds in this period. Set the round type when you log a round and it will show up here.'
              : 'No rounds in this period. Try another period, or log a round.'}
          </p>
          <Link href="/rounds/new" className="no-print inline-flex items-center px-6 rounded-xl font-semibold" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '48px' }}>
            Log a round
          </Link>
        </div>
      ) : (
        <>
          <div className="no-print mb-4">
            <PrintButton />
          </div>

          {/* ── Area report ───────────────────────────────────────────── */}
          <div className="p-4 rounded-xl mb-4 avoid-break" style={card}>
            <p className="text-xs font-semibold uppercase tracking-widest mb-1" style={{ color: '#9A9DB0' }}>Area report</p>

            {area.kind === 'sg' && (
              <>
                <p className="text-xs mb-2" style={{ color: '#9A9DB0' }}>
                  Strokes Gained a round against {levelLabel}, from {area.rounds} shot by shot rounds. The dashed ring is your level. Outside it you gain shots, inside it you lose them.
                </p>
                <ReportRadar points={area.areas.map(a => ({ area: a.label, value: a.perRound }))} />
                <div className="grid grid-cols-4 gap-2 mt-2 mb-4">
                  {area.areas.map(a => (
                    <div key={a.key} className="text-center">
                      <p className="text-[11px]" style={{ color: '#9A9DB0' }}>{a.label}</p>
                      <p className="text-sm font-semibold" style={{ ...mono, color: sgColor(a.perRound) }}>{fmtSg(a.perRound)}</p>
                    </div>
                  ))}
                </div>
                <p className="text-sm mb-2" style={{ color: '#F0F0F0' }}>
                  <span className="font-semibold" style={{ color: '#22C55E' }}>Strongest:</span>{' '}
                  {area.strongest.label.toLowerCase()}, {sgPhrase(area.strongest.perRound)}{area.strongest.perRound < -0.05 ? '. It is still the part of your game losing the fewest' : ''}.
                </p>
                <p className="text-sm" style={{ color: '#F0F0F0' }}>
                  <span className="font-semibold" style={{ color: '#F59E0B' }}>Weakest:</span>{' '}
                  {area.weakest.label.toLowerCase()}, {sgPhrase(area.weakest.perRound)}{area.weakest.perRound > 0.05 ? '. Even your weakest area is ahead of your level' : ''}.
                </p>
              </>
            )}

            {area.kind === 'basic' && (
              <>
                <p className="text-xs mb-3" style={{ color: '#9A9DB0' }}>
                  Your numbers against a typical golfer at {levelLabel}.
                </p>
                <div className="space-y-3 mb-4">
                  {area.figures.map(f => {
                    const you = f.unit === '%' ? `${Math.round(f.you)}%` : f.you.toFixed(1)
                    const level = f.unit === '%' ? `${Math.round(f.level)}%` : f.level.toFixed(1)
                    const ahead = f.edge > 0.02
                    const behind = f.edge < -0.02
                    return (
                      <div key={f.key} className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm" style={{ color: '#F0F0F0' }}>{f.label}</p>
                          <p className="text-xs" style={{ color: '#9A9DB0' }}>Your level: <span style={mono}>{level}</span></p>
                        </div>
                        <p className="text-lg font-semibold" style={{ ...mono, color: ahead ? '#22C55E' : behind ? '#F59E0B' : '#F0F0F0' }}>{you}</p>
                      </div>
                    )
                  })}
                </div>
                {area.strongest && area.weakest && area.strongest.key !== area.weakest.key && (
                  <>
                    <p className="text-sm mb-2" style={{ color: '#F0F0F0' }}>
                      <span className="font-semibold" style={{ color: '#22C55E' }}>Strongest:</span>{' '}
                      {area.strongest.label.toLowerCase()}{area.strongest.edge > 0.02 ? ', ahead of your level' : ', closest to your level'}.
                    </p>
                    <p className="text-sm" style={{ color: '#F0F0F0' }}>
                      <span className="font-semibold" style={{ color: '#F59E0B' }}>Weakest:</span>{' '}
                      {area.weakest.label.toLowerCase()}{area.weakest.edge < -0.02 ? ', furthest behind your level' : ', and still ahead of your level'}.
                    </p>
                  </>
                )}
                {isPro && (
                  <p className="text-xs mt-3" style={{ color: '#9A9DB0' }}>
                    The Strokes Gained spider chart appears once this period has 2 shot by shot rounds. It has {fullRounds}.
                  </p>
                )}
              </>
            )}

            {area.kind === 'none' && (
              <p className="text-sm mt-2" style={{ color: '#9A9DB0' }}>
                Not enough holes in this period for an area report yet. Nine holes with fairways, greens and putts is enough to start.
              </p>
            )}
          </div>

          {!isPro && (
            <div className="no-print mb-4 p-4 rounded-xl" style={{ backgroundColor: '#1A1D27', border: '1px solid #CC222240' }}>
              <p className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: '#CC2222' }}>Strokes Gained report · Pro</p>
              <p className="text-sm font-semibold mb-1" style={{ color: '#F0F0F0' }}>
                Which part of your game wins and loses you shots?
              </p>
              <p className="text-xs mb-3" style={{ color: '#9A9DB0' }}>
                Pro draws your four Strokes Gained areas on one chart against golfers of your level: off the tee, approach, short game and putting, with your best Strokes Gained round of the period.
              </p>
              <Link href="/upgrade" className="inline-flex items-center px-4 rounded-lg text-xs font-semibold" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '44px' }}>
                See Pro
              </Link>
            </div>
          )}

          {/* ── Year in golf ──────────────────────────────────────────── */}
          <div className="p-4 rounded-xl mb-4" style={card}>
            <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#9A9DB0' }}>
              {isYear ? 'Your year in golf' : 'Your golf in numbers'}
            </p>
            <p className="text-lg font-semibold mt-1 mb-3" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>
              {title}{compOnly ? ', tournaments' : ''}
            </p>

            <div className="grid grid-cols-2 gap-3 mb-1">
              <div className="p-3 rounded-lg" style={{ backgroundColor: '#22263A' }}>
                <p className="text-2xl font-semibold" style={{ ...mono, color: '#F0F0F0' }}>{y.rounds}</p>
                <p className="text-xs" style={{ color: '#9A9DB0' }}>round{y.rounds !== 1 ? 's' : ''} played</p>
              </div>
              <div className="p-3 rounded-lg" style={{ backgroundColor: '#22263A' }}>
                <p className="text-2xl font-semibold" style={{ ...mono, color: '#F0F0F0' }}>{y.holesPlayed}</p>
                <p className="text-xs" style={{ color: '#9A9DB0' }}>holes played</p>
              </div>
            </div>

            <div className="mt-3">
              {y.scoring && (
                <Line
                  label="Scoring average"
                  value={`${y.scoring.avgGross.toFixed(1)} (${fmtAvgToPar(y.scoring.avgToPar)})`}
                  note={`${y.scoring.rounds} ${y.scoring.length}-hole round${y.scoring.rounds !== 1 ? 's' : ''}`}
                />
              )}
              {y.bestRound && (
                <Line
                  label="Best round"
                  value={`${y.bestRound.score} (${fmtToPar(y.bestRound.toPar)})`}
                  note={`${y.bestRound.course}, ${fmtDate(y.bestRound.date)}${y.bestRound.length === 9 ? ', 9 holes' : ''}`}
                />
              )}
              {y.mostPlayedCourse && (
                <Line label="Most played course" value={y.mostPlayedCourse.name} note={`${y.mostPlayedCourse.rounds} rounds`} />
              )}
              {y.birdiesOrBetter > 0 && (
                <Line
                  label="Birdies or better"
                  value={String(y.birdiesOrBetter)}
                  note={y.eagles > 0 ? `including ${y.eagles} eagle${y.eagles !== 1 ? 's' : ''} or better` : undefined}
                />
              )}
              {y.longestParRun >= 3 && (
                <Line label="Longest run at par or better" value={`${y.longestParRun} holes`} />
              )}
              {y.bestSgRound && (
                <Line
                  label="Best Strokes Gained round"
                  value={fmtSg(y.bestSgRound.total)}
                  note={`${y.bestSgRound.course}, ${fmtDate(y.bestSgRound.date)}${y.bestSgRound.carriedBy ? `. Carried by ${AREA_LABELS[y.bestSgRound.carriedBy].toLowerCase()} (${fmtSg(y.bestSgRound.carriedValue)})` : ''}`}
                />
              )}
              {y.putts && (
                <Line label="Total putts" value={String(y.putts.total)} note={`${y.putts.per18.toFixed(1)} a round`} />
              )}
              {y.busiestMonth && (
                <Line label="Busiest month" value={y.busiestMonth.label} note={`${y.busiestMonth.rounds} rounds`} />
              )}
            </div>
            {y.halves && (
              <p className="text-sm pt-3" style={{ color: '#F0F0F0', borderTop: '1px solid #2E3247' }}>
                {halvesSentence(y.halves)}
              </p>
            )}
          </div>

          <ShareSummary lines={shareLines(title, y, area, compOnly)} />

          <p className="print-only print-muted" style={{ fontSize: '9px', marginTop: '6px' }}>
            TM Stats, tmstatsgolf.com. Printed {fmtDate(today)}.
          </p>
        </>
      )}
    </div>
  )
}
