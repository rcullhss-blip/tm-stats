// Swing videos, in the browser: shrink a phone clip to 720p before it is sent,
// so a 15 MB clip from the camera goes up as about 4 MB. It plays the chosen
// stretch once onto a canvas and records that, so it takes as long as the clip.
// If the browser cannot record, the original file is sent when it is small enough.

import { pickMimeType } from '@/lib/overlay-draw'
import { targetSize, MAX_UPLOAD_BYTES } from '@/lib/swings'

export interface LoadedClip { video: HTMLVideoElement; url: string; duration: number; width: number; height: number }

export function loadClip(file: File, video: HTMLVideoElement): Promise<LoadedClip> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    const done = () => {
      video.removeEventListener('loadedmetadata', done)
      resolve({ video, url, duration: video.duration, width: video.videoWidth, height: video.videoHeight })
    }
    video.addEventListener('loadedmetadata', done)
    video.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That video could not be opened on this phone.')) }
    video.src = url
    video.load()
  })
}

export function canShrink(): boolean {
  return typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof MediaRecorder.isTypeSupported === 'function' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
    pickMimeType(t => MediaRecorder.isTypeSupported(t)) !== null
}

function seek(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise(resolve => {
    if (Math.abs(video.currentTime - t) < 0.01) { resolve(); return }
    const on = () => { video.removeEventListener('seeked', on); resolve() }
    video.addEventListener('seeked', on)
    video.currentTime = t
  })
}

/** A small JPEG of the frame at `t`, for the list of clips. */
export async function grabThumb(video: HTMLVideoElement, t: number): Promise<Blob | null> {
  await seek(video, t)
  const w = video.videoWidth, h = video.videoHeight
  if (!w || !h) return null
  const scale = 360 / Math.max(w, h)
  const c = document.createElement('canvas')
  c.width = Math.round(w * scale); c.height = Math.round(h * scale)
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(video, 0, 0, c.width, c.height)
  return new Promise(res => c.toBlob(b => res(b), 'image/jpeg', 0.8))
}

/** Records `len` seconds from `start` at 720p. Resolves null if this browser cannot. */
export async function shrinkClip(video: HTMLVideoElement, start: number, len: number, onProgress: (p: number) => void, isCancelled: () => boolean): Promise<{ blob: Blob; mime: string } | null> {
  if (!canShrink()) return null
  const mime = pickMimeType(t => MediaRecorder.isTypeSupported(t))!
  const size = targetSize(video.videoWidth, video.videoHeight)
  const canvas = document.createElement('canvas')
  canvas.width = size.w; canvas.height = size.h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  await seek(video, start)
  ctx.drawImage(video, 0, 0, size.w, size.h)
  let stream: MediaStream
  let recorder: MediaRecorder
  try {
    stream = canvas.captureStream(30)
    recorder = new MediaRecorder(stream, { mimeType: mime.mimeType, videoBitsPerSecond: 2_500_000 })
  } catch {
    return null
  }
  const chunks: Blob[] = []
  recorder.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data) }

  return new Promise(resolve => {
    let finished = false
    const end = start + len
    const finish = (ok: boolean) => {
      if (finished) return
      finished = true
      video.pause()
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop())
        const blob = new Blob(chunks, { type: mime.mimeType.split(';')[0] })
        resolve(ok && blob.size > 0 ? { blob, mime: mime.mimeType.split(';')[0] } : null)
      }
      try { recorder.stop() } catch { resolve(null) }
    }
    const tick = () => {
      if (finished) return
      if (isCancelled()) { finish(false); return }
      try { ctx.drawImage(video, 0, 0, size.w, size.h) } catch {}
      const t = video.currentTime
      onProgress(Math.min(1, Math.max(0, (t - start) / Math.max(0.1, len))))
      if (video.ended || t >= end) { finish(true); return }
      if (typeof video.requestVideoFrameCallback === 'function') video.requestVideoFrameCallback(tick)
      else requestAnimationFrame(tick)
    }
    video.onended = () => finish(true)
    recorder.start(250)
    video.playbackRate = 1
    video.play().then(tick).catch(() => finish(false))
  })
}

/** When the browser cannot shrink, the original can still go if it is small enough. */
export function originalIsOk(file: File, duration: number): boolean {
  return file.size <= Math.min(MAX_UPLOAD_BYTES, 25 * 1024 * 1024) && (!Number.isFinite(duration) || duration <= 21)
}
