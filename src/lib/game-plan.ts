/**
 * Course game plan
 *
 * Takes every round a golfer has played at one course and works out, hole by
 * hole, how they score there and what the numbers say to do about it. The plan
 * lines are plain rules on the numbers, not AI.
 *
 * Pure: no database and no Strokes Gained maths in here. The page works out
 * Strokes Gained per hole and hands it in, so this file can be tested alone.
 */

import type { ShotEntry } from './types'

// ─── Inputs ───────────────────────────────────────────────────────────────────

export interface PlanHoleSG {
  offTee: number
  approach: number
  aroundGreen: number
  putting: number
  total: number
}

export interface PlanHoleInput {
  holeNumber: number
  par: number
  score: number
  fir: boolean | null
  gir: boolean | null
  putts: number | null
  // Strokes Gained on this hole, where the round was tracked shot by shot
  sg?: PlanHoleSG | null
  // Only read for where shots finished (ShotEntry.miss)
  shots?: ShotEntry[] | null
}

export interface PlanRoundInput {
  id: string
  date: string
  courseName: string
  holes: PlanHoleInput[]
}

// ─── Courses ──────────────────────────────────────────────────────────────────

/** Same course whatever the capitals or spacing: "Royal  Liverpool " = "royal liverpool". */
export function courseKey(name: string | null | undefined): string {
  return (name ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
}

export interface CourseOption {
  key: string
  name: string     // as written on the most recent round
  rounds: number
  lastPlayed: string
}

/** Courses played at least `minRounds` times, most played first. */
export function listCourses(rounds: Array<{ courseName: string; date: string }>, minRounds = 2): CourseOption[] {
  const map = new Map<string, CourseOption>()
  for (const r of rounds) {
    const key = courseKey(r.courseName)
    if (!key) continue
    const c = map.get(key)
    if (!c) {
      map.set(key, { key, name: r.courseName.trim().replace(/\s+/g, ' '), rounds: 1, lastPlayed: r.date })
    } else {
      c.rounds++
      if (r.date > c.lastPlayed) {
        c.lastPlayed = r.date
        c.name = r.courseName.trim().replace(/\s+/g, ' ')
      }
    }
  }
  return [...map.values()]
    .filter(c => c.rounds >= minRounds)
    .sort((a, b) => b.rounds - a.rounds || b.lastPlayed.localeCompare(a.lastPlayed) || a.name.localeCompare(b.name))
}

// ─── Output ───────────────────────────────────────────────────────────────────

export type MissSide = 'left' | 'right' | 'short' | 'long'

export interface HolePlan {
  holeNumber: number
  par: number
  plays: number
  avgToPar: number
  avgScore: number
  best: number
  worst: number
  // Fairways: par 4s and 5s only. Null on par 3s and when never recorded.
  firHit: number
  firCount: number
  firPct: number | null
  girHit: number
  girCount: number
  girPct: number | null
  avgPutts: number | null
  puttCount: number
  threePutts: number
  doublesOrWorse: number
  // Average Strokes Gained on this hole, from the shot by shot rounds
  sg: PlanHoleSG | null
  sgRounds: number
  // Usual miss, when enough shots have a finish recorded
  teeMiss: MissSide | null
  teeMissShots: number
  greenMiss: MissSide | null
  greenMissShots: number
  // Plain-English plan. Null when the numbers have nothing particular to say.
  plan: string | null
  enoughData: boolean
}

export interface GamePlan {
  rounds: number
  firstPlayed: string | null
  lastPlayed: string | null
  holes: HolePlan[]
  costly: HolePlan[]    // up to three, worst first
  scoring: HolePlan[]   // up to three, best first
  hasSG: boolean
  hasMiss: boolean
}

/** A hole needs this many plays before it gets a plan line. */
export const MIN_PLAYS_FOR_PLAN = 3
/** A hole needs this many plays before it can appear in the headline lists. */
export const MIN_PLAYS_FOR_HEADLINE = 2

// ─── Helpers ──────────────────────────────────────────────────────────────────

function mostCommonPar(plays: PlanHoleInput[]): number {
  // plays arrive newest first, so a tie goes to the most recent card
  const counts = new Map<number, number>()
  for (const p of plays) counts.set(p.par, (counts.get(p.par) ?? 0) + 1)
  let best = plays[0].par
  let bestN = 0
  for (const p of plays) {
    const n = counts.get(p.par) ?? 0
    if (n > bestN) { best = p.par; bestN = n }
  }
  return best
}

interface MissTally { left: number; right: number; short: number; long: number; tracked: number }

const blankTally = (): MissTally => ({ left: 0, right: 0, short: 0, long: 0, tracked: 0 })

/**
 * A miss is stored on the row the ball finished at, so the shot it describes is
 * the last real row before it (penalty rows in between are skipped).
 */
function tallyMisses(par: number, shots: ShotEntry[] | null | undefined, tee: MissTally, green: MissTally) {
  if (!Array.isArray(shots)) return
  for (let i = 0; i < shots.length; i++) {
    const shot = shots[i]
    if (!shot || shot.lieType === 'penalty' || shot.distanceToPin === 0) continue
    let j = i + 1
    while (j < shots.length && shots[j]?.lieType === 'penalty') j++
    const next = shots[j]
    if (!next?.miss || !(next.distanceToPin > 0)) continue
    const { x, y } = next.miss
    if (shot.lieType === 'tee' && par !== 3) {
      // Drives only record a side
      tee.tracked++
      if (x < 0) tee.left++
      if (x > 0) tee.right++
    } else if (shot.lieType !== 'green' && shot.distanceToPin >= 30) {
      // A full shot at the green, including the tee shot on a par 3
      green.tracked++
      if (x < 0) green.left++
      if (x > 0) green.right++
      if (y < 0) green.short++
      if (y > 0) green.long++
    }
  }
}

/** The usual miss: at least 3 recorded, half or more one way and clearly more than the opposite way. */
function usualMiss(t: MissTally, sides: MissSide[]): MissSide | null {
  if (t.tracked < 3) return null
  const opposite: Record<MissSide, MissSide> = { left: 'right', right: 'left', short: 'long', long: 'short' }
  let pick: MissSide | null = null
  for (const s of sides) {
    if (t[s] / t.tracked < 0.5) continue
    if (t[s] < t[opposite[s]] * 1.5) continue
    if (pick === null || t[s] > t[pick]) pick = s
  }
  return pick
}

const times = (n: number) => (n === 1 ? '1 time' : `${n} times`)

/** The plan line for one hole. Rules run in order and the first that fits wins. */
export function planLine(h: Omit<HolePlan, 'plan' | 'enoughData'>): string | null {
  if (h.plays < MIN_PLAYS_FOR_PLAN) return null

  // 1. Already under par here
  if (h.avgToPar < 0) {
    return h.par === 5 ? 'Scoring hole. Keep doing what you do.' : 'You play this one under par. Keep doing what you do.'
  }

  // 2. Tee shot: fairway found less than 4 times in 10 and it is costing shots.
  //    With Strokes Gained on at least 3 plays the tee shot itself must be losing;
  //    without it, the hole must be playing over par.
  if (h.par !== 3 && h.firCount >= 3 && h.firPct !== null && h.firPct < 40) {
    const losing = h.sg && h.sgRounds >= 3 ? h.sg.offTee < 0 : h.avgToPar > 0
    if (losing) {
      const miss = h.teeMiss === 'left' || h.teeMiss === 'right' ? ` and the miss is usually ${h.teeMiss}` : ''
      return `Fairway found ${times(h.firHit)} in ${h.firCount}${miss}. Take the club you hit straightest here.`
    }
  }

  // 3. Three putts on at least 3 plays in 10 (and at least twice)
  if (h.puttCount >= 3 && h.threePutts >= 2 && h.threePutts / h.puttCount >= 0.3) {
    return `Three putts ${times(h.threePutts)} in ${h.puttCount}. Get the first putt close and take your two.`
  }

  // 4. Green rarely hit and the hole plays half a shot or more over par
  if (h.girCount >= 3 && h.girPct !== null && h.girPct < 25 && h.avgToPar >= 0.5) {
    if (h.greenMiss === 'short') {
      return `Green hit ${times(h.girHit)} in ${h.girCount} and most misses finish short. Take one more club.`
    }
    return `Green hit ${times(h.girHit)} in ${h.girCount}. Aim for the middle of the green.`
  }

  // 5. Big numbers: double bogey or worse on a third of plays (and at least twice)
  if (h.doublesOrWorse >= 2 && h.doublesOrWorse / h.plays >= 1 / 3) {
    return `Double bogey or worse ${times(h.doublesOrWorse)} in ${h.plays}. Get the ball back in play first and take bogey at worst.`
  }

  return null
}

// ─── Build ────────────────────────────────────────────────────────────────────

/** rounds: every round at ONE course, newest first. */
export function buildGamePlan(rounds: PlanRoundInput[]): GamePlan {
  const byHole = new Map<number, PlanHoleInput[]>()
  for (const r of rounds) {
    for (const h of r.holes) {
      if (!Number.isFinite(h.holeNumber) || !Number.isFinite(h.score) || !(h.score > 0)) continue
      if (!byHole.has(h.holeNumber)) byHole.set(h.holeNumber, [])
      byHole.get(h.holeNumber)!.push(h)
    }
  }

  const holes: HolePlan[] = []
  for (const [holeNumber, all] of [...byHole.entries()].sort((a, b) => a[0] - b[0])) {
    const par = mostCommonPar(all)
    // A card with a different par for this hole is another layout or a slip of
    // the thumb. It is left out so every figure is against the same par.
    const plays = all.filter(p => p.par === par)
    const n = plays.length
    const scores = plays.map(p => p.score)
    const total = scores.reduce((s, x) => s + x, 0)

    const firPlays = par === 3 ? [] : plays.filter(p => p.fir !== null && p.fir !== undefined)
    const firHit = firPlays.filter(p => p.fir === true).length
    const girPlays = plays.filter(p => p.gir !== null && p.gir !== undefined)
    const girHit = girPlays.filter(p => p.gir === true).length
    const puttPlays = plays.filter(p => typeof p.putts === 'number')
    const putts = puttPlays.reduce((s, p) => s + (p.putts as number), 0)

    const sgPlays = plays.filter(p => !!p.sg)
    const sg: PlanHoleSG | null = sgPlays.length > 0
      ? {
          offTee: sgPlays.reduce((s, p) => s + p.sg!.offTee, 0) / sgPlays.length,
          approach: sgPlays.reduce((s, p) => s + p.sg!.approach, 0) / sgPlays.length,
          aroundGreen: sgPlays.reduce((s, p) => s + p.sg!.aroundGreen, 0) / sgPlays.length,
          putting: sgPlays.reduce((s, p) => s + p.sg!.putting, 0) / sgPlays.length,
          total: sgPlays.reduce((s, p) => s + p.sg!.total, 0) / sgPlays.length,
        }
      : null

    const tee = blankTally()
    const green = blankTally()
    for (const p of plays) tallyMisses(par, p.shots, tee, green)

    const base: Omit<HolePlan, 'plan' | 'enoughData'> = {
      holeNumber,
      par,
      plays: n,
      avgScore: total / n,
      avgToPar: total / n - par,
      best: Math.min(...scores),
      worst: Math.max(...scores),
      firHit,
      firCount: firPlays.length,
      firPct: firPlays.length > 0 ? (firHit / firPlays.length) * 100 : null,
      girHit,
      girCount: girPlays.length,
      girPct: girPlays.length > 0 ? (girHit / girPlays.length) * 100 : null,
      avgPutts: puttPlays.length > 0 ? putts / puttPlays.length : null,
      puttCount: puttPlays.length,
      threePutts: puttPlays.filter(p => (p.putts as number) >= 3).length,
      doublesOrWorse: plays.filter(p => p.score >= par + 2).length,
      sg,
      sgRounds: sgPlays.length,
      teeMiss: usualMiss(tee, ['left', 'right']),
      teeMissShots: tee.tracked,
      greenMiss: usualMiss(green, ['short', 'long', 'left', 'right']),
      greenMissShots: green.tracked,
    }
    holes.push({ ...base, plan: planLine(base), enoughData: n >= MIN_PLAYS_FOR_PLAN })
  }

  const eligible = holes.filter(h => h.plays >= MIN_PLAYS_FOR_HEADLINE)
  const costly = [...eligible]
    .filter(h => h.avgToPar > 0)
    .sort((a, b) => b.avgToPar - a.avgToPar || a.holeNumber - b.holeNumber)
    .slice(0, 3)
  const costlySet = new Set(costly.map(h => h.holeNumber))
  const scoring = [...eligible]
    .filter(h => !costlySet.has(h.holeNumber))
    .sort((a, b) => a.avgToPar - b.avgToPar || a.holeNumber - b.holeNumber)
    .slice(0, 3)

  const dates = rounds.map(r => r.date).filter(Boolean).sort()
  return {
    rounds: rounds.length,
    firstPlayed: dates[0] ?? null,
    lastPlayed: dates[dates.length - 1] ?? null,
    holes,
    costly,
    scoring,
    hasSG: holes.some(h => h.sg !== null),
    hasMiss: holes.some(h => h.teeMissShots > 0 || h.greenMissShots > 0),
  }
}

/** "+0.4", "-0.2", "E". One decimal, for averages to par. */
export function fmtAvgToPar(n: number): string {
  if (Math.abs(n) < 0.05) return 'E'
  return n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1)
}
