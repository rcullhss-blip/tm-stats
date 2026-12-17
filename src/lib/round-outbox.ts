'use client'

import { createClient } from '@/lib/supabase/client'

/**
 * Rounds finished with no signal. The round gets its id on the phone, so
 * uploading it twice can never make two rounds: a retry finds the first one.
 */

const OUTBOX_KEY = 'tmstats_round_outbox'

export interface PendingRound {
  round: Record<string, unknown> & { id: string; course_name: string }
  holes: Record<string, unknown>[]
  queuedAt: string
  // Tee the golfer picked at setup (optional). Not a rounds column; it only
  // goes to the course library.
  tee?: string
  // Tee yardages read from a scanned scorecard the golfer checked. Only goes
  // to the course library (shot-by-shot rounds give yardages from the shots).
  yards?: (number | null)[]
}

export function readOutbox(): PendingRound[] {
  try { return JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]') } catch { return [] }
}

function writeOutbox(list: PendingRound[]) {
  try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(list)) } catch {}
}

export function queueRound(p: PendingRound) {
  writeOutbox([...readOutbox().filter(x => x.round.id !== p.round.id), p])
}

export type UploadResult =
  | { ok: true }
  | { ok: false; offline: boolean; message: string }

// A database answer always carries a code (23503, 42501...). No code means the
// request never got a reply: no signal, timeout, or the server was unreachable.
function failure(err: { code?: string; message?: string } | null | undefined): UploadResult {
  const offline = !err?.code || (typeof navigator !== 'undefined' && navigator.onLine === false)
  return { ok: false, offline, message: err?.message || 'Unknown error' }
}

async function insertRound(sb: any, p: PendingRound) { // eslint-disable-line @typescript-eslint/no-explicit-any
  let { error } = await sb.from('rounds').insert(p.round)
  // 23503: the account has no profile row yet (it was never finished). Finish it and try once more.
  if (error?.code === '23503') {
    try { await fetch('/api/auth/finish', { method: 'POST' }) } catch {}
    ;({ error } = await sb.from('rounds').insert(p.round))
  }
  return error as { code?: string; message?: string } | null
}

/** Upload one round with its holes. ok when it is safely in the account. */
export async function uploadRound(p: PendingRound): Promise<UploadResult> {
  const supabase = createClient()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any
  const roundError = await insertRound(sb, p)
  // 23505: this round is already there from an earlier try
  if (roundError && roundError.code !== '23505') return failure(roundError)
  const { count, error: countError } = await sb.from('holes').select('id', { count: 'exact', head: true }).eq('round_id', p.round.id)
  if (countError) return failure(countError)
  if ((count ?? 0) >= p.holes.length) return { ok: true }
  if ((count ?? 0) > 0) await sb.from('holes').delete().eq('round_id', p.round.id)
  const { error: holesError } = await sb.from('holes').insert(p.holes)
  if (holesError) {
    // Do not leave a round with no holes behind; the next try starts clean
    if (!roundError) await sb.from('rounds').delete().eq('id', p.round.id)
    return failure(holesError)
  }
  return { ok: true }
}

/** Share the round's course card with the course library. Fire and forget: never blocks a save. */
export function contributeCourse(roundId: string, tee?: string, yards?: (number | null)[]) {
  fetch('/api/courses/contribute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ roundId, tee: tee ?? '', ...(yards ? { yards } : {}) }),
    keepalive: true,
  }).catch(() => {})
}

let flushing = false

/** Try every waiting round. done = uploaded now; stuck = refused by the server (not a signal problem). */
export async function flushOutbox(): Promise<{ done: number; stuck: number }> {
  if (flushing) return { done: 0, stuck: 0 }
  flushing = true
  let done = 0
  let stuck = 0
  try {
    for (const p of readOutbox()) {
      let res: UploadResult
      try { res = await uploadRound(p) } catch (e) { res = { ok: false, offline: true, message: String(e) } }
      if (!res.ok) {
        // No signal: stop and try again later. Refused: leave it, but do not let it block the rest.
        if (res.offline) break
        stuck++
        continue
      }
      writeOutbox(readOutbox().filter(x => x.round.id !== p.round.id))
      done++
      fetch(`/api/rounds/${p.round.id}/summary-email`, { method: 'POST', keepalive: true }).catch(() => {})
      contributeCourse(p.round.id, p.tee, p.yards)
    }
  } finally {
    flushing = false
  }
  return { done, stuck }
}
