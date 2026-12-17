import Anthropic from '@anthropic-ai/sdk'
import { cleanScannedCard, type ScannedCard } from '@/lib/scorecard-scan'

// Reads one golfer's hole-by-hole scores from a photo of a paper scorecard.
// Only what is written is returned; anything unreadable comes back empty for
// the golfer to fill in. The golfer always checks the result before it is used.

const client = new Anthropic()

export class ScorecardReadError extends Error {}

const SCHEMA = {
  type: 'object',
  properties: {
    scores: { type: 'array', items: { type: 'integer' }, description: 'Strokes on each hole in order, 0 where unreadable or blank' },
    putts: { type: 'array', items: { type: 'integer' }, description: 'Putts on each hole if the card has a putts row for this player, otherwise empty' },
    total_written: { type: 'integer', description: 'The total written on the card for this player, 0 if none' },
    notes: { type: 'string', description: 'Anything the golfer should check, in one short sentence. Empty if nothing.' },
  },
  required: ['scores', 'putts', 'total_written', 'notes'],
  additionalProperties: false,
} as const

const SYSTEM = `You read golf scorecards from photos.

Rules:
- Return the strokes on each hole for the player you are asked about, in hole order.
- A card often has several rows: the player's own score, a playing partner's score kept as marker, putts, fairways. Use the row that belongs to the named player. If no name matches, use the row marked as the player's own (often labelled "Player", "Score" or the first score row), and say so in notes.
- Never guess. A digit you cannot read, or a blank box, is 0.
- Ignore handicap stroke dots, points, and running out/in totals when filling "scores".
- "total_written" is the gross total written for that player, 0 if none.`

export async function readScorecard(opts: { base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; holes: number; playerName: string | null }): Promise<{ scores: (number | null)[]; putts: (number | null)[]; totalWritten: number | null; notes: string }> {
  const message = await client.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 4000,
    system: SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: opts.mediaType, data: opts.base64 } },
        { type: 'text', text: `This is a ${opts.holes} hole round. The player is ${opts.playerName ? `"${opts.playerName}"` : 'not named'}. Read their scores.` },
      ],
    }],
  })
  if (message.stop_reason === 'refusal') throw new ScorecardReadError('That photo could not be read.')
  const text = message.content.find((b): b is Anthropic.TextBlock => b.type === 'text')
  if (!text) throw new ScorecardReadError('Nothing came back for that photo.')
  let raw: { scores?: unknown; putts?: unknown; total_written?: unknown; notes?: unknown }
  try { raw = JSON.parse(text.text) } catch { throw new ScorecardReadError('That photo could not be read. Try a closer, flatter shot.') }
  const clean = (list: unknown, max: number) => Array.from({ length: opts.holes }, (_, i) => {
    const v = Array.isArray(list) ? list[i] : null
    return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max ? v : null
  })
  const scores = clean(raw.scores, 15)
  if (scores.every(s => s === null)) throw new ScorecardReadError('No scores could be read from that photo. Try a closer, flatter shot in good light.')
  const putts = Array.isArray(raw.putts) && raw.putts.length > 0 ? clean(raw.putts, 6).map((p, i) => (p !== null && scores[i] !== null && p <= scores[i]! ? p : null)) : Array.from({ length: opts.holes }, () => null)
  const tw = typeof raw.total_written === 'number' && raw.total_written > 0 ? raw.total_written : null
  return { scores, putts, totalWritten: tw, notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 300) : '' }
}

// ---------------------------------------------------------------------------
// Whole card: course, par, stroke index, every tee's yardages and every
// player's scores. Used by "Scan my scorecard" on New round. The golfer picks
// their tee and their row, and checks every hole, before anything is used.

const FULL_SCHEMA = {
  type: 'object',
  properties: {
    course_name: { type: 'string', description: 'The course or club name printed on the card, empty if none' },
    holes: { type: 'integer', description: '9 or 18: how many holes the card has scores for (18 if it has both nines)' },
    unit: { type: 'string', enum: ['yards', 'metres'], description: 'Whether the distances are printed in yards or metres' },
    par: { type: 'array', items: { type: 'integer' }, description: 'Par for each hole in order, 0 where unreadable' },
    stroke_index: { type: 'array', items: { type: 'integer' }, description: 'Stroke index (handicap / S.I.) for each hole, 0 where unreadable or not printed. If the card has separate men\'s and ladies\' rows, use the men\'s.' },
    tees: {
      type: 'array',
      description: 'One entry per row of distances on the card',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'The tee as printed: a colour or label such as White, Yellow, Blue, Red, Medal, Championship. Use the row\'s colour if it is only shown by colour.' },
          yardages: { type: 'array', items: { type: 'integer' }, description: 'Distance for each hole in order, 0 where unreadable' },
        },
        required: ['name', 'yardages'],
        additionalProperties: false,
      },
    },
    players: {
      type: 'array',
      description: 'One entry per row of handwritten hole scores',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'The name written for this row, empty if none' },
          scores: { type: 'array', items: { type: 'integer' }, description: 'Strokes on each hole in order, 0 where blank or unreadable' },
          total_written: { type: 'integer', description: 'The gross total written for this row, 0 if none' },
        },
        required: ['name', 'scores', 'total_written'],
        additionalProperties: false,
      },
    },
    notes: { type: 'string', description: 'Anything the golfer should check, in one short sentence. Empty if nothing.' },
  },
  required: ['course_name', 'holes', 'unit', 'par', 'stroke_index', 'tees', 'players', 'notes'],
  additionalProperties: false,
} as const

const FULL_SYSTEM = `You read golf scorecards from photos: the printed card and the handwritten scores.

Rules:
- Read the printed rows: par, stroke index and each tee's distances, hole by hole in order (1 to 18, skipping the Out, In and Total columns).
- Read every handwritten row of hole scores as a separate player. Leave out rows that are clearly putts, fairways, points or plus/minus marks.
- Never guess. A digit you cannot read, or a blank box, is 0.
- Ignore handicap stroke dots, points, and running totals when filling hole values.
- If only nine holes are filled in, holes is 9 and lists have nine values.`

export async function readFullScorecard(opts: { base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; playerName: string | null }): Promise<ScannedCard> {
  const message = await client.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 6000,
    system: FULL_SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: FULL_SCHEMA } },
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: opts.mediaType, data: opts.base64 } },
        { type: 'text', text: `Read this scorecard. The golfer is ${opts.playerName ? `"${opts.playerName}"` : 'not named'}.` },
      ],
    }],
  })
  if (message.stop_reason === 'refusal') throw new ScorecardReadError('That photo could not be read.')
  const text = message.content.find((b): b is Anthropic.TextBlock => b.type === 'text')
  if (!text) throw new ScorecardReadError('Nothing came back for that photo.')
  let raw: unknown
  try { raw = JSON.parse(text.text) } catch { throw new ScorecardReadError('That photo could not be read. Try a closer, flatter shot.') }
  const card = cleanScannedCard(raw)
  if (card.players.length === 0 && card.pars.every(p => p === null)) {
    throw new ScorecardReadError('Nothing could be read from that photo. Try a closer, flatter shot in good light, with the whole card in the picture.')
  }
  return card
}
