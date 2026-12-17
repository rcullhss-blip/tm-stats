import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanScannedCard, guessPlayerRow } from '../src/lib/scorecard-scan.ts'

const par18 = [4, 4, 5, 3, 4, 3, 5, 4, 4, 3, 5, 4, 4, 4, 4, 3, 5, 4]

test('reads a full card and blanks anything unreadable', () => {
  const c = cleanScannedCard({
    course_name: '  Bromborough  Golf Club ', holes: 18, unit: 'yards',
    par: par18.map((p, i) => (i === 2 ? 0 : p)),
    stroke_index: par18.map((_, i) => i + 1),
    tees: [{ name: 'White', yardages: par18.map(() => 400) }, { name: 'Yellow', yardages: par18.map((_, i) => (i === 0 ? 0 : 380)) }],
    players: [{ name: 'Rob', scores: par18.map(p => p + 1), total_written: 90 }],
    notes: '',
  })
  assert.equal(c.courseName, 'Bromborough Golf Club')
  assert.equal(c.holes, 18)
  assert.equal(c.pars[2], null)
  assert.equal(c.pars[6], 5)
  assert.equal(c.tees[0].total, 7200)
  assert.equal(c.tees[1].yards[0], null)
  assert.equal(c.tees[1].total, null)
  assert.equal(c.players[0].totalWritten, 90)
})

test('out of range values become null', () => {
  const c = cleanScannedCard({ holes: 9, unit: 'yards', par: [6, 2, 4, 4.5], stroke_index: [19, 0, 3], tees: [{ name: '', yardages: [800, 40, 350] }], players: [{ name: '', scores: [0, 16, 5], total_written: 5 }] })
  assert.deepEqual(c.pars.slice(0, 4), [null, null, 4, null])
  assert.deepEqual(c.strokeIndex.slice(0, 3), [null, null, 3])
  assert.deepEqual(c.tees[0].yards.slice(0, 3), [null, null, 350])
  assert.equal(c.tees[0].name, 'Tee 1')
  assert.deepEqual(c.players[0].scores.slice(0, 3), [null, null, 5])
  assert.equal(c.players[0].name, 'Row 1')
  assert.equal(c.players[0].totalWritten, null)
  assert.equal(c.pars.length, 9)
})

test('metres are turned into yards', () => {
  const c = cleanScannedCard({ holes: 9, unit: 'metres', par: [4], tees: [{ name: 'Blue', yardages: [366] }], players: [] })
  assert.equal(c.tees[0].yards[0], 400)
})

test('empty tees and players are dropped; garbage input is safe', () => {
  const c = cleanScannedCard({ holes: 18, tees: [{ name: 'Red', yardages: [] }], players: [{ name: 'X', scores: [0, 0] }] })
  assert.equal(c.tees.length, 0)
  assert.equal(c.players.length, 0)
  assert.equal(cleanScannedCard(null).holes, 18)
  assert.equal(cleanScannedCard('nonsense').pars.length, 18)
})

test('nine holes detected from a short par row when holes is missing', () => {
  assert.equal(cleanScannedCard({ par: [4, 4, 3, 5, 4, 4, 3, 4, 5] }).holes, 9)
})

test('the golfer row is picked by name, else the first row', () => {
  const players = [{ name: 'J Smith', scores: [], totalWritten: null }, { name: 'R. Cull', scores: [], totalWritten: null }]
  assert.equal(guessPlayerRow(players, 'Robert Cull'), 1)
  assert.equal(guessPlayerRow(players, 'Someone Else'), 0)
  assert.equal(guessPlayerRow(players, null), 0)
})
