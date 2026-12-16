// Reports. Run with: node --test tests/report.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePeriod, periodTitle, filterRounds, areaReport, yearSummary, sgPhrase, halvesSentence, shareLines, fmtDate, fmtToPar, fmtAvgToPar } from '../src/lib/report.ts'

const BAND = { fir: 53, gir: 49, upDown: 42, puttsPerHole: 1.78, puttsPerRound: 32 } // 5 to 9 handicap

// n holes of par 4. scores: one number for every hole, or a list.
const holes = (n, scores = 4, extra = {}) => Array.from({ length: n }, (_, i) => ({
  holeNumber: i + 1, par: 4, score: Array.isArray(scores) ? scores[i] ?? 4 : scores,
  fir: true, gir: true, putts: 2, upAndDown: null, ...extra,
}))
const round = (date, hs, extra = {}) => ({ id: date + Math.random(), date, courseName: 'Bromborough', roundType: 'practice', holes: hs, ...extra })
const sg = (offTee, approach, aroundGreen, putting) => ({ offTee, approach, aroundGreen, putting, total: offTee + approach + aroundGreen + putting })

test('periods', () => {
  assert.equal(parsePeriod('lastYear'), 'lastYear')
  assert.equal(parsePeriod('nonsense'), 'last10')
  assert.equal(parsePeriod(undefined), 'last10')
  assert.equal(periodTitle('thisYear', '2026-12-16'), '2026')
  assert.equal(periodTitle('lastYear', '2026-12-16'), '2025')

  const rs = [
    ...Array.from({ length: 12 }, (_, i) => round(`2026-${String(12 - i).padStart(2, '0')}-10`, holes(18), { roundType: i % 3 === 0 ? 'competition' : 'practice' })),
    round('2025-08-01', holes(18), { roundType: 'tournament' }),
    round('2025-07-01', holes(18)),
    round('2024-07-01', holes(18)),
    round('2026-01-01', []), // no holes saved: never counted
  ]
  assert.equal(filterRounds(rs, 'last10', false, '2026-12-16').length, 10)
  assert.equal(filterRounds(rs, 'last10', false, '2026-12-16')[0].date, '2026-12-10')
  assert.equal(filterRounds(rs, 'thisYear', false, '2026-12-16').length, 12)
  assert.equal(filterRounds(rs, 'lastYear', false, '2026-12-16').length, 2)
  assert.equal(filterRounds(rs, 'all', false, '2026-12-16').length, 15)
  // Competitions only: tournament and competition both count, filtered before the period
  assert.equal(filterRounds(rs, 'all', true, '2026-12-16').length, 5)
  assert.equal(filterRounds(rs, 'last10', true, '2026-12-16').length, 5)
  assert.equal(filterRounds(rs, 'lastYear', true, '2026-12-16').length, 1)
})

test('area report: Strokes Gained per round, strongest and weakest', () => {
  const rs = [
    round('2026-06-03', holes(18), { sg: sg(1.0, -2.0, 0.2, 0.6) }),
    round('2026-06-02', holes(18), { sg: sg(0.0, -1.0, 0.4, 1.0) }),
    round('2026-06-01', holes(18)), // quick entry: no SG, not in the average
  ]
  const a = areaReport(rs, BAND)
  assert.equal(a.kind, 'sg')
  assert.equal(a.rounds, 2)
  assert.deepEqual(a.areas.map(x => x.key), ['offTee', 'approach', 'aroundGreen', 'putting'])
  assert.ok(Math.abs(a.areas[0].perRound - 0.5) < 1e-9)
  assert.equal(a.strongest.key, 'putting')
  assert.ok(Math.abs(a.strongest.perRound - 0.8) < 1e-9)
  assert.equal(a.weakest.key, 'approach')
  assert.ok(Math.abs(a.weakest.perRound + 1.5) < 1e-9)
  // Positive is better than the baseline
  assert.equal(sgPhrase(0.8), 'gaining 0.8 shots a round')
  assert.equal(sgPhrase(-1.5), 'losing 1.5 shots a round')
  assert.equal(sgPhrase(1), 'gaining 1.0 shot a round')
  assert.equal(sgPhrase(0.02), 'level')
})

test('area report: one SG round falls back to fairways, greens, up and downs, putts', () => {
  const hs = [
    // 14 par 4s: 7 fairways. 4 par 3s with fir null.
    ...Array.from({ length: 14 }, (_, i) => ({ holeNumber: i + 1, par: 4, score: 4, fir: i < 7, gir: i < 9, putts: 2, upAndDown: i < 9 ? null : i < 12 })),
    ...Array.from({ length: 4 }, (_, i) => ({ holeNumber: 15 + i, par: 3, score: 3, fir: null, gir: false, putts: 1, upAndDown: i < 3 })),
  ]
  const a = areaReport([round('2026-06-03', hs, { sg: sg(1, 1, 1, 1) })], BAND)
  assert.equal(a.kind, 'basic')
  const by = Object.fromEntries(a.figures.map(f => [f.key, f]))
  assert.equal(by.offTee.you, 50)            // 7 of 14: par 3s are not in the count
  assert.equal(by.approach.you, 50)          // 9 of 18
  assert.ok(Math.abs(by.aroundGreen.you - (6 / 9) * 100) < 1e-9) // 6 of the 9 missed greens
  assert.equal(by.putting.you, 32)           // 32 putts over 18 holes
  assert.equal(by.putting.level, 32)
  assert.equal(a.strongest.key, 'aroundGreen')
  assert.equal(a.weakest.key, 'offTee')
  assert.ok(by.offTee.edge < 0)
})

test('area report: fewer putts is better, and thin data shows nothing', () => {
  const good = areaReport([round('2026-06-03', holes(18, 4, { putts: 1.5 }))], BAND)
  assert.ok(good.figures.find(f => f.key === 'putting').edge > 0)
  const thin = areaReport([round('2026-06-03', holes(5))], BAND)
  assert.equal(thin.kind, 'none')
  assert.equal(areaReport([], BAND).kind, 'none')
  // Up and downs need 9 missed greens before they are shown
  assert.equal(good.figures.find(f => f.key === 'aroundGreen'), undefined)
})

test('year in golf: the main numbers', () => {
  const rs = [
    round('2026-08-20', holes(18, [3, ...Array(17).fill(4)]), { courseName: 'Caldy', sg: sg(0.5, 2.0, -0.2, 0.1) }),         // 71, -1
    round('2026-08-05', holes(18, [5, 5, 5, 5, ...Array(14).fill(4)]), { courseName: 'bromborough ', sg: sg(-1, -2, 0, -1) }), // 76, +4
    round('2026-06-10', holes(18, [5, 5, 5, 5, 5, 5, ...Array(12).fill(4)])),                                                // 78, +6
    round('2026-03-01', holes(18, [5, 5, 5, 5, 5, 5, 5, 5, ...Array(10).fill(4)])),                                          // 80, +8
    round('2026-02-01', holes(9, 3)),                                                                                        // 9 holes, 9 birdies
  ]
  const y = yearSummary(rs)
  assert.equal(y.rounds, 5)
  assert.equal(y.holesPlayed, 81)
  // 9-hole round is not mixed into the 18-hole average
  assert.deepEqual(y.scoring, { length: 18, rounds: 4, avgGross: 76.25, avgToPar: 4.25 })
  assert.deepEqual(y.bestRound, { score: 71, toPar: -1, course: 'Caldy', date: '2026-08-20', length: 18 })
  assert.deepEqual(y.mostPlayedCourse, { name: 'bromborough', rounds: 4 })
  assert.equal(y.birdiesOrBetter, 10)
  assert.equal(y.eagles, 0)
  assert.equal(y.putts.total, 162)
  assert.equal(y.putts.per18, 36)
  assert.deepEqual(y.busiestMonth, { label: 'August 2026', rounds: 2 })
  assert.equal(y.bestSgRound.date, '2026-08-20')
  assert.equal(y.bestSgRound.carriedBy, 'approach')
  assert.ok(Math.abs(y.bestSgRound.total - 2.4) < 1e-9)
  // First two 18-hole rounds (+8, +6) against the last two (+4, -1)
  assert.deepEqual(y.halves, { first: 7, second: 1.5, change: -5.5, length: 18 })
  assert.equal(halvesSentence(y.halves), 'Scoring average went from +7.0 to +1.5 to par from the first half to the second: 5.5 shots a round better.')
})

test('year in golf: longest run at par or better carries across rounds in date order', () => {
  const rs = [
    // newest first, as the page passes them
    round('2026-06-02', holes(9, [4, 4, 4, 5, 4, 4, 4, 4, 4])),
    round('2026-06-01', holes(9, [5, 4, 4, 4, 4, 5, 4, 4, 4])),
  ]
  // Round 1: 4 in a row, bogey, then 3; round 2 adds 3 more before its bogey = 6
  assert.equal(yearSummary(rs).longestParRun, 6)
})

test('year in golf: lines the data cannot support are left out', () => {
  const y = yearSummary([round('2026-06-01', holes(18, 5, { putts: null }))])
  assert.equal(y.rounds, 1)
  assert.equal(y.mostPlayedCourse, null)   // one round is not a favourite course
  assert.equal(y.birdiesOrBetter, 0)
  assert.equal(y.longestParRun, 0)
  assert.equal(y.bestSgRound, null)
  assert.equal(y.putts, null)
  assert.equal(y.busiestMonth, null)
  assert.equal(y.halves, null)
  const none = yearSummary([])
  assert.equal(none.rounds, 0); assert.equal(none.scoring, null); assert.equal(none.bestRound, null)
  // 9-hole rounds only: scoring is over 9 holes
  const nine = yearSummary([round('2026-06-01', holes(9, 5)), round('2026-06-02', holes(9, 4))])
  assert.deepEqual(nine.scoring, { length: 9, rounds: 2, avgGross: 40.5, avgToPar: 4.5 })
  assert.equal(nine.bestRound.score, 36)
  // A best SG round with every area losing shots has nothing carrying it
  const bad = yearSummary([round('2026-06-01', holes(18), { sg: sg(-1, -1, -1, -1) })])
  assert.equal(bad.bestSgRound.carriedBy, null)
})

test('words: formats and share lines, no dashes', () => {
  assert.equal(fmtDate('2026-06-14'), '14 June 2026')
  assert.equal(fmtToPar(0), 'level par'); assert.equal(fmtToPar(4), '+4'); assert.equal(fmtToPar(-2), '-2')
  assert.equal(fmtAvgToPar(4.25), '+4.3'); assert.equal(fmtAvgToPar(0), 'level')
  assert.match(halvesSentence({ first: 4, second: 5, change: 1, length: 18 }), /1\.0 shot a round higher\.$/)
  assert.match(halvesSentence({ first: 4, second: 4.01, change: 0.01, length: 18 }), /held steady/)

  const rs = [
    round('2026-08-20', holes(18, [3, ...Array(17).fill(4)]), { sg: sg(0.5, 2.0, -0.2, 0.1) }),
    round('2026-08-05', holes(18, 4), { sg: sg(0.5, 1.0, -0.2, 0.1) }),
  ]
  const lines = shareLines('2026', yearSummary(rs), areaReport(rs, BAND), true)
  assert.deepEqual(lines, [
    'My golf: 2026, competitions only',
    '2 rounds, 36 holes',
    'Scoring average 71.5 (-0.5)',
    'Best round 71 (-1) at Bromborough',
    '1 birdie or better',
    '36 holes in a row at par or better',
    'Strongest area: approach, gaining 1.5 shots a round',
    'Tracked with TM Stats, tmstatsgolf.com',
  ])
  for (const l of lines) assert.ok(!/[–—]/.test(l), l)
  assert.deepEqual(shareLines('2026', yearSummary([]), { kind: 'none' }), [])
})
