export const dynamic = 'force-dynamic'
import Link from 'next/link'

import { createClient } from '@/lib/supabase/server'
import type { HoleRow, RoundRow, ShotEntry } from '@/lib/types'
import { calculateRoundSG, handicapToSkillLevel, normalizeSkillLevel, SKILL_LEVEL_LABELS, type SkillLevel } from '@/lib/sg-engine'
import StatsView, { type RoundDataPoint, type SGBand } from '@/components/stats/StatsView'
import GameLevelCard, { type CategoryForm } from '@/components/stats/GameLevelCard'
import { bandsForRound, rankBands, bestAndWorst, biggestLeaks } from '@/lib/sg-bands'
import GoalCard from '@/components/stats/GoalCard'
import { parseGoal } from '@/lib/goal'
import { hasPro, hasElite } from '@/lib/plan'
import ShotPatterns from '@/components/stats/ShotPatterns'
import { buildShotPatterns } from '@/lib/shot-patterns'
import { bandForLevel } from '@/lib/seo-stats'
import { pooledHandicapLevels } from '@/lib/handicap-level'

export default async function StatsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null

  const { data: profile } = await supabase
    .from('users')
    .select('*')
    .eq('id', user.id)
    .single()

  const skillLevel: SkillLevel = normalizeSkillLevel(profile?.sg_baseline) ?? handicapToSkillLevel(profile?.handicap ?? null)
  const isPro = hasPro(profile?.subscription_status)
  const isElite = hasElite(profile?.subscription_status)

  const { data: roundsRaw } = await supabase
    .from('rounds')
    .select('*')
    .eq('user_id', user.id)
    .order('date', { ascending: false })
    .limit(50)

  // A round still waiting for its stats has scores but no fairways, greens or
  // putts, so it is left out of every average here until the stats are added.
  const roundList: RoundRow[] = (roundsRaw ?? []).filter((r: RoundRow) => !r.stats_pending)

  if (roundList.length === 0) {
    return (
      <div className="px-4 py-6 max-w-lg mx-auto">
        <h1 className="text-2xl font-bold mb-2" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>Stats</h1>
        <div className="text-center py-16">
          <h2 className="text-lg font-semibold mb-2" style={{ color: '#F0F0F0' }}>No data yet</h2>
          <p className="text-sm mb-6" style={{ color: '#9A9DB0' }}>Log a few rounds and your stats will appear here.</p>
          <Link href="/rounds/new" className="inline-block px-5 py-3 rounded-xl text-sm font-semibold" style={{ backgroundColor: '#CC2222', color: '#F0F0F0' }}>Log a round</Link>
        </div>
      </div>
    )
  }

  const roundIds = roundList.map(r => r.id)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sbAny = supabase as any
  const [{ data: holesRaw }, { data: handicapHistoryRaw }] = await Promise.all([
    supabase.from('holes').select('*').in('round_id', roundIds),
    sbAny.from('handicap_history').select('handicap, date').eq('user_id', user.id).order('date', { ascending: true }).limit(24),
  ])

  const holesMap = new Map<string, HoleRow[]>()
  for (const h of (holesRaw ?? [])) {
    if (!holesMap.has(h.round_id)) holesMap.set(h.round_id, [])
    holesMap.get(h.round_id)!.push(h)
  }

  // Build per-round data points
  const rounds: RoundDataPoint[] = roundList
    .filter(r => (holesMap.get(r.id)?.length ?? 0) > 0)
    .map(r => {
      const holes = holesMap.get(r.id) ?? []
      const totalPar = r.par_total ?? holes.reduce((s, h) => s + h.par, 0)
      const totalScore = r.score_total ?? holes.reduce((s, h) => s + h.score, 0)

      const firHoles = holes.filter(h => h.par !== 3)
      const firHit = firHoles.filter(h => h.fir === true).length
      const girHit = holes.filter(h => h.gir === true).length
      const putts = holes.reduce((s, h) => s + (h.putts ?? 0), 0)
      const udAttempts = holes.filter(h => h.gir === false).length
      const udMade = holes.filter(h => h.up_and_down === true).length
      const sandAttempts = holes.filter(h => h.sand_save !== null).length
      const sandSaves = holes.filter(h => h.sand_save === true).length

      // SG aggregates/trends are Pro — free users get SG on their first full round only (round detail page)
      const sgResult = isPro && r.input_mode === 'full'
        ? calculateRoundSG(
            holes.map(h => ({ holeNumber: h.hole_number, par: h.par as 3 | 4 | 5, shots: h.shots as ShotEntry[] | null })),
            skillLevel
          )
        : null

      const sgBands: SGBand[] | null = sgResult ? bandsForRound(sgResult) : null

      const eagles = holes.filter(h => h.score <= h.par - 2).length
      const birdies = holes.filter(h => h.score === h.par - 1).length
      const pars = holes.filter(h => h.score === h.par).length
      const bogeys = holes.filter(h => h.score === h.par + 1).length
      const doubles = holes.filter(h => h.score >= h.par + 2).length

      // Mental process % for this round (if tracked)
      const procShots = holes
        .flatMap(h => (Array.isArray(h.shots) ? (h.shots as unknown as ShotEntry[]) : []))
        .filter(s => typeof s.process === 'boolean')
      const processPct = procShots.length > 0
        ? (procShots.filter(s => s.process).length / procShots.length) * 100
        : null

      return {
        id: r.id,
        date: r.date,
        courseName: r.course_name,
        roundType: r.round_type,
        scoreToPar: totalScore - totalPar,
        par: totalPar,
        firPct: firHoles.length > 0 ? (firHit / firHoles.length) * 100 : null,
        girPct: holes.length > 0 ? (girHit / holes.length) * 100 : 0,
        puttsPerHole: holes.length > 0 ? putts / holes.length : 0,
        udPct: udAttempts > 0 ? (udMade / udAttempts) * 100 : null,
        sandSavePct: sandAttempts > 0 ? (sandSaves / sandAttempts) * 100 : null,
        sgTotal: sgResult?.sgTotal ?? null,
        sgOffTee: sgResult?.sgOffTee ?? null,
        sgApproach: sgResult?.sgApproach ?? null,
        sgAroundGreen: sgResult?.sgAroundGreen ?? null,
        sgPutt: sgResult?.sgPutt ?? null,
        sgBands: sgBands ?? null,
        processPct,
        eagles, birdies, pars, bogeys, doubles,
        totalHoles: holes.length,
        counts: { firHoles: firHoles.length, firHit, girHit, putts, udAttempts, udMade, sandAttempts, sandSaves, threePutts: holes.filter(h => (h.putts ?? 0) >= 3).length },
      }
    })

  const sgRoundCount = rounds.filter(r => r.sgTotal !== null).length

  // ── Game level (Pro): handicap each part of the game plays like ─────────────
  // Rounds are newest first. Levels pool the last 20 Strokes Gained rounds.
  const sgRounds = rounds.filter(r => r.sgTotal !== null).slice(0, 20)
  const nSg = sgRounds.length
  const pooled = isPro && nSg > 0
    ? pooledHandicapLevels(sgRounds.map(r =>
        (holesMap.get(r.id) ?? []).map(h => ({ holeNumber: h.hole_number, par: h.par as 3 | 4 | 5, shots: h.shots as ShotEntry[] | null }))
      ))
    : null

  // Trend: recent rounds against the ones before them
  let recentN = 0
  let trendNote: string | null = null
  if (nSg >= 10) { recentN = 5; trendNote = 'Trend compares your last 5 rounds with the 15 before.' }
  else if (nSg >= 4) { recentN = Math.floor(nSg / 2); trendNote = `Trend compares your last ${recentN} rounds with the ${nSg - recentN} before.` }
  else if (nSg > 0) { trendNote = 'Trends appear once you have 4 full tracking rounds.' }

  const avg = (rs: RoundDataPoint[], pick: (r: RoundDataPoint) => number | null) =>
    rs.length > 0 ? rs.reduce((sum, r) => sum + (pick(r) ?? 0), 0) / rs.length : 0
  const category = (key: CategoryForm['key'], label: string, level: number | null, pick: (r: RoundDataPoint) => number | null): CategoryForm => ({
    key, label, level,
    sgPerRound: avg(sgRounds, pick),
    trend: recentN > 0 ? avg(sgRounds.slice(0, recentN), pick) - avg(sgRounds.slice(recentN), pick) : null,
  })
  // One part of the game over one or two rounds is too few shots to put a
  // handicap on (a hot putting day reads as a plus handicap), so the four
  // levels wait for three rounds. The overall level is steady from round one.
  const partLevels = nSg >= 3 ? pooled : null
  if (nSg > 0 && nSg < 3) trendNote = `Handicap levels for each part of your game appear after 3 full tracking rounds. You have ${nSg}.`
  const gameCategories: CategoryForm[] = [
    category('offTee', 'Driving', partLevels?.offTee ?? null, r => r.sgOffTee),
    category('approach', 'Approach', partLevels?.approach ?? null, r => r.sgApproach),
    category('aroundGreen', 'Short game', partLevels?.aroundGreen ?? null, r => r.sgAroundGreen),
    category('putting', 'Putting', partLevels?.putting ?? null, r => r.sgPutt),
  ]

  // Distance bands ranked by Strokes Gained per round
  const rankedBands = rankBands(sgRounds.map(r => r.sgBands))
  const { best: bestBands, worst: worstBands } = bestAndWorst(rankedBands)
  // Biggest leaks look at the last 10 rounds only: what is costing shots now
  const leaks = biggestLeaks(rankBands(sgRounds.slice(0, 10).map(r => r.sgBands)))
  const leakRounds = Math.min(nSg, 10)

  // ── Shot patterns (Elite): every distance band, with where shots finished ───
  const patternBuckets = isElite
    ? buildShotPatterns(
        sgRounds.map(r => ({
          holes: (holesMap.get(r.id) ?? []).map(h => ({ holeNumber: h.hole_number, par: h.par as 3 | 4 | 5, shots: h.shots as ShotEntry[] | null })),
        })),
        skillLevel,
      )
    : []

  // Milestones & streaks — all-time, computed from hole-level data
  const chrono = [...roundList].sort((a, b) => a.date.localeCompare(b.date))
  let longestBogeyFreeRun = 0
  let run = 0
  for (const r of chrono) {
    const hs = [...(holesMap.get(r.id) ?? [])].sort((a, b) => a.hole_number - b.hole_number)
    for (const h of hs) {
      if (h.score <= h.par) {
        run++
        if (run > longestBogeyFreeRun) longestBogeyFreeRun = run
      } else {
        run = 0
      }
    }
  }
  const r18 = rounds.filter(r => r.totalHoles >= 18)
  const milestones = {
    bestToPar: rounds.length > 0 ? Math.min(...rounds.map(r => r.scoreToPar)) : null,
    bestGross18: r18.length > 0 ? Math.min(...r18.map(r => r.scoreToPar + r.par)) : null,
    fewestPutts18: r18.length > 0 ? Math.min(...r18.map(r => Math.round(r.puttsPerHole * r.totalHoles))) : null,
    bestGirPct: rounds.length > 0 ? Math.round(Math.max(...rounds.map(r => r.girPct))) : null,
    mostBirdies: rounds.length > 0 ? Math.max(...rounds.map(r => r.birdies + r.eagles)) : null,
    totalBirdies: rounds.reduce((s, r) => s + r.birdies + r.eagles, 0),
    longestBogeyFreeRun,
    totalRounds: rounds.length,
  }

  return (
    <div className="px-4 py-6 max-w-lg mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>Stats</h1>
        <span className="text-xs px-2 py-1 rounded" style={{ backgroundColor: '#22263A', color: '#9A9DB0' }}>
          {rounds.length} round{rounds.length !== 1 ? 's' : ''}
        </span>
      </div>
      <Link
        href="/stats/report"
        className="flex items-center justify-between gap-3 px-4 rounded-xl mb-6"
        style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247', minHeight: '56px' }}
      >
        <span>
          <span className="block text-sm font-semibold" style={{ color: '#F0F0F0' }}>Reports</span>
          <span className="block text-xs" style={{ color: '#9A9DB0' }}>Area report, tournament report and your year in golf</span>
        </span>
        <span aria-hidden="true" style={{ color: '#9A9DB0' }}>›</span>
      </Link>
      <GameLevelCard
        isPro={isPro}
        roundsUsed={nSg}
        handicap={profile?.handicap ?? null}
        overall={pooled?.total ?? null}
        categories={gameCategories}
        best={bestBands}
        worst={worstBands}
        leaks={leaks}
        leakRounds={leakRounds}
        benchmarkLabel={SKILL_LEVEL_LABELS[skillLevel]}
        trendNote={trendNote}
      />
      {isPro && (
        <GoalCard
          goal={parseGoal((profile as { sg_goal?: unknown } | null)?.sg_goal)}
          current={{
            total: pooled?.total ?? null,
            offTee: partLevels?.offTee ?? null,
            approach: partLevels?.approach ?? null,
            aroundGreen: partLevels?.aroundGreen ?? null,
            putting: partLevels?.putting ?? null,
          }}
          today={new Date().toISOString().slice(0, 10)}
          handicap={profile?.handicap ?? null}
        />
      )}
      <ShotPatterns access={isElite ? 'elite' : isPro ? 'pro' : 'free'} buckets={patternBuckets} rounds={nSg} />
      <StatsView
        rounds={rounds}
        skillLevelLabel={SKILL_LEVEL_LABELS[skillLevel]}
        benchmark={(() => { const b = bandForLevel(skillLevel); return { fir: b.fir, gir: b.gir, putts: b.puttsPerHole } })()}
        isPro={isPro}
        coachPersona={profile?.coach_persona ?? 'club_pro'}
        sgRoundCount={sgRoundCount}
        handicapHistory={(handicapHistoryRaw ?? []).map((h: { date: string; handicap: number }) => ({ date: h.date, handicap: Number(h.handicap) }))}
        handicap={profile?.handicap ?? null}
        milestones={milestones}
      />
    </div>
  )
}
