// Swing videos, server side: who can see what, and signed links to watch.
// Every query uses the service role, so every function here checks access itself.

import { createServiceClient } from '@/lib/supabase/service'
import { seesNewFeature } from '@/lib/new-features'
import { canUseSwings, SWING_BUCKET, cleanDrawings, type Drawing, type SwingArea } from '@/lib/swings'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = any
export const sb = (): SB => createServiceClient() as SB

export interface SwingRow {
  id: string
  user_id: string
  video_path: string
  thumb_path: string | null
  status: 'uploading' | 'ready'
  club: string | null
  area: SwingArea | null
  note: string | null
  coach_note: string | null
  coach_note_at: string | null
  drawings: unknown
  duration_s: number | null
  mime: string | null
  under_18: boolean
  recorded_on: string
  created_at: string
}

export interface SwingClip extends Omit<SwingRow, 'drawings'> {
  drawings: Drawing[]
  videoUrl: string | null
  thumbUrl: string | null
}

export async function isOnTeam(service: SB, userId: string): Promise<boolean> {
  const { data } = await service.from('team_members').select('id').eq('user_id', userId).limit(1)
  return Array.isArray(data) && data.length > 0
}

/** Can this account film and keep swings? `email` is the signed-in auth email (new-feature switch). */
export async function swingAccess(service: SB, userId: string, email: string | null | undefined): Promise<{ allowed: boolean; status: string | null }> {
  if (!seesNewFeature(email)) return { allowed: false, status: null }
  const { data: me } = await service.from('users').select('subscription_status').eq('id', userId).maybeSingle()
  const status = me?.subscription_status ?? null
  if (status === 'elite' || status === 'team') return { allowed: true, status }
  return { allowed: canUseSwings(status, await isOnTeam(service, userId)), status }
}

/** Is `coachId` the coach of a team that `playerId` belongs to? */
export async function coachesPlayer(service: SB, coachId: string, playerId: string): Promise<boolean> {
  const { data: me } = await service.from('users').select('subscription_status').eq('id', coachId).maybeSingle()
  if (me?.subscription_status !== 'team') return false
  const { data: teams } = await service.from('teams').select('id').eq('coach_user_id', coachId)
  const ids = (teams ?? []).map((t: { id: string }) => t.id)
  if (ids.length === 0) return false
  const { data: m } = await service.from('team_members').select('id').in('team_id', ids).eq('user_id', playerId).limit(1)
  return Array.isArray(m) && m.length > 0
}

/** What `viewerId` may do with clips belonging to `ownerId`. */
export async function roleFor(service: SB, viewerId: string, ownerId: string): Promise<'owner' | 'coach' | null> {
  if (viewerId === ownerId) return 'owner'
  return (await coachesPlayer(service, viewerId, ownerId)) ? 'coach' : null
}

const SELECT = 'id, user_id, video_path, thumb_path, status, club, area, note, coach_note, coach_note_at, drawings, duration_s, mime, under_18, recorded_on, created_at'

/** A player's finished clips, newest first, with links that work for one hour. */
export async function listClips(service: SB, ownerId: string): Promise<{ clips: SwingClip[]; installed: boolean }> {
  const { data, error } = await service.from('swing_videos').select(SELECT).eq('user_id', ownerId).eq('status', 'ready').order('created_at', { ascending: false }).limit(50)
  if (error) return { clips: [], installed: false }
  return { clips: await withUrls(service, data ?? []), installed: true }
}

export async function getClip(service: SB, id: string): Promise<SwingClip | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const { data } = await service.from('swing_videos').select(SELECT).eq('id', id).eq('status', 'ready').maybeSingle()
  if (!data) return null
  return (await withUrls(service, [data]))[0]
}

async function withUrls(service: SB, rows: SwingRow[]): Promise<SwingClip[]> {
  const paths = rows.flatMap(r => [r.video_path, r.thumb_path].filter((p): p is string => !!p))
  const urls = new Map<string, string>()
  if (paths.length) {
    const { data } = await service.storage.from(SWING_BUCKET).createSignedUrls(paths, 3600)
    for (const s of data ?? []) if (s?.path && s?.signedUrl) urls.set(s.path, s.signedUrl)
  }
  return rows.map(r => ({
    ...r,
    drawings: cleanDrawings(r.drawings),
    videoUrl: urls.get(r.video_path) ?? null,
    thumbUrl: r.thumb_path ? urls.get(r.thumb_path) ?? null : null,
  }))
}

/** Removes every swing file a player has. Used when an account is deleted. */
export async function removeAllSwingFiles(service: SB, userId: string): Promise<void> {
  try {
    const { data } = await service.storage.from(SWING_BUCKET).list(userId, { limit: 1000 })
    const paths = (data ?? []).map((f: { name: string }) => `${userId}/${f.name}`)
    if (paths.length) await service.storage.from(SWING_BUCKET).remove(paths)
  } catch {
    // The bucket may not exist yet; nothing to remove
  }
}
