// Course game plan. Run with: node --test tests/game-plan.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { courseKey, listCourses, buildGamePlan, planLine, fmtAvgToPar } from '../src/lib/game-plan.ts'
import { calculateHoleSG } from '../src/lib/sg-engine.ts'

const hole = (holeNumber, par, score, extra = {}) => ({
  holeNumber, par, score,
  fir: par === 3 ? null : false, gir: false, putts: 2,
  ...extra,
})
const round = (id, date, holes, courseName = 'Bromborough') => ({ id, date, courseName, holes })

test('courses: same course whatever the capitals or spacing, two rounds needed', () => {
  assert.equal(courseKey('  Royal   Liverpool '), 'royal liverpool')
  const list = listCourses([
    { courseName: 'Bromborough', date: '2026-05-01' },
    { courseName: ' bromborough  ', date: '2026-06-01' },
    { courseName: 'BROMBOROUGH', date: '2026-04-01' },
    { courseName: 'Caldy', date: '2026-07-01' },
    { courseName: 'Heswall', date: '2026-03-01' },
    { courseName: 'heswall', date: '2026-08-01' },
  ])
  assert.deepEqual(list.map(c => [c.key, c.rounds]), [['bromborough', 3], ['heswall', 2]])
  assert.equal(list[0].name, 'bromborough') // spelling from the latest round
  assert.equal(list[0].lastPlayed, '2026-06-01')
  assert.deepEqual(listCourses([{ courseName: 'Caldy', date: '2026-07-01' }]), [])
})

test('hole figures: average, best, worst, fairways, greens, putts', () => {
  const plan = buildGamePlan([
    round('c', '2026-06-03', [hole(1, 4, 6, { fir: false, gir: false, putts: 3 }), hole(2, 3, 3, { gir: true, putts: 2 })]),
    round('b', '2026-06-02', [hole(1, 4, 4, { fir: true, gir: true, putts: 2 }), hole(2, 3, 2, { gir: true, putts: 1 })]),
    round('a', '2026-06-01', [hole(1, 4, 5, { fir: false, gir: false, putts: 2 }), hole(2, 3, 3, { gir: false, putts: 1 })]),
  ])
  assert.equal(plan.rounds, 3)
  assert.equal(plan.firstPlayed, '2026-06-01')
  assert.equal(plan.lastPlayed, '2026-06-03')
  const [h1, h2] = plan.holes
  assert.equal(h1.plays, 3)
  assert.equal(h1.avgScore, 5)
  assert.equal(h1.avgToPar, 1)
  assert.equal(h1.best, 4)
  assert.equal(h1.worst, 6)
  assert.equal(h1.firHit, 1); assert.equal(h1.firCount, 3)
  assert.ok(Math.abs(h1.firPct - 33.33) < 0.01)
  assert.ok(Math.abs(h1.girPct - 33.33) < 0.01)
  assert.ok(Math.abs(h1.avgPutts - 7 / 3) < 1e-9)
  assert.equal(h1.threePutts, 1)
  assert.equal(h1.doublesOrWorse, 1)
  assert.equal(h1.sg, null)
  // Par 3: no fairway, ever
  assert.equal(h2.firPct, null); assert.equal(h2.firCount, 0)
  assert.ok(Math.abs(h2.avgToPar - (-1 / 3)) < 1e-9)
})

test('fairway is not counted on a par 3 even if a value was saved', () => {
  const plan = buildGamePlan([1, 2, 3].map(i => round(String(i), `2026-06-0${i}`, [hole(5, 3, 4, { fir: false })])))
  assert.equal(plan.holes[0].firPct, null)
  assert.equal(plan.holes[0].firCount, 0)
  assert.ok(!/Fairway/.test(plan.holes[0].plan ?? ''))
})

test('par: the most common one wins and odd cards are left out', () => {
  const plan = buildGamePlan([
    round('d', '2026-06-04', [hole(7, 5, 5)]),
    round('c', '2026-06-03', [hole(7, 4, 9)]),
    round('b', '2026-06-02', [hole(7, 5, 6)]),
    round('a', '2026-06-01', [hole(7, 5, 4)]),
  ])
  const h = plan.holes[0]
  assert.equal(h.par, 5)
  assert.equal(h.plays, 3)
  assert.equal(h.worst, 6)
  assert.equal(h.avgToPar, 0)
})

test('plan lines: not enough rounds says nothing', () => {
  const plan = buildGamePlan([
    round('b', '2026-06-02', [hole(1, 4, 7)]),
    round('a', '2026-06-01', [hole(1, 4, 7)]),
  ])
  assert.equal(plan.holes[0].plan, null)
  assert.equal(plan.holes[0].enoughData, false)
})

test('plan lines: fairway rule, with and without Strokes Gained', () => {
  const plays = (firs, sgOffTee) => firs.map((fir, i) => round(String(i), `2026-06-${String(i + 1).padStart(2, '0')}`, [
    hole(3, 4, 5, { fir, gir: true, sg: sgOffTee === null ? null : { offTee: sgOffTee, approach: 0, aroundGreen: 0, putting: 0, total: sgOffTee } }),
  ]))
  const firs = [true, false, false, true, false, false, true, false]
  // No SG: fairways 3 in 8 and the hole plays over par
  assert.equal(buildGamePlan(plays(firs, null)).holes[0].plan, 'Fairway found 3 times in 8. Take the club you hit straightest here.')
  // SG says the tee shot is losing shots
  assert.equal(buildGamePlan(plays(firs, -0.3)).holes[0].plan, 'Fairway found 3 times in 8. Take the club you hit straightest here.')
  // SG says the tee shot is fine (long and in the rough): the rule stays quiet
  assert.equal(buildGamePlan(plays(firs, 0.2)).holes[0].plan, null)
  // Fairways at 50%: quiet
  assert.equal(buildGamePlan(plays([true, false, true, false], null)).holes[0].plan, null)
  // One fairway reads "1 time"
  assert.match(buildGamePlan(plays([true, false, false, false], null)).holes[0].plan, /^Fairway found 1 time in 4\./)
})

test('plan lines: three putts, missed greens, big numbers, scoring holes', () => {
  const three = buildGamePlan([3, 3, 2, 2, 2].map((putts, i) => round(String(i), `2026-06-0${i + 1}`, [hole(9, 4, 5, { fir: true, gir: true, putts })])))
  assert.equal(three.holes[0].plan, 'Three putts 2 times in 5. Get the first putt close and take your two.')

  const greens = buildGamePlan([0, 1, 2, 3].map(i => round(String(i), `2026-06-0${i + 1}`, [hole(4, 3, 4, { gir: false, putts: 2 })])))
  assert.equal(greens.holes[0].plan, 'Green hit 0 times in 4. Aim for the middle of the green.')

  const big = buildGamePlan([7, 4, 4, 7, 4, 4].map((score, i) => round(String(i), `2026-06-0${i + 1}`, [hole(12, 4, score, { fir: true, gir: score === 4 })])))
  assert.equal(big.holes[0].plan, 'Double bogey or worse 2 times in 6. Get the ball back in play first and take bogey at worst.')

  const par5 = buildGamePlan([4, 5, 5].map((score, i) => round(String(i), `2026-06-0${i + 1}`, [hole(7, 5, score, { fir: false })])))
  assert.equal(par5.holes[0].plan, 'Scoring hole. Keep doing what you do.')
  const par3 = buildGamePlan([2, 3, 3].map((score, i) => round(String(i), `2026-06-0${i + 1}`, [hole(2, 3, score)])))
  assert.equal(par3.holes[0].plan, 'You play this one under par. Keep doing what you do.')

  // A steady hole gets no line at all
  const steady = buildGamePlan([4, 4, 5].map((score, i) => round(String(i), `2026-06-0${i + 1}`, [hole(1, 4, score, { fir: true, gir: true })])))
  assert.equal(steady.holes[0].plan, null)
  assert.equal(steady.holes[0].enoughData, true)
})

test('headline: three costliest and three best, never the same hole twice', () => {
  const toPar = [2, 0, -1, 1, 0, 3, 0, -1, 1]
  const rounds = [1, 2, 3].map(i => round(String(i), `2026-06-0${i}`, toPar.map((d, idx) => hole(idx + 1, 4, 4 + d))))
  const plan = buildGamePlan(rounds)
  assert.deepEqual(plan.costly.map(h => h.holeNumber), [6, 1, 4])
  assert.deepEqual(plan.scoring.map(h => h.holeNumber), [3, 8, 2])
  // Only two holes over par: only two are called costly
  const few = buildGamePlan([1, 2].map(i => round(String(i), `2026-06-0${i}`, [hole(1, 4, 5), hole(2, 4, 4), hole(3, 4, 6)])))
  assert.deepEqual(few.costly.map(h => h.holeNumber), [3, 1])
  assert.deepEqual(few.scoring.map(h => h.holeNumber), [2])
})

test('Strokes Gained per hole is averaged over the shot by shot rounds only', () => {
  const shots = [
    { shotNumber: 1, distanceToPin: 400, lieType: 'tee' },
    { shotNumber: 2, distanceToPin: 150, lieType: 'fairway' },
    { shotNumber: 3, distanceToPin: 5, lieType: 'green' },
    { shotNumber: 4, distanceToPin: 0, lieType: 'green' },
  ]
  const sgRes = calculateHoleSG(1, 4, shots, 'h5_9')
  const sg = { offTee: sgRes.sgOffTee, approach: sgRes.sgApproach, aroundGreen: sgRes.sgAroundGreen, putting: sgRes.sgPutt, total: sgRes.sgTotal }
  const plan = buildGamePlan([
    round('c', '2026-06-03', [hole(1, 4, 3, { sg })]),
    round('b', '2026-06-02', [hole(1, 4, 3, { sg })]),
    round('a', '2026-06-01', [hole(1, 4, 5)]),
  ])
  const h = plan.holes[0]
  assert.equal(h.sgRounds, 2)
  assert.ok(Math.abs(h.sg.total - sgRes.sgTotal) < 1e-9)
  assert.ok(h.sg.total > 0, 'a birdie gains shots: positive is better than baseline')
  assert.equal(plan.hasSG, true)
})

test('misses: read from the row the ball finished at, penalties skipped', () => {
  const drive = (x, penalty = false) => [
    { shotNumber: 1, distanceToPin: 400, lieType: 'tee' },
    ...(penalty ? [{ shotNumber: 2, distanceToPin: 180, lieType: 'penalty' }] : []),
    { shotNumber: penalty ? 3 : 2, distanceToPin: 160, lieType: 'rough', miss: { x, y: 0 } },
    { shotNumber: penalty ? 4 : 3, distanceToPin: 10, lieType: 'rough', miss: { x: 0, y: -1 } },
    { shotNumber: penalty ? 5 : 4, distanceToPin: 1, lieType: 'green' },
    { shotNumber: penalty ? 6 : 5, distanceToPin: 0, lieType: 'green' },
  ]
  const xs = [-1, -1, 1, -1]
  const plan = buildGamePlan(xs.map((x, i) => round(String(i), `2026-06-0${i + 1}`, [
    hole(3, 4, i === 0 ? 6 : 5, { fir: false, gir: false, shots: drive(x, i === 0) }),
  ])))
  const h = plan.holes[0]
  assert.equal(h.teeMissShots, 4)
  assert.equal(h.teeMiss, 'left')
  assert.equal(h.greenMissShots, 4)
  assert.equal(h.greenMiss, 'short')
  assert.equal(plan.hasMiss, true)
  assert.equal(h.plan, 'Fairway found 0 times in 4 and the miss is usually left. Take the club you hit straightest here.')
  // An even spread is not called a miss
  const even = buildGamePlan([-1, 1, -1, 1].map((x, i) => round(String(i), `2026-06-0${i + 1}`, [hole(3, 4, 5, { shots: drive(x) })])))
  assert.equal(even.holes[0].teeMiss, null)
})

test('missed greens with a short miss: one more club', () => {
  const par3 = y => [
    { shotNumber: 1, distanceToPin: 165, lieType: 'tee' },
    { shotNumber: 2, distanceToPin: 12, lieType: 'rough', miss: { x: 0, y } },
    { shotNumber: 3, distanceToPin: 2, lieType: 'green' },
    { shotNumber: 4, distanceToPin: 0, lieType: 'green' },
  ]
  const plan = buildGamePlan([-1, -1, -1, 1].map((y, i) => round(String(i), `2026-06-0${i + 1}`, [hole(8, 3, 4, { gir: false, putts: 2, shots: par3(y) })])))
  assert.equal(plan.holes[0].teeMissShots, 0) // a par 3 tee shot is a shot at the green, not a drive
  assert.equal(plan.holes[0].greenMiss, 'short')
  assert.equal(plan.holes[0].plan, 'Green hit 0 times in 4 and most misses finish short. Take one more club.')
})

test('no dashes in any plan line', () => {
  const base = { holeNumber: 1, par: 4, plays: 8, avgScore: 5, avgToPar: 1, best: 4, worst: 7, firHit: 1, firCount: 8, firPct: 12.5, girHit: 0, girCount: 8, girPct: 0, avgPutts: 2.5, puttCount: 8, threePutts: 4, doublesOrWorse: 4, sg: null, sgRounds: 0, teeMiss: 'right', teeMissShots: 8, greenMiss: 'short', greenMissShots: 8 }
  const lines = [
    planLine(base),
    planLine({ ...base, firPct: 80 }),
    planLine({ ...base, firPct: 80, threePutts: 0 }),
    planLine({ ...base, firPct: 80, threePutts: 0, greenMiss: null }),
    planLine({ ...base, firPct: 80, threePutts: 0, girPct: 60 }),
    planLine({ ...base, avgToPar: -0.2 }),
    planLine({ ...base, par: 5, avgToPar: -0.2 }),
  ]
  assert.equal(new Set(lines).size, lines.length)
  for (const l of lines) assert.ok(l && !/[–—]/.test(l), l)
  assert.equal(fmtAvgToPar(0.44), '+0.4'); assert.equal(fmtAvgToPar(-0.25), '-0.3'); assert.equal(fmtAvgToPar(0.01), 'E')
})
