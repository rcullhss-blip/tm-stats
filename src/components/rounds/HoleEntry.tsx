'use client'

import { useState, useRef, useEffect } from 'react'
import type { SetupData, HoleData } from '@/lib/types'
import FullTrackingEntry from './FullTrackingEntry'
import HowToPlayGuide from './HowToPlayGuide'
import { tapHaptic } from '@/lib/haptics'

interface Props {
  setup: SetupData
  onBack: () => void
  onComplete: (holes: HoleData[]) => void
  initialHoles?: HoleData[]
  initialHole?: number
  initialHighest?: number
  editingFromSummary?: boolean
  onProgress?: (holes: HoleData[], current: number, highest: number) => void
  // Voice entry: one note per hole (null = heard in full). Presence of the list
  // means the holes were filled in from a recording and need checking.
  voiceNotes?: (string | null)[]
  // Pars and scores are already known (qualifying or an uploaded result) and
  // cannot be changed here: the golfer is only adding stats.
  cardLocked?: boolean
  stepLabel?: string
}

function defaultHole(holeNumber: number, par: 3 | 4 | 5 = 4): HoleData {
  return {
    holeNumber,
    par,
    score: par,
    fir: null,
    gir: null,
    // Putts defaults to 2 (the stepper shows 2) so an untouched stepper saves
    // what the golfer sees — not nothing.
    putts: 2,
    upAndDown: null,
    sandSave: null,
    bunker: null,
  }
}

function Stepper({
  value,
  onChange,
  min = 1,
  max = 15,
  label,
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  label?: string
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      {label && (
        <span className="text-xs" style={{ color: '#9A9DB0' }}>{label}</span>
      )}
      <div className="flex items-center gap-0">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          className="flex items-center justify-center rounded-l-xl font-bold text-xl"
          style={{
            backgroundColor: '#22263A',
            color: '#F0F0F0',
            width: '52px',
            height: '52px',
            border: '1px solid #2E3247',
          }}
        >
          −
        </button>
        <div
          className="flex items-center justify-center font-medium text-xl"
          style={{
            fontFamily: 'var(--font-dm-mono)',
            backgroundColor: '#1A1D27',
            color: '#F0F0F0',
            width: '56px',
            height: '52px',
            border: '1px solid #2E3247',
            borderLeft: 'none',
            borderRight: 'none',
          }}
        >
          {value}
        </div>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          className="flex items-center justify-center rounded-r-xl font-bold text-xl"
          style={{
            backgroundColor: '#22263A',
            color: '#F0F0F0',
            width: '52px',
            height: '52px',
            border: '1px solid #2E3247',
          }}
        >
          +
        </button>
      </div>
    </div>
  )
}

function PillToggle({
  value,
  onChange,
  disabled = false,
}: {
  value: boolean | null
  onChange: (v: boolean | null) => void
  disabled?: boolean
}) {
  return (
    <div className="flex gap-2">
      {[true, false].map(v => (
        <button
          key={String(v)}
          type="button"
          disabled={disabled}
          onClick={() => onChange(value === v ? null : v)}
          className="flex-1 py-2 rounded-lg text-sm font-medium transition-colors"
          style={{
            backgroundColor:
              value === v
                ? v ? '#22C55E20' : '#EF444420'
                : '#22263A',
            color:
              value === v
                ? v ? '#22C55E' : '#EF4444'
                : disabled ? '#4A4D60' : '#9A9DB0',
            border: `1px solid ${value === v ? (v ? '#22C55E40' : '#EF444440') : '#2E3247'}`,
            minHeight: '44px',
            opacity: disabled ? 0.4 : 1,
          }}
        >
          {v ? 'Yes' : 'No'}
        </button>
      ))}
    </div>
  )
}

export default function HoleEntry({ setup, onBack, onComplete, initialHoles, initialHole = 0, initialHighest, editingFromSummary = false, onProgress, voiceNotes, cardLocked = false, stepLabel }: Props) {
  const holeCount = setup.holes
  const [current, setCurrent] = useState(initialHole)
  const [highestReached, setHighestReached] = useState(
    editingFromSummary ? holeCount - 1 : Math.max(initialHighest ?? initialHole, initialHole)
  )
  const [holes, setHoles] = useState<HoleData[]>(
    initialHoles ?? Array.from({ length: holeCount }, (_, i) => defaultHole(i + 1, setup.parsPrefill?.[i] ?? 4))
  )
  // A finished shot-by-shot hole whose shots were changed (e.g. Undo) but not
  // holed out again. Its score and stats are stale until it is, so leaving it
  // from the hole strip is blocked: otherwise new shots save with the old score.
  const [editedHole, setEditedHole] = useState<number | null>(null)
  const [stripError, setStripError] = useState<string | null>(null)
  const scorecardRef = useRef<HTMLDivElement>(null)
  const activeTileRef = useRef<HTMLDivElement>(null)

  const editingMidRound = current < highestReached

  const hole = holes[current]

  function updateHole(updates: Partial<HoleData>) {
    setHoles(prev => {
      const next = [...prev]
      const updated = { ...next[current], ...updates }

      // Auto-rules
      // FIR is null on par 3
      if (updated.par === 3) {
        updated.fir = null
      }
      // If FIR explicitly updated and par is 3, reset to null
      if ('fir' in updates && updated.par === 3) {
        updated.fir = null
      }

      // Quick-mode short game rules: hitting the green clears the short-game
      // questions; sand save is derived — it's only "made" when the golfer was
      // in a greenside bunker AND got up and down.
      if ('gir' in updates || 'upAndDown' in updates || 'bunker' in updates) {
        if (updated.gir === true) {
          updated.upAndDown = null
          updated.bunker = null
        }
        updated.sandSave = updated.bunker === true ? updated.upAndDown === true : null
      }

      next[current] = updated
      return next
    })
  }

  // Quick mode: an unanswered fairway or green would read as a miss in every
  // percentage, so both need a Yes or No before moving on.
  const [nextError, setNextError] = useState<string | null>(null)
  function quickProblem(h: HoleData): string | null {
    if (setup.inputMode !== 'quick') return null
    const missing = [h.par !== 3 && h.fir === null ? 'fairway' : null, h.gir === null ? 'green in regulation' : null].filter(Boolean)
    if (missing.length > 0) return `Tap Yes or No for ${missing.join(' and ')} on hole ${h.holeNumber}.`
    return null
  }

  function handleNext() {
    const problem = quickProblem(hole)
    if (problem) { setNextError(problem); return }
    setNextError(null)
    if (current < highestReached) {
      // Editing a previous hole — jump back to the frontier
      setCurrent(highestReached)
    } else if (current < holeCount - 1) {
      const next = current + 1
      setCurrent(next)
      setHighestReached(next)
    } else {
      onComplete(holes)
    }
  }

  function handleBack() {
    if (current > 0) {
      setCurrent(c => c - 1)
    } else {
      onBack()
    }
  }

  const isLast = current === holeCount - 1
  // Shot by shot: the header follows the shots as they go in, not the saved score
  const liveFull = setup.inputMode === 'full' && !cardLocked
  const shownScore = liveFull ? (hole.shots?.length ?? 0) : hole.score
  const scoreToPar = shownScore - hole.par
  const scoreParLabel = scoreToPar === 0 ? 'Par' : scoreToPar < 0 ? ['Birdie', 'Eagle', 'Albatross'][Math.abs(scoreToPar) - 1] || `${Math.abs(scoreToPar)} under` : scoreToPar === 1 ? 'Bogey' : scoreToPar === 2 ? 'Double' : `+${scoreToPar}`
  const scoreParColor = scoreToPar < 0 ? '#22C55E' : scoreToPar === 0 ? '#F0F0F0' : scoreToPar <= 2 ? '#9A9DB0' : '#EF4444'

  useEffect(() => { setNextError(null) }, [current])

  // Scroll scorecard strip to keep active tile in view
  useEffect(() => {
    if (activeTileRef.current && scorecardRef.current) {
      activeTileRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
    }
  }, [current])

  // Report progress upward so the in-progress round survives a reload
  useEffect(() => {
    onProgress?.(holes, current, highestReached)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holes, current, highestReached])

  // Running to-par across completed holes
  const completedScore = holes.slice(0, current).reduce((sum, h) => sum + h.score, 0)
  const completedPar = holes.slice(0, current).reduce((sum, h) => sum + h.par, 0)
  const runningToPar = completedScore - completedPar
  const runningLabel = current === 0 ? 'E' : runningToPar === 0 ? 'E' : runningToPar > 0 ? `+${runningToPar}` : `${runningToPar}`
  const runningColor = runningToPar < 0 ? '#22C55E' : runningToPar === 0 ? '#9A9DB0' : runningToPar <= 3 ? '#9A9DB0' : '#EF4444'

  return (
    <div className="px-4 py-6 max-w-lg mx-auto">
      {/* Editing banner */}
      {editingFromSummary && (
        <div
          className="mb-4 px-4 py-3 rounded-xl flex items-center gap-2"
          style={{ backgroundColor: '#F59E0B15', border: '1px solid #F59E0B40' }}
        >
          <p className="text-xs font-medium" style={{ color: '#F59E0B' }}>
            Editing round — tap any hole in the strip above to jump to it, then tap through to the summary when done.
          </p>
        </div>
      )}
      {editingMidRound && !editingFromSummary && (
        <div
          className="mb-4 px-4 py-3 rounded-xl flex items-center gap-2"
          style={{ backgroundColor: '#F59E0B15', border: '1px solid #F59E0B40' }}
        >
          <p className="text-xs font-medium" style={{ color: '#F59E0B' }}>
            Editing Hole {current + 1} — tap Next when done to return to Hole {highestReached + 1}.
          </p>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={handleBack}
          className="flex items-center justify-center rounded-lg"
          style={{ color: '#9A9DB0', minHeight: '44px', minWidth: '44px' }}
        >
          ← Back
        </button>
        <div className="text-center">
          <p className="text-sm font-medium" style={{ color: '#9A9DB0' }}>
            {stepLabel ?? 'Step 2 of 3'}
          </p>
          <p className="text-xs" style={{ color: '#9A9DB0' }}>
            {setup.courseName}
          </p>
        </div>
        <HowToPlayGuide />
      </div>

      {/* Progress + running to-par */}
      <div className="mb-6">
        <div className="flex gap-1 mb-2">
          {Array.from({ length: holeCount }, (_, i) => (
            <div
              key={i}
              className="flex-1 h-1 rounded-full"
              style={{
                backgroundColor:
                  i < current ? '#CC2222' :
                  i === current ? '#CC2222' :
                  '#2E3247',
                opacity: i === current ? 1 : i < current ? 0.6 : 1,
              }}
            />
          ))}
        </div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs" style={{ color: '#4A4D60' }}>
            Hole {current + 1} of {holeCount}
          </p>
          <div className="flex items-center gap-1.5">
            <p className="text-xs" style={{ color: '#4A4D60' }}>Running total:</p>
            <p
              className="text-sm font-bold"
              style={{ fontFamily: 'var(--font-dm-mono)', color: runningColor }}
            >
              {runningLabel}
            </p>
          </div>
        </div>

        {/* Scrollable scorecard strip */}
        <div
          ref={scorecardRef}
          className="flex gap-1.5 overflow-x-auto pb-1"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none', WebkitOverflowScrolling: 'touch' } as React.CSSProperties}
        >
          {holes.map((h, i) => {
            const diff = h.score - h.par
            const isCurrent = i === current
            // A shot-by-shot hole with no shots yet has no score to show
            const hasData = i <= highestReached && !(setup.inputMode === 'full' && !cardLocked && !(h.shots && h.shots.length > 0))
            const isReachable = hasData && !isCurrent
            const scoreColor = !hasData ? '#4A4D60' : diff < 0 ? '#22C55E' : diff === 0 ? '#F0F0F0' : diff === 1 ? '#9A9DB0' : '#EF4444'
            const Tag = isReachable ? 'button' : 'div'
            return (
              <Tag
                key={i}
                ref={isCurrent ? (activeTileRef as React.RefObject<HTMLDivElement & HTMLButtonElement>) : null}
                {...(isReachable ? { type: 'button' as const, onClick: () => {
                  if (setup.inputMode === 'full' && editedHole === current) {
                    setStripError(`Finish hole ${current + 1} first: add your shots until it is holed, so its score matches.`)
                    return
                  }
                  setStripError(null)
                  setCurrent(i)
                } } : {})}
                className="flex-shrink-0 flex flex-col items-center rounded-lg"
                style={{
                  width: '36px',
                  paddingTop: '5px',
                  paddingBottom: '5px',
                  backgroundColor: isCurrent ? '#CC222220' : hasData ? '#1A1D27' : 'transparent',
                  border: isCurrent ? '1px solid #CC2222' : hasData ? '1px solid #2E3247' : '1px solid transparent',
                }}
              >
                <p className="text-xs leading-none mb-1" style={{ fontFamily: 'var(--font-dm-mono)', color: '#4A4D60', fontSize: '9px' }}>
                  H{i + 1}
                </p>
                <p className="text-sm font-bold leading-none" style={{ fontFamily: 'var(--font-dm-mono)', color: scoreColor }}>
                  {hasData ? h.score : isCurrent ? '·' : '—'}
                </p>
                <p className="text-xs leading-none mt-1" style={{ fontFamily: 'var(--font-dm-mono)', color: '#4A4D60', fontSize: '9px' }}>
                  {(hasData || isCurrent) ? `P${h.par}` : ''}
                </p>
              </Tag>
            )
          })}
        </div>
      </div>

      {/* Filled in from a voice recording — tell the golfer what to check on this hole */}
      {voiceNotes && !editingFromSummary && current >= highestReached && (
        voiceNotes[current] ? (
          <div className="mb-4 px-4 py-3 rounded-xl" style={{ backgroundColor: '#F59E0B15', border: '1px solid #F59E0B40' }}>
            <p className="text-xs font-semibold mb-0.5" style={{ color: '#F59E0B' }}>From your recording</p>
            <p className="text-sm" style={{ color: '#F0F0F0', lineHeight: 1.5 }}>{voiceNotes[current]}</p>
          </div>
        ) : (
          <div className="mb-4 px-4 py-3 rounded-xl" style={{ backgroundColor: '#22C55E15', border: '1px solid #22C55E40' }}>
            <p className="text-sm" style={{ color: '#22C55E', lineHeight: 1.5 }}>
              Filled in from your recording. Check it, then tap {setup.inputMode === 'full' ? '"Holed, next hole"' : 'Next'}.
              {setup.inputMode === 'full' ? ' Use "Undo last shot" to change anything.' : ''}
            </p>
          </div>
        )
      )}

      {/* Hole header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-3xl font-bold" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>
            Hole {hole.holeNumber}
          </h2>
          {(setup.yardagesPrefill?.[current] || setup.strokeIndexPrefill?.[current]) ? (
            <p className="text-sm" style={{ fontFamily: 'var(--font-dm-mono)', color: '#9A9DB0' }}>
              {[
                setup.yardagesPrefill?.[current] ? `${setup.yardagesPrefill[current]} yds` : null,
                setup.strokeIndexPrefill?.[current] ? `SI ${setup.strokeIndexPrefill[current]}` : null,
              ].filter(Boolean).join(' · ')}
            </p>
          ) : null}
        </div>
        <div className="text-right">
          <p
            className="text-3xl font-medium"
            style={{ fontFamily: 'var(--font-dm-mono)', color: scoreParColor }}
          >
            {shownScore > 0 ? shownScore : '–'}
          </p>
          <p className="text-sm" style={{ color: scoreParColor }}>
            {shownScore > 0 ? scoreParLabel : `Par ${hole.par}`}
          </p>
        </div>
      </div>

      <div className="space-y-6">
        {/* Par selector — quick mode only (full tracking has its own) */}
        {setup.inputMode === 'quick' && cardLocked && (
          <div className="px-4 py-3 rounded-xl" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
            <p className="text-sm" style={{ color: '#9A9DB0' }}>
              From your card: par <span style={{ fontFamily: 'var(--font-dm-mono)', color: '#F0F0F0' }}>{hole.par}</span>, score <span style={{ fontFamily: 'var(--font-dm-mono)', color: '#F0F0F0' }}>{hole.score}</span>. Just add the stats.
            </p>
          </div>
        )}
        {setup.inputMode === 'quick' && !cardLocked && (
          <div>
            <p className="text-sm font-medium mb-3" style={{ color: '#9A9DB0' }}>Par</p>
            <div className="grid grid-cols-3 gap-2">
              {([3, 4, 5] as const).map(p => (
                <button
                  key={p}
                  type="button"
                  // Score follows par only while untouched — fixing the par later keeps an edited score
                  onClick={() => updateHole({ par: p, score: hole.score === hole.par ? p : hole.score })}
                  className="py-3 rounded-xl font-bold text-lg transition-colors"
                  style={{
                    backgroundColor: hole.par === p ? '#CC2222' : '#1A1D27',
                    color: hole.par === p ? '#F0F0F0' : '#9A9DB0',
                    border: `1px solid ${hole.par === p ? '#CC2222' : '#2E3247'}`,
                    minHeight: '52px',
                    fontFamily: 'var(--font-dm-mono)',
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Score stepper — quick mode only; full tracking auto-counts shots */}
        {setup.inputMode === 'quick' && !cardLocked && (
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium" style={{ color: '#9A9DB0' }}>Score</p>
            <Stepper
              value={hole.score}
              onChange={score => { tapHaptic(); updateHole({ score }) }}
              min={1}
              max={15}
            />
          </div>
        )}

        {/* Quick mode fields */}
        {setup.inputMode === 'quick' && (
          <>
            {/* FIR — only par 4/5 */}
            {hole.par !== 3 && (
              <div>
                <p className="text-sm font-medium mb-2" style={{ color: '#9A9DB0' }}>
                  Fairway hit?
                </p>
                <PillToggle
                  value={hole.fir}
                  onChange={(fir) => updateHole({ fir: fir ?? null })}
                />
              </div>
            )}

            {/* GIR */}
            <div>
              <p className="text-sm font-medium mb-2" style={{ color: '#9A9DB0' }}>
                Green in regulation?
              </p>
              <PillToggle
                value={hole.gir}
                onChange={(gir) => updateHole({ gir: gir ?? null, upAndDown: gir ? null : hole.upAndDown })}
              />
            </div>

            {/* Putts */}
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium" style={{ color: '#9A9DB0' }}>Putts</p>
              <Stepper
                value={hole.putts ?? 2}
                onChange={putts => updateHole({ putts })}
                min={0}
                max={cardLocked ? Math.min(6, hole.score) : 6}
              />
            </div>

            {/* Up and down — only if GIR = false */}
            {hole.gir === false && (
              <div>
                <p className="text-sm font-medium mb-2" style={{ color: '#9A9DB0' }}>
                  Up and down?
                </p>
                <PillToggle
                  value={hole.upAndDown}
                  onChange={(upAndDown) => updateHole({ upAndDown: upAndDown ?? null })}
                />
              </div>
            )}

            {/* Greenside bunker — sand save is derived from this + up and down */}
            {hole.gir === false && hole.upAndDown !== null && (
              <div>
                <p className="text-sm font-medium mb-1" style={{ color: '#9A9DB0' }}>
                  Were you in a greenside bunker?
                </p>
                <p className="text-xs mb-2" style={{ color: '#9A9DB0' }}>
                  {hole.upAndDown
                    ? 'If yes, that up and down counts as a sand save.'
                    : 'If yes, this counts as a missed sand save attempt.'}
                </p>
                <PillToggle
                  value={hole.bunker ?? null}
                  onChange={(bunker) => updateHole({ bunker: bunker ?? null })}
                />
              </div>
            )}
          </>
        )}

        {/* Full tracking mode */}
        {setup.inputMode === 'full' && stripError && (
          <p className="text-sm mb-3" style={{ color: '#EF4444' }}>{stripError}</p>
        )}
        {setup.inputMode === 'full' && (
          <FullTrackingEntry
            key={current}
            holeNumber={hole.holeNumber}
            par={hole.par}
            initialShots={hole.shots ?? []}
            onChangePar={p => { if (!cardLocked) updateHole({ par: p, score: p }) }}
            cardScore={cardLocked ? hole.score : undefined}
            teeYards={setup.yardagesPrefill?.[current] ?? null}
            onShotsChange={shots => {
              updateHole({ shots })
              if (current < highestReached || editingFromSummary) setEditedHole(current)
            }}
            trackProcess={setup.trackProcess}
            advanced={setup.advanced}
            lastHole={isLast && current >= highestReached}
            onComplete={(data) => {
              setEditedHole(null)
              setStripError(null)
              const updatedHoles = holes.map((h, i) =>
                i === current ? { ...h, ...data } : h
              )
              setHoles(updatedHoles)
              if (current < highestReached) {
                // Editing a previous hole — jump back to frontier
                setCurrent(highestReached)
              } else if (current < holeCount - 1) {
                const next = current + 1
                setCurrent(next)
                setHighestReached(next)
              } else {
                onComplete(updatedHoles)
              }
            }}
          />
        )}
      </div>

      {/* Next/finish button — only in quick mode (full mode auto-advances on hole out) */}
      {setup.inputMode === 'quick' && (
        <div className="mt-8">
          {(() => {
            const putts = hole.putts ?? 0
            const toGreen = hole.score - putts
            let warn: string | null = null
            if (putts > 0 && putts >= hole.score) warn = `${putts} putt${putts !== 1 ? 's' : ''} on a ${hole.score} leaves no shot to reach the green. Check the putts.`
            else if (hole.gir === true && putts > 0 && toGreen > hole.par - 2) warn = `On in regulation with ${putts} putt${putts !== 1 ? 's' : ''} would be ${hole.par - 2 + putts} or better, but the score is ${hole.score}. Check the green or the putts.`
            else if (hole.gir === false && putts > 0 && toGreen <= hole.par - 2) warn = `${hole.score} with ${putts} putt${putts !== 1 ? 's' : ''} means you were on in ${toGreen}, which is in regulation. Check the green answer.`
            return warn ? <p className="text-sm mb-3" style={{ color: '#F59E0B' }}>{warn}</p> : null
          })()}
          {nextError && <p className="text-sm mb-3" style={{ color: '#EF4444' }}>{nextError}</p>}
          <button
            type="button"
            onClick={handleNext}
            className="w-full py-4 rounded-xl font-semibold text-base"
            style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '56px' }}
          >
            {editingMidRound ? `Back to Hole ${highestReached + 1} →` : isLast ? 'Review round →' : `Next: Hole ${current + 2} →`}
          </button>
        </div>
      )}
    </div>
  )
}
