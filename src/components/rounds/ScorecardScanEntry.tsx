'use client'

import { useRef, useState } from 'react'
import type { SetupData, HoleData } from '@/lib/types'
import { shrinkPhoto } from '@/lib/photo-shrink'
import { guessPlayerRow, type ScannedCard } from '@/lib/scorecard-scan'

export interface ScanResult {
  setup: Partial<SetupData>
  holes: HoleData[]
}

interface Props {
  setup: SetupData
  onBack: () => void
  onDone: (result: ScanResult) => void
}

const card = { backgroundColor: '#1A1D27', border: '1px solid #2E3247' } as const
const cell = (empty: boolean) => ({
  backgroundColor: '#22263A',
  color: '#F0F0F0',
  border: `1px solid ${empty ? '#EF4444' : '#2E3247'}`,
  fontFamily: 'var(--font-dm-mono)',
  outline: 'none',
}) as const

const digits = (v: string, max: number) => v.replace(/\D/g, '').slice(0, max)
const str = (n: number | null | undefined) => (n ? String(n) : '')

/**
 * "Scan my scorecard": photo of the card in, then a check screen where the
 * golfer picks their tee and their row and fixes anything not read. Every
 * par and score must be filled before going on to add the stats.
 */
export default function ScorecardScanEntry({ setup, onBack, onDone }: Props) {
  const cameraRef = useRef<HTMLInputElement>(null)
  const libraryRef = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [scanned, setScanned] = useState<ScannedCard | null>(null)

  // Check screen state (strings so a box can be blank while typing)
  const [courseName, setCourseName] = useState('')
  const [teeIndex, setTeeIndex] = useState<number | null>(null)
  const [rowIndex, setRowIndex] = useState(0)
  const [pars, setPars] = useState<string[]>([])
  const [yards, setYards] = useState<string[]>([])
  const [scores, setScores] = useState<string[]>([])

  function load(c: ScannedCard, userName: string | null) {
    setScanned(c)
    setCourseName(setup.courseName.trim() || c.courseName)
    // The tee picked at setup, if the card has it; else the first tee
    const wanted = (setup.tee ?? '').trim().toLowerCase()
    const ti = c.tees.length === 0 ? null : Math.max(0, wanted ? c.tees.findIndex(t => t.name.toLowerCase().includes(wanted)) : 0)
    setTeeIndex(ti)
    const ri = guessPlayerRow(c.players, userName)
    setRowIndex(ri)
    setPars(c.pars.map(str))
    setYards(ti === null ? c.pars.map(() => '') : c.tees[ti].yards.map(str))
    setScores(c.players[ri]?.scores.map(str) ?? c.pars.map(() => ''))
  }

  async function read(file: File | undefined) {
    if (!file) return
    setReading(true)
    setError('')
    try {
      const form = new FormData()
      form.append('photo', await shrinkPhoto(file), 'scorecard.jpg')
      const res = await fetch('/api/scorecard/scan', { method: 'POST', body: form })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'The photo could not be read')
      load(data.card as ScannedCard, (data.userName as string | null) ?? null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The photo could not be read')
    } finally {
      setReading(false)
      if (cameraRef.current) cameraRef.current.value = ''
      if (libraryRef.current) libraryRef.current.value = ''
    }
  }

  function pickTee(i: number | null) {
    if (!scanned) return
    setTeeIndex(i)
    setYards(i === null ? scanned.pars.map(() => '') : scanned.tees[i].yards.map(str))
  }

  function pickRow(i: number) {
    if (!scanned) return
    setRowIndex(i)
    setScores(scanned.players[i].scores.map(str))
  }

  const set = (list: string[], setList: (v: string[]) => void, i: number, v: string) =>
    setList(list.map((x, idx) => (idx === i ? v : x)))

  // ---- Photo step ----
  if (!scanned) {
    return (
      <div className="px-4 py-6 max-w-lg mx-auto">
        <button type="button" onClick={onBack} className="mb-4 text-sm" style={{ color: '#9A9DB0', minHeight: '44px' }}>
          ← Back
        </button>
        <h1 className="text-xl font-bold mb-1" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>Scan your scorecard</h1>
        <p className="text-sm mb-5" style={{ color: '#9A9DB0', lineHeight: 1.5 }}>
          Lay the card flat in good light with the whole card in the picture, including the printed pars and yardages. You check everything on the next screen.
        </p>

        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => read(e.target.files?.[0])} />
        <input ref={libraryRef} type="file" accept="image/*" className="hidden" onChange={e => read(e.target.files?.[0])} />

        <button
          type="button"
          disabled={reading}
          onClick={() => cameraRef.current?.click()}
          className="w-full rounded-xl font-semibold text-base mb-3 disabled:opacity-60"
          style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '56px' }}
        >
          {reading ? 'Reading your card…' : 'Take a photo of the card'}
        </button>
        <button
          type="button"
          disabled={reading}
          onClick={() => libraryRef.current?.click()}
          className="w-full rounded-xl text-sm disabled:opacity-60"
          style={{ backgroundColor: 'transparent', color: '#9A9DB0', border: '1px solid #2E3247', minHeight: '48px' }}
        >
          Choose a photo you already took
        </button>
        {reading && <p className="text-xs mt-3 text-center" style={{ color: '#9A9DB0' }}>This takes about 15 seconds.</p>}
        {error && <p className="text-sm mt-4" style={{ color: '#EF4444', lineHeight: 1.5 }}>{error}</p>}
      </div>
    )
  }

  // ---- Check step ----
  const holes = scanned.holes
  const parNums = pars.map(p => (/^[345]$/.test(p) ? Number(p) as 3 | 4 | 5 : null))
  const scoreNums = scores.map(s => (/^\d{1,2}$/.test(s) && Number(s) >= 1 && Number(s) <= 15 ? Number(s) : null))
  const yardNums = yards.map(y => (/^\d{2,3}$/.test(y) && Number(y) >= 50 && Number(y) <= 700 ? Number(y) : null))
  const missingPar = parNums.filter(p => p === null).length
  const missingScore = scoreNums.filter(s => s === null).length
  const parTotal = parNums.reduce<number>((a, p) => a + (p ?? 0), 0)
  const scoreTotal = scoreNums.reduce<number>((a, s) => a + (s ?? 0), 0)
  const written = scanned.players[rowIndex]?.totalWritten ?? null
  const totalMismatch = missingScore === 0 && written !== null && written !== scoreTotal
  const ready = courseName.trim().length > 0 && missingPar === 0 && missingScore === 0
  const teeName = teeIndex !== null ? scanned.tees[teeIndex].name : (setup.tee ?? '')

  function finish() {
    if (!ready || !scanned) return
    const holeData: HoleData[] = parNums.map((par, i) => {
      const score = scoreNums[i]!
      return {
        holeNumber: i + 1,
        par: par!,
        score,
        fir: null,
        gir: null,
        // Same as a fresh hole: the stepper shows 2, so 2 is saved unless changed (never more than the score allows)
        putts: Math.max(0, Math.min(2, score - 1)),
        upAndDown: null,
        sandSave: null,
        bunker: null,
      }
    })
    onDone({
      setup: {
        courseName: courseName.trim(),
        holes,
        inputMode: 'quick',
        scan: false,
        fromCard: true,
        parsPrefill: parNums as (3 | 4 | 5)[],
        yardagesPrefill: yardNums,
        strokeIndexPrefill: scanned.strokeIndex,
        tee: teeName.trim() || undefined,
      },
      holes: holeData,
    })
  }

  return (
    <div className="px-4 py-6 max-w-lg mx-auto">
      <button type="button" onClick={() => setScanned(null)} className="mb-4 text-sm" style={{ color: '#9A9DB0', minHeight: '44px' }}>
        ← Scan again
      </button>
      <h1 className="text-xl font-bold mb-1" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>Check your card</h1>
      <p className="text-sm mb-5" style={{ color: '#9A9DB0', lineHeight: 1.5 }}>
        Check each hole against your card. Boxes in red could not be read: fill them in. Next you add fairways, greens and putts.
      </p>
      {scanned.notes && (
        <div className="px-4 py-3 rounded-xl mb-4" style={{ backgroundColor: '#F59E0B15', border: '1px solid #F59E0B40' }}>
          <p className="text-sm" style={{ color: '#F59E0B', lineHeight: 1.5 }}>{scanned.notes}</p>
        </div>
      )}

      <label className="block text-sm font-medium mb-2" style={{ color: '#9A9DB0' }}>Course</label>
      <input
        type="text"
        value={courseName}
        onChange={e => setCourseName(e.target.value)}
        maxLength={120}
        className="w-full px-4 py-3 rounded-xl text-sm outline-none mb-5"
        style={{ ...card, color: '#F0F0F0', borderColor: courseName.trim() ? '#2E3247' : '#EF4444' }}
        placeholder="Course name"
      />

      {/* Which tee the yardages go off */}
      <p className="text-sm font-medium mb-2" style={{ color: '#9A9DB0' }}>Which tee did you play?</p>
      <div className="flex flex-wrap gap-2 mb-5">
        {scanned.tees.map((t, i) => {
          const on = teeIndex === i
          return (
            <button
              key={i}
              type="button"
              onClick={() => pickTee(i)}
              className="px-4 rounded-lg text-sm font-medium text-left"
              style={{ backgroundColor: on ? '#CC222220' : '#1A1D27', color: on ? '#CC2222' : '#9A9DB0', border: `1px solid ${on ? '#CC222240' : '#2E3247'}`, minHeight: '48px' }}
            >
              {t.name}
              {t.total !== null && <span className="block text-xs" style={{ fontFamily: 'var(--font-dm-mono)' }}>{t.total} yds</span>}
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => pickTee(null)}
          className="px-4 rounded-lg text-sm font-medium"
          style={{ backgroundColor: teeIndex === null ? '#CC222220' : '#1A1D27', color: teeIndex === null ? '#CC2222' : '#9A9DB0', border: `1px solid ${teeIndex === null ? '#CC222240' : '#2E3247'}`, minHeight: '48px' }}
        >
          {scanned.tees.length === 0 ? 'No yardages on the card' : 'Not listed'}
        </button>
      </div>

      {/* Which row is the golfer */}
      {scanned.players.length > 1 && (
        <>
          <p className="text-sm font-medium mb-2" style={{ color: '#9A9DB0' }}>Which row is yours?</p>
          <div className="flex flex-wrap gap-2 mb-5">
            {scanned.players.map((p, i) => {
              const on = rowIndex === i
              const sum = p.scores.reduce<number>((a, s) => a + (s ?? 0), 0)
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => pickRow(i)}
                  className="px-4 rounded-lg text-sm font-medium text-left"
                  style={{ backgroundColor: on ? '#CC222220' : '#1A1D27', color: on ? '#CC2222' : '#9A9DB0', border: `1px solid ${on ? '#CC222240' : '#2E3247'}`, minHeight: '48px' }}
                >
                  {p.name}
                  <span className="block text-xs" style={{ fontFamily: 'var(--font-dm-mono)' }}>{p.totalWritten ?? sum}</span>
                </button>
              )
            })}
          </div>
        </>
      )}

      {/* Hole by hole */}
      <div className="rounded-xl overflow-hidden mb-4" style={card}>
        <div className="grid grid-cols-4 gap-2 px-3 py-2 text-xs" style={{ color: '#9A9DB0' }}>
          <span>Hole</span><span>Par</span><span>Yards</span><span>Score</span>
        </div>
        {Array.from({ length: holes }, (_, i) => (
          <div key={i} className="grid grid-cols-4 gap-2 px-3 py-1.5 items-center" style={{ borderTop: '1px solid #2E3247' }}>
            <span className="text-sm" style={{ color: '#9A9DB0', fontFamily: 'var(--font-dm-mono)' }}>{i + 1}</span>
            <input
              inputMode="numeric"
              aria-label={`Hole ${i + 1} par`}
              value={pars[i] ?? ''}
              onChange={e => set(pars, setPars, i, digits(e.target.value, 1))}
              className="rounded-lg px-2 text-center text-sm"
              style={{ ...cell(parNums[i] === null), minHeight: '40px' }}
            />
            <input
              inputMode="numeric"
              aria-label={`Hole ${i + 1} yards`}
              value={yards[i] ?? ''}
              onChange={e => set(yards, setYards, i, digits(e.target.value, 3))}
              className="rounded-lg px-2 text-center text-sm"
              style={{ ...cell(false), minHeight: '40px' }}
              placeholder="-"
            />
            <input
              inputMode="numeric"
              aria-label={`Hole ${i + 1} score`}
              value={scores[i] ?? ''}
              onChange={e => set(scores, setScores, i, digits(e.target.value, 2))}
              className="rounded-lg px-2 text-center text-sm"
              style={{ ...cell(scoreNums[i] === null), minHeight: '40px' }}
            />
          </div>
        ))}
        <div className="grid grid-cols-4 gap-2 px-3 py-2 text-sm font-semibold" style={{ borderTop: '1px solid #2E3247', color: '#F0F0F0', fontFamily: 'var(--font-dm-mono)' }}>
          <span style={{ fontFamily: 'var(--font-dm-sans)' }}>Total</span>
          <span className="text-center">{parTotal}</span>
          <span className="text-center">{yardNums.every(y => y !== null) ? yardNums.reduce<number>((a, y) => a + (y ?? 0), 0) : ''}</span>
          <span className="text-center">{scoreTotal}</span>
        </div>
      </div>

      {totalMismatch && (
        <p className="text-sm mb-4" style={{ color: '#F59E0B', lineHeight: 1.5 }}>
          Your card says {written} but the holes add up to {scoreTotal}. Check the scores.
        </p>
      )}
      {!ready && (
        <p className="text-xs mb-3 text-center" style={{ color: '#9A9DB0' }}>
          {!courseName.trim() ? 'Add the course name. ' : ''}
          {missingPar > 0 ? `${missingPar} par${missingPar === 1 ? '' : 's'} to fill in. ` : ''}
          {missingScore > 0 ? `${missingScore} score${missingScore === 1 ? '' : 's'} to fill in.` : ''}
        </p>
      )}
      <button
        type="button"
        disabled={!ready}
        onClick={finish}
        className="w-full rounded-xl font-semibold text-base disabled:opacity-50"
        style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '56px' }}
      >
        Looks right, add my stats →
      </button>
    </div>
  )
}
