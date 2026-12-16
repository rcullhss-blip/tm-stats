'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { fmtSG, sgColor } from '@/lib/sg-engine'
import type { ShareData } from '@/components/rounds/ShareCard'
import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  MAX_CLIP_SECONDS,
  clipLimitSeconds,
  clipProgress,
  coverFit,
  formatOverlayDate,
  overlayPlacement,
  pickMimeType,
  pickStats,
  renderOverlayCanvas,
  type ClipMime,
  type OverlayFonts,
  type OverlayLayout,
  type OverlayModel,
} from '@/lib/overlay-draw'

// "Stats on your video": a see-through scorebug the golfer puts on their own
// clip. The sticker is the dependable route. The clip maker is a beta that
// records a canvas in the browser; the video never leaves the device.

interface Props {
  data: ShareData
  /** Score to par from toParText on the server, for example "+3" or "level par". */
  toParLabel: string
}

type Tone = 'ok' | 'warn'
interface Note { text: string; tone: Tone }

const TEXT = '#F0F0F0'
const MUTED = '#9A9DB0'
const BORDER = '#2E3247'
const SURFACE = '#1A1D27'
const RED = '#CC2222'

// ─── Fonts and logo ──────────────────────────────────────────────────────────

/** The real DM Mono and DM Sans family names (next/font hides them behind CSS variables), loaded before any drawing. */
async function loadOverlayFonts(): Promise<OverlayFonts> {
  const cs = getComputedStyle(document.documentElement)
  const monoVar = cs.getPropertyValue('--font-dm-mono').trim()
  const sansVar = cs.getPropertyValue('--font-dm-sans').trim()
  const fonts: OverlayFonts = {
    mono: [monoVar, '"DM Mono"', 'ui-monospace', 'Menlo', 'monospace'].filter(Boolean).join(', '),
    sans: [sansVar, '"DM Sans"', '-apple-system', '"Helvetica Neue"', 'Arial', 'sans-serif'].filter(Boolean).join(', '),
  }
  try {
    if (document.fonts) {
      await Promise.all([
        document.fonts.load(`500 80px ${fonts.mono}`, '0123456789+-.E%'),
        document.fonts.load(`700 40px ${fonts.sans}`),
        document.fonts.load(`500 28px ${fonts.sans}`),
      ])
      await document.fonts.ready
    }
  } catch {
    // The canvas falls back to system fonts. Still readable.
  }
  return fonts
}

async function loadLogo(): Promise<HTMLImageElement | null> {
  try {
    const img = new Image()
    img.src = '/icon-only-logo.png'
    await img.decode()
    return img.naturalWidth > 0 ? img : null
  } catch {
    return null
  }
}

// ─── Saving and sharing ──────────────────────────────────────────────────────

function isAppleTouch(): boolean {
  try {
    // The iOS app shell puts a Capacitor object on the window.
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
    if (cap?.isNativePlatform?.()) return true
  } catch {}
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function canShareFile(file: File): boolean {
  try {
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  } catch {
    return false
  }
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * Save or share a finished file. On iPhone and inside the app, a plain download
 * lands in Files (or does nothing in the app), so Save opens the share sheet
 * too, which has Save Image and Save Video in it.
 */
async function deliver(blob: Blob, name: string, intent: 'save' | 'share', what: 'image' | 'video'): Promise<Note | null> {
  const file = new File([blob], name, { type: blob.type })
  const shareable = canShareFile(file)
  const saveLabel = what === 'image' ? 'Save Image' : 'Save Video'
  try {
    if (shareable && (intent === 'share' || isAppleTouch())) {
      await navigator.share({ files: [file] })
      return intent === 'save'
        ? { text: `If you picked ${saveLabel}, it is now in your camera roll.`, tone: 'ok' }
        : { text: 'Shared.', tone: 'ok' }
    }
    downloadBlob(blob, name)
    return intent === 'share'
      ? { text: 'This browser cannot share files, so we saved it to your downloads instead.', tone: 'ok' }
      : { text: 'Saved to your downloads.', tone: 'ok' }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return null
    return {
      text: what === 'image'
        ? 'That did not work. Press and hold the sticker above and choose Save to Photos instead.'
        : 'That did not work. Press and hold the video above and save it from there instead.',
      tone: 'warn',
    }
  }
}

// ─── Component ───────────────────────────────────────────────────────────────

interface Sticker { blob: Blob; url: string; width: number; height: number }
interface ClipResult { blob: Blob; url: string; mime: ClipMime }
type ClipPhase = 'idle' | 'loading' | 'ready' | 'recording' | 'done'

interface RecordingRun {
  recorder: MediaRecorder | null
  stream: MediaStream | null
  audioDest: MediaStreamAudioDestinationNode | null
  chunks: Blob[]
  stopped: boolean
  cancelled: boolean
  timer: ReturnType<typeof setTimeout> | null
  onEnded: (() => void) | null
}

type FrameVideo = HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }

export default function VideoOverlay({ data, toParLabel }: Props) {
  const [layout, setLayout] = useState<OverlayLayout>('bar')
  const [sticker, setSticker] = useState<Sticker | null>(null)
  const [stickerFailed, setStickerFailed] = useState(false)
  const [stickerNote, setStickerNote] = useState<Note | null>(null)

  const [clipMime, setClipMime] = useState<ClipMime | null>(null)
  const [phase, setPhase] = useState<ClipPhase>('idle')
  const [srcUrl, setSrcUrl] = useState<string | null>(null)
  const [duration, setDuration] = useState(0)
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<ClipResult | null>(null)
  const [clipNote, setClipNote] = useState<Note | null>(null)
  const [noSound, setNoSound] = useState(false)

  const assetsRef = useRef<Promise<{ fonts: OverlayFonts; logo: HTMLImageElement | null }> | null>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const stickerUrlRef = useRef<string | null>(null)
  const srcUrlRef = useRef<string | null>(null)
  const resultUrlRef = useRef<string | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const runRef = useRef<RecordingRun | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const audioSrcRef = useRef<MediaElementAudioSourceNode | null>(null)

  const model: OverlayModel = useMemo(() => {
    const picked = pickStats(data)
    const date = formatOverlayDate(data.date)
    return {
      score: String(data.score),
      toPar: toParLabel.toUpperCase(),
      course: data.courseName,
      dateLine: [date, `${data.holes} holes`].filter(Boolean).join(' · '),
      caption: picked.kind === 'sg' ? 'STROKES GAINED' : 'ROUND STATS',
      cells: picked.stats.map(s => ({
        label: s.label,
        text: picked.kind === 'sg' ? fmtSG(s.value) : s.key === 'putts' ? String(s.value) : `${s.value}%`,
        color: picked.kind === 'sg' ? sgColor(s.value) : TEXT,
        best: s.best,
      })),
    }
  }, [data, toParLabel])

  // Draw the sticker whenever the layout changes. Fonts and logo load once.
  useEffect(() => {
    let cancelled = false
    if (!assetsRef.current) {
      assetsRef.current = Promise.all([loadOverlayFonts(), loadLogo()]).then(([fonts, logo]) => ({ fonts, logo }))
    }
    assetsRef.current
      .then(({ fonts, logo }) => {
        if (cancelled) return
        const canvas = renderOverlayCanvas(model, layout, logo, fonts)
        if (!canvas) throw new Error('no canvas')
        overlayCanvasRef.current = canvas
        canvas.toBlob(blob => {
          if (cancelled) return
          if (!blob) { setStickerFailed(true); return }
          const url = URL.createObjectURL(blob)
          if (stickerUrlRef.current) URL.revokeObjectURL(stickerUrlRef.current)
          stickerUrlRef.current = url
          setStickerFailed(false)
          setSticker({ blob, url, width: canvas.width, height: canvas.height })
        }, 'image/png')
      })
      .catch(() => { if (!cancelled) setStickerFailed(true) })
    return () => { cancelled = true }
  }, [model, layout])

  // Offer the clip maker only where the browser can really record a canvas.
  useEffect(() => {
    let mime: ClipMime | null = null
    try {
      if (
        typeof MediaRecorder !== 'undefined' &&
        typeof MediaRecorder.isTypeSupported === 'function' &&
        typeof HTMLCanvasElement !== 'undefined' &&
        typeof HTMLCanvasElement.prototype.captureStream === 'function'
      ) {
        mime = pickMimeType(t => MediaRecorder.isTypeSupported(t))
      }
    } catch {
      mime = null
    }
    setClipMime(mime)
  }, [])

  /** Stop a recording and let go of everything it holds. The recorder's stop handler finishes the job. */
  const stopRun = useCallback((cancelled: boolean) => {
    const run = runRef.current
    if (!run || run.stopped) return
    run.stopped = true
    run.cancelled = cancelled
    if (run.timer) clearTimeout(run.timer)
    const video = videoRef.current
    if (video) {
      if (run.onEnded) video.removeEventListener('ended', run.onEnded)
      try { video.pause() } catch {}
    }
    const release = () => {
      run.stream?.getTracks().forEach(t => t.stop())
      run.audioDest?.stream.getTracks().forEach(t => t.stop())
      if (run.audioDest && audioSrcRef.current) {
        try { audioSrcRef.current.disconnect(run.audioDest) } catch {}
      }
    }
    if (run.recorder && run.recorder.state !== 'inactive') {
      try { run.recorder.stop() } catch { release() }
      // Tracks are released in the recorder's stop handler, after the last data arrives.
    } else {
      release()
      if (runRef.current === run) runRef.current = null
    }
  }, [])

  // Leaving the page: stop any recording and release every object URL.
  useEffect(() => {
    return () => {
      const run = runRef.current
      if (run) {
        run.cancelled = true
        run.stopped = true
        if (run.timer) clearTimeout(run.timer)
        try { if (run.recorder && run.recorder.state !== 'inactive') run.recorder.stop() } catch {}
        run.stream?.getTracks().forEach(t => t.stop())
        run.audioDest?.stream.getTracks().forEach(t => t.stop())
      }
      for (const ref of [stickerUrlRef, srcUrlRef, resultUrlRef]) {
        if (ref.current) URL.revokeObjectURL(ref.current)
        ref.current = null
      }
      try { audioCtxRef.current?.close() } catch {}
      audioCtxRef.current = null
      audioSrcRef.current = null
    }
  }, [])

  function clearResult() {
    if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current)
    resultUrlRef.current = null
    setResult(null)
  }

  function onPickClip(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    stopRun(true)
    clearResult()
    if (srcUrlRef.current) URL.revokeObjectURL(srcUrlRef.current)
    const url = URL.createObjectURL(file)
    srcUrlRef.current = url
    setSrcUrl(url)
    setDuration(0)
    setProgress(0)
    setNoSound(false)
    setClipNote(null)
    setPhase('loading')
  }

  // Some phones are slow to report a clip's length. Do not leave the golfer waiting on it.
  useEffect(() => {
    if (phase !== 'loading') return
    const t = setTimeout(() => setPhase(p => (p === 'loading' ? 'ready' : p)), 8000)
    return () => clearTimeout(t)
  }, [phase])

  function onClipMetadata() {
    const video = videoRef.current
    if (!video) return
    setDuration(Number.isFinite(video.duration) ? video.duration : 0)
    setPhase(p => (p === 'loading' ? 'ready' : p))
  }

  function onClipError() {
    if (!srcUrlRef.current) return
    stopRun(true)
    setPhase('idle')
    setClipNote({ text: 'We could not open that clip. Try another one, or use the sticker above.', tone: 'warn' })
  }

  function failRecording(text: string) {
    stopRun(true)
    setPhase(srcUrlRef.current ? 'ready' : 'idle')
    setClipNote({ text, tone: 'warn' })
  }

  // Everything up to video.play() runs straight from the tap, with no awaits,
  // because iPhones only allow sound and playback to start from a tap.
  function startRecording() {
    const video = videoRef.current as FrameVideo | null
    const canvas = canvasRef.current
    const overlay = overlayCanvasRef.current
    if (!video || !canvas || !overlay || !clipMime || runRef.current) return
    const mime = clipMime
    clearResult()
    setClipNote(null)
    setProgress(0)

    canvas.width = FRAME_WIDTH
    canvas.height = FRAME_HEIGHT
    const ctx = canvas.getContext('2d')
    if (!ctx) { failRecording('Your browser could not set up the video. The sticker above always works.'); return }
    const place = overlayPlacement(layout, FRAME_WIDTH, FRAME_HEIGHT, overlay.width, overlay.height)
    const limit = clipLimitSeconds(video.duration)

    const drawFrame = () => {
      ctx.fillStyle = '#000000'
      ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
      const fit = coverFit(video.videoWidth, video.videoHeight, FRAME_WIDTH, FRAME_HEIGHT)
      if (fit.sw > 0 && fit.sh > 0) {
        try { ctx.drawImage(video, fit.sx, fit.sy, fit.sw, fit.sh, 0, 0, FRAME_WIDTH, FRAME_HEIGHT) } catch {}
      }
      ctx.drawImage(overlay, place.x, place.y, overlay.width * place.scale, overlay.height * place.scale)
    }

    const run: RecordingRun = { recorder: null, stream: null, audioDest: null, chunks: [], stopped: false, cancelled: false, timer: null, onEnded: null }
    runRef.current = run

    let stream: MediaStream
    try {
      drawFrame()
      stream = canvas.captureStream(30)
      run.stream = stream
    } catch {
      runRef.current = null
      failRecording('Your browser could not record the video. The sticker above always works.')
      return
    }

    // Sound: route the clip's audio into the recording instead of the speaker.
    // One audio context and one source node for the life of the page, because a
    // video element can only ever be wired up once.
    let hasSound = false
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (AC) {
        if (!audioCtxRef.current) audioCtxRef.current = new AC()
        const actx = audioCtxRef.current
        if (!audioSrcRef.current) audioSrcRef.current = actx.createMediaElementSource(video)
        const dest = actx.createMediaStreamDestination()
        audioSrcRef.current.connect(dest)
        run.audioDest = dest
        void actx.resume().catch(() => {})
        dest.stream.getAudioTracks().forEach(t => stream.addTrack(t))
        hasSound = dest.stream.getAudioTracks().length > 0
      }
    } catch {
      hasSound = false
    }
    setNoSound(!hasSound)

    let recorder: MediaRecorder
    try {
      recorder = new MediaRecorder(stream, { mimeType: mime.mimeType, videoBitsPerSecond: 8_000_000 })
    } catch {
      runRef.current = null
      stream.getTracks().forEach(t => t.stop())
      failRecording('Your browser could not record the video. The sticker above always works.')
      return
    }
    run.recorder = recorder
    recorder.ondataavailable = ev => { if (ev.data && ev.data.size > 0) run.chunks.push(ev.data) }
    recorder.onerror = () => {
      run.cancelled = true
      stopRun(true)
      setPhase('ready')
      setClipNote({ text: 'The recording stopped part way. Try a shorter clip, or use the sticker above.', tone: 'warn' })
    }
    recorder.onstop = () => {
      run.stream?.getTracks().forEach(t => t.stop())
      run.audioDest?.stream.getTracks().forEach(t => t.stop())
      if (run.audioDest && audioSrcRef.current) {
        try { audioSrcRef.current.disconnect(run.audioDest) } catch {}
      }
      if (runRef.current === run) runRef.current = null
      if (run.cancelled) return
      const blob = new Blob(run.chunks, { type: mime.mimeType.split(';')[0] })
      run.chunks = []
      if (blob.size === 0) {
        setPhase('ready')
        setClipNote({ text: 'Your browser recorded nothing that time. The sticker above always works.', tone: 'warn' })
        return
      }
      const url = URL.createObjectURL(blob)
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current)
      resultUrlRef.current = url
      setResult({ blob, url, mime })
      setProgress(1)
      setPhase('done')
    }

    let lastPct = -1
    const schedule = () => {
      if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(tick)
      else requestAnimationFrame(tick)
    }
    const tick = () => {
      if (run.stopped) return
      drawFrame()
      const t = video.currentTime
      const pct = Math.round(clipProgress(t, limit) * 100)
      if (pct !== lastPct) { lastPct = pct; setProgress(pct / 100) }
      if (video.ended || t >= limit) { stopRun(false); return }
      schedule()
    }
    run.onEnded = () => stopRun(false)
    video.addEventListener('ended', run.onEnded)
    // If the page is hidden part way (another app, a locked screen) the browser
    // stops drawing frames and the new video comes out stretched or frozen.
    // Better to stop and say so than hand back a bad clip.
    const onHidden = () => {
      if (run.stopped) { document.removeEventListener('visibilitychange', onHidden); return }
      if (document.visibilityState !== 'hidden') return
      document.removeEventListener('visibilitychange', onHidden)
      stopRun(true)
      setPhase('ready')
      setClipNote({ text: 'The page went into the background, so the video was stopped. Tap Add my stats again and keep this page open until it finishes.', tone: 'warn' })
    }
    document.addEventListener('visibilitychange', onHidden)
    const endHandler = run.onEnded
    run.onEnded = () => { document.removeEventListener('visibilitychange', onHidden); endHandler() }
    video.removeEventListener('ended', endHandler)
    video.addEventListener('ended', run.onEnded)

    setPhase('recording')
    // With no way to capture the sound, keep the clip quiet while it plays through.
    video.muted = !hasSound
    video.loop = false
    try { video.currentTime = 0 } catch {}

    const begin = () => {
      if (run.stopped) return
      try {
        recorder.start(1000)
      } catch {
        failRecording('Your browser could not record the video. The sticker above always works.')
        return
      }
      // Safety net in case the clip stalls and never reports its end.
      run.timer = setTimeout(() => stopRun(false), (limit + 8) * 1000)
      schedule()
    }

    video.play().then(begin).catch(() => {
      if (run.stopped) return
      // Some browsers refuse to start a clip with sound. Try once more without it.
      video.muted = true
      setNoSound(true)
      video.play().then(begin).catch(() => {
        failRecording('Your browser would not play that clip. The sticker above always works.')
      })
    })
  }

  function cancelRecording() {
    stopRun(true)
    setProgress(0)
    setPhase('ready')
    setClipNote({ text: 'Stopped. Nothing was saved.', tone: 'ok' })
  }

  const tooLong = duration > MAX_CLIP_SECONDS + 0.5
  const pct = Math.round(progress * 100)
  const recording = phase === 'recording'

  return (
    <section aria-labelledby="video-overlay-heading" className="mt-8 pt-6" style={{ borderTop: `1px solid ${BORDER}` }}>
      <h2 id="video-overlay-heading" className="text-xl font-bold mb-1" style={{ color: TEXT, fontFamily: 'var(--font-dm-sans)' }}>
        Stats on your video
      </h2>
      <p className="text-sm mb-4" style={{ color: MUTED }}>
        Got a swing clip from this round? Put your numbers on it before you post. Free on every plan.
      </p>

      {/* Sticker */}
      <div className="rounded-2xl p-4 mb-4" style={{ backgroundColor: SURFACE, border: `1px solid ${BORDER}` }}>
        <h3 className="text-base font-semibold mb-3" style={{ color: TEXT, fontFamily: 'var(--font-dm-sans)' }}>Overlay sticker</h3>

        <div className="flex gap-2 mb-3" role="group" aria-label="Sticker layout">
          {([['bar', 'Lower third bar'], ['badge', 'Corner badge']] as [OverlayLayout, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => { setLayout(key); setStickerNote(null) }}
              disabled={recording}
              aria-pressed={layout === key}
              className="flex-1 rounded-xl text-sm font-semibold disabled:opacity-60"
              style={{
                minHeight: '44px',
                backgroundColor: layout === key ? '#22263A' : 'transparent',
                border: `1px solid ${layout === key ? RED : BORDER}`,
                color: layout === key ? TEXT : MUTED,
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Stand-in footage so the see-through edges are obvious */}
        <div
          className="rounded-xl overflow-hidden flex items-center justify-center mb-2"
          style={{
            background: 'linear-gradient(180deg, #5B88A8 0%, #8FB3C7 38%, #4E8A45 40%, #2F6B33 100%)',
            minHeight: '150px',
            padding: layout === 'bar' ? '28px 0' : '16px',
          }}
        >
          {sticker ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={sticker.url}
              alt={`Sticker showing ${data.score} at ${data.courseName}`}
              width={sticker.width}
              height={sticker.height}
              style={{ width: layout === 'bar' ? '100%' : '56%', height: 'auto', display: 'block' }}
            />
          ) : stickerFailed ? (
            <p className="text-sm px-4 text-center" style={{ color: TEXT }}>We could not draw the sticker in this browser.</p>
          ) : (
            <div className="rounded-xl animate-pulse" style={{ width: '90%', height: '96px', backgroundColor: 'rgba(15,17,23,0.7)' }} aria-label="Drawing your sticker" />
          )}
        </div>
        <p className="text-xs mb-4" style={{ color: MUTED }}>
          The grass and sky are only there to show it off. The sticker itself is see-through around the panel.
        </p>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={!sticker}
            onClick={async () => { if (sticker) setStickerNote(await deliver(sticker.blob, `tm-stats-sticker-${layout}.png`, 'save', 'image')) }}
            className="flex-1 rounded-xl font-semibold text-base disabled:opacity-60"
            style={{ backgroundColor: RED, color: TEXT, minHeight: '52px' }}
          >
            Save sticker
          </button>
          <button
            type="button"
            disabled={!sticker}
            onClick={async () => { if (sticker) setStickerNote(await deliver(sticker.blob, `tm-stats-sticker-${layout}.png`, 'share', 'image')) }}
            className="flex-1 rounded-xl font-semibold text-base disabled:opacity-60"
            style={{ backgroundColor: 'transparent', color: TEXT, border: `1px solid ${BORDER}`, minHeight: '52px' }}
          >
            Share sticker
          </button>
        </div>
        <p role="status" className="text-sm mt-3" style={{ color: stickerNote?.tone === 'warn' ? '#F59E0B' : '#22C55E' }}>
          {stickerNote?.text}
        </p>

        <h4 className="text-sm font-semibold mt-4 mb-2" style={{ color: TEXT }}>How to put it on your clip</h4>
        <ol className="text-sm space-y-2" style={{ color: MUTED }}>
          {[
            'Save the sticker to your camera roll.',
            'Open your clip in the Instagram or TikTok editor, tap Stickers and pick the sticker from your camera roll.',
            'Drag it into place and pinch to make it bigger or smaller.',
          ].map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="shrink-0 font-bold" style={{ color: RED, fontFamily: 'var(--font-dm-mono)' }}>{i + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>

      {/* Clip maker: only where the browser can record a canvas */}
      {clipMime && (
        <div className="rounded-2xl p-4" style={{ backgroundColor: SURFACE, border: `1px solid ${BORDER}` }}>
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-base font-semibold" style={{ color: TEXT, fontFamily: 'var(--font-dm-sans)' }}>Put it on a clip for me</h3>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full" style={{ color: TEXT, border: `1px solid ${RED}` }}>Beta</span>
          </div>
          <p className="text-sm mb-2" style={{ color: MUTED }}>
            Pick a clip and we will add the {layout === 'bar' ? 'lower third bar' : 'corner badge'} for you. This is new and may not work on every phone. If it plays up, the sticker above always works.
          </p>
          <p className="text-sm mb-4" style={{ color: TEXT }}>
            Your video stays on your phone. It is never uploaded to us or anyone else.
          </p>

          {!recording && (
            <label
              className="w-full rounded-xl font-semibold text-base flex items-center justify-center cursor-pointer mb-3"
              style={{
                minHeight: '52px',
                backgroundColor: phase === 'idle' ? RED : 'transparent',
                border: `1px solid ${phase === 'idle' ? RED : BORDER}`,
                color: TEXT,
              }}
            >
              {phase === 'idle' ? 'Choose a clip' : 'Choose a different clip'}
              <input type="file" accept="video/*" onChange={onPickClip} className="sr-only" />
            </label>
          )}

          {phase === 'loading' && (
            <div className="rounded-xl animate-pulse mb-3" style={{ height: '52px', backgroundColor: '#22263A' }} role="status" aria-label="Opening your clip" />
          )}

          {(phase === 'ready' || phase === 'done') && (
            <>
              {tooLong && (
                <p className="text-sm mb-3" style={{ color: '#F59E0B' }}>
                  That clip is longer than {MAX_CLIP_SECONDS} seconds, so we will use the first {MAX_CLIP_SECONDS}.
                </p>
              )}
              <button
                type="button"
                onClick={startRecording}
                disabled={!sticker}
                className="w-full rounded-xl font-semibold text-base mb-2 disabled:opacity-60"
                style={{ backgroundColor: phase === 'done' ? 'transparent' : RED, border: `1px solid ${phase === 'done' ? BORDER : RED}`, color: TEXT, minHeight: '52px' }}
              >
                {phase === 'done' ? 'Make it again' : 'Add my stats'}
              </button>
              {phase === 'ready' && (
                <p className="text-xs mb-3" style={{ color: MUTED }}>
                  It plays your clip through once to make the new one, so a 20 second clip takes about 20 seconds. Keep this page open while it works.
                </p>
              )}
            </>
          )}

          {/* The frame being recorded. Hidden unless a recording is running. */}
          <div style={{ display: recording ? 'block' : 'none' }}>
            <canvas
              ref={canvasRef}
              aria-hidden="true"
              className="rounded-xl mx-auto mb-3"
              style={{ width: '160px', height: 'auto', aspectRatio: '9 / 16', backgroundColor: '#000', border: `1px solid ${BORDER}`, display: 'block' }}
            />
            <div
              role="progressbar"
              aria-label="Making your video"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="rounded-full overflow-hidden mb-2"
              style={{ height: '10px', backgroundColor: '#22263A' }}
            >
              <div style={{ width: `${pct}%`, height: '100%', backgroundColor: RED, transition: 'width 0.2s linear' }} />
            </div>
            <p className="text-sm mb-3 text-center" style={{ color: TEXT }}>
              Making your video <span style={{ fontFamily: 'var(--font-dm-mono)' }}>{pct}%</span>
            </p>
            <button
              type="button"
              onClick={cancelRecording}
              className="w-full rounded-xl font-semibold text-base mb-2"
              style={{ backgroundColor: 'transparent', border: `1px solid ${BORDER}`, color: TEXT, minHeight: '48px' }}
            >
              Cancel
            </button>
          </div>

          {phase === 'done' && result && (
            <div className="mt-2">
              <video
                key={result.url}
                src={result.url}
                controls
                playsInline
                className="rounded-xl mx-auto mb-3"
                style={{ width: '100%', maxWidth: '240px', aspectRatio: '9 / 16', backgroundColor: '#000', display: 'block' }}
              />
              {result.mime.container === 'webm' && (
                <p className="text-sm mb-3" style={{ color: '#F59E0B' }}>
                  This browser made a WebM file. Instagram may want an MP4, so the sticker above is the safer route for Instagram.
                </p>
              )}
              {noSound && (
                <p className="text-sm mb-3" style={{ color: '#F59E0B' }}>
                  Your browser would not let us keep the sound, so this one is silent.
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => setClipNote(await deliver(result.blob, `tm-stats-clip.${result.mime.extension}`, 'save', 'video'))}
                  className="flex-1 rounded-xl font-semibold text-base"
                  style={{ backgroundColor: RED, color: TEXT, minHeight: '52px' }}
                >
                  Save video
                </button>
                <button
                  type="button"
                  onClick={async () => setClipNote(await deliver(result.blob, `tm-stats-clip.${result.mime.extension}`, 'share', 'video'))}
                  className="flex-1 rounded-xl font-semibold text-base"
                  style={{ backgroundColor: 'transparent', color: TEXT, border: `1px solid ${BORDER}`, minHeight: '52px' }}
                >
                  Share video
                </button>
              </div>
            </div>
          )}

          <p role="status" className="text-sm mt-3" style={{ color: clipNote?.tone === 'warn' ? '#F59E0B' : '#22C55E' }}>
            {clipNote?.text}
          </p>

          {/* The golfer's clip, played off screen as the source for the recording. Never uploaded. */}
          <video
            ref={videoRef}
            src={srcUrl ?? undefined}
            playsInline
            preload="auto"
            onLoadedMetadata={onClipMetadata}
            onError={onClipError}
            aria-hidden="true"
            tabIndex={-1}
            style={{ position: 'absolute', width: '2px', height: '2px', opacity: 0.01, pointerEvents: 'none' }}
          />
        </div>
      )}
    </section>
  )
}
