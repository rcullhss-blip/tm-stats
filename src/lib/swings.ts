// Swing videos: the rules and the maths, with no browser or database calls,
// so they run under node --test (tests/swings.test.mjs).
//
// Drawings are stored in 0 to 1 coordinates across the video picture itself
// (not the screen), so a line drawn on a phone sits in the same place on a
// laptop and on the coach's screen.

export const SWING_BUCKET = 'swing-videos'
export const MAX_SWINGS = 20
export const MAX_CLIP_SECONDS = 15
export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024
export const VIDEO_MIMES = ['video/mp4', 'video/webm', 'video/quicktime'] as const
export type VideoMime = typeof VIDEO_MIMES[number]

export type SwingArea = 'offTee' | 'approach' | 'aroundGreen' | 'putting'
export const SWING_AREAS: SwingArea[] = ['offTee', 'approach', 'aroundGreen', 'putting']
export const AREA_LABEL: Record<SwingArea, string> = {
  offTee: 'Off the tee',
  approach: 'Approach',
  aroundGreen: 'Short game',
  putting: 'Putting',
}

export const CLUBS = ['Driver', '3 wood', '5 wood', 'Hybrid', '3 iron', '4 iron', '5 iron', '6 iron', '7 iron', '8 iron', '9 iron', 'PW', 'GW', 'SW', 'LW', 'Putter'] as const

/** Who may film and keep swing videos: Elite players, coaches, and players on a coach's team. */
export function canUseSwings(status: string | null | undefined, onTeam: boolean): boolean {
  return status === 'elite' || status === 'team' || onTeam
}

export function extensionFor(mime: string): 'mp4' | 'webm' | 'mov' {
  if (mime.startsWith('video/webm')) return 'webm'
  if (mime.startsWith('video/quicktime')) return 'mov'
  return 'mp4'
}

export function baseMime(mime: string): VideoMime | null {
  const m = mime.split(';')[0].trim().toLowerCase()
  return (VIDEO_MIMES as readonly string[]).includes(m) ? (m as VideoMime) : null
}

// ─── Drawings ────────────────────────────────────────────────────────────────

export type DrawColor = '#EF4444' | '#FACC15' | '#F0F0F0' | '#38BDF8' | '#22C55E'
export const DRAW_COLORS: DrawColor[] = ['#EF4444', '#FACC15', '#F0F0F0', '#38BDF8', '#22C55E']

export interface Pt { x: number; y: number }

export type Drawing =
  | { kind: 'line'; color: DrawColor; a: Pt; b: Pt }
  | { kind: 'circle'; color: DrawColor; c: Pt; r: Pt }        // r is a point on the edge
  | { kind: 'free'; color: DrawColor; pts: Pt[] }
  | { kind: 'angle'; color: DrawColor; a: Pt; v: Pt; b: Pt } // v is the corner
  | { kind: 'tracer'; color: DrawColor; start: Pt; end: Pt; height: number; curve: number; t0: number; dur: number }

export const MAX_DRAWINGS = 40
const MAX_FREE_POINTS = 400

const clamp01 = (n: unknown): number | null => (typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null)
const pt = (p: unknown): Pt | null => {
  if (!p || typeof p !== 'object') return null
  const x = clamp01((p as Pt).x), y = clamp01((p as Pt).y)
  return x === null || y === null ? null : { x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 }
}
const color = (c: unknown): DrawColor => (DRAW_COLORS as string[]).includes(c as string) ? (c as DrawColor) : '#EF4444'
const num = (n: unknown, lo: number, hi: number, dflt: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt)

/** Checks drawings sent from a browser. Anything malformed is dropped, never stored. */
export function cleanDrawings(raw: unknown): Drawing[] {
  if (!Array.isArray(raw)) return []
  const out: Drawing[] = []
  for (const d of raw.slice(0, MAX_DRAWINGS)) {
    if (!d || typeof d !== 'object') continue
    const k = (d as { kind?: unknown }).kind
    const col = color((d as { color?: unknown }).color)
    if (k === 'line') {
      const a = pt((d as { a?: unknown }).a), b = pt((d as { b?: unknown }).b)
      if (a && b) out.push({ kind: 'line', color: col, a, b })
    } else if (k === 'circle') {
      const c = pt((d as { c?: unknown }).c), r = pt((d as { r?: unknown }).r)
      if (c && r) out.push({ kind: 'circle', color: col, c, r })
    } else if (k === 'free') {
      const raw = (d as { pts?: unknown }).pts
      const pts = Array.isArray(raw) ? raw.slice(0, MAX_FREE_POINTS).map(pt).filter((p): p is Pt => p !== null) : []
      if (pts.length >= 2) out.push({ kind: 'free', color: col, pts })
    } else if (k === 'angle') {
      const a = pt((d as { a?: unknown }).a), v = pt((d as { v?: unknown }).v), b = pt((d as { b?: unknown }).b)
      if (a && v && b) out.push({ kind: 'angle', color: col, a, v, b })
    } else if (k === 'tracer') {
      const x = d as { start?: unknown; end?: unknown; height?: unknown; curve?: unknown; t0?: unknown; dur?: unknown }
      const start = pt(x.start), end = pt(x.end)
      if (start && end) out.push({
        kind: 'tracer', color: col, start, end,
        height: num(x.height, 0, 1, 0.5),
        curve: num(x.curve, -1, 1, 0),
        t0: num(x.t0, 0, 600, 0),
        dur: num(x.dur, 0.3, 6, 1.6),
      })
    }
  }
  return out
}

/** The angle at corner v, in whole degrees, measured on the real picture shape. */
export function angleDegrees(a: Pt, v: Pt, b: Pt, aspect = 1): number {
  const ax = (a.x - v.x) * aspect, ay = a.y - v.y
  const bx = (b.x - v.x) * aspect, by = b.y - v.y
  const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by)
  if (la === 0 || lb === 0) return 0
  const cos = Math.min(1, Math.max(-1, (ax * bx + ay * by) / (la * lb)))
  return Math.round((Math.acos(cos) * 180) / Math.PI)
}

/**
 * The shot tracer: a ball flight from where the ball starts to where it
 * finishes, rising to a peak and bending left or right.
 *   height 0..1  how high the peak climbs, as a share of the picture
 *   curve -1..1  negative bends left (a draw for a right hander), positive right
 * Returns the point a share `s` (0..1) of the way along the flight.
 */
export function tracerPoint(t: { start: Pt; end: Pt; height: number; curve: number }, s: number): Pt {
  const u = Math.min(1, Math.max(0, s))
  // Peak sits above the straight line between start and end. The ball leaves
  // steeply and drops in more steeply still, so the control point is two thirds along.
  const peakY = Math.min(t.start.y, t.end.y) - t.height * 0.9 * Math.max(0.05, Math.min(t.start.y, t.end.y))
  const cx = t.start.x + (t.end.x - t.start.x) * 0.66 + t.curve * 0.35
  // A quadratic curve only gets half way to its control point, so aim the
  // control point past the peak to make the flight top out at peakY.
  const cy = Math.max(-0.5, 2 * peakY - (t.start.y + t.end.y) / 2)
  const x = (1 - u) * (1 - u) * t.start.x + 2 * (1 - u) * u * cx + u * u * t.end.x
  const y = (1 - u) * (1 - u) * t.start.y + 2 * (1 - u) * u * cy + u * u * t.end.y
  return { x, y }
}

/** How much of the tracer to draw at video time `now`: 0 before the strike, 1 once the flight is done. */
export function tracerProgress(t0: number, dur: number, now: number): number {
  if (!(dur > 0)) return 1
  // The ball leaves fast and slows as it falls: ease out.
  const s = Math.min(1, Math.max(0, (now - t0) / dur))
  return 1 - (1 - s) * (1 - s)
}

/** Where the video picture sits inside its box when shown "contain" (letterboxed). */
export function containRect(videoW: number, videoH: number, boxW: number, boxH: number): { x: number; y: number; w: number; h: number } {
  if (!(videoW > 0) || !(videoH > 0) || !(boxW > 0) || !(boxH > 0)) return { x: 0, y: 0, w: boxW, h: boxH }
  const scale = Math.min(boxW / videoW, boxH / videoH)
  const w = videoW * scale, h = videoH * scale
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h }
}

/** The size a clip is shrunk to before upload: the long side at most 1280 and the short side at most 720. */
export function targetSize(w: number, h: number): { w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { w: 720, h: 1280 }
  const long = Math.max(w, h), short = Math.min(w, h)
  const scale = Math.min(1, 1280 / long, 720 / short)
  // Video encoders want even numbers
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)
  return { w: even(w * scale), h: even(h * scale) }
}

/** Seconds of the clip to keep from `start`: at most 15 seconds and never past the end. */
export function trimLength(duration: number, start: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return MAX_CLIP_SECONDS
  const s = Math.min(Math.max(0, start), duration)
  return Math.max(0, Math.min(MAX_CLIP_SECONDS, duration - s))
}
