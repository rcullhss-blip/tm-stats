import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { withinDailyLimit } from '@/lib/rate-limit'
import { sb, swingAccess, roleFor } from '@/lib/swings-server'
import { SWING_BUCKET, MAX_SWINGS, MAX_UPLOAD_BYTES, MAX_CLIP_SECONDS, SWING_AREAS, CLUBS, baseMime, extensionFor, cleanDrawings } from '@/lib/swings'

// Swing videos. The video itself never passes through this server: the phone
// shrinks it, asks here for a one-time upload link, and sends it straight to
// storage. Actions:
//   start       { size, mime, duration, club, area, note, under18, guardianOk } -> upload links
//   finish      { id }                      the upload is done, show the clip
//   update      { id, club, area, note }    owner only
//   drawings    { id, drawings }            owner or their coach
//   coach_note  { id, note }                their coach only
//   delete      { id }                      owner only

const NOT_INSTALLED = 'Swing videos are not switched on yet. Try again soon.'
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const isId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(await withinDailyLimit(request, 'swings', 200))) {
    return NextResponse.json({ error: 'That is a lot for one day. Come back tomorrow.' }, { status: 429 })
  }
  const body = await request.json().catch(() => ({}))
  const service = sb()

  if (body?.action === 'start') {
    const access = await swingAccess(service, user.id, user.email)
    if (!access.allowed) return NextResponse.json({ error: 'Swing videos come with Elite, or with a coach team.' }, { status: 403 })

    const mime = baseMime(String(body.mime ?? ''))
    const size = Number(body.size)
    const duration = Number(body.duration)
    if (!mime) return NextResponse.json({ error: 'That video type is not supported. Film it with the phone camera.' }, { status: 400 })
    if (!(size > 0) || size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: 'That clip is too big. Trim it to just the swing.' }, { status: 413 })
    if (Number.isFinite(duration) && duration > MAX_CLIP_SECONDS + 6) return NextResponse.json({ error: `Keep it to ${MAX_CLIP_SECONDS} seconds, just the swing.` }, { status: 400 })
    const under18 = body.under18 === true
    if (under18 && body.guardianOk !== true) return NextResponse.json({ error: 'For a golfer under 18, a parent or guardian needs to agree first.' }, { status: 400 })

    // Uploads that never finished (signal lost, app closed) are cleared after an hour
    const stale = new Date(Date.now() - 3600_000).toISOString()
    const { data: abandoned } = await service.from('swing_videos').select('id, video_path, thumb_path').eq('user_id', user.id).eq('status', 'uploading').lt('created_at', stale)
    if (abandoned?.length) {
      await service.storage.from(SWING_BUCKET).remove(abandoned.flatMap((a: { video_path: string; thumb_path: string | null }) => [a.video_path, a.thumb_path].filter(Boolean)))
      await service.from('swing_videos').delete().in('id', abandoned.map((a: { id: string }) => a.id))
    }

    const { count, error: countErr } = await service.from('swing_videos').select('id', { count: 'exact', head: true }).eq('user_id', user.id)
    if (countErr) return NextResponse.json({ error: NOT_INSTALLED }, { status: 503 })
    if ((count ?? 0) >= MAX_SWINGS) return NextResponse.json({ error: `You have ${MAX_SWINGS} clips, the most you can keep. Delete an old one first.` }, { status: 409 })

    const id = crypto.randomUUID()
    const videoPath = `${user.id}/${id}.${extensionFor(mime)}`
    const thumbPath = `${user.id}/${id}.jpg`
    const area = (SWING_AREAS as string[]).includes(body.area) ? body.area : null
    const club = (CLUBS as readonly string[]).includes(body.club) ? body.club : null
    const { error: insErr } = await service.from('swing_videos').insert({
      id, user_id: user.id, video_path: videoPath, thumb_path: thumbPath, status: 'uploading',
      club, area, note: text(body.note, 300), duration_s: Number.isFinite(duration) ? Math.round(duration * 10) / 10 : null,
      size_bytes: Math.round(size), mime, under_18: under18, guardian_ok: under18 && body.guardianOk === true,
    })
    if (insErr) return NextResponse.json({ error: NOT_INSTALLED }, { status: 503 })

    const bucket = service.storage.from(SWING_BUCKET)
    const [v, t] = await Promise.all([bucket.createSignedUploadUrl(videoPath), bucket.createSignedUploadUrl(thumbPath)])
    if (v.error || !v.data || t.error || !t.data) {
      await service.from('swing_videos').delete().eq('id', id)
      return NextResponse.json({ error: NOT_INSTALLED }, { status: 503 })
    }
    return NextResponse.json({ id, video: { path: videoPath, token: v.data.token }, thumb: { path: thumbPath, token: t.data.token } })
  }

  if (!isId(body?.id)) return NextResponse.json({ error: 'Unknown clip' }, { status: 400 })
  const { data: row } = await service.from('swing_videos').select('id, user_id, video_path, thumb_path, status').eq('id', body.id).maybeSingle()
  if (!row) return NextResponse.json({ error: 'That clip has gone' }, { status: 404 })
  const role = await roleFor(service, user.id, row.user_id)
  if (!role) return NextResponse.json({ error: 'Not your clip' }, { status: 403 })
  const now = new Date().toISOString()

  if (body.action === 'finish') {
    if (role !== 'owner') return NextResponse.json({ error: 'Not your clip' }, { status: 403 })
    // Only show it once the video really is in storage
    const folder = row.video_path.split('/')[0]
    const name = row.video_path.split('/')[1]
    const { data: files } = await service.storage.from(SWING_BUCKET).list(folder, { search: name.replace(/\.[a-z0-9]+$/, '') })
    if (!(files ?? []).some((f: { name: string }) => f.name === name)) return NextResponse.json({ error: 'The video did not finish uploading. Try again.' }, { status: 409 })
    await service.from('swing_videos').update({ status: 'ready', updated_at: now }).eq('id', row.id)
    return NextResponse.json({ ok: true })
  }

  if (body.action === 'update') {
    if (role !== 'owner') return NextResponse.json({ error: 'Only the player can change this' }, { status: 403 })
    const update: Record<string, unknown> = { updated_at: now }
    if ('club' in body) update.club = (CLUBS as readonly string[]).includes(body.club) ? body.club : null
    if ('area' in body) update.area = (SWING_AREAS as string[]).includes(body.area) ? body.area : null
    if ('note' in body) update.note = text(body.note, 300)
    await service.from('swing_videos').update(update).eq('id', row.id)
    return NextResponse.json({ ok: true })
  }

  if (body.action === 'drawings') {
    const drawings = cleanDrawings(body.drawings)
    await service.from('swing_videos').update({ drawings, updated_at: now }).eq('id', row.id)
    return NextResponse.json({ ok: true, drawings })
  }

  if (body.action === 'coach_note') {
    if (role !== 'coach') return NextResponse.json({ error: 'Only their coach can add a coach note' }, { status: 403 })
    const note = text(body.note, 1000)
    await service.from('swing_videos').update({ coach_note: note, coach_note_at: note ? now : null, updated_at: now }).eq('id', row.id)
    return NextResponse.json({ ok: true, note })
  }

  if (body.action === 'delete') {
    if (role !== 'owner') return NextResponse.json({ error: 'Only the player can delete a clip' }, { status: 403 })
    await service.storage.from(SWING_BUCKET).remove([row.video_path, row.thumb_path].filter(Boolean))
    await service.from('swing_videos').delete().eq('id', row.id)
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
