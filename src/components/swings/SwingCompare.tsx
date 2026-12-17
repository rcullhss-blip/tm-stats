'use client'

import { useCallback, useRef, useState } from 'react'
import { SwingStage, PlayControls } from '@/components/swings/SwingViewer'
import type { Drawing } from '@/lib/swings'

// Two swings side by side (stacked on a narrow phone). Each clip has its own
// slider and frame buttons to line up the strike; Play runs both together.

// Outside the component so the lint rules see these as event work, not render work
function nudge(ref: React.RefObject<HTMLVideoElement | null>, d: number) {
  const v = ref.current
  if (!v) return
  v.pause()
  v.currentTime = Math.min(v.duration || 0, Math.max(0, v.currentTime + d))
}
function seekTo(ref: React.RefObject<HTMLVideoElement | null>, t: number) {
  const v = ref.current
  if (!v) return
  v.pause()
  v.currentTime = t
}

interface Side { videoUrl: string | null; drawings: Drawing[]; label: string }

export default function SwingCompare({ a, b }: { a: Side; b: Side }) {
  const refA = useRef<HTMLVideoElement>(null)
  const refB = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [tA, setTA] = useState(0)
  const [tB, setTB] = useState(0)
  const [dA, setDA] = useState(0)
  const [dB, setDB] = useState(0)
  const onA = useCallback((t: number) => setTA(t), [])
  const onB = useCallback((t: number) => setTB(t), [])

  const btn = { backgroundColor: '#22263A', color: '#F0F0F0', border: '1px solid #2E3247', minHeight: '44px' }

  const side = (s: Side, ref: React.RefObject<HTMLVideoElement | null>, t: number, d: number, onT: (t: number) => void, onD: (d: number) => void) => (
    <div>
      <p className="text-xs mb-1 truncate" style={{ color: '#9A9DB0' }}>{s.label}</p>
      <SwingStage src={s.videoUrl} drawings={s.drawings} videoRef={ref} onTime={onT} onMeta={onD} onPlaying={setPlaying} maxHeight="44vh" />
      <input type="range" min={0} max={d || 0} step={0.01} value={Math.min(t, d || 0)} onChange={e => seekTo(ref, Number(e.target.value))} className="w-full mt-1" style={{ accentColor: '#CC2222' }} aria-label={`Position in ${s.label}`} />
      <div className="flex gap-2">
        <button type="button" onClick={() => nudge(ref, -1 / 30)} className="flex-1 rounded-lg text-xs" style={btn}>‹ Frame</button>
        <button type="button" onClick={() => nudge(ref, 1 / 30)} className="flex-1 rounded-lg text-xs" style={btn}>Frame ›</button>
      </div>
    </div>
  )

  return (
    <div>
      <p className="text-sm mb-3" style={{ color: '#9A9DB0', lineHeight: 1.5 }}>Line both clips up at the same moment (the top of the backswing works well), then press Play to run them together.</p>
      <div className="grid grid-cols-2 gap-2">
        {side(a, refA, tA, dA, onA, setDA)}
        {side(b, refB, tB, dB, onB, setDB)}
      </div>
      <PlayControls videos={[refA, refB]} duration={0} time={0} playing={playing} />
    </div>
  )
}
