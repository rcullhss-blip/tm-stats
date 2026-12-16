'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import type { CoachListing as Listing, CourseModule, PublicQuestion } from '@/lib/coach-course'
import CoachListing from '@/components/coach/CoachListing'

interface Passed { passedAt: string; certificateId: string }

interface Props {
  modules: CourseModule[]
  questions: PublicQuestion[]
  passMark: number
  passed: Passed | null
  listed: boolean
  listing: Listing
  suggestedName: string
  suggestedClub: string
}

// Which modules this coach has read. Kept on the device only; the server stores the pass and nothing else.
const READ_KEY = 'tm_coach_course_read_v1'

const card = { backgroundColor: '#1A1D27', border: '1px solid #2E3247' } as const
const label = 'text-xs font-semibold uppercase tracking-widest'

export default function CoachCourse({ modules, questions, passMark, passed: initialPassed, listed, listing, suggestedName, suggestedClub }: Props) {
  const [read, setRead] = useState<number[]>([])
  const [open, setOpen] = useState<number | null>(null)
  const [passed, setPassed] = useState<Passed | null>(initialPassed)
  const [checking, setChecking] = useState(false)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState<{ score: number; total: number; revisit: number[] } | null>(null)
  const [notSaved, setNotSaved] = useState<{ score: number; total: number; message: string } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(READ_KEY) ?? '[]')
      if (Array.isArray(saved)) setRead(saved.filter((x): x is number => typeof x === 'number'))
    } catch {
      // Private browsing or a full disk: the course still works, it just forgets where you were
    }
  }, [])

  function markRead(id: number) {
    const next = read.includes(id) ? read : [...read, id]
    setRead(next)
    try { window.localStorage.setItem(READ_KEY, JSON.stringify(next)) } catch { /* see above */ }
    const following = modules.find(m => m.id > id && !next.includes(m.id))
    setOpen(following ? following.id : null)
    if (following) requestAnimationFrame(() => document.getElementById(`module-${following.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  const allRead = modules.every(m => read.includes(m.id))
  const answered = questions.filter(q => typeof answers[q.id] === 'number').length

  async function submit() {
    setSending(true)
    setError('')
    try {
      const res = await fetch('/api/coach/course', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'check', answers }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(typeof data.error === 'string' && res.status === 429 ? data.error : 'Could not mark your answers. Check your signal and try again.')
      } else if (data.passed !== true) {
        setFailed({ score: data.score, total: data.total, revisit: Array.isArray(data.revisit) ? data.revisit : [] })
        setNotSaved(null)
        setChecking(false)
      } else if (data.saved === true) {
        setPassed({ passedAt: data.passedAt, certificateId: data.certificateId })
        setFailed(null)
        setNotSaved(null)
        setChecking(false)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      } else {
        // Passed, but the result could not be stored. Keep the answers so one tap tries again.
        setNotSaved({ score: data.score, total: data.total, message: 'Could not save your result yet. Try again shortly.' })
        setFailed(null)
      }
    } catch {
      setError('Could not mark your answers. Check your signal and try again.')
    }
    setSending(false)
  }

  function startCheck() {
    setAnswers({})
    setFailed(null)
    setNotSaved(null)
    setError('')
    setChecking(true)
  }

  return (
    <div>
      {/* Passed: certificate and listing */}
      {passed && (
        <>
          <div className="p-4 rounded-xl mb-3" style={{ backgroundColor: '#1A1D27', border: '1px solid #22C55E40' }}>
            <p className={`${label} mb-2`} style={{ color: '#22C55E' }}>Course completed</p>
            <p className="text-sm mb-1" style={{ color: '#F0F0F0' }}>
              You passed the check on {new Date(passed.passedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.
            </p>
            <p className="text-xs mb-4" style={{ color: '#9A9DB0' }}>
              Certificate id <span style={{ fontFamily: 'var(--font-dm-mono)', color: '#F0F0F0' }}>{passed.certificateId}</span>
            </p>
            <Link href="/coach/course/certificate" className="flex items-center justify-center rounded-xl text-sm font-semibold" style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '48px' }}>
              View and print your certificate
            </Link>
          </div>
          <CoachListing initialListed={listed} initialListing={listing} suggestedName={suggestedName} suggestedClub={suggestedClub} />
        </>
      )}

      {/* Modules */}
      {!checking && (
        <>
          <div className="flex items-center justify-between mb-3 mt-6">
            <h2 className={label} style={{ color: '#9A9DB0' }}>Modules</h2>
            <p className="text-xs" style={{ color: '#9A9DB0', fontFamily: 'var(--font-dm-mono)' }}>{modules.filter(m => read.includes(m.id)).length}/{modules.length} read</p>
          </div>
          <div className="space-y-3">
            {modules.map(m => {
              const isOpen = open === m.id
              const isRead = read.includes(m.id)
              return (
                <div key={m.id} id={`module-${m.id}`} className="rounded-xl" style={{ ...card, scrollMarginTop: '72px' }}>
                  <button
                    type="button"
                    onClick={() => setOpen(isOpen ? null : m.id)}
                    aria-expanded={isOpen}
                    className="w-full flex items-start gap-3 p-4 text-left"
                    style={{ minHeight: '64px' }}
                  >
                    <span
                      className="flex items-center justify-center rounded-full text-sm font-semibold flex-shrink-0"
                      style={{ width: '32px', height: '32px', fontFamily: 'var(--font-dm-mono)', backgroundColor: isRead ? '#22C55E20' : '#22263A', color: isRead ? '#22C55E' : '#F0F0F0', border: `1px solid ${isRead ? '#22C55E60' : '#2E3247'}` }}
                    >
                      {m.id}
                    </span>
                    <span className="flex-1">
                      <span className="text-sm font-semibold block" style={{ color: '#F0F0F0' }}>{m.title}</span>
                      <span className="text-xs block mt-0.5" style={{ color: '#9A9DB0' }}>{isRead ? 'Read' : m.summary}</span>
                    </span>
                    <span className="text-xs flex-shrink-0 pt-1" aria-hidden="true" style={{ color: '#9A9DB0' }}>{isOpen ? 'Close' : 'Open'}</span>
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4">
                      {m.body.map((p, i) => (
                        <p key={i} className="text-sm mb-3" style={{ color: '#F0F0F0', lineHeight: 1.65 }}>{p}</p>
                      ))}
                      <div className="p-3 rounded-lg mb-4" style={{ backgroundColor: '#22263A' }}>
                        <p className="text-xs font-semibold uppercase tracking-widest mb-1" style={{ color: '#CC2222' }}>Take away</p>
                        <p className="text-sm" style={{ color: '#F0F0F0', lineHeight: 1.5 }}>{m.takeaway}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => markRead(m.id)}
                        className="w-full rounded-xl text-sm font-semibold"
                        style={{ backgroundColor: isRead ? '#22263A' : '#CC2222', color: '#F0F0F0', border: `1px solid ${isRead ? '#2E3247' : '#CC2222'}`, minHeight: '48px' }}
                      >
                        {isRead ? 'Close' : m.id === modules[modules.length - 1].id ? 'Mark as read' : 'Mark as read and go on'}
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* The check */}
          <div className="p-4 rounded-xl mt-6" style={card}>
            <p className={`${label} mb-2`} style={{ color: '#CC2222' }}>The check</p>
            {failed && (
              <div className="p-3 rounded-lg mb-3" style={{ backgroundColor: '#22263A', border: '1px solid #F59E0B40' }} role="status">
                <p className="text-sm font-semibold mb-1" style={{ color: '#F0F0F0' }}>
                  <span style={{ fontFamily: 'var(--font-dm-mono)' }}>{failed.score}/{failed.total}</span> this time. You need {passMark}.
                </p>
                <p className="text-xs" style={{ color: '#9A9DB0', lineHeight: 1.5 }}>
                  {failed.revisit.length > 0
                    ? `Worth another look at module${failed.revisit.length !== 1 ? 's' : ''} ${failed.revisit.join(', ')}. Then have another go, as many times as you like.`
                    : 'Have another go, as many times as you like.'}
                </p>
              </div>
            )}
            <p className="text-sm mb-4" style={{ color: '#9A9DB0', lineHeight: 1.6 }}>
              {passed
                ? `You have already passed. You can take the ${questions.length} questions again if you like. Your certificate keeps its date.`
                : `${questions.length} multiple choice questions from the modules. ${passMark} right is a pass, and you can retake it as often as you like.`}
            </p>
            <button
              type="button"
              onClick={startCheck}
              disabled={!allRead && !passed}
              className="w-full rounded-xl text-sm font-semibold"
              style={{ backgroundColor: passed ? '#22263A' : '#CC2222', color: '#F0F0F0', border: `1px solid ${passed ? '#2E3247' : '#CC2222'}`, minHeight: '48px', opacity: !allRead && !passed ? 0.45 : 1 }}
            >
              {passed ? 'Take the check again' : failed ? 'Try the check again' : 'Start the check'}
            </button>
            {!allRead && !passed && (
              <p className="text-xs mt-2 text-center" style={{ color: '#9A9DB0' }}>Mark all {modules.length} modules as read to open the check.</p>
            )}
          </div>
        </>
      )}

      {/* Questions */}
      {checking && (
        <div className="mt-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className={label} style={{ color: '#9A9DB0' }}>The check</h2>
            <p className="text-xs" style={{ color: '#9A9DB0', fontFamily: 'var(--font-dm-mono)' }}>{answered}/{questions.length} answered</p>
          </div>
          <div className="space-y-4">
            {questions.map((q, qi) => (
              <fieldset key={q.id} className="p-4 rounded-xl" style={card}>
                <legend className="sr-only">Question {qi + 1}</legend>
                <p className="text-xs mb-1" style={{ color: '#9A9DB0', fontFamily: 'var(--font-dm-mono)' }}>{qi + 1} of {questions.length}</p>
                <p className="text-sm font-semibold mb-3" style={{ color: '#F0F0F0', lineHeight: 1.5 }}>{q.question}</p>
                <div className="space-y-2">
                  {q.options.map((o, oi) => {
                    const picked = answers[q.id] === oi
                    return (
                      <button
                        key={oi}
                        type="button"
                        role="radio"
                        aria-checked={picked}
                        disabled={sending}
                        onClick={() => { setAnswers(a => ({ ...a, [q.id]: oi })); setNotSaved(null) }}
                        className="w-full text-left px-3 py-2 rounded-lg text-sm"
                        style={{ backgroundColor: picked ? '#CC222220' : '#22263A', color: '#F0F0F0', border: `1px solid ${picked ? '#CC2222' : '#2E3247'}`, minHeight: '44px', lineHeight: 1.45 }}
                      >
                        {o}
                      </button>
                    )
                  })}
                </div>
              </fieldset>
            ))}
          </div>

          {notSaved && (
            <div className="p-3 rounded-lg mt-4" style={{ backgroundColor: '#1A1D27', border: '1px solid #F59E0B60' }} role="alert">
              <p className="text-sm font-semibold mb-1" style={{ color: '#F0F0F0' }}>
                You passed with <span style={{ fontFamily: 'var(--font-dm-mono)' }}>{notSaved.score}/{notSaved.total}</span>.
              </p>
              <p className="text-sm" style={{ color: '#F59E0B' }}>{notSaved.message}</p>
            </div>
          )}
          {error && <p className="text-sm mt-4" style={{ color: '#EF4444' }} role="alert">{error}</p>}

          <button
            type="button"
            onClick={submit}
            disabled={sending || answered < questions.length}
            className="w-full rounded-xl text-sm font-semibold mt-4"
            style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '52px', opacity: sending || answered < questions.length ? 0.45 : 1 }}
          >
            {sending ? 'Marking…' : notSaved ? 'Try saving again' : answered < questions.length ? `Answer all ${questions.length} to finish` : 'Check my answers'}
          </button>
          <button
            type="button"
            onClick={() => setChecking(false)}
            disabled={sending}
            className="w-full rounded-xl text-sm mt-2"
            style={{ backgroundColor: 'transparent', color: '#9A9DB0', minHeight: '44px' }}
          >
            Back to the modules
          </button>
        </div>
      )}
    </div>
  )
}
