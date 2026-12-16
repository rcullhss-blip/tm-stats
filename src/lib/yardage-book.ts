/**
 * Yardage book ("My bag"): the clubs a golfer carries and how far each one
 * goes, plus half and three quarter swings for the wedges. Plain data in,
 * plain data out, so it can be unit tested.
 *
 * Stored as one JSONB array per golfer in public.yardage_books.clubs.
 */

export interface BagClub {
  name: string
  carry: number | null          // full swing carry, yards
  total: number | null          // carry plus roll, yards (optional)
  note: string                  // e.g. "low punch 150" (optional)
  wedge: boolean                // shows in the wedge matrix
  half: number | null           // half swing carry (wedges only)
  threeQuarter: number | null   // three quarter swing carry (wedges only)
}

export const MAX_CLUBS = 18
export const MAX_NAME = 20
export const MAX_NOTE = 60
export const MAX_YARDS = 400
export const BIG_GAP = 20       // more than this between neighbours is flagged
export const SMALL_GAP = 6      // less than this between neighbours is flagged

const club = (name: string, wedge = false): BagClub => ({ name, carry: null, total: null, note: '', wedge, half: null, threeQuarter: null })

/** A sensible bag to start from. No putter: it has no yardage. */
export function defaultBag(): BagClub[] {
  return [
    club('Driver'), club('3 wood'), club('5 wood'),
    club('4 iron'), club('5 iron'), club('6 iron'), club('7 iron'), club('8 iron'), club('9 iron'),
    club('PW', true), club('GW 50', true), club('SW 54', true), club('LW 58', true),
  ]
}

export function blankClub(): BagClub { return club('') }

/** A whole number of yards from 1 to 400, or null. Takes numbers or typed text. */
export function parseYards(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).trim())
  if (!Number.isFinite(n)) return null
  const r = Math.round(n)
  return r >= 1 && r <= MAX_YARDS ? r : null
}

/**
 * Whatever came back from the database, made safe to show. Anything that is
 * not a club is dropped; nothing here ever throws.
 */
export function parseBook(raw: unknown): BagClub[] {
  if (!Array.isArray(raw)) return []
  const out: BagClub[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const name = typeof o.name === 'string' ? o.name.trim().slice(0, MAX_NAME) : ''
    if (!name) continue
    const wedge = o.wedge === true
    out.push({
      name,
      carry: parseYards(o.carry),
      total: parseYards(o.total),
      note: typeof o.note === 'string' ? o.note.trim().slice(0, MAX_NOTE) : '',
      wedge,
      half: wedge ? parseYards(o.half) : null,
      threeQuarter: wedge ? parseYards(o.threeQuarter) : null,
    })
    if (out.length >= MAX_CLUBS) break
  }
  return out
}

/** True when the golfer has put at least one distance in. */
export function hasYardages(clubs: BagClub[]): boolean {
  return clubs.some(c => c.carry !== null)
}

/** Longest carry first. Clubs with no carry yet go to the bottom, in the order they were. */
export function sortByCarry(clubs: BagClub[]): BagClub[] {
  return clubs
    .map((c, i) => ({ c, i }))
    .sort((a, b) => {
      if (a.c.carry === null && b.c.carry === null) return a.i - b.i
      if (a.c.carry === null) return 1
      if (b.c.carry === null) return -1
      return b.c.carry - a.c.carry || a.i - b.i
    })
    .map(x => x.c)
}

/**
 * Check a book before saving. Rows left completely blank are dropped.
 * Gives back the tidied clubs, or a plain message saying what to fix.
 */
export function checkBook(clubs: BagClub[]): { clubs: BagClub[] } | { error: string } {
  const kept = clubs.filter(c => c.name.trim() || c.carry !== null || c.total !== null || c.note.trim())
  if (kept.length > MAX_CLUBS) return { error: `A bag holds ${MAX_CLUBS} rows at most. Take one out first.` }
  const seen = new Set<string>()
  const out: BagClub[] = []
  for (const c of kept) {
    const name = c.name.trim().slice(0, MAX_NAME)
    if (!name) return { error: 'One of your clubs has no name. Give it a name or remove the row.' }
    const key = name.toLowerCase()
    if (seen.has(key)) return { error: `You have ${name} in the bag twice. Rename one of them.` }
    seen.add(key)
    for (const v of [c.carry, c.total, c.half, c.threeQuarter]) {
      if (v !== null && (!Number.isInteger(v) || v < 1 || v > MAX_YARDS)) return { error: `Check the yardages for your ${name}. Each one should be between 1 and ${MAX_YARDS}.` }
    }
    if (c.carry !== null && c.total !== null && c.total < c.carry) return { error: `Your ${name} total is shorter than its carry. Total is carry plus roll.` }
    const half = c.wedge ? c.half : null
    const tq = c.wedge ? c.threeQuarter : null
    const ladder = [half, tq, c.wedge ? c.carry : null].filter((v): v is number => v !== null)
    for (let i = 1; i < ladder.length; i++) {
      if (ladder[i] <= ladder[i - 1]) return { error: `Check the wedge distances for your ${name}. Half should be shorter than three quarter, and three quarter shorter than full.` }
    }
    out.push({ name, carry: c.carry, total: c.total, note: c.note.trim().slice(0, MAX_NOTE), wedge: c.wedge, half, threeQuarter: tq })
  }
  return { clubs: out }
}

export interface ClubGap {
  longer: string
  shorter: string
  longerCarry: number
  shorterCarry: number
  gap: number
  flag: 'big' | 'small' | null
  message: string | null       // plain words, only when flagged
}

const isDriver = (name: string) => /driver|^1\s*w/i.test(name.trim())

/**
 * The carry gap between each pair of neighbouring clubs, longest first.
 * Clubs with no carry are left out. A gap over 20 yards is flagged as big and
 * a gap under 6 yards as small. The step down from the driver is never flagged
 * as big: 25 to 30 yards there is normal in a good player's bag.
 */
export function clubGaps(clubs: BagClub[]): ClubGap[] {
  const withCarry = sortByCarry(clubs.filter(c => c.carry !== null && c.name.trim()))
  const gaps: ClubGap[] = []
  for (let i = 1; i < withCarry.length; i++) {
    const a = withCarry[i - 1]
    const b = withCarry[i]
    const gap = (a.carry as number) - (b.carry as number)
    let flag: ClubGap['flag'] = null
    let message: string | null = null
    if (gap > BIG_GAP && !isDriver(a.name)) {
      flag = 'big'
      message = `${gap} yards between your ${a.name} and ${b.name}. That is a big gap, so there is a number in there you have no full swing for.`
    } else if (gap < SMALL_GAP) {
      flag = 'small'
      message = gap === 0
        ? `Your ${a.name} and ${b.name} carry the same distance. One of them is not earning its place.`
        : `Only ${gap} ${gap === 1 ? 'yard' : 'yards'} between your ${a.name} and ${b.name}. Those two are doing nearly the same job.`
    }
    gaps.push({ longer: a.name, shorter: b.name, longerCarry: a.carry as number, shorterCarry: b.carry as number, gap, flag, message })
  }
  return gaps
}

/** Just the flagged gaps, for a short list of things worth a look. */
export function gapWarnings(clubs: BagClub[]): ClubGap[] {
  return clubGaps(clubs).filter(g => g.flag !== null)
}

/** Wedges that have at least one distance, for the matrix on the card and the coach view. */
export function wedgeRows(clubs: BagClub[]): BagClub[] {
  return sortByCarry(clubs.filter(c => c.wedge && (c.carry !== null || c.half !== null || c.threeQuarter !== null)))
}
