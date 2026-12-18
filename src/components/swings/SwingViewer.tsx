'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { angleDegrees, containRect, DRAW_COLORS, MAX_DRAWINGS, tracerPoint, tracerProgress, type DrawColor, type Drawing, type Pt } from '@/lib/swings'

// One swing clip with slow motion, frame by frame, drawing tools and a shot tracer.
// Drawings are saved to the clip so the player and their coach see the same thing.

type Tool = 'none' | 'line' | 'circle' | 'free' | 'angle' | 'tracer'
const TOOLS: { key: Tool; label: string }[] = [
  { key: 'line', label: 'Line' },
  { key: 'circle', label: 'Circle' },
  { key: 'angle', label: 'Angle' },
  { key: 'free', label: 'Draw' },
  { key: 'tracer', label: 'Tracer' },
]
const SPEEDS = [1, 0.5, 0.25]
const FRAME = 1 / 30

// ─── Drawing on a canvas ─────────────────────────────────────────────────────

function paint(ctx: CanvasRenderingContext2D, drawings: Drawing[], draft: Drawing | null, rect: { x: number; y: number; w: number; h: number }, now: number, playing: boolean, dpr: number) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, ctx.canvas.width / dpr, ctx.canvas.height / dpr)
  const P = (p: Pt) => ({ x: rect.x + p.x * rect.w, y: rect.y + p.y * rect.h })
  const lw = Math.max(2.5, rect.w / 160)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const d of draft ? [...drawings, draft] : drawings) {
    ctx.strokeStyle = d.color
    ctx.fillStyle = d.color
    ctx.lineWidth = lw
    ctx.shadowColor = 'rgba(0,0,0,0.6)'
    ctx.shadowBlur = 3
    if (d.kind === 'line') {
      const a = P(d.a), b = P(d.b)
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke()
    } else if (d.kind === 'circle') {
      const c = P(d.c), r = P(d.r)
      ctx.beginPath(); ctx.arc(c.x, c.y, Math.hypot(r.x - c.x, r.y - c.y), 0, Math.PI * 2); ctx.stroke()
    } else if (d.kind === 'free') {
      ctx.beginPath()
      d.pts.forEach((p, i) => { const q = P(p); if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y) })
      ctx.stroke()
    } else if (d.kind === 'angle') {
      const a = P(d.a), v = P(d.v), b = P(d.b)
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(v.x, v.y); ctx.lineTo(b.x, b.y); ctx.stroke()
      const deg = angleDegrees(d.a, d.v, d.b, rect.w / rect.h)
      ctx.font = `600 ${Math.max(14, rect.w / 22)}px ui-monospace, monospace`
      ctx.shadowBlur = 0
      const label = `${deg}°`
      const tw = ctx.measureText(label).width
      ctx.fillStyle = '#0F1117CC'
      ctx.fillRect(v.x + 8, v.y - 26, tw + 12, 26)
      ctx.fillStyle = d.color
      ctx.fillText(label, v.x + 14, v.y - 7)
    } else if (d.kind === 'tracer') {
      // While the clip plays the flight draws itself from the strike; paused, it shows whole
      const prog = playing ? tracerProgress(d.t0, d.dur, now) : 1
      if (prog <= 0) continue
      const steps = 60
      const pts: { x: number; y: number }[] = []
      for (let i = 0; i <= Math.round(steps * prog); i++) pts.push(P(tracerPoint(d, i / steps)))
      if (pts.length < 2) continue
      // Glow, then the bright core
      for (const [w, alpha] of [[lw * 4, 0.25], [lw * 2, 0.45], [lw, 1]] as const) {
        ctx.globalAlpha = alpha
        ctx.lineWidth = w
        ctx.shadowBlur = alpha === 1 ? 6 : 0
        ctx.shadowColor = d.color
        ctx.beginPath()
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      const head = pts[pts.length - 1]
      ctx.fillStyle = '#FFFFFF'
      ctx.beginPath(); ctx.arc(head.x, head.y, lw * 0.9, 0, Math.PI * 2); ctx.fill()
    }
  }
  ctx.shadowBlur = 0
  ctx.globalAlpha = 1
}

// ─── The video with its drawing layer ────────────────────────────────────────

interface StageProps {
  src: string | null
  drawings: Drawing[]
  tool?: Tool
  color?: DrawColor
  onAdd?: (d: Drawing) => void
  videoRef: React.RefObject<HTMLVideoElement | null>
  onTime?: (t: number) => void
  onPlaying?: (p: boolean) => void
  onMeta?: (duration: number) => void
  maxHeight?: string
  hint?: (h: string) => void
}

export function SwingStage({ src, drawings, tool = 'none', color = '#EF4444', onAdd, videoRef, onTime, onPlaying, onMeta, maxHeight = '62vh', hint }: StageProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const draftRef = useRef<Drawing | null>(null)
  const tapsRef = useRef<Pt[]>([])
  const drawingsRef = useRef(drawings)
  useEffect(() => { drawingsRef.current = drawings }, [drawings])

  const rect = useCallback(() => {
    const box = boxRef.current, v = videoRef.current
    if (!box || !v) return { x: 0, y: 0, w: 1, h: 1 }
    return containRect(v.videoWidth, v.videoHeight, box.clientWidth, box.clientHeight)
  }, [videoRef])

  const redraw = useCallback(() => {
    const c = canvasRef.current, box = boxRef.current, v = videoRef.current
    if (!c || !box || !v) return
    const dpr = window.devicePixelRatio || 1
    const w = box.clientWidth, h = box.clientHeight
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr) }
    const ctx = c.getContext('2d')
    if (!ctx) return
    paint(ctx, drawingsRef.current, draftRef.current, rect(), v.currentTime, !v.paused, dpr)
  }, [rect, videoRef])

  // Repaint every frame while playing (the tracer animates), and on any change
  useEffect(() => {
    let raf = 0
    const loop = () => { redraw(); onTime?.(videoRef.current?.currentTime ?? 0); raf = requestAnimationFrame(loop) }
    raf = requestAnimationFrame(loop)
    const ro = new ResizeObserver(() => redraw())
    if (boxRef.current) ro.observe(boxRef.current)
    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [redraw, onTime, videoRef])

  // A new tool starts fresh (the paint loop picks the change up on the next frame)
  useEffect(() => { tapsRef.current = []; draftRef.current = null }, [tool])

  const toPt = (e: React.PointerEvent): Pt | null => {
    const box = boxRef.current
    if (!box) return null
    const b = box.getBoundingClientRect(), r = rect()
    const x = (e.clientX - b.left - r.x) / r.w, y = (e.clientY - b.top - r.y) / r.h
    if (x < -0.02 || x > 1.02 || y < -0.02 || y > 1.02) return null
    return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) }
  }

  function down(e: React.PointerEvent) {
    if (tool === 'none' || !onAdd) return
    const p = toPt(e)
    if (!p) return
    e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'line') draftRef.current = { kind: 'line', color, a: p, b: p }
    else if (tool === 'circle') draftRef.current = { kind: 'circle', color, c: p, r: p }
    else if (tool === 'free') draftRef.current = { kind: 'free', color, pts: [p] }
    else if (tool === 'angle') {
      const taps = [...tapsRef.current, p]
      tapsRef.current = taps
      if (taps.length === 1) { draftRef.current = { kind: 'line', color, a: p, b: p }; hint?.('Now tap the corner of the angle.') }
      else if (taps.length === 2) { draftRef.current = { kind: 'angle', color, a: taps[0], v: p, b: p }; hint?.('Now tap the end of the second line.') }
      else { onAdd({ kind: 'angle', color, a: taps[0], v: taps[1], b: p }); tapsRef.current = []; draftRef.current = null; hint?.('Tap three points: one end, the corner, the other end.') }
    } else if (tool === 'tracer') {
      const taps = [...tapsRef.current, p]
      tapsRef.current = taps
      if (taps.length === 1) { draftRef.current = null; hint?.('Now tap where the ball finished (or where it leaves the picture).') }
      else {
        const v = videoRef.current
        onAdd({ kind: 'tracer', color, start: taps[0], end: p, height: 0.5, curve: 0, t0: v?.currentTime ?? 0, dur: 1.6 })
        tapsRef.current = []
        hint?.('Tracer added. Shape it with the sliders below, then press play.')
      }
    }
    redraw()
  }
  function move(e: React.PointerEvent) {
    const d = draftRef.current
    if (!d) return
    const p = toPt(e)
    if (!p) return
    if (d.kind === 'line' && tool === 'line') d.b = p
    else if (d.kind === 'line' && tool === 'angle' && tapsRef.current.length === 1) d.b = p
    else if (d.kind === 'angle') d.b = p
    else if (d.kind === 'circle') d.r = p
    else if (d.kind === 'free') { const last = d.pts[d.pts.length - 1]; if (Math.hypot(p.x - last.x, p.y - last.y) > 0.004) d.pts.push(p) }
    redraw()
  }
  function up() {
    const d = draftRef.current
    if (!d || !onAdd || tool === 'angle' || tool === 'tracer') return
    draftRef.current = null
    const tiny = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y) < 0.01
    if (d.kind === 'line' && tiny(d.a, d.b)) return
    if (d.kind === 'circle' && tiny(d.c, d.r)) return
    if (d.kind === 'free' && d.pts.length < 2) return
    onAdd(d)
  }

  return (
    <div ref={boxRef} className="relative w-full rounded-xl overflow-hidden" style={{ backgroundColor: '#000', height: maxHeight }}>
      <video
        ref={videoRef}
        src={src ?? undefined}
        playsInline
        muted
        preload="metadata"
        className="absolute inset-0 w-full h-full"
        style={{ objectFit: 'contain' }}
        onLoadedMetadata={e => { onMeta?.(e.currentTarget.duration); redraw() }}
        onPlay={() => onPlaying?.(true)}
        onPause={() => onPlaying?.(false)}
        onEnded={() => onPlaying?.(false)}
      />
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full"
        style={{ touchAction: tool === 'none' ? 'auto' : 'none', cursor: tool === 'none' ? 'default' : 'crosshair' }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
    </div>
  )
}

// ─── Play controls, shared by one clip and side by side ──────────────────────

export function PlayControls({ videos, duration, time, playing, onSeek }: { videos: React.RefObject<HTMLVideoElement | null>[]; duration: number; time: number; playing: boolean; onSeek?: (t: number) => void }) {
  const [speed, setSpeed] = useState(1)
  const all = () => videos.map(v => v.current).filter((v): v is HTMLVideoElement => !!v)
  const toggle = () => {
    const vs = all()
    if (vs.some(v => !v.paused)) vs.forEach(v => v.pause())
    else vs.forEach(v => { v.playbackRate = speed; if (v.ended) v.currentTime = 0; void v.play().catch(() => {}) })
  }
  const step = (d: number) => all().forEach(v => { v.pause(); v.currentTime = Math.min(v.duration || 0, Math.max(0, v.currentTime + d)) })
  const setRate = (s: number) => { setSpeed(s); all().forEach(v => { v.playbackRate = s }) }
  const btn = { backgroundColor: '#22263A', color: '#F0F0F0', border: '1px solid #2E3247', minHeight: '44px' }
  return (
    <div className="mt-3">
      {onSeek && duration > 0 && (
        <input type="range" min={0} max={duration} step={0.01} value={Math.min(time, duration)} onChange={e => onSeek(Number(e.target.value))} className="w-full mb-2" style={{ accentColor: '#CC2222', minHeight: '36px' }} aria-label="Position in the clip" />
      )}
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => step(-FRAME)} className="rounded-lg px-3 text-sm" style={btn} aria-label="Back one frame">‹ Frame</button>
        <button type="button" onClick={toggle} className="flex-1 rounded-lg font-semibold text-sm" style={{ ...btn, backgroundColor: '#CC2222', border: '1px solid #CC2222' }}>{playing ? 'Pause' : 'Play'}</button>
        <button type="button" onClick={() => step(FRAME)} className="rounded-lg px-3 text-sm" style={btn} aria-label="Forward one frame">Frame ›</button>
      </div>
      <div className="flex gap-2 mt-2">
        {SPEEDS.map(s => (
          <button key={s} type="button" onClick={() => setRate(s)} className="flex-1 rounded-lg text-sm" style={{ ...btn, backgroundColor: speed === s ? '#CC222220' : '#22263A', borderColor: speed === s ? '#CC2222' : '#2E3247', fontFamily: 'var(--font-dm-mono)' }}>
            {s === 1 ? 'Normal' : s === 0.5 ? '½ speed' : '¼ speed'}
          </button>
        ))}
      </div>
    </div>
  )
}

// ─── One clip, with the tools ────────────────────────────────────────────────

interface ViewerProps {
  id: string
  videoUrl: string | null
  initialDrawings: Drawing[]
  role: 'owner' | 'coach'
  coachNote: string | null
  coachNoteAt: string | null
  title: string
  subtitle: string
  note: string | null
  backHref: string
}

export default function SwingViewer({ id, videoUrl, initialDrawings, role, coachNote, coachNoteAt, title, subtitle, note, backHref }: ViewerProps) {
  const router = useRouter()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [drawings, setDrawings] = useState<Drawing[]>(initialDrawings)
  const [savedJson, setSavedJson] = useState(JSON.stringify(initialDrawings))
  const [tool, setTool] = useState<Tool>('none')
  const [color, setColor] = useState<DrawColor>('#EF4444')
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [hint, setHint] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [coachText, setCoachText] = useState(coachNote ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const dirty = JSON.stringify(drawings) !== savedJson
  const lastTracerIdx = drawings.map(d => d.kind).lastIndexOf('tracer')
  const tracer = lastTracerIdx >= 0 ? (drawings[lastTracerIdx] as Extract<Drawing, { kind: 'tracer' }>) : null

  const onTime = useCallback((t: number) => setTime(t), [])

  function pickTool(t: Tool) {
    const next = tool === t ? 'none' : t
    setTool(next)
    videoRef.current?.pause()
    setHint(next === 'tracer' ? 'Move to the frame where the ball is struck (use Frame), then tap the ball.'
      : next === 'angle' ? 'Tap three points: one end, the corner, the other end.'
      : next === 'none' ? '' : 'Drag on the video to draw.')
  }

  function add(d: Drawing) {
    setDrawings(ds => (ds.length >= MAX_DRAWINGS ? ds : [...ds, d]))
  }
  function patchTracer(p: Partial<Extract<Drawing, { kind: 'tracer' }>>) {
    setDrawings(ds => ds.map((d, i) => (i === lastTracerIdx && d.kind === 'tracer' ? { ...d, ...p } : d)))
  }

  async function saveDrawings() {
    setSaving(true); setMsg('')
    const res = await fetch('/api/swings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'drawings', id, drawings }) })
    const j = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) { setMsg(j.error ?? 'Could not save. Try again.'); return }
    setSavedJson(JSON.stringify(j.drawings ?? drawings))
    setMsg(role === 'coach' ? 'Saved. Your player sees these lines too.' : 'Saved.')
  }

  async function saveCoachNote() {
    setSaving(true); setMsg('')
    const res = await fetch('/api/swings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'coach_note', id, note: coachText }) })
    setSaving(false)
    setMsg(res.ok ? 'Note saved. Your player sees it on this clip.' : 'Could not save the note. Try again.')
  }

  async function remove() {
    const res = await fetch('/api/swings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete', id }) })
    if (res.ok) { router.push(backHref); router.refresh() } else setMsg('Could not delete it. Try again.')
  }

  const chip = (active: boolean) => ({ minHeight: '44px', backgroundColor: active ? '#CC222220' : '#22263A', color: active ? '#F0F0F0' : '#9A9DB0', border: `1px solid ${active ? '#CC2222' : '#2E3247'}` })

  return (
    <div>
      <div className="mb-3">
        <h1 className="text-xl font-bold" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>{title}</h1>
        <p className="text-xs" style={{ color: '#9A9DB0', fontFamily: 'var(--font-dm-mono)' }}>{subtitle}</p>
        {note && <p className="text-sm mt-1" style={{ color: '#9A9DB0' }}>{note}</p>}
      </div>

      {videoUrl
        ? <SwingStage src={videoUrl} drawings={drawings} tool={tool} color={color} onAdd={add} videoRef={videoRef} onTime={onTime} onPlaying={setPlaying} onMeta={setDuration} hint={setHint} />
        : <div className="p-6 rounded-xl text-center text-sm" style={{ backgroundColor: '#1A1D27', color: '#9A9DB0' }}>This video could not be loaded. Refresh the page to try again.</div>}

      <PlayControls videos={[videoRef]} duration={duration} time={time} playing={playing} onSeek={t => { if (videoRef.current) videoRef.current.currentTime = t }} />

      <div className="mt-4 p-3 rounded-xl" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
        <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
          {TOOLS.map(t => <button key={t.key} type="button" onClick={() => pickTool(t.key)} className="flex-shrink-0 px-3 rounded-lg text-sm" style={chip(tool === t.key)}>{t.label}</button>)}
        </div>
        <div className="flex items-center gap-2 mt-2">
          {DRAW_COLORS.map(c => (
            <button key={c} type="button" onClick={() => setColor(c)} aria-label={`Colour ${c}`} className="rounded-full" style={{ width: 32, height: 32, backgroundColor: c, border: color === c ? '3px solid #F0F0F0' : '2px solid #2E3247' }} />
          ))}
          <span className="flex-1" />
          <button type="button" disabled={drawings.length === 0} onClick={() => setDrawings(ds => ds.slice(0, -1))} className="px-3 rounded-lg text-sm" style={{ ...chip(false), opacity: drawings.length ? 1 : 0.4 }}>Undo</button>
          <button type="button" disabled={drawings.length === 0} onClick={() => setDrawings([])} className="px-3 rounded-lg text-sm" style={{ ...chip(false), opacity: drawings.length ? 1 : 0.4 }}>Clear</button>
        </div>
        {hint && <p className="text-xs mt-2" style={{ color: '#FACC15' }}>{hint}</p>}

        {tracer && (tool === 'tracer' || tool === 'none') && (
          <div className="mt-3 grid gap-2">
            <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#9A9DB0' }}>Shot tracer</p>
            <label className="text-xs" style={{ color: '#9A9DB0' }}>Height
              <input type="range" min={0} max={1} step={0.01} value={tracer.height} onChange={e => patchTracer({ height: Number(e.target.value) })} className="w-full" style={{ accentColor: tracer.color }} />
            </label>
            <label className="text-xs" style={{ color: '#9A9DB0' }}>Shape: draw ← straight → fade
              <input type="range" min={-1} max={1} step={0.01} value={tracer.curve} onChange={e => patchTracer({ curve: Number(e.target.value) })} className="w-full" style={{ accentColor: tracer.color }} />
            </label>
            <label className="text-xs" style={{ color: '#9A9DB0' }}>Flight time on the clip <span style={{ fontFamily: 'var(--font-dm-mono)' }}>{tracer.dur.toFixed(1)}s</span>
              <input type="range" min={0.3} max={6} step={0.1} value={tracer.dur} onChange={e => patchTracer({ dur: Number(e.target.value) })} className="w-full" style={{ accentColor: tracer.color }} />
            </label>
            <button type="button" onClick={() => patchTracer({ t0: videoRef.current?.currentTime ?? tracer.t0 })} className="rounded-lg text-sm" style={chip(false)}>Ball is struck at this frame ({time.toFixed(2)}s)</button>
          </div>
        )}

        {dirty && (
          <button type="button" disabled={saving} onClick={saveDrawings} className="w-full rounded-xl font-semibold text-sm mt-3" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '48px' }}>{saving ? 'Saving…' : 'Save drawings'}</button>
        )}
      </div>

      {role === 'coach' ? (
        <div className="mt-4 p-3 rounded-xl" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
          <p className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: '#9A9DB0' }}>Note for your player</p>
          <textarea value={coachText} onChange={e => setCoachText(e.target.value)} maxLength={1000} rows={4} placeholder="What you see, and one thing to work on." className="w-full rounded-lg p-3 text-sm" style={{ backgroundColor: '#22263A', color: '#F0F0F0', border: '1px solid #2E3247' }} />
          <button type="button" disabled={saving} onClick={saveCoachNote} className="w-full rounded-xl font-semibold text-sm mt-2" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '48px' }}>Save note</button>
        </div>
      ) : coachNote ? (
        <div className="mt-4 p-3 rounded-xl" style={{ backgroundColor: '#22C55E15', border: '1px solid #22C55E40' }}>
          <p className="text-xs font-semibold uppercase tracking-widest mb-1" style={{ color: '#22C55E' }}>Coach note{coachNoteAt ? ` · ${new Date(coachNoteAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}</p>
          <p className="text-sm whitespace-pre-wrap" style={{ color: '#F0F0F0', lineHeight: 1.5 }}>{coachNote}</p>
        </div>
      ) : null}

      {msg && <p className="text-sm mt-3" style={{ color: msg.startsWith('Could not') ? '#EF4444' : '#22C55E' }}>{msg}</p>}

      {role === 'owner' && (
        <div className="mt-6">
          <button type="button" onClick={() => (confirmDelete ? remove() : setConfirmDelete(true))} className="w-full rounded-xl text-sm" style={{ minHeight: '48px', color: confirmDelete ? '#F0F0F0' : '#9A9DB0', backgroundColor: confirmDelete ? '#EF4444' : 'transparent', border: `1px solid ${confirmDelete ? '#EF4444' : '#2E3247'}` }}>
            {confirmDelete ? 'Yes, delete this clip for good' : 'Delete clip'}
          </button>
        </div>
      )}
    </div>
  )
}
