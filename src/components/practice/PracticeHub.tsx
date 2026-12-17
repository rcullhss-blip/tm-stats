'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { LineChart, Line, ResponsiveContainer, YAxis } from 'recharts'
import PracticeClient from '@/components/practice/PracticeClient'
import { BAND_LABEL, CATEGORY_LABEL, PRACTICE_TESTS, hasSG, practiceStreakWeeks, practiceVsCourse, testProgress, testSG, testsFor, LEVEL_LABEL, type Expected, type TestCategory, type TestResult } from '@/lib/practice-tests'
import { expectedStrokes, fmtSG, sgColor, type SkillLevel } from '@/lib/sg-engine'
import { fmtScore, guideFor } from './practice-ui'

interface Props {
  initialTab: 'tests' | 'log'
  results: (TestResult & { test_key: string; detail?: number[][] | null })[]
  sessionDates: string[]
  handicap: number | null
  suggestion: { category: TestCategory; why: string } | null
  level: SkillLevel
  pro: boolean
  courseShots: { yards: number; lie: string; sg: number }[]
  showSwings?: boolean
}

const CATS: TestCategory[] = ['putting', 'aroundGreen', 'approach', 'offTee']

export default function PracticeHub({ initialTab, results, sessionDates, handicap, suggestion, level, pro, courseShots, showSwings = false }: Props) {
  const [tab, setTab] = useState<'tests' | 'log'>(initialTab)
  const [cat, setCat] = useState<TestCategory | 'all'>('all')
  const exp: Expected = useMemo(() => (yards, lie, quality) => expectedStrokes(yards, lie, level, quality), [level])
  const vsCourse = useMemo(() => (pro ? practiceVsCourse(results.map(r => ({ test_key: r.test_key, detail: r.detail ?? null })), courseShots, exp) : []), [pro, results, courseShots, exp])
  const sgTestsTaken = useMemo(() => results.some(r => { const t = PRACTICE_TESTS.find(x => x.key === r.test_key); return !!t && hasSG(t) }), [results])
  const byTest = useMemo(() => {
    const m = new Map<string, (TestResult & { detail?: number[][] | null })[]>()
    for (const r of results) { if (!m.has(r.test_key)) m.set(r.test_key, []); m.get(r.test_key)!.push(r) }
    return m
  }, [results])

  const streak = practiceStreakWeeks([...results.map(r => r.taken_on), ...sessionDates])
  const monthStart = new Date().toISOString().slice(0, 8) + '01'
  const testsThisMonth = results.filter(r => r.taken_on >= monthStart).length
  const sessionsThisMonth = sessionDates.filter(d => d >= monthStart).length
  const newBests = PRACTICE_TESTS.filter(t => {
    const list = (byTest.get(t.key) ?? []).filter(r => r.taken_on >= monthStart)
    return list.length > 0 && testProgress(t, byTest.get(t.key) ?? []).bestOn! >= monthStart && (byTest.get(t.key) ?? []).length > 1
  }).length
  // A few to start on, the Strokes Gained ones first
  const suggested = suggestion ? [...testsFor(suggestion.category)].sort((a, b) => Number(hasSG(b)) - Number(hasSG(a))).slice(0, 4) : []

  return (
    <div className="px-4 py-6 max-w-lg mx-auto">
      <h1 className="text-2xl font-bold mb-1" style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}>Practice</h1>
      <p className="text-sm mb-5" style={{ color: '#9A9DB0' }}>Score your practice, then beat it next time.</p>

      <div className="grid grid-cols-2 gap-2 mb-5 p-1 rounded-xl" style={{ backgroundColor: '#1A1D27' }}>
        {(['tests', 'log'] as const).map(t => (
          <button key={t} type="button" onClick={() => setTab(t)} className="rounded-lg text-sm font-semibold" style={{ backgroundColor: tab === t ? '#CC2222' : 'transparent', color: tab === t ? '#F0F0F0' : '#9A9DB0', minHeight: '44px' }}>
            {t === 'tests' ? 'Tests' : 'Session log'}
          </button>
        ))}
      </div>

      {tab === 'log' ? <PracticeClient /> : (
        <>
          {/* This month */}
          <div className="grid grid-cols-3 gap-2 mb-5">
            {[
              { v: streak, l: streak === 1 ? 'week in a row' : 'weeks in a row' },
              { v: testsThisMonth + sessionsThisMonth, l: 'this month' },
              { v: newBests, l: newBests === 1 ? 'new best this month' : 'new bests this month' },
            ].map(x => (
              <div key={x.l} className="p-3 rounded-xl text-center" style={{ backgroundColor: '#1A1D27' }}>
                <p className="text-xl font-bold" style={{ fontFamily: 'var(--font-dm-mono)', color: '#F0F0F0' }}>{x.v}</p>
                <p className="text-xs" style={{ color: '#9A9DB0' }}>{x.l}</p>
              </div>
            ))}
          </div>

          {/* Suggested from the golfer's own rounds */}
          {suggestion && suggested.length > 0 && (
            <div className="p-4 rounded-xl mb-5" style={{ backgroundColor: '#CC222212', border: '1px solid #CC222250' }}>
              <p className="text-xs font-semibold uppercase tracking-widest mb-1" style={{ color: '#CC2222' }}>Suggested for you</p>
              <p className="text-sm mb-3" style={{ color: '#F0F0F0' }}>{CATEGORY_LABEL[suggestion.category]}: {suggestion.why}.</p>
              <div className="flex flex-wrap gap-2">
                {suggested.map(t => (
                  <Link key={t.key} href={`/practice/tests/${t.key}`} className="px-3 py-2 rounded-lg text-sm font-semibold" style={{ backgroundColor: '#CC2222', color: '#F0F0F0' }}>{t.name} →</Link>
                ))}
              </div>
            </div>
          )}

          {/* Practice against the course */}
          {vsCourse.length > 0 ? (
            <div className="p-4 rounded-xl mb-5" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
              <p className="text-xs font-semibold uppercase tracking-widest mb-1" style={{ color: '#9A9DB0' }}>Practice against the course</p>
              <p className="text-xs mb-3" style={{ color: '#9A9DB0' }}>Strokes Gained a shot, from your tests and from the same shots in your tracked rounds.</p>
              <div className="flex text-xs pb-1" style={{ color: '#4A4D60' }}><span className="flex-1" /><span className="w-16 text-right">Practice</span><span className="w-16 text-right">Course</span></div>
              {vsCourse.map(r => (
                <div key={r.band} className="py-2" style={{ borderTop: '1px solid #22263A' }}>
                  <div className="flex items-center text-sm">
                    <span className="flex-1 pr-2" style={{ color: '#F0F0F0' }}>{BAND_LABEL[r.band]}</span>
                    <span className="w-16 text-right" style={{ fontFamily: 'var(--font-dm-mono)', color: sgColor(r.practice) }}>{fmtSG(r.practice)}</span>
                    <span className="w-16 text-right" style={{ fontFamily: 'var(--font-dm-mono)', color: sgColor(r.course) }}>{fmtSG(r.course)}</span>
                  </div>
                  <p className="text-xs mt-0.5" style={{ color: '#9A9DB0' }}>
                    {r.verdict === 'practice' ? 'Better in practice than on the course. Practise it the way you play it: one ball, full routine, something riding on it.'
                      : r.verdict === 'course' ? 'Better on the course than in practice. Give the test your full routine, or pick a harder one.'
                      : 'Practice and the course match. What you see in practice is what you take out there.'}
                    <span style={{ color: '#4A4D60' }}> {r.practiceShots} practice shots, {r.courseShots} on the course.</span>
                  </p>
                </div>
              ))}
            </div>
          ) : sgTestsTaken && (
            <div className="p-4 rounded-xl mb-5" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
              <p className="text-xs font-semibold uppercase tracking-widest mb-1" style={{ color: '#9A9DB0' }}>Practice against the course</p>
              <p className="text-sm" style={{ color: '#9A9DB0' }}>
                {pro ? 'This fills in once you have 10 practice shots and 8 shots on the course of the same kind. It needs rounds entered shot by shot.'
                  : <>See your practice beside the same shots on the course, in Strokes Gained. <Link href="/upgrade" style={{ color: '#CC2222' }}>That comes with Pro →</Link></>}
              </p>
            </div>
          )}

          {showSwings && <Link href="/practice/swings" className="flex items-center justify-between p-4 rounded-xl mb-3" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247', minHeight: '56px' }}>
            <span>
              <span className="block text-sm font-semibold" style={{ color: '#F0F0F0' }}>Swing videos <span className="text-xs font-semibold ml-1" style={{ color: '#CC2222' }}>ELITE</span></span>
              <span className="block text-xs" style={{ color: '#9A9DB0' }}>Film your swing. Slow motion, lines, a shot tracer, side by side.</span>
            </span>
            <span className="text-sm" style={{ color: '#CC2222' }}>Open →</span>
          </Link>}

          <Link href="/practice/yardage-book" className="flex items-center justify-between p-4 rounded-xl mb-5" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247', minHeight: '56px' }}>
            <span>
              <span className="block text-sm font-semibold" style={{ color: '#F0F0F0' }}>Yardage book</span>
              <span className="block text-xs" style={{ color: '#9A9DB0' }}>Your carry for every club, the gaps, and a card to print.</span>
            </span>
            <span className="text-sm" style={{ color: '#CC2222' }}>Open →</span>
          </Link>

          <p className="text-xs mb-2" style={{ color: '#9A9DB0' }}>{PRACTICE_TESTS.length} tests. {PRACTICE_TESTS.filter(hasSG).length} are scored in Strokes Gained, marked SG.</p>
          <div className="flex gap-2 overflow-x-auto pb-2 mb-4" style={{ scrollbarWidth: 'none' }}>
            {(['all', ...CATS] as const).map(c => (
              <button key={c} type="button" onClick={() => setCat(c)} className="flex-shrink-0 px-3 rounded-lg text-sm" style={{ minHeight: '44px', backgroundColor: cat === c ? '#CC222220' : '#1A1D27', color: cat === c ? '#F0F0F0' : '#9A9DB0', border: `1px solid ${cat === c ? '#CC222260' : '#2E3247'}` }}>
                {c === 'all' ? 'All' : CATEGORY_LABEL[c]}
              </button>
            ))}
          </div>

          {CATS.filter(c => cat === 'all' || cat === c).map(cat => (
            <div key={cat} className="mb-5">
              <p className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: '#9A9DB0' }}>{CATEGORY_LABEL[cat]}</p>
              <div className="space-y-2">
                {/* The ones you have tried come first */}
                {[...testsFor(cat)].sort((a, b) => Number((byTest.get(b.key) ?? []).length > 0) - Number((byTest.get(a.key) ?? []).length > 0)).map(t => {
                  const list = byTest.get(t.key) ?? []
                  const p = testProgress(t, list)
                  const guide = guideFor(t, handicap)
                  const lastSG = list.length > 0 ? testSG(t, list[list.length - 1].detail, exp) : null
                  return (
                    <Link key={t.key} href={`/practice/tests/${t.key}`} className="block p-4 rounded-xl" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold" style={{ color: '#F0F0F0' }}>{t.name}{hasSG(t) && <span className="ml-2 text-xs font-medium px-1.5 py-0.5 rounded" style={{ backgroundColor: '#22263A', color: lastSG ? sgColor(lastSG.total) : '#9A9DB0', fontFamily: 'var(--font-dm-mono)' }}>{lastSG ? `${fmtSG(lastSG.total)} SG` : 'SG'}</span>}</p>
                          <p className="text-xs mt-0.5" style={{ color: '#9A9DB0' }}>{p.taken === 0 ? t.short : `Best ${fmtScore(t, p.best)} · last ${fmtScore(t, p.last)} ${t.unit}${p.level ? ` · playing like a ${LEVEL_LABEL[p.level]}` : ''}`}</p>
                        </div>
                        {list.length >= 2 ? (
                          <div style={{ width: '72px', height: '32px' }} className="flex-shrink-0">
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={list.slice(-10).map((r, i) => ({ i, s: r.score }))}>
                                <YAxis hide reversed={!t.higherIsBetter} domain={['dataMin', 'dataMax']} />
                                <Line type="monotone" dataKey="s" stroke="#22C55E" strokeWidth={2} dot={false} isAnimationActive={false} />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        ) : (
                          <span className="text-xs flex-shrink-0" style={{ color: '#CC2222' }}>{p.taken === 0 ? 'Try it →' : 'Again →'}</span>
                        )}
                      </div>
                      {p.taken === 0 && <p className="text-xs mt-2" style={{ color: '#4A4D60' }}>Guide for a {guide.label}: {fmtScore(t, guide.value)} {t.unit}</p>}
                    </Link>
                  )
                })}
              </div>
            </div>
          ))}
          <p className="text-xs" style={{ color: '#4A4D60' }}>Guide scores by handicap are TM Stats&apos; rough guide, to give you something to aim at. Strokes Gained in practice is an estimate against golfers of your level, from the same baselines as your rounds.</p>
        </>
      )}
    </div>
  )
}
