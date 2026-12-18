'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { AREA_LABEL, CLUBS, MAX_SWINGS, SWING_AREAS, SWING_BUCKET, trimLength, MAX_CLIP_SECONDS, type SwingArea } from '@/lib/swings'
import { loadClip, shrinkClip, grabThumb, canShrink, originalIsOk, type LoadedClip } from '@/lib/swing-encode'

export interface ClipCard {
  id: string
  thumbUrl: string | null
  club: string | null
  area: SwingArea | null
  note: string | null
  coach_note: string | null
  recorded_on: string
  drawings: unknown[]
}

interface Props {
  clips: ClipCard[]
  /** Link to one clip: base + '/' + id */
  base: string
  /** The player's own library (can add and compare) or a coach looking at a player */
  mode: 'player' | 'coach'
  installed: boolean
  suggestedArea?: SwingArea | null
  suggestedWhy?: string | null
}

const card = { backgroundColor: '#1A1D27', border: '1px solid #2E3247' }
const fmtDate = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

export default function SwingLibrary({ clips, base, mode, installed, suggestedArea, suggestedWhy }: Props) {
  const router = useRouter()
  const [adding, setAdding] = useState(false)
  const [comparing, setComparing] = useState<string[] | null>(null)
  const [areaFilter, setAreaFilter] = useState<SwingArea | 'all'>('all')
  const shown = clips.filter(c => areaFilter === 'all' || c.area === areaFilter)
  const full = clips.length >= MAX_SWINGS

  function toggleCompare(id: string) {
    setComparing(c => {
      const list = c ?? []
      if (list.includes(id)) return list.filter(x => x !== id)
      return list.length >= 2 ? [list[1], id] : [...list, id]
    })
  }

  return (
    <div>
      {mode === 'player' && !adding && (
        <div className="grid grid-cols-2 gap-3 mb-4">
          <button type="button" disabled={full || !installed} onClick={() => setAdding(true)} className="rounded-xl font-semibold text-sm" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '52px', opacity: full || !installed ? 0.45 : 1 }}>
            Film or add a swing
          </button>
          <button type="button" disabled={clips.length < 2} onClick={() => setComparing(c => (c ? null : []))} className="rounded-xl text-sm" style={{ ...card, color: comparing ? '#F0F0F0' : '#9A9DB0', minHeight: '52px', opacity: clips.length < 2 ? 0.45 : 1, borderColor: comparing ? '#CC2222' : '#2E3247' }}>
            {comparing ? 'Cancel compare' : 'Compare two'}
          </button>
        </div>
      )}
      {mode === 'player' && full && !adding && (
        <p className="text-xs mb-4" style={{ color: '#F59E0B' }}>You have {MAX_SWINGS} clips, the most you can keep. Delete an old one to add another.</p>
      )}
      {!installed && <p className="text-sm mb-4" style={{ color: '#F59E0B' }}>Swing videos are not switched on yet. Check back soon.</p>}

      {adding && <AddSwing suggestedArea={suggestedArea ?? null} suggestedWhy={suggestedWhy ?? null} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); router.refresh(); setTimeout(() => router.refresh(), 1500) }} />}

      {comparing && (
        <div className="p-3 rounded-xl mb-4 flex items-center justify-between gap-3" style={{ ...card, borderColor: '#CC2222' }}>
          <p className="text-sm" style={{ color: '#9A9DB0' }}>{comparing.length < 2 ? `Tap ${2 - comparing.length} clip${comparing.length === 1 ? '' : 's'} to compare.` : 'Ready.'}</p>
          {comparing.length === 2 && (
            <Link href={`${base}/compare?a=${comparing[0]}&b=${comparing[1]}`} className="px-4 rounded-lg text-sm font-semibold flex items-center" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '44px' }}>Side by side →</Link>
          )}
        </div>
      )}

      {clips.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2 mb-3" style={{ scrollbarWidth: 'none' }}>
          {(['all', ...SWING_AREAS] as const).map(a => (
            <button key={a} type="button" onClick={() => setAreaFilter(a)} className="flex-shrink-0 px-3 rounded-lg text-sm" style={{ minHeight: '44px', backgroundColor: areaFilter === a ? '#CC222220' : '#1A1D27', color: areaFilter === a ? '#F0F0F0' : '#9A9DB0', border: `1px solid ${areaFilter === a ? '#CC222260' : '#2E3247'}` }}>
              {a === 'all' ? `All (${clips.length})` : AREA_LABEL[a]}
            </button>
          ))}
        </div>
      )}

      {clips.length === 0 && installed && !adding && (
        <div className="p-5 rounded-2xl text-center" style={card}>
          <p className="text-base font-semibold mb-1" style={{ color: '#F0F0F0' }}>{mode === 'player' ? 'No swings yet' : 'No swings from this player yet'}</p>
          <p className="text-sm" style={{ color: '#9A9DB0', lineHeight: 1.5 }}>
            {mode === 'player'
              ? 'Prop the phone up behind you or face on, film one swing, and keep the best 15 seconds. Then draw lines on it, add a shot tracer, and put it beside last month.'
              : 'When they film a swing it shows here. You can draw on it and leave them a note.'}
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        {shown.map(c => {
          const picked = comparing?.includes(c.id)
          const inner = (
            <>
              <div className="relative w-full" style={{ aspectRatio: '3 / 4', backgroundColor: '#0F1117' }}>
                {c.thumbUrl
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={c.thumbUrl} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                  : <span className="absolute inset-0 flex items-center justify-center text-xs" style={{ color: '#9A9DB0' }}>No preview</span>}
                {c.coach_note && <span className="absolute top-2 left-2 px-2 py-0.5 rounded text-xs font-semibold" style={{ backgroundColor: '#22C55E', color: '#0F1117' }}>Coach note</span>}
                {c.drawings.length > 0 && <span className="absolute top-2 right-2 px-2 py-0.5 rounded text-xs" style={{ backgroundColor: '#0F1117CC', color: '#F0F0F0' }}>Drawn</span>}
                {picked && <span className="absolute inset-0" style={{ border: '3px solid #CC2222', borderRadius: '12px 12px 0 0' }} />}
              </div>
              <div className="p-2">
                <p className="text-sm font-semibold truncate" style={{ color: '#F0F0F0' }}>{c.club ?? (c.area ? AREA_LABEL[c.area] : 'Swing')}</p>
                <p className="text-xs" style={{ color: '#9A9DB0', fontFamily: 'var(--font-dm-mono)' }}>{fmtDate(c.recorded_on)}{c.club && c.area ? ` · ${AREA_LABEL[c.area]}` : ''}</p>
              </div>
            </>
          )
          return comparing
            ? <button key={c.id} type="button" onClick={() => toggleCompare(c.id)} className="text-left rounded-xl overflow-hidden" style={card}>{inner}</button>
            : <Link key={c.id} href={`${base}/${c.id}`} className="rounded-xl overflow-hidden block" style={card}>{inner}</Link>
        })}
      </div>
    </div>
  )
}

// ─── Adding a swing ──────────────────────────────────────────────────────────

function AddSwing({ suggestedArea, suggestedWhy, onClose, onSaved }: { suggestedArea: SwingArea | null; suggestedWhy: string | null; onClose: () => void; onSaved: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const libraryRef = useRef<HTMLInputElement>(null)
  const cancelRef = useRef(false)
  const [file, setFile] = useState<File | null>(null)
  const [clip, setClip] = useState<LoadedClip | null>(null)
  const [start, setStart] = useState(0)
  const [club, setClub] = useState<string>('')
  const [area, setArea] = useState<SwingArea | ''>(suggestedArea ?? '')
  const [note, setNote] = useState('')
  const [under18, setUnder18] = useState(false)
  const [guardianOk, setGuardianOk] = useState(false)
  const [phase, setPhase] = useState<'pick' | 'edit' | 'shrinking' | 'uploading'>('pick')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => () => { cancelRef.current = true; if (clip) URL.revokeObjectURL(clip.url) }, [clip])

  async function onFile(f: File | undefined) {
    setError('')
    if (!f || !videoRef.current) return
    try {
      const loaded = await loadClip(f, videoRef.current)
      setFile(f); setClip(loaded)
      // Most phone clips have a few seconds of walking up first: start near the end
      setStart(Math.max(0, (loaded.duration || 0) - MAX_CLIP_SECONDS))
      setPhase('edit')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That video could not be opened.')
    }
  }

  const len = clip ? trimLength(clip.duration, start) : 0

  useEffect(() => {
    if (phase === 'edit' && videoRef.current && clip) {
      videoRef.current.currentTime = start
    }
  }, [start, phase, clip])

  async function save() {
    if (!file || !clip || !videoRef.current) return
    if (under18 && !guardianOk) { setError('For a golfer under 18, tick that a parent or guardian has agreed.'); return }
    setError('')
    cancelRef.current = false
    const video = videoRef.current
    let blob: Blob = file
    let mime = file.type || 'video/mp4'
    let duration = clip.duration

    // Shrink on the phone first unless the clip is already small and short
    const alreadySmall = file.size < 6 * 1024 * 1024 && clip.duration <= MAX_CLIP_SECONDS + 1
    if (!alreadySmall) {
      if (canShrink()) {
        setPhase('shrinking'); setProgress(0)
        const out = await shrinkClip(video, start, len, setProgress, () => cancelRef.current)
        if (cancelRef.current) return
        if (out) { blob = out.blob; mime = out.mime; duration = len }
        else if (!originalIsOk(file, clip.duration)) { setPhase('edit'); setError('This phone could not shrink that clip. Trim it to just the swing in your Photos app, then add it again.'); return }
      } else if (!originalIsOk(file, clip.duration)) {
        setError('That clip is too long for this phone to send. Trim it to just the swing in your Photos app, then add it again.')
        return
      }
    }

    setPhase('uploading'); setProgress(0)
    const thumb = await grabThumb(video, Math.min(clip.duration, start + len * 0.35)).catch(() => null)
    try {
      const res = await fetch('/api/swings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start', size: blob.size, mime, duration, club: club || null, area: area || null, note, under18, guardianOk }) })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error ?? 'Could not start the upload.')
      const storage = createClient().storage.from(SWING_BUCKET)
      setProgress(0.15)
      const up = await storage.uploadToSignedUrl(j.video.path, j.video.token, blob, { contentType: mime })
      if (up.error) throw new Error('The video did not upload. Check your signal and try again.')
      setProgress(0.85)
      if (thumb) await storage.uploadToSignedUrl(j.thumb.path, j.thumb.token, thumb, { contentType: 'image/jpeg' }).catch(() => null)
      const fin = await fetch('/api/swings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'finish', id: j.id }) })
      if (!fin.ok) throw new Error((await fin.json().catch(() => ({}))).error ?? 'The upload did not finish.')
      setProgress(1)
      onSaved()
    } catch (e) {
      setPhase('edit')
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.')
    }
  }

  const busy = phase === 'shrinking' || phase === 'uploading'

  return (
    <div className="p-4 rounded-2xl mb-4" style={card}>
      <div className="flex items-center justify-between mb-3">
        <p className="text-base font-semibold" style={{ color: '#F0F0F0' }}>Add a swing</p>
        <button type="button" onClick={() => { cancelRef.current = true; onClose() }} className="text-sm px-2" style={{ color: '#9A9DB0', minHeight: '44px' }}>Cancel</button>
      </div>

      {/* The phone's own camera opens from this input, in Safari and in the app */}
      <input ref={cameraRef} type="file" accept="video/*" capture="environment" className="hidden" onChange={e => onFile(e.target.files?.[0])} />
      <input ref={libraryRef} type="file" accept="video/*" className="hidden" onChange={e => onFile(e.target.files?.[0])} />

      <video ref={videoRef} playsInline muted className={phase === 'pick' ? 'hidden' : 'w-full rounded-xl mb-3'} style={{ maxHeight: '55vh', backgroundColor: '#0F1117' }} />

      {phase === 'pick' && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => cameraRef.current?.click()} className="rounded-xl font-semibold text-sm" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '56px' }}>Film now</button>
            <button type="button" onClick={() => libraryRef.current?.click()} className="rounded-xl text-sm" style={{ backgroundColor: '#22263A', color: '#F0F0F0', border: '1px solid #2E3247', minHeight: '56px' }}>Choose a video</button>
          </div>
          <p className="text-xs mt-3" style={{ color: '#9A9DB0', lineHeight: 1.5 }}>Tip: phone at hip height, down the line (behind your hands) or face on. Slow motion clips work too.</p>
        </>
      )}

      {phase === 'edit' && clip && (
        <>
          {clip.duration > MAX_CLIP_SECONDS + 0.5 && (
            <div className="mb-4">
              <label className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#9A9DB0' }}>Keep 15 seconds from</label>
              <input type="range" min={0} max={Math.max(0, clip.duration - 1)} step={0.1} value={start} onChange={e => setStart(Number(e.target.value))} className="w-full" style={{ accentColor: '#CC2222', minHeight: '44px' }} />
              <p className="text-xs" style={{ color: '#9A9DB0', fontFamily: 'var(--font-dm-mono)' }}>{start.toFixed(1)}s to {(start + len).toFixed(1)}s of {clip.duration.toFixed(1)}s</p>
            </div>
          )}
          <label className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#9A9DB0' }}>Area</label>
          {suggestedArea && suggestedWhy && <p className="text-xs mb-1" style={{ color: '#9A9DB0' }}>{suggestedWhy}</p>}
          <div className="grid grid-cols-2 gap-2 mt-1 mb-3">
            {SWING_AREAS.map(a => (
              <button key={a} type="button" onClick={() => setArea(area === a ? '' : a)} className="rounded-lg text-sm" style={{ minHeight: '44px', backgroundColor: area === a ? '#CC222220' : '#22263A', color: area === a ? '#F0F0F0' : '#9A9DB0', border: `1px solid ${area === a ? '#CC2222' : '#2E3247'}` }}>{AREA_LABEL[a]}</button>
            ))}
          </div>
          <label className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#9A9DB0' }}>Club</label>
          <select value={club} onChange={e => setClub(e.target.value)} className="w-full rounded-lg px-3 mt-1 mb-3 text-sm" style={{ backgroundColor: '#22263A', color: '#F0F0F0', border: '1px solid #2E3247', minHeight: '44px' }}>
            <option value="">Not set</option>
            {CLUBS.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <label className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#9A9DB0' }}>Note (optional)</label>
          <input value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder="Working on: takeaway on plane" className="w-full rounded-lg px-3 mt-1 mb-3 text-sm" style={{ backgroundColor: '#22263A', color: '#F0F0F0', border: '1px solid #2E3247', minHeight: '44px' }} />

          <label className="flex items-start gap-3 mb-2 text-sm" style={{ color: '#F0F0F0', minHeight: '44px' }}>
            <input type="checkbox" checked={under18} onChange={e => { setUnder18(e.target.checked); if (!e.target.checked) setGuardianOk(false) }} className="mt-1" style={{ width: 20, height: 20, accentColor: '#CC2222' }} />
            <span>The golfer in this video is under 18</span>
          </label>
          {under18 && (
            <label className="flex items-start gap-3 mb-3 text-sm" style={{ color: '#F0F0F0', minHeight: '44px' }}>
              <input type="checkbox" checked={guardianOk} onChange={e => setGuardianOk(e.target.checked)} className="mt-1" style={{ width: 20, height: 20, accentColor: '#CC2222' }} />
              <span>A parent or guardian has agreed to this video being kept in TM Stats. Only the golfer and their own coach can ever see it.</span>
            </label>
          )}
          <button type="button" onClick={save} className="w-full rounded-xl font-semibold text-base mt-2" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '52px' }}>Save swing</button>
          <button type="button" onClick={() => { setPhase('pick'); setClip(null); setFile(null) }} className="w-full text-sm mt-2" style={{ color: '#9A9DB0', minHeight: '44px' }}>Pick a different video</button>
        </>
      )}

      {busy && (
        <div className="mt-2">
          <p className="text-sm mb-2" style={{ color: '#F0F0F0' }}>{phase === 'shrinking' ? 'Making it smaller for upload. Keep this screen open.' : 'Uploading…'}</p>
          <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: '#22263A' }}>
            <div className="h-full" style={{ width: `${Math.round(progress * 100)}%`, backgroundColor: '#CC2222', transition: 'width 0.2s' }} />
          </div>
        </div>
      )}
      {error && <p className="text-sm mt-3" style={{ color: '#EF4444' }}>{error}</p>}
      <p className="text-xs mt-3" style={{ color: '#9A9DB0', lineHeight: 1.5 }}>Private. Only you{` `}and your coach, if you have one on TM Stats, can see your swings.</p>
    </div>
  )
}
