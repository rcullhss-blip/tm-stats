// Yardage book. Run with: node --test tests/yardage-book.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultBag, parseBook, parseYards, sortByCarry, checkBook, clubGaps, gapWarnings, wedgeRows, hasYardages, MAX_CLUBS } from '../src/lib/yardage-book.ts'

const c = (name, carry = null, extra = {}) => ({ name, carry, total: null, note: '', wedge: false, half: null, threeQuarter: null, ...extra })

test('default bag: 13 clubs, no putter, four wedges, nothing filled in', () => {
  const bag = defaultBag()
  assert.equal(bag.length, 13)
  assert.ok(bag.length <= MAX_CLUBS)
  assert.ok(!bag.some(x => /putter/i.test(x.name)))
  assert.deepEqual(bag.filter(x => x.wedge).map(x => x.name), ['PW', 'GW 50', 'SW 54', 'LW 58'])
  assert.equal(hasYardages(bag), false)
  assert.ok(!('error' in checkBook(bag)))
})

test('parseYards: whole yards from 1 to 400, anything else is blank', () => {
  assert.equal(parseYards('150'), 150)
  assert.equal(parseYards(149.6), 150)
  assert.equal(parseYards(''), null)
  assert.equal(parseYards('abc'), null)
  assert.equal(parseYards(0), null)
  assert.equal(parseYards(401), null)
  assert.equal(parseYards(null), null)
})

test('parseBook: junk from the database never throws and is tidied', () => {
  assert.deepEqual(parseBook(null), [])
  assert.deepEqual(parseBook('nope'), [])
  assert.deepEqual(parseBook({ clubs: [] }), [])
  const got = parseBook([null, 7, { name: '  7 iron ', carry: '165', total: 172, note: 5 }, { name: '' }, { name: 'SW 54', carry: 100, wedge: true, half: 60, threeQuarter: 'x' }, { name: '9 iron', half: 70 }])
  assert.deepEqual(got, [
    { name: '7 iron', carry: 165, total: 172, note: '', wedge: false, half: null, threeQuarter: null },
    { name: 'SW 54', carry: 100, total: null, note: '', wedge: true, half: 60, threeQuarter: null },
    { name: '9 iron', carry: null, total: null, note: '', wedge: false, half: null, threeQuarter: null },
  ])
  assert.equal(parseBook(Array.from({ length: 30 }, (_, i) => ({ name: `Club ${i}` }))).length, MAX_CLUBS)
})

test('sortByCarry: longest first, clubs with no carry stay at the bottom in order', () => {
  const sorted = sortByCarry([c('Spare'), c('7 iron', 165), c('Driver', 270), c('Other'), c('PW', 130)])
  assert.deepEqual(sorted.map(x => x.name), ['Driver', '7 iron', 'PW', 'Spare', 'Other'])
})

test('gaps: neighbours by carry, whatever order they were typed in', () => {
  const gaps = clubGaps([c('8 iron', 152), c('6 iron', 178), c('7 iron', 165), c('Putter')])
  assert.deepEqual(gaps.map(g => [g.longer, g.shorter, g.gap, g.flag]), [['6 iron', '7 iron', 13, null], ['7 iron', '8 iron', 13, null]])
  assert.ok(gaps.every(g => g.message === null))
  assert.deepEqual(clubGaps([c('7 iron', 165)]), [])
  assert.deepEqual(clubGaps([]), [])
})

test('gaps: over 20 is big, under 6 is small, 20 and 6 exactly are fine', () => {
  const flags = cl => clubGaps(cl).map(g => g.flag)
  assert.deepEqual(flags([c('5 wood', 225), c('4 iron', 204)]), ['big'])
  assert.deepEqual(flags([c('5 wood', 225), c('4 iron', 205)]), [null])
  assert.deepEqual(flags([c('GW 50', 115), c('SW 54', 110)]), ['small'])
  assert.deepEqual(flags([c('GW 50', 115), c('SW 54', 109)]), [null])
  assert.deepEqual(flags([c('GW 50', 115), c('SW 54', 115)]), ['small'])
})

test('gaps: the step down from the driver is not called big, but can be small', () => {
  assert.deepEqual(clubGaps([c('Driver', 275), c('3 wood', 248)]).map(g => g.flag), [null])
  assert.deepEqual(clubGaps([c('Driver', 250), c('3 wood', 247)]).map(g => g.flag), ['small'])
  assert.deepEqual(clubGaps([c('3 wood', 248), c('4 iron', 205)]).map(g => g.flag), ['big'])
})

test('gap messages: plain words, both clubs named, no dashes', () => {
  const warnings = gapWarnings([c('Driver', 272), c('3 wood', 246), c('4 iron', 205), c('5 iron', 193), c('GW 50', 114), c('SW 54', 110), c('LW 58', 110), c('Lob 60', 109)])
  assert.deepEqual(warnings.map(w => w.flag), ['big', 'big', 'small', 'small', 'small'])
  assert.match(warnings[0].message, /^41 yards between your 3 wood and 4 iron\. That is a big gap/)
  assert.match(warnings[2].message, /^Only 4 yards between your GW 50 and SW 54\./)
  assert.match(warnings[3].message, /^Your SW 54 and LW 58 carry the same distance\./)
  assert.match(warnings[4].message, /^Only 1 yard between/)
  for (const w of warnings) assert.ok(!/[\u2013\u2014]/.test(w.message))
})

test('checkBook: blank rows dropped, names tidied, wedge numbers only kept on wedges', () => {
  const ok = checkBook([c(' 7 iron ', 165, { total: 172, note: '  low punch 150 ' }), c(''), c('9 iron', 140, { half: 80 }), c('SW 54', 100, { wedge: true, half: 60, threeQuarter: 82 })])
  assert.deepEqual(ok.clubs, [
    { name: '7 iron', carry: 165, total: 172, note: 'low punch 150', wedge: false, half: null, threeQuarter: null },
    { name: '9 iron', carry: 140, total: null, note: '', wedge: false, half: null, threeQuarter: null },
    { name: 'SW 54', carry: 100, total: null, note: '', wedge: true, half: 60, threeQuarter: 82 },
  ])
  assert.deepEqual(checkBook([]).clubs, [])
})

test('checkBook: refuses what cannot be right, in plain words', () => {
  const err = cl => checkBook(cl).error
  assert.match(err([c('', 150)]), /no name/)
  assert.match(err([c('7 iron', 165), c('7 Iron', 160)]), /twice/)
  assert.match(err([c('7 iron', 165, { total: 160 })]), /total is shorter/)
  assert.match(err([c('7 iron', 500)]), /between 1 and 400/)
  assert.match(err([c('7 iron', 165.5)]), /between 1 and 400/)
  assert.match(err([c('SW 54', 100, { wedge: true, half: 85, threeQuarter: 80 })]), /wedge distances/)
  assert.match(err([c('SW 54', 100, { wedge: true, threeQuarter: 100 })]), /wedge distances/)
  assert.match(err(Array.from({ length: MAX_CLUBS + 1 }, (_, i) => c(`Club ${i}`, 100 + i))), /18 rows at most/)
  assert.ok(!('error' in checkBook(Array.from({ length: MAX_CLUBS }, (_, i) => c(`Club ${i}`, 100 + i)))))
})

test('wedge rows: only wedges with a number, longest first', () => {
  const rows = wedgeRows([c('LW 58', 85, { wedge: true, half: 45 }), c('PW', 132, { wedge: true }), c('SW 54', null, { wedge: true }), c('9 iron', 142), c('GW 50', null, { wedge: true, threeQuarter: 95 })])
  assert.deepEqual(rows.map(r => r.name), ['PW', 'LW 58', 'GW 50'])
})
