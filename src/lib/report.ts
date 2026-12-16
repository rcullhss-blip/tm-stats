/**
 * Reports
 *
 * The maths behind /stats/report: the area report (four Strokes Gained areas,
 * or fairways, greens, up and downs and putts when there is no shot by shot
 * data) and "Your year in golf".
 *
 * Pure: no database and no Strokes Gained maths in here. The page works out
 * Strokes Gained per round and hands it in, so this file can be tested alone.
 */

// ─── Inputs ───────────────────────────────────────────────────────────────────

export interface ReportHole {
  holeNumber: number
  par: number
  score: number
  fir: boolean | null
  gir: boolean | null
  putts: number | null
  upAndDown: boolean | null
}

export interface ReportSG {
  total: number
  offTee: number
  approach: number
  aroundGreen: number
  putting: number
}

export interface ReportRound {
  id: string
  date: string            // YYYY-MM-DD
  courseName: string
  roundType: string       // 'practice' | 'tournament' | 'competition'
  holes: ReportHole[]
  // Strokes Gained for the round, where it was tracked shot by shot and the plan allows it
  sg?: ReportSG | null
}

export type ReportPeriod = 'last10' | 'thisYear' | 'lastYear' | 'all'

export const PERIODS: { value: ReportPeriod; label: string }[] = [
  { value: 'last10', label: 'Last 10' },
  { value: 'thisYear', label: 'This year' },
  { value: 'lastYear', label: 'Last year' },
  { value: 'all', label: 'All time' },
]

export function parsePeriod(raw: string | null | undefined): ReportPeriod {
  return PERIODS.some(p => p.value === raw) ? (raw as ReportPeriod) : 'last10'
}

/** "Last 10 rounds", "2026", "All time": for headings and the share block. */
export function periodTitle(period: ReportPeriod, today: string): string {
  const year = Number(today.slice(0, 4))
  if (period === 'thisYear') return String(year)
  if (period === 'lastYear') return String(year - 1)
  if (period === 'all') return 'All time'
  return 'Last 10 rounds'
}

export function isCompetitive(roundType: string): boolean {
  return roundType === 'tournament' || roundType === 'competition'
}

/**
 * rounds: newest first. Competition filter is applied before the period, so
 * "last 10" with competitions only means the last 10 competition rounds.
 */
export function filterRounds(rounds: ReportRound[], period: ReportPeriod, competitiveOnly: boolean, today: string): ReportRound[] {
  let rs = rounds.filter(r => r.holes.length > 0)
  if (competitiveOnly) rs = rs.filter(r => isCompetitive(r.roundType))
  const year = Number(today.slice(0, 4))
  if (period === 'thisYear') return rs.filter(r => r.date.slice(0, 4) === String(year))
  if (period === 'lastYear') return rs.filter(r => r.date.slice(0, 4) === String(year - 1))
  if (period === 'last10') return rs.slice(0, 10)
  return rs
}

// ─── Area report ──────────────────────────────────────────────────────────────

export type AreaKey = 'offTee' | 'approach' | 'aroundGreen' | 'putting'

export const AREA_LABELS: Record<AreaKey, string> = {
  offTee: 'Off the tee',
  approach: 'Approach',
  aroundGreen: 'Short game',
  putting: 'Putting',
}

const AREA_KEYS: AreaKey[] = ['offTee', 'approach', 'aroundGreen', 'putting']

export interface AreaFigure {
  key: AreaKey
  label: string
  perRound: number   // Strokes Gained a round. Positive = better than the baseline.
}

export interface BasicFigure {
  key: AreaKey
  label: string          // "Fairways", "Greens"...
  you: number
  level: number
  unit: '%' | 'putts'
  // How far ahead of the level figure, as a share of it. Positive = better.
  edge: number
}

export interface LevelBand {
  fir: number
  gir: number
  upDown: number
  puttsPerHole: number
  puttsPerRound: number
}

export type AreaReport =
  | { kind: 'sg'; rounds: number; areas: AreaFigure[]; strongest: AreaFigure; weakest: AreaFigure }
  | { kind: 'basic'; rounds: number; figures: BasicFigure[]; strongest: BasicFigure | null; weakest: BasicFigure | null }
  | { kind: 'none' }

/** Rounds of Strokes Gained needed before the spider chart is drawn. */
export const MIN_SG_ROUNDS = 2
/** Holes needed before a fairways, greens, up and down or putts figure is shown. */
const MIN_HOLES = 9

export function areaReport(rounds: ReportRound[], band: LevelBand): AreaReport {
  const sgRounds = rounds.filter(r => !!r.sg)
  if (sgRounds.length >= MIN_SG_ROUNDS) {
    const n = sgRounds.length
    const areas: AreaFigure[] = AREA_KEYS.map(key => ({
      key,
      label: AREA_LABELS[key],
      perRound: sgRounds.reduce((s, r) => s + r.sg![key], 0) / n,
    }))
    const sorted = [...areas].sort((a, b) => b.perRound - a.perRound)
    return { kind: 'sg', rounds: n, areas, strongest: sorted[0], weakest: sorted[sorted.length - 1] }
  }

  const holes = rounds.flatMap(r => r.holes)
  if (holes.length === 0) return { kind: 'none' }
  const pct = (xs: (boolean | null)[]) => (xs.length >= MIN_HOLES ? (xs.filter(x => x === true).length / xs.length) * 100 : null)
  // Fairways: par 4s and 5s only. A par 3 has no fairway to hit.
  const fir = pct(holes.filter(h => h.par !== 3 && h.fir !== null).map(h => h.fir))
  const gir = pct(holes.filter(h => h.gir !== null).map(h => h.gir))
  // Up and downs only count on holes where the green was missed
  const ud = pct(holes.filter(h => h.gir === false && h.upAndDown !== null).map(h => h.upAndDown))
  const puttHoles = holes.filter(h => typeof h.putts === 'number')
  const perHole = puttHoles.length >= MIN_HOLES ? puttHoles.reduce((s, h) => s + (h.putts as number), 0) / puttHoles.length : null

  const figures: BasicFigure[] = []
  if (fir !== null) figures.push({ key: 'offTee', label: 'Fairways', you: fir, level: band.fir, unit: '%', edge: (fir - band.fir) / band.fir })
  if (gir !== null) figures.push({ key: 'approach', label: 'Greens', you: gir, level: band.gir, unit: '%', edge: (gir - band.gir) / band.gir })
  if (ud !== null) figures.push({ key: 'aroundGreen', label: 'Up and downs', you: ud, level: band.upDown, unit: '%', edge: (ud - band.upDown) / band.upDown })
  // Fewer putts is better. Weighted the same way the practice picker does it,
  // because putts move far less in percentage terms than the other three.
  if (perHole !== null) figures.push({ key: 'putting', label: 'Putts a round', you: perHole * 18, level: band.puttsPerRound, unit: 'putts', edge: ((band.puttsPerHole - perHole) / band.puttsPerHole) * 4 })
  if (figures.length === 0) return { kind: 'none' }

  const sorted = [...figures].sort((a, b) => b.edge - a.edge)
  const two = figures.length >= 2
  return { kind: 'basic', rounds: rounds.length, figures, strongest: two ? sorted[0] : null, weakest: two ? sorted[sorted.length - 1] : null }
}

/** "gaining 0.8 shots a round", "losing 1.4 shots a round", "level". */
export function sgPhrase(perRound: number): string {
  if (Math.abs(perRound) < 0.05) return 'level'
  const n = Math.abs(perRound).toFixed(1)
  const shots = n === '1.0' ? 'shot' : 'shots'
  return perRound > 0 ? `gaining ${n} ${shots} a round` : `losing ${n} ${shots} a round`
}

// ─── Your year in golf ────────────────────────────────────────────────────────

export interface YearSummary {
  rounds: number
  holesPlayed: number
  // Scoring compares like with like: 18-hole rounds when there are any, otherwise 9-hole
  scoring: { length: 18 | 9; rounds: number; avgGross: number; avgToPar: number } | null
  bestRound: { score: number; toPar: number; course: string; date: string; length: 18 | 9 } | null
  mostPlayedCourse: { name: string; rounds: number } | null
  birdiesOrBetter: number
  eagles: number
  // Longest run of holes at par or better, carried from one round into the next
  longestParRun: number
  bestSgRound: { total: number; course: string; date: string; carriedBy: AreaKey | null; carriedValue: number } | null
  putts: { total: number; per18: number } | null
  busiestMonth: { label: string; rounds: number } | null
  // First half of the period against the second, to-par average. change < 0 = scoring got better.
  halves: { first: number; second: number; change: number; length: 18 | 9 } | null
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const courseKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ')

function totals(r: ReportRound) {
  const score = r.holes.reduce((s, h) => s + h.score, 0)
  const par = r.holes.reduce((s, h) => s + h.par, 0)
  return { score, par, toPar: score - par }
}

export function yearSummary(rounds: ReportRound[]): YearSummary {
  const played = rounds.filter(r => r.holes.length > 0)
  const chrono = [...played].sort((a, b) => a.date.localeCompare(b.date))
  const holes = played.flatMap(r => r.holes)

  // Scoring: a 9-hole 38 and an 18-hole 76 are not the same thing, so pick one length
  const r18 = chrono.filter(r => r.holes.length >= 18)
  const r9 = chrono.filter(r => r.holes.length === 9)
  const length: 18 | 9 = r18.length > 0 ? 18 : 9
  const set = r18.length > 0 ? r18 : r9
  const setTotals = set.map(r => ({ r, ...totals(r) }))

  const scoring = setTotals.length > 0
    ? {
        length,
        rounds: setTotals.length,
        avgGross: setTotals.reduce((s, t) => s + t.score, 0) / setTotals.length,
        avgToPar: setTotals.reduce((s, t) => s + t.toPar, 0) / setTotals.length,
      }
    : null

  let bestRound: YearSummary['bestRound'] = null
  for (const t of setTotals) {
    // Best against par; a tie goes to the later round
    if (!bestRound || t.toPar <= bestRound.toPar) {
      bestRound = { score: t.score, toPar: t.toPar, course: t.r.courseName, date: t.r.date, length }
    }
  }

  const courses = new Map<string, { name: string; rounds: number }>()
  for (const r of chrono) {
    const key = courseKey(r.courseName)
    if (!key) continue
    const c = courses.get(key)
    if (c) { c.rounds++; c.name = r.courseName.trim() } else courses.set(key, { name: r.courseName.trim(), rounds: 1 })
  }
  const topCourse = [...courses.values()].sort((a, b) => b.rounds - a.rounds)[0] ?? null
  const mostPlayedCourse = topCourse && topCourse.rounds >= 2 ? topCourse : null

  let longestParRun = 0
  let run = 0
  for (const r of chrono) {
    for (const h of [...r.holes].sort((a, b) => a.holeNumber - b.holeNumber)) {
      if (h.score <= h.par) { run++; if (run > longestParRun) longestParRun = run } else run = 0
    }
  }

  let bestSgRound: YearSummary['bestSgRound'] = null
  for (const r of chrono) {
    if (!r.sg) continue
    if (!bestSgRound || r.sg.total >= bestSgRound.total) {
      const top = AREA_KEYS.map(k => ({ k, v: r.sg![k] })).sort((a, b) => b.v - a.v)[0]
      bestSgRound = { total: r.sg.total, course: r.courseName, date: r.date, carriedBy: top.v > 0 ? top.k : null, carriedValue: top.v }
    }
  }

  const puttHoles = holes.filter(h => typeof h.putts === 'number')
  const totalPutts = puttHoles.reduce((s, h) => s + (h.putts as number), 0)
  const putts = puttHoles.length >= MIN_HOLES ? { total: totalPutts, per18: (totalPutts / puttHoles.length) * 18 } : null

  const months = new Map<string, number>()
  for (const r of chrono) {
    const key = r.date.slice(0, 7)
    months.set(key, (months.get(key) ?? 0) + 1)
  }
  // Most rounds wins; a tie goes to the later month
  const topMonth = [...months.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]
  const busiestMonth = topMonth && topMonth[1] >= 2 && months.size >= 2
    ? { label: `${MONTHS[Number(topMonth[0].slice(5, 7)) - 1] ?? ''} ${topMonth[0].slice(0, 4)}`.trim(), rounds: topMonth[1] }
    : null

  let halves: YearSummary['halves'] = null
  if (setTotals.length >= 4) {
    const mid = Math.floor(setTotals.length / 2)
    const avg = (xs: typeof setTotals) => xs.reduce((s, t) => s + t.toPar, 0) / xs.length
    const first = avg(setTotals.slice(0, mid))
    const second = avg(setTotals.slice(mid))
    halves = { first, second, change: second - first, length }
  }

  return {
    rounds: played.length,
    holesPlayed: holes.length,
    scoring,
    bestRound,
    mostPlayedCourse,
    birdiesOrBetter: holes.filter(h => h.score <= h.par - 1).length,
    eagles: holes.filter(h => h.score <= h.par - 2).length,
    longestParRun,
    bestSgRound,
    putts,
    busiestMonth,
    halves,
  }
}

// ─── Words ────────────────────────────────────────────────────────────────────

/** "+4", "-2", "level par" */
export function fmtToPar(n: number): string {
  if (n === 0) return 'level par'
  return n > 0 ? `+${n}` : `${n}`
}

/** "+4.2", "-0.5", "level": one decimal, for averages */
export function fmtAvgToPar(n: number): string {
  if (Math.abs(n) < 0.05) return 'level'
  return n > 0 ? `+${n.toFixed(1)}` : n.toFixed(1)
}

/** "14 June 2026" from "2026-06-14", with no time zone in the way */
export function fmtDate(date: string): string {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return date
  return `${d} ${MONTHS[m - 1]} ${y}`
}

export function halvesSentence(h: NonNullable<YearSummary['halves']>): string {
  const from = fmtAvgToPar(h.first)
  const to = fmtAvgToPar(h.second)
  const by = Math.abs(h.change).toFixed(1)
  if (Math.abs(h.change) < 0.05) return `Scoring held steady at ${to} to par from the first half to the second.`
  const shots = by === '1.0' ? 'shot' : 'shots'
  return h.change < 0
    ? `Scoring average went from ${from} to ${to} to par from the first half to the second: ${by} ${shots} a round better.`
    : `Scoring average went from ${from} to ${to} to par from the first half to the second: ${by} ${shots} a round higher.`
}

/** Short lines for the share block. Only lines the data supports. */
export function shareLines(title: string, y: YearSummary, area: AreaReport, competitiveOnly = false): string[] {
  if (y.rounds === 0) return []
  const lines: string[] = []
  lines.push(`My golf: ${title}${competitiveOnly ? ', competitions only' : ''}`)
  lines.push(`${y.rounds} ${y.rounds === 1 ? 'round' : 'rounds'}, ${y.holesPlayed} holes`)
  if (y.scoring) lines.push(`Scoring average ${y.scoring.avgGross.toFixed(1)} (${fmtAvgToPar(y.scoring.avgToPar)})${y.scoring.length === 9 ? ' over 9 holes' : ''}`)
  if (y.bestRound) lines.push(`Best round ${y.bestRound.score} (${fmtToPar(y.bestRound.toPar)}) at ${y.bestRound.course}`)
  if (y.birdiesOrBetter > 0) lines.push(`${y.birdiesOrBetter} ${y.birdiesOrBetter === 1 ? 'birdie' : 'birdies'} or better`)
  if (y.longestParRun >= 3) lines.push(`${y.longestParRun} holes in a row at par or better`)
  if (area.kind === 'sg') lines.push(`Strongest area: ${area.strongest.label.toLowerCase()}, ${sgPhrase(area.strongest.perRound)}`)
  else if (area.kind === 'basic' && area.strongest && area.strongest.edge > 0) lines.push(`Strongest area: ${area.strongest.label.toLowerCase()}`)
  lines.push('Tracked with TM Stats, tmstatsgolf.com')
  return lines
}
