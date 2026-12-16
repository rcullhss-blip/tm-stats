// Practice tests. Run with: node --test tests/practice.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { testByKey, scoreTest, testProgress, practiceStreakWeeks, PRACTICE_TESTS, hasSG, testSG, levelScore, bandOf, practiceVsCourse } from '../src/lib/practice-tests.ts'
import { expectedStrokes } from '../src/lib/sg-engine.ts'

test('every test is well formed', () => {
  for (const t of PRACTICE_TESTS) {
    assert.ok(t.stations.length > 0, t.key)
    if (t.max !== null) assert.equal(t.stations.reduce((s, x) => s + x.of, 0), t.max, t.key)
    assert.equal(t.setup.length, 3, t.key)
    assert.ok(!/[\u2013\u2014]/.test(t.name + t.short + t.setup.join(' ')), t.key + ' has a dash')
    for (const st of t.stations) if (st.sg) assert.equal(st.sg.t === 'prox', st.kind === 'feet', t.key)
    const g = t.guide
    if (t.higherIsBetter) assert.ok(g.scratch >= g.h5 && g.h5 >= g.h10 && g.h10 >= g.h18, t.key)
    else assert.ok(g.scratch <= g.h5 && g.h5 <= g.h10 && g.h10 <= g.h18, t.key)
  }
})

test('scoring: counts add up, feet average, bad input refused', () => {
  const ladder = testByKey('putt_ladder')
  assert.deepEqual(scoreTest(ladder, [8, 6, [4]]), { score: 18, detail: [[8], [6], [4]] })
  assert.ok('error' in scoreTest(ladder, [11, 6, 4]))
  assert.ok('error' in scoreTest(ladder, [8, 6]))
  assert.ok('error' in scoreTest(ladder, [8, 6, 2.5]))
  const wedge = testByKey('wedge')
  assert.equal(scoreTest(wedge, [[10, 20, 30], [12, 18, 24], [30, 15, 21]]).score, 20)
  assert.ok('error' in scoreTest(wedge, [[10, 20], [12, 18, 24], [30, 15, 21]]))
  assert.ok('error' in scoreTest(wedge, [[10, 20, -1], [12, 18, 24], [30, 15, 21]]))
})

test('progress: best, new best, change and level, both directions', () => {
  const ladder = testByKey('putt_ladder')
  const r = (score, d) => ({ score, taken_on: `2026-11-${String(d).padStart(2, '0')}` })
  const p = testProgress(ladder, [r(14, 1), r(15, 2), r(16, 3), r(17, 4), r(21, 5)])
  assert.equal(p.best, 21); assert.equal(p.last, 21); assert.equal(p.isNewBest, true); assert.equal(p.taken, 5)
  assert.equal(p.avgLast5, 16.6); assert.equal(p.level, 'h18')
  const wedge = testByKey('wedge')
  const w = testProgress(wedge, [r(30, 1), r(28, 2), r(25, 3), r(20, 4), r(31, 5)])
  assert.equal(w.best, 20); assert.equal(w.isNewBest, false); assert.equal(w.level, 'h18')
  assert.equal(testProgress(ladder, [r(20, 1)]).isNewBest, false)
  assert.equal(testProgress(ladder, []).best, null)
})

test('practice streak counts weeks in a row', () => {
  const today = new Date('2026-11-19T10:00:00Z') // a Thursday
  assert.equal(practiceStreakWeeks(['2026-11-17', '2026-11-10', '2026-11-03'], today), 3)
  assert.equal(practiceStreakWeeks(['2026-11-10', '2026-11-03'], today), 2) // nothing yet this week: streak kept
  assert.equal(practiceStreakWeeks(['2026-11-17', '2026-10-27'], today), 1)
  assert.equal(practiceStreakWeeks([], today), 0)
})

const at = level => (y, lie, q) => expectedStrokes(y, lie, level, q)

test('library: 40 or more tests, unique keys, every category covered', () => {
  assert.ok(PRACTICE_TESTS.length >= 40)
  assert.equal(new Set(PRACTICE_TESTS.map(t => t.key)).size, PRACTICE_TESTS.length)
  for (const c of ['putting', 'aroundGreen', 'approach', 'offTee']) assert.ok(PRACTICE_TESTS.filter(t => t.category === c).length >= 5, c)
  assert.ok(PRACTICE_TESTS.filter(hasSG).length >= 20)
})

test('strokes gained: holing more or finishing closer is always worth more', () => {
  const exp = at('h5_9')
  const six = testByKey('six_footers')
  const a = testSG(six, [[10]], exp), b = testSG(six, [[14]], exp)
  assert.equal(a.shots, 20)
  assert.ok(Math.abs((b.total - a.total) - 4) < 0.011) // each extra holed putt saves exactly one stroke
  const wedge = testByKey('wedge')
  const near = testSG(wedge, [[6, 6, 6], [6, 6, 6], [6, 6, 6]], exp), far = testSG(wedge, [[40, 40, 40], [40, 40, 40], [40, 40, 40]], exp)
  assert.ok(near.total > 0 && far.total < 0 && near.total > far.total)
  // a holed wedge is worth the whole expected score less one
  const holed = testSG({ ...wedge, stations: [wedge.stations[0]] }, [[0, 0, 0]], exp)
  assert.ok(Math.abs(holed.perShot - (exp(50, 'fairway') - 1)) < 0.002)
  assert.equal(testSG(testByKey('greens_9'), [[5]], exp), null)
  assert.equal(testSG(six, null, exp), null)
  assert.equal(testSG(six, [[25]], exp), null)
})

test('strokes gained: the same score is worth more to a higher handicap', () => {
  for (const key of ['putt_ladder', 'up_down', 'lag']) {
    const t = testByKey(key)
    const d = t.stations.map(st => [Math.round(st.of / 2)])
    assert.ok(testSG(t, d, at('h15_19')).total > testSG(t, d, at('scratch')).total, key)
  }
})

test('guides for the new strokes gained tests match the engine at level par', () => {
  const levels = { scratch: 'scratch', h5: 'h5_9', h10: 'h10_14', h18: 'h15_19' }
  const handWritten = new Set(['putt_ladder', 'lag', 'up_down', 'wedge'])
  for (const t of PRACTICE_TESTS.filter(hasSG)) {
    if (handWritten.has(t.key)) continue
    for (const [k, level] of Object.entries(levels)) assert.equal(t.guide[k], levelScore(t, at(level)), `${t.key} ${k}`)
    // and scoring exactly the guide is close to level
    if (t.scoring === 'avgFeet') {
      const d = t.stations.map(st => Array.from({ length: st.of }, () => t.guide.h5))
      assert.ok(Math.abs(testSG(t, d, at('h5_9')).perShot) < 0.06, t.key)
    }
  }
})

test('practice against the course: bands, minimum shots and verdicts', () => {
  assert.equal(bandOf(5 / 3, 'green'), 'putt_short')
  assert.equal(bandOf(10 / 3, 'green'), 'putt_mid')
  assert.equal(bandOf(25 / 3, 'green'), null)
  assert.equal(bandOf(40 / 3, 'green'), 'putt_long')
  assert.equal(bandOf(20, 'rough'), 'chip')
  assert.equal(bandOf(15, 'bunker'), 'sand')
  assert.equal(bandOf(80, 'bunker'), null)
  assert.equal(bandOf(70, 'fairway'), 'wedge')
  assert.equal(bandOf(150, 'rough'), 'iron')
  assert.equal(bandOf(200, 'fairway'), null)
  assert.equal(bandOf(150, 'tee'), null)
  const exp = at('h5_9')
  const results = [{ test_key: 'six_footers', detail: [[16]] }, { test_key: 'nope', detail: [[1]] }, { test_key: 'greens_9', detail: [[5]] }]
  const course = Array.from({ length: 10 }, () => ({ yards: 2, lie: 'green', sg: -0.2 }))
  const rows = practiceVsCourse(results, course, exp)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].band, 'putt_short'); assert.equal(rows[0].practiceShots, 20); assert.equal(rows[0].courseShots, 10)
  assert.equal(rows[0].course, -0.2); assert.ok(rows[0].practice > 0); assert.equal(rows[0].verdict, 'practice')
  assert.equal(practiceVsCourse(results, course.slice(0, 5), exp).length, 0) // too few course shots
  assert.equal(practiceVsCourse([{ test_key: 'six_footers', detail: [[9]] }], Array.from({ length: 10 }, () => ({ yards: 2, lie: 'green', sg: 0.2 })), exp)[0].verdict, 'course')
})

test('a running total test needs a total', () => {
  const t = testByKey('par_18')
  assert.ok('error' in scoreTest(t, [[0]]))
  assert.equal(scoreTest(t, [[21]]).score, 21)
  assert.equal(testProgress(t, [{ score: 25, taken_on: '2026-12-01' }, { score: 21, taken_on: '2026-12-02' }]).best, 21)
})
