'use client'

import { useState } from 'react'

/** A short text version of the report that can be copied or sent to a mate. */
export default function ShareSummary({ lines }: { lines: string[] }) {
  const [done, setDone] = useState<'copied' | 'failed' | null>(null)
  if (lines.length === 0) return null
  const text = lines.join('\n')

  async function share() {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ text })
        return
      }
      await navigator.clipboard.writeText(text)
      setDone('copied')
    } catch (e) {
      // Closing the share sheet is not an error worth showing
      if (e instanceof DOMException && e.name === 'AbortError') return
      setDone('failed')
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setDone('copied')
    } catch {
      setDone('failed')
    }
  }

  return (
    <div className="p-4 rounded-xl mb-4 avoid-break" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
      <p className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: '#9A9DB0' }}>Share it</p>
      <div className="p-3 rounded-lg mb-3" style={{ backgroundColor: '#22263A' }}>
        <p className="text-sm font-semibold mb-1" style={{ color: '#F0F0F0' }}>{lines[0]}</p>
        {lines.slice(1).map((l, i) => (
          <p key={i} className="text-sm" style={{ color: i === lines.length - 2 ? '#9A9DB0' : '#F0F0F0' }}>{l}</p>
        ))}
      </div>
      <div className="no-print flex items-center gap-2">
        <button type="button" onClick={share} className="px-4 rounded-lg text-sm font-semibold" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '44px' }}>
          Share
        </button>
        <button type="button" onClick={copy} className="px-4 rounded-lg text-sm font-medium" style={{ backgroundColor: '#1A1D27', color: '#F0F0F0', border: '1px solid #2E3247', minHeight: '44px' }}>
          Copy text
        </button>
        <span className="text-xs" style={{ color: done === 'failed' ? '#F59E0B' : '#22C55E' }} aria-live="polite">
          {done === 'copied' ? 'Copied' : done === 'failed' ? 'Could not copy. Press and hold the text instead.' : ''}
        </span>
      </div>
    </div>
  )
}
