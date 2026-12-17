'use client'

import { useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { MAX_CLUBS, MAX_NAME, MAX_NOTE, checkBook, clubGaps, defaultBag, parseYards, sortByCarry, wedgeRows, type BagClub } from '@/lib/yardage-book'
import { tapHaptic } from '@/lib/haptics'

// What is on screen: the same club, but with the numbers as typed text
interface Row { id: number; name: string; carry: string; total: string; note: string; wedge: boolean; half: string; threeQuarter: string }
type YardKey = 'carry' | 'total' | 'half' | 'threeQuarter'

const str = (v: number | null) => (v === null ? '' : String(v))
const toRow = (c: BagClub, id: number): Row => ({ id, name: c.name, carry: str(c.carry), total: str(c.total), note: c.note, wedge: c.wedge, half: str(c.half), threeQuarter: str(c.threeQuarter) })
const toClub = (r: Row): BagClub => ({ name: r.name, carry: parseYards(r.carry), total: parseYards(r.total), note: r.note, wedge: r.wedge, half: r.wedge ? parseYards(r.half) : null, threeQuarter: r.wedge ? parseYards(r.threeQuarter) : null })
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

const PRINT_CSS = `
.yb-card { display: none; }
@media print {
  @page { margin: 6mm; }
  html, body { background: #fff !important; }
  body > *:not(.yb-card) { display: none !important; }
  .yb-card { display: block; width: 93mm; max-width: 100%; padding: 3mm; border: 0.3mm solid #000; background: #fff; color: #000; font-family: var(--font-dm-sans), Arial, sans-serif; font-size: 8.5pt; line-height: 1.25; break-inside: avoid; }
  .yb-card * { color: #000 !important; background: transparent !important; }
  .yb-card h2 { font-size: 11pt; font-weight: 700; margin: 0; }
  .yb-card .yb-sub { font-size: 7pt; margin: 0 0 1.5mm; }
  .yb-card h3 { font-size: 7.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; margin: 2mm 0 0.5mm; }
  .yb-card table { width: 100%; border-collapse: collapse; }
  .yb-card th { font-size: 6.5pt; font-weight: 700; text-align: left; text-transform: uppercase; border-bottom: 0.3mm solid #000; padding: 0.4mm 1mm 0.4mm 0; }
  .yb-card td { border-bottom: 0.15mm solid #999; padding: 0.5mm 1mm 0.5mm 0; vertical-align: baseline; }
  .yb-card .yb-num { font-family: var(--font-dm-mono), 'Courier New', monospace; font-weight: 700; text-align: right; white-space: nowrap; width: 11mm; }
  .yb-card th.yb-num { font-family: inherit; }
  .yb-card .yb-note { font-size: 7pt; padding-left: 2mm; }
  .yb-card .yb-foot { font-size: 6.5pt; margin: 1.5mm 0 0; text-align: right; }
}
`

export default function YardageBookClient({ userId, initial, updatedAt, playerName }: { userId: string; initial: BagClub[]; updatedAt: string | null; playerName: string | null }) {
  const isNew = initial.length === 0
  const [rows, setRows] = useState<Row[]>(() => (isNew ? defaultBag() : initial).map(toRow))
  const nextId = useRef(rows.length)
  const [open, setOpen] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [savedAt, setSavedAt] = useState<string | null>(updatedAt)
  // True in the browser only: the print card is drawn into document.body
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false)

  const clubs = useMemo(() => rows.map(toClub), [rows])
  const gaps = useMemo(() => clubGaps(clubs), [clubs])
  const flagged = gaps.filter(g => g.flag !== null)
  const wedges = rows.filter(r => r.wedge)
  const cardClubs = useMemo(() => sortByCarry(clubs.filter(c => c.name.trim() && c.carry !== null)), [clubs])
  const cardWedges = useMemo(() => wedgeRows(clubs.filter(c => c.name.trim())).filter(c => c.half !== null || c.threeQuarter !== null), [clubs])

  function touch() { setDirty(true); setSaved(false); setError(null) }
  function edit(id: number, patch: Partial<Row>) { setRows(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r))); touch() }
  const yards = (id: number, key: YardKey, raw: string) => edit(id, { [key]: raw.replace(/[^0-9]/g, '').slice(0, 3) })

  function addClub() {
    if (rows.length >= MAX_CLUBS) return
    const id = nextId.current++
    setRows(rs => [...rs, { id, name: '', carry: '', total: '', note: '', wedge: false, half: '', threeQuarter: '' }])
    setOpen(null)
    touch()
    tapHaptic()
  }
  function removeClub(id: number) { setRows(rs => rs.filter(r => r.id !== id)); setOpen(null); touch(); tapHaptic() }
  function sortRows() {
    setRows(rs => {
      const order = sortByCarry(rs.map(toClub).map((c, i) => ({ ...c, i })))
      return order.map(c => rs[(c as BagClub & { i: number }).i])
    })
    touch()
    tapHaptic()
  }

  async function save() {
    setError(null)
    setSaved(false)
    const checked = checkBook(clubs)
    if ('error' in checked) { setError(checked.error); return }
    setBusy(true)
    try {
      const tidy = sortByCarry(checked.clubs)
      const now = new Date().toISOString()
      const supabase = createClient()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: e } = await (supabase as any).from('yardage_books').upsert({ user_id: userId, clubs: tidy, updated_at: now }, { onConflict: 'user_id' })
      if (e) throw new Error('save failed')
      nextId.current = tidy.length
      setRows(tidy.map(toRow))
      setOpen(null)
      setSavedAt(now)
      setDirty(false)
      setSaved(true)
      tapHaptic(true)
    } catch {
      setError('Could not save yet. Try again shortly.')
    } finally {
      setBusy(false)
    }
  }

  const field = { backgroundColor: '#22263A', color: '#F0F0F0', border: '1px solid #2E3247', outline: 'none', minHeight: '44px' } as const
  const num = { ...field, fontFamily: 'var(--font-dm-mono)' } as const
  const heading = 'text-xs font-semibold uppercase tracking-widest mb-2'

  return (
    <div className="px-4 py-6 max-w-lg mx-auto">
      <style>{PRINT_CSS}</style>
      <Link href="/practice" className="text-sm mb-4 inline-block" style={{ color: '#9A9DB0' }}>← Practice</Link>
      <p className="text-xs font-semibold uppercase tracking-widest mb-1" style={{ color: '#CC2222' }}>My bag</p>
      <h1 className="text-2xl font-bold mb-1" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>Yardage book</h1>
      <p className="text-sm mb-4" style={{ color: '#9A9DB0' }}>
        {isNew && !savedAt
          ? 'Here is a typical bag to start from. Put in how far each club carries on a normal day, not your best one, then change the clubs to match yours.'
          : 'How far each club carries on a normal day, not your best one. Keep it honest and it will save you shots.'}
      </p>

      {saved && (
        <div className="mb-4 px-4 py-3 rounded-xl" style={{ backgroundColor: '#22C55E15', border: '1px solid #22C55E40' }}>
          <p className="text-sm" style={{ color: '#22C55E' }}>Saved. Your clubs are now in order, longest first.</p>
        </div>
      )}

      {/* The bag */}
      <div className="p-4 rounded-xl mb-4" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
        <div className="flex items-center gap-2 mb-2 text-xs" style={{ color: '#9A9DB0' }}>
          <span className="flex-1">Club</span>
          <span className="text-center" style={{ width: '64px' }}>Carry</span>
          <span className="text-center" style={{ width: '64px' }}>Total</span>
          <span style={{ width: '44px' }} />
        </div>
        {rows.length === 0 && <p className="text-sm py-3" style={{ color: '#9A9DB0' }}>Your bag is empty. Add your first club below.</p>}
        {rows.map((r, i) => {
          const label = r.name.trim() || `club ${i + 1}`
          const isOpen = open === r.id
          return (
            <div key={r.id} className="py-2" style={{ borderTop: i > 0 ? '1px solid #22263A' : 'none' }}>
              <div className="flex items-center gap-2">
                <input value={r.name} onChange={e => edit(r.id, { name: e.target.value.slice(0, MAX_NAME) })} placeholder="Club" className="flex-1 min-w-0 px-3 rounded-lg text-sm" style={field} aria-label={`Name of ${label}`} />
                <input inputMode="numeric" value={r.carry} onChange={e => yards(r.id, 'carry', e.target.value)} placeholder="yds" className="px-1 rounded-lg text-base text-center" style={{ ...num, width: '64px' }} aria-label={`${label}, carry in yards`} />
                <input inputMode="numeric" value={r.total} onChange={e => yards(r.id, 'total', e.target.value)} placeholder="yds" className="px-1 rounded-lg text-base text-center" style={{ ...num, width: '64px' }} aria-label={`${label}, total in yards (optional)`} />
                <button type="button" onClick={() => setOpen(isOpen ? null : r.id)} aria-expanded={isOpen} aria-label={`${isOpen ? 'Hide' : 'Show'} note and options for ${label}`} className="rounded-lg text-sm" style={{ width: '44px', height: '44px', flexShrink: 0, backgroundColor: isOpen ? '#22263A' : 'transparent', color: r.note || r.wedge ? '#F0F0F0' : '#9A9DB0', border: '1px solid #2E3247' }}>
                  {isOpen ? '−' : '+'}
                </button>
              </div>
              {!isOpen && r.note && <p className="text-xs mt-1" style={{ color: '#9A9DB0' }}>{r.note}</p>}
              {isOpen && (
                <div className="mt-2">
                  <input value={r.note} onChange={e => edit(r.id, { note: e.target.value.slice(0, MAX_NOTE) })} placeholder="Note (optional): low punch 150" className="w-full px-3 rounded-lg text-sm mb-2" style={field} aria-label={`Note for ${label}`} />
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-sm" style={{ color: '#F0F0F0', minHeight: '44px' }}>
                      <input type="checkbox" checked={r.wedge} onChange={e => edit(r.id, { wedge: e.target.checked })} style={{ width: '20px', height: '20px', accentColor: '#CC2222' }} />
                      Show in wedge matrix
                    </label>
                    <button type="button" onClick={() => removeClub(r.id)} className="text-sm px-2" style={{ color: '#EF4444', minHeight: '44px' }}>Remove club</button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
        <div className="grid grid-cols-2 gap-3 mt-3">
          <button type="button" onClick={addClub} disabled={rows.length >= MAX_CLUBS} className="rounded-xl text-sm" style={{ backgroundColor: '#22263A', color: '#F0F0F0', border: '1px solid #2E3247', minHeight: '48px', opacity: rows.length >= MAX_CLUBS ? 0.5 : 1 }}>Add a club</button>
          <button type="button" onClick={sortRows} className="rounded-xl text-sm" style={{ backgroundColor: 'transparent', color: '#9A9DB0', border: '1px solid #2E3247', minHeight: '48px' }}>Sort by carry</button>
        </div>
        <p className="text-xs mt-2" style={{ color: '#4A4D60' }}>
          {rows.length >= MAX_CLUBS ? `That is the most a book holds (${MAX_CLUBS} rows).` : 'Carry is where it lands. Total is carry plus roll, and you can leave it blank. Tap + for a note. No need to add your putter.'}
        </p>
      </div>

      {/* Gaps */}
      <p className={heading} style={{ color: '#9A9DB0' }}>Gaps</p>
      <div className="p-4 rounded-xl mb-4" style={{ backgroundColor: '#1A1D27', border: `1px solid ${flagged.length > 0 ? '#F59E0B40' : '#2E3247'}` }}>
        {gaps.length === 0 ? (
          <p className="text-sm" style={{ color: '#9A9DB0' }}>Put in the carry for two or more clubs and the gaps between them show up here.</p>
        ) : (
          <>
            {flagged.length === 0
              ? <p className="text-sm mb-3" style={{ color: '#22C55E' }}>Nicely spaced. No gap is over 20 yards or under 6.</p>
              : (
                <ul className="mb-3 space-y-2">
                  {flagged.map(g => <li key={`${g.longer}|${g.shorter}`} className="text-sm" style={{ color: '#F59E0B' }}>{g.message}</li>)}
                </ul>
              )}
            {gaps.map((g, i) => (
              <div key={`${g.longer}|${g.shorter}|${i}`} className="flex items-center justify-between py-2" style={{ borderTop: '1px solid #22263A' }}>
                <span className="text-sm" style={{ color: '#9A9DB0' }}>{g.longer} to {g.shorter}</span>
                <span className="text-sm font-medium" style={{ fontFamily: 'var(--font-dm-mono)', color: g.flag ? '#F59E0B' : '#F0F0F0' }}>{g.gap} <span className="text-xs font-normal" style={{ color: '#9A9DB0' }}>yds</span></span>
              </div>
            ))}
          </>
        )}
      </div>

      {/* Wedge matrix */}
      <p className={heading} style={{ color: '#9A9DB0' }}>Wedge matrix</p>
      <div className="p-4 rounded-xl mb-4" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
        {wedges.length === 0 ? (
          <p className="text-sm" style={{ color: '#9A9DB0' }}>No wedges picked yet. Tap + next to a club above and tick &quot;Show in wedge matrix&quot;.</p>
        ) : (
          <>
            <p className="text-xs mb-3" style={{ color: '#9A9DB0' }}>Optional. Carry for a half swing, a three quarter swing and a full one. Fill in what you know.</p>
            <div className="grid gap-2 mb-1 text-xs text-center" style={{ gridTemplateColumns: 'minmax(0, 1fr) 64px 64px 64px', color: '#9A9DB0' }}>
              <span className="text-left">Wedge</span><span>Half</span><span>Three quarter</span><span>Full</span>
            </div>
            {wedges.map((r, i) => {
              const label = r.name.trim() || 'wedge'
              return (
                <div key={r.id} className="grid gap-2 items-center py-2" style={{ gridTemplateColumns: 'minmax(0, 1fr) 64px 64px 64px', borderTop: i > 0 ? '1px solid #22263A' : 'none' }}>
                  <span className="text-sm truncate" style={{ color: '#F0F0F0' }}>{r.name.trim() || 'No name yet'}</span>
                  <input inputMode="numeric" value={r.half} onChange={e => yards(r.id, 'half', e.target.value)} placeholder="yds" className="px-1 rounded-lg text-base text-center w-full" style={num} aria-label={`${label}, half swing carry in yards`} />
                  <input inputMode="numeric" value={r.threeQuarter} onChange={e => yards(r.id, 'threeQuarter', e.target.value)} placeholder="yds" className="px-1 rounded-lg text-base text-center w-full" style={num} aria-label={`${label}, three quarter swing carry in yards`} />
                  <input inputMode="numeric" value={r.carry} onChange={e => yards(r.id, 'carry', e.target.value)} placeholder="yds" className="px-1 rounded-lg text-base text-center w-full" style={num} aria-label={`${label}, full swing carry in yards`} />
                </div>
              )
            })}
            <p className="text-xs mt-2" style={{ color: '#4A4D60' }}>Full is the same number as the carry in your bag above.</p>
          </>
        )}
      </div>

      {/* Save and print */}
      {error && <p className="text-sm mb-3" role="alert" style={{ color: '#EF4444' }}>{error}</p>}
      <button type="button" onClick={save} disabled={busy} className="w-full rounded-xl font-semibold text-base mb-3" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '56px', opacity: busy ? 0.5 : 1 }}>
        {busy ? 'Saving…' : 'Save my yardage book'}
      </button>
      <button type="button" onClick={() => window.print()} disabled={cardClubs.length === 0} className="w-full rounded-xl text-sm mb-2" style={{ backgroundColor: 'transparent', color: '#F0F0F0', border: '1px solid #2E3247', minHeight: '48px', opacity: cardClubs.length === 0 ? 0.5 : 1 }}>
        Print my card
      </button>
      <p className="text-xs text-center" style={{ color: '#9A9DB0' }}>
        {cardClubs.length === 0
          ? 'Add a carry or two and you can print a card for your bag.'
          : 'Prints a small card for your bag. Pick "Save as PDF" in the print window to keep a copy on your phone.'}
        {dirty ? ' You have changes that are not saved yet.' : savedAt ? ` Last saved ${fmtDate(savedAt)}.` : ''}
      </p>

      {/* The printed card: lives outside the page so nothing else prints with it */}
      {mounted && createPortal(
        <div className="yb-card" aria-hidden="true">
          <h2>{playerName ? `${playerName}: yardages` : 'My yardages'}</h2>
          <p className="yb-sub">Carry in yards{savedAt ? `, updated ${fmtDate(savedAt)}` : ''}</p>
          <table>
            <thead><tr><th>Club</th><th className="yb-num">Carry</th><th className="yb-num">Total</th><th className="yb-note">Note</th></tr></thead>
            <tbody>
              {cardClubs.map((c, i) => (
                <tr key={i}><td>{c.name}</td><td className="yb-num">{c.carry}</td><td className="yb-num">{c.total ?? ''}</td><td className="yb-note">{c.note}</td></tr>
              ))}
            </tbody>
          </table>
          {cardWedges.length > 0 && (
            <>
              <h3>Wedges</h3>
              <table>
                <thead><tr><th>Wedge</th><th className="yb-num">Half</th><th className="yb-num">3/4</th><th className="yb-num">Full</th></tr></thead>
                <tbody>
                  {cardWedges.map((c, i) => (
                    <tr key={i}><td>{c.name}</td><td className="yb-num">{c.half ?? ''}</td><td className="yb-num">{c.threeQuarter ?? ''}</td><td className="yb-num">{c.carry ?? ''}</td></tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          <p className="yb-foot">TM Stats · tmstatsgolf.com</p>
        </div>,
        document.body
      )}
    </div>
  )
}
