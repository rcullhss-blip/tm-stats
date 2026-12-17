import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { readFullScorecard, ScorecardReadError } from '@/lib/scorecard-read'
import { aiAllowed, aiLimitResponse } from '@/lib/ai-guard'
import { seesNewFeature } from '@/lib/new-features'

export const maxDuration = 60
const MAX_BYTES = 4 * 1024 * 1024

// "Scan my scorecard" on New round: a photo of the whole card comes in; the
// course, pars, stroke index, each tee's yardages and each player's scores go
// back for the golfer to check. Every plan can use it. Nothing is saved here.
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!seesNewFeature(user.email)) return NextResponse.json({ error: 'Not available yet' }, { status: 403 })
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'Reading scorecards is not set up on this server' }, { status: 503 })

  let form: FormData
  try { form = await request.formData() } catch { return NextResponse.json({ error: 'Send a photo' }, { status: 400 }) }
  const file = form.get('photo')
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: 'Take or choose a photo of your scorecard' }, { status: 400 })
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'That photo is too big. Try again, it is usually fine from the camera.' }, { status: 413 })
  const type = file.type
  if (type !== 'image/jpeg' && type !== 'image/png' && type !== 'image/webp') return NextResponse.json({ error: 'Use a JPG or PNG photo' }, { status: 400 })

  if (!(await aiAllowed(user.id, 'scorecard'))) return aiLimitResponse()

  const { data: me } = await supabase.from('users').select('name').eq('id', user.id).single()
  try {
    const card = await readFullScorecard({ base64: Buffer.from(await file.arrayBuffer()).toString('base64'), mediaType: type, playerName: me?.name ?? null })
    return NextResponse.json({ ok: true, card, userName: me?.name ?? null })
  } catch (e) {
    if (e instanceof ScorecardReadError) return NextResponse.json({ error: e.message }, { status: 422 })
    return NextResponse.json({ error: 'The photo could not be read just now. Try again in a minute, or pick Quick entry and type the scores in.' }, { status: 502 })
  }
}
