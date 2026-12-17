// Cleans what the AI read from a whole scorecard photo (course, pars, stroke
// index, every tee's yardages, every player's scores). Pure, so it can be
// tested and used in the browser. Anything out of range or unreadable becomes
// null, for the golfer to fill in on the check screen. Never guesses.

export interface ScannedTee {
  name: string
  yards: (number | null)[]
  total: number | null      // sum of the yards read, null if any hole is missing
}

export interface ScannedPlayer {
  name: string
  scores: (number | null)[]
  totalWritten: number | null
}

export interface ScannedCard {
  courseName: string
  holes: 9 | 18
  pars: (3 | 4 | 5 | null)[]
  strokeIndex: (number | null)[]
  tees: ScannedTee[]
  players: ScannedPlayer[]
  notes: string
}

const METRES_TO_YARDS = 1.0936

function intIn(v: unknown, min: number, max: number): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null
}

function list<T>(raw: unknown, holes: number, pick: (v: unknown) => T | null): (T | null)[] {
  return Array.from({ length: holes }, (_, i) => (Array.isArray(raw) ? pick(raw[i]) : null))
}

function text(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

/** Turns the AI's raw answer into a card the check screen can show. */
export function cleanScannedCard(raw: unknown): ScannedCard {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>

  // 9 or 18: what the card says, else the longest par row read
  const parLen = Array.isArray(r.par) ? r.par.length : 0
  const holes: 9 | 18 = r.holes === 9 || (r.holes !== 18 && parLen > 0 && parLen <= 9) ? 9 : 18

  const metres = r.unit === 'metres' || r.unit === 'meters'
  const yardOf = (v: unknown): number | null => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null
    const y = Math.round(metres ? v * METRES_TO_YARDS : v)
    return y >= 50 && y <= 700 ? y : null
  }

  const tees: ScannedTee[] = (Array.isArray(r.tees) ? r.tees : [])
    .map((t, i) => {
      const o = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>
      const yards = list(o.yardages, holes, yardOf)
      const total = yards.every(y => y !== null) ? yards.reduce<number>((a, y) => a + (y ?? 0), 0) : null
      return { name: text(o.name, 30) || `Tee ${i + 1}`, yards, total }
    })
    .filter(t => t.yards.some(y => y !== null))
    .slice(0, 8)

  const players: ScannedPlayer[] = (Array.isArray(r.players) ? r.players : [])
    .map((p, i) => {
      const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
      return {
        name: text(o.name, 40) || `Row ${i + 1}`,
        scores: list(o.scores, holes, v => intIn(v, 1, 15)),
        totalWritten: intIn(o.total_written, 18, 200),
      }
    })
    .filter(p => p.scores.some(s => s !== null))
    .slice(0, 8)

  return {
    courseName: text(r.course_name, 120),
    holes,
    pars: list(r.par, holes, v => intIn(v, 3, 5) as 3 | 4 | 5 | null),
    strokeIndex: list(r.stroke_index, holes, v => intIn(v, 1, 18)),
    tees,
    players,
    notes: text(r.notes, 300),
  }
}

/** The row that is most likely the golfer: a name match first, else the first row. */
export function guessPlayerRow(players: ScannedPlayer[], userName: string | null): number {
  if (!userName || players.length === 0) return 0
  const words = userName.toLowerCase().split(/\s+/).filter(w => w.length >= 2)
  const i = players.findIndex(p => {
    const n = p.name.toLowerCase()
    return words.some(w => n.includes(w))
  })
  return i >= 0 ? i : 0
}
