// "Stats on your video": the scorebug a golfer puts on their own clip.
//
// One module shared by the sticker (a transparent PNG) and the beta clip maker
// (the same drawing burnt onto a 1080x1920 video frame).
//
// The top half is pure maths with no browser calls, so it runs under
// node --test (tests/overlay.test.mjs). The bottom half draws on a canvas.
// This file has no imports on purpose: formatting (fmtSG, sgColor, toParText)
// is done by the caller and handed in through OverlayModel.

// ─── Pure helpers ────────────────────────────────────────────────────────────

export type OverlayLayout = 'bar' | 'badge'

/** Every overlay is designed 1080 wide, the width of a vertical video. */
export const OVERLAY_WIDTH = 1080
export const FRAME_WIDTH = 1080
export const FRAME_HEIGHT = 1920
export const MAX_CLIP_SECONDS = 60

export interface OverlayStatsInput {
  firPct: number | null
  girPct: number | null
  putts: number | null
  sgOffTee: number | null
  sgApproach: number | null
  sgAroundGreen: number | null
  sgPutt: number | null
}

export type OverlayStatKey = 'offTee' | 'approach' | 'shortGame' | 'putting' | 'fairways' | 'greens' | 'putts'

export interface PickedStat {
  key: OverlayStatKey
  label: string
  value: number
  /** The best Strokes Gained area of the round. Never set on the basic stats. */
  best: boolean
}

export interface PickedStats {
  kind: 'sg' | 'basic'
  stats: PickedStat[]
}

function isNum(n: number | null | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n)
}

/**
 * Which numbers go on the overlay. All four Strokes Gained areas when the round
 * has them (best one flagged, higher is better, first wins a tie); otherwise
 * whichever of fairways, greens and putts the round recorded.
 */
export function pickStats(d: OverlayStatsInput): PickedStats {
  if (isNum(d.sgOffTee) && isNum(d.sgApproach) && isNum(d.sgAroundGreen) && isNum(d.sgPutt)) {
    const stats: PickedStat[] = [
      { key: 'offTee', label: 'OFF TEE', value: d.sgOffTee, best: false },
      { key: 'approach', label: 'APPROACH', value: d.sgApproach, best: false },
      { key: 'shortGame', label: 'SHORT GAME', value: d.sgAroundGreen, best: false },
      { key: 'putting', label: 'PUTTING', value: d.sgPutt, best: false },
    ]
    let bestIdx = 0
    stats.forEach((s, i) => { if (s.value > stats[bestIdx].value) bestIdx = i })
    stats[bestIdx].best = true
    return { kind: 'sg', stats }
  }
  const stats: PickedStat[] = []
  if (isNum(d.firPct)) stats.push({ key: 'fairways', label: 'FAIRWAYS', value: d.firPct, best: false })
  if (isNum(d.girPct)) stats.push({ key: 'greens', label: 'GREENS', value: d.girPct, best: false })
  if (isNum(d.putts)) stats.push({ key: 'putts', label: 'PUTTS', value: d.putts, best: false })
  return { kind: 'basic', stats }
}

/** Cut text to fit a width, ending in an ellipsis. `measure` returns the width of a string. */
export function fitText(text: string, maxWidth: number, measure: (s: string) => number): string {
  const t = text.trim()
  if (measure(t) <= maxWidth) return t
  for (let len = t.length - 1; len > 0; len--) {
    const cut = t.slice(0, len).trimEnd() + '…'
    if (measure(cut) <= maxWidth) return cut
  }
  return '…'
}

/** The largest font size from `startPx` down to `minPx` at which the text fits. */
export function shrinkToFit(
  text: string,
  maxWidth: number,
  startPx: number,
  minPx: number,
  measureAt: (px: number, s: string) => number,
): number {
  for (let px = startPx; px > minPx; px -= 2) {
    if (measureAt(px, text) <= maxWidth) return px
  }
  return minPx
}

/** "2026-12-14" becomes "14 Dec 2026". Read as a plain calendar date, so no timezone drift. */
export function formatOverlayDate(dateStr: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr ?? '')
  if (!m) return ''
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const month = months[Number(m[2]) - 1]
  if (!month) return ''
  return `${Number(m[3])} ${month} ${m[1]}`
}

export interface Rect { x: number; y: number; w: number; h: number }

export interface BarGeometry {
  width: number
  height: number
  panel: Rect & { r: number }
  scoreBlock: Rect
  textLeft: number
  textRight: number
  logo: Rect
  courseMaxWidth: number
  cells: Rect[]
}

/** Wide lower-third bar: red score block on the left, course and stats to the right. */
export function barGeometry(cellCount: number): BarGeometry {
  const width = OVERLAY_WIDTH
  const height = 356
  const panel = { x: 30, y: 18, w: 1020, h: 320, r: 30 }
  const scoreBlock = { x: panel.x, y: panel.y, w: 240, h: panel.h }
  const textLeft = scoreBlock.x + scoreBlock.w + 30
  const textRight = panel.x + panel.w - 30
  const logoH = 44
  const logoW = 180
  const logo = { x: textRight - logoW, y: panel.y + 24, w: logoW, h: logoH }
  const gap = 12
  const n = Math.max(0, Math.min(4, Math.floor(cellCount)))
  const cells: Rect[] = []
  if (n > 0) {
    const cellW = (textRight - textLeft - gap * (n - 1)) / n
    for (let i = 0; i < n; i++) cells.push({ x: textLeft + i * (cellW + gap), y: panel.y + 128, w: cellW, h: 128 })
  }
  return { width, height, panel, scoreBlock, textLeft, textRight, logo, courseMaxWidth: logo.x - 24 - textLeft, cells }
}

export interface BadgeGeometry {
  width: number
  height: number
  panel: Rect & { r: number }
  band: Rect
  logo: Rect
  textLeft: number
  textRight: number
  cells: Rect[]
}

/** Compact corner badge: drawn 1080 wide so it stays sharp, the golfer shrinks it to taste. */
export function badgeGeometry(cellCount: number): BadgeGeometry {
  const width = OVERLAY_WIDTH
  const n = Math.max(0, Math.min(4, Math.floor(cellCount)))
  const cols = n === 4 ? 2 : Math.max(1, n)
  const rows = n === 0 ? 0 : Math.ceil(n / cols)
  const cellH = 140
  const gap = 16
  const textLeft = 80
  const textRight = 1000
  const gridTop = 640
  const gridH = rows === 0 ? 0 : rows * cellH + (rows - 1) * gap
  const panelH = (rows === 0 ? 620 : gridTop - 20 + gridH) + 44
  const panel = { x: 20, y: 20, w: 1040, h: panelH, r: 56 }
  const cells: Rect[] = []
  if (n > 0) {
    const cellW = (textRight - textLeft - gap * (cols - 1)) / cols
    for (let i = 0; i < n; i++) {
      const col = i % cols
      const row = Math.floor(i / cols)
      cells.push({ x: textLeft + col * (cellW + gap), y: gridTop + row * (cellH + gap), w: cellW, h: cellH })
    }
  }
  return {
    width,
    height: panelH + 40,
    panel,
    band: { x: panel.x, y: panel.y, w: panel.w, h: 150 },
    logo: { x: textLeft, y: 62, w: 380, h: 84 },
    textLeft,
    textRight,
    cells,
  }
}

/** Canvas size of the finished sticker for a layout. */
export function overlaySize(layout: OverlayLayout, cellCount: number): { width: number; height: number } {
  const g = layout === 'bar' ? barGeometry(cellCount) : badgeGeometry(cellCount)
  return { width: g.width, height: g.height }
}

/**
 * The part of the source video to draw so it fills the frame with no bars
 * (the same idea as CSS object-fit: cover), cropped evenly about the centre.
 */
export function coverFit(srcW: number, srcH: number, dstW: number, dstH: number): { sx: number; sy: number; sw: number; sh: number } {
  if (!(srcW > 0) || !(srcH > 0) || !(dstW > 0) || !(dstH > 0)) return { sx: 0, sy: 0, sw: 0, sh: 0 }
  const srcRatio = srcW / srcH
  const dstRatio = dstW / dstH
  if (srcRatio > dstRatio) {
    const sw = srcH * dstRatio
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh: srcH }
  }
  const sh = srcW / dstRatio
  return { sx: 0, sy: (srcH - sh) / 2, sw: srcW, sh }
}

/**
 * Where the overlay sits on a vertical video. The bar goes in the lower third
 * but above the bottom fifth, where Instagram and TikTok put captions and
 * buttons. The badge goes top right, below the apps' top row of icons.
 */
export function overlayPlacement(
  layout: OverlayLayout,
  frameW: number,
  frameH: number,
  overlayW: number,
  overlayH: number,
): { x: number; y: number; scale: number } {
  if (layout === 'bar') {
    const scale = frameW / overlayW
    return { x: 0, y: Math.round(frameH * 0.8 - overlayH * scale), scale }
  }
  const scale = (frameW * 0.46) / overlayW
  const margin = Math.round(frameW * 0.035)
  return { x: Math.round(frameW - overlayW * scale - margin), y: Math.round(frameH * 0.12), scale }
}

/** Mime types to try for the recorded clip, best first: mp4 is what Instagram wants. */
export const CLIP_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm',
] as const

export interface ClipMime {
  mimeType: string
  container: 'mp4' | 'webm'
  extension: 'mp4' | 'webm'
}

/** First recording format the browser supports, or null when there is none (then only the sticker is offered). */
export function pickMimeType(isSupported: (mime: string) => boolean): ClipMime | null {
  for (const mimeType of CLIP_MIME_CANDIDATES) {
    let ok = false
    try { ok = isSupported(mimeType) === true } catch { ok = false }
    if (ok) {
      const container = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm'
      return { mimeType, container, extension: container }
    }
  }
  return null
}

/** How many seconds of a clip get recorded: the whole clip, capped at 60 seconds. */
export function clipLimitSeconds(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return MAX_CLIP_SECONDS
  return Math.min(duration, MAX_CLIP_SECONDS)
}

/** Progress from 0 to 1. */
export function clipProgress(currentTime: number, limit: number): number {
  if (!(limit > 0) || !Number.isFinite(currentTime)) return 0
  return Math.max(0, Math.min(1, currentTime / limit))
}

// ─── Canvas drawing ──────────────────────────────────────────────────────────

export interface OverlayCell {
  label: string
  text: string
  color: string
  best: boolean
}

export interface OverlayModel {
  score: string
  /** Already formatted with toParText, for example "+3" or "LEVEL PAR". */
  toPar: string
  course: string
  /** For example "14 Dec 2026 · 18 holes". */
  dateLine: string
  /** Small caption that says what the numbers are. */
  caption: string
  cells: OverlayCell[]
}

export interface OverlayFonts {
  /** A CSS font-family list for numbers (DM Mono first). */
  mono: string
  /** A CSS font-family list for words (DM Sans first). */
  sans: string
}

const C = {
  panel: '#0F1117',
  surface: '#1A1D27',
  raised: '#22263A',
  border: '#2E3247',
  red: '#CC2222',
  text: '#F0F0F0',
  muted: '#9A9DB0',
}

const URL_TEXT = 'tmstatsgolf.com'

function roundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function monoFont(fonts: OverlayFonts, px: number): string {
  return `500 ${px}px ${fonts.mono}`
}

function sansFont(fonts: OverlayFonts, px: number, weight = 700): string {
  return `${weight} ${px}px ${fonts.sans}`
}

/** Draw text at the largest size that fits, from startPx down to minPx. */
function drawFitted(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  baseline: number,
  maxWidth: number,
  startPx: number,
  minPx: number,
  fontAt: (px: number) => string,
) {
  const px = shrinkToFit(text, maxWidth, startPx, minPx, (p, s) => {
    ctx.font = fontAt(p)
    return ctx.measureText(s).width
  })
  ctx.font = fontAt(px)
  ctx.fillText(fitText(text, maxWidth, s => ctx.measureText(s).width), x, baseline)
}

function drawCell(
  ctx: CanvasRenderingContext2D,
  cell: OverlayCell,
  r: Rect,
  fonts: OverlayFonts,
  valuePx: number,
  labelPx: number,
  radius: number,
) {
  roundedPath(ctx, r.x, r.y, r.w, r.h, radius)
  ctx.fillStyle = cell.best ? C.raised : C.surface
  ctx.fill()
  ctx.lineWidth = cell.best ? 4 : 2
  ctx.strokeStyle = cell.best ? C.red : C.border
  ctx.stroke()

  const cx = r.x + r.w / 2
  ctx.textAlign = 'center'
  ctx.fillStyle = cell.color
  drawFitted(ctx, cell.text, cx, r.y + r.h * 0.56, r.w - 20, valuePx, Math.round(valuePx * 0.5), px => monoFont(fonts, px))
  ctx.fillStyle = cell.best ? C.text : C.muted
  drawFitted(ctx, cell.label, cx, r.y + r.h * 0.86, r.w - 16, labelPx, Math.round(labelPx * 0.6), px => sansFont(fonts, px))
}

/** The red target mark with "TM STATS" beside it, set in type so it stays crisp at any size. */
function drawLogo(ctx: CanvasRenderingContext2D, icon: CanvasImageSource | null, r: Rect, fonts: OverlayFonts, align: 'left' | 'right') {
  const px = Math.round(r.h * 0.5)
  const gap = Math.round(r.h * 0.2)
  ctx.font = sansFont(fonts, px)
  const textW = ctx.measureText('TM STATS').width
  let hasIcon = icon !== null
  const iconX = align === 'left' ? r.x : r.x + r.w - textW - gap - r.h
  if (icon) {
    try { ctx.drawImage(icon, iconX, r.y, r.h, r.h) } catch { hasIcon = false }
  }
  ctx.fillStyle = C.text
  ctx.textAlign = 'left'
  const textX = align === 'left' ? r.x + (hasIcon ? r.h + gap : 0) : r.x + r.w - textW
  ctx.fillText('TM STATS', textX, r.y + r.h / 2 + px * 0.36)
}

function drawBar(ctx: CanvasRenderingContext2D, m: OverlayModel, logo: CanvasImageSource | null, fonts: OverlayFonts) {
  const g = barGeometry(m.cells.length)
  const p = g.panel

  // Panel, with the red score block clipped to its rounded left end.
  ctx.save()
  roundedPath(ctx, p.x, p.y, p.w, p.h, p.r)
  ctx.clip()
  ctx.fillStyle = C.panel
  ctx.fillRect(p.x, p.y, p.w, p.h)
  ctx.fillStyle = C.red
  ctx.fillRect(g.scoreBlock.x, g.scoreBlock.y, g.scoreBlock.w, g.scoreBlock.h)
  ctx.restore()
  roundedPath(ctx, p.x + 1.5, p.y + 1.5, p.w - 3, p.h - 3, p.r - 1.5)
  ctx.lineWidth = 3
  ctx.strokeStyle = C.border
  ctx.stroke()

  // Score and score to par.
  const scx = g.scoreBlock.x + g.scoreBlock.w / 2
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#FFFFFF'
  drawFitted(ctx, m.score, scx, p.y + 172, g.scoreBlock.w - 36, 132, 60, px => monoFont(fonts, px))
  drawFitted(ctx, m.toPar, scx, p.y + 252, g.scoreBlock.w - 36, 60, 26, px => monoFont(fonts, px))

  // Course and date.
  ctx.textAlign = 'left'
  ctx.fillStyle = C.text
  drawFitted(ctx, m.course, g.textLeft, p.y + 62, g.courseMaxWidth, 44, 34, px => sansFont(fonts, px))
  ctx.fillStyle = C.muted
  drawFitted(ctx, m.dateLine, g.textLeft, p.y + 104, g.courseMaxWidth, 28, 22, px => sansFont(fonts, px, 500))

  drawLogo(ctx, logo, g.logo, fonts, 'right')

  m.cells.forEach((cell, i) => drawCell(ctx, cell, g.cells[i], fonts, 52, 21, 16))

  // Footer: what the numbers are, and where to get your own.
  const footY = p.y + p.h - 22
  ctx.fillStyle = C.muted
  ctx.textAlign = 'left'
  ctx.font = sansFont(fonts, 22)
  ctx.fillText(m.caption, g.textLeft, footY)
  ctx.textAlign = 'right'
  ctx.fillStyle = C.text
  ctx.font = sansFont(fonts, 24)
  ctx.fillText(URL_TEXT, g.textRight, footY)
}

function drawBadge(ctx: CanvasRenderingContext2D, m: OverlayModel, logo: CanvasImageSource | null, fonts: OverlayFonts) {
  const g = badgeGeometry(m.cells.length)
  const p = g.panel

  ctx.save()
  roundedPath(ctx, p.x, p.y, p.w, p.h, p.r)
  ctx.clip()
  ctx.fillStyle = C.panel
  ctx.fillRect(p.x, p.y, p.w, p.h)
  ctx.fillStyle = C.red
  // Red accent strip along the top. The header itself stays dark so the logo's red mark shows.
  ctx.fillRect(g.band.x, g.band.y, g.band.w, 18)
  ctx.restore()
  roundedPath(ctx, p.x + 2, p.y + 2, p.w - 4, p.h - 4, p.r - 2)
  ctx.lineWidth = 4
  ctx.strokeStyle = C.border
  ctx.stroke()

  ctx.textBaseline = 'alphabetic'
  drawLogo(ctx, logo, g.logo, fonts, 'left')
  ctx.textAlign = 'right'
  ctx.fillStyle = C.text
  ctx.font = sansFont(fonts, 46)
  ctx.fillText(URL_TEXT, g.textRight, g.band.y + 96)

  // Score on the left, score to par on the right.
  ctx.textAlign = 'left'
  ctx.fillStyle = C.text
  ctx.font = monoFont(fonts, 280)
  const scoreW = Math.min(ctx.measureText(m.score).width, 560)
  drawFitted(ctx, m.score, g.textLeft, 430, 560, 280, 140, px => monoFont(fonts, px))
  ctx.textAlign = 'right'
  drawFitted(ctx, m.toPar, g.textRight, 420, g.textRight - g.textLeft - scoreW - 40, 130, 50, px => monoFont(fonts, px))

  ctx.textAlign = 'left'
  ctx.fillStyle = C.text
  drawFitted(ctx, m.course, g.textLeft, 530, g.textRight - g.textLeft, 64, 46, px => sansFont(fonts, px))
  ctx.fillStyle = C.muted
  drawFitted(ctx, m.dateLine, g.textLeft, 596, g.textRight - g.textLeft, 42, 30, px => sansFont(fonts, px, 500))

  m.cells.forEach((cell, i) => drawCell(ctx, cell, g.cells[i], fonts, 78, 32, 24))
}

/**
 * Draw the overlay at its design size (1080 wide) with its top left at 0,0.
 * To place it on a video frame, translate and scale the context first.
 */
export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  model: OverlayModel,
  layout: OverlayLayout,
  logo: CanvasImageSource | null,
  fonts: OverlayFonts,
) {
  ctx.save()
  if (layout === 'bar') drawBar(ctx, model, logo, fonts)
  else drawBadge(ctx, model, logo, fonts)
  ctx.restore()
}

/** The overlay on its own transparent canvas, ready to save as a PNG or stamp onto video frames. */
export function renderOverlayCanvas(
  model: OverlayModel,
  layout: OverlayLayout,
  logo: CanvasImageSource | null,
  fonts: OverlayFonts,
): HTMLCanvasElement | null {
  const size = overlaySize(layout, model.cells.length)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  drawOverlay(ctx, model, layout, logo, fonts)
  return canvas
}
