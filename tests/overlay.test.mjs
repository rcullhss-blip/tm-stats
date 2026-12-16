// "Stats on your video" overlay tests. Run with: node --test tests/overlay.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  pickStats, fitText, shrinkToFit, formatOverlayDate, barGeometry, badgeGeometry, overlaySize,
  coverFit, overlayPlacement, pickMimeType, clipLimitSeconds, clipProgress,
  CLIP_MIME_CANDIDATES, MAX_CLIP_SECONDS, OVERLAY_WIDTH,
} from '../src/lib/overlay-draw.ts'

const basic = { firPct: 64, girPct: 56, putts: 29 }
const noSg = { sgOffTee: null, sgApproach: null, sgAroundGreen: null, sgPutt: null }

test('stats: Strokes Gained when the round has all four, best one flagged', () => {
  const p = pickStats({ ...basic, sgOffTee: 0.4, sgApproach: 1.2, sgAroundGreen: -0.6, sgPutt: 0.3 })
  assert.equal(p.kind, 'sg')
  assert.deepEqual(p.stats.map(s => s.label), ['OFF TEE', 'APPROACH', 'SHORT GAME', 'PUTTING'])
  assert.deepEqual(p.stats.map(s => s.best), [false, true, false, false])
})

test('stats: positive is better, so the least bad area is best on a rough day, and ties go to the first', () => {
  const rough = pickStats({ ...basic, sgOffTee: -1.5, sgApproach: -2.1, sgAroundGreen: -0.2, sgPutt: -0.9 })
  assert.equal(rough.stats.find(s => s.best).key, 'shortGame')
  const tie = pickStats({ ...basic, sgOffTee: 0.5, sgApproach: 0.5, sgAroundGreen: 0.5, sgPutt: 0.5 })
  assert.deepEqual(tie.stats.filter(s => s.best).map(s => s.key), ['offTee'])
})

test('stats: without full Strokes Gained it is fairways, greens and putts, with no best flag', () => {
  const p = pickStats({ ...basic, ...noSg })
  assert.equal(p.kind, 'basic')
  assert.deepEqual(p.stats.map(s => [s.key, s.value]), [['fairways', 64], ['greens', 56], ['putts', 29]])
  assert.ok(p.stats.every(s => !s.best))
  // One area missing is not enough to show Strokes Gained.
  assert.equal(pickStats({ ...basic, sgOffTee: 0.4, sgApproach: 1.2, sgAroundGreen: null, sgPutt: 0.3 }).kind, 'basic')
  assert.equal(pickStats({ ...basic, sgOffTee: 0.4, sgApproach: NaN, sgAroundGreen: 0, sgPutt: 0.3 }).kind, 'basic')
  // Stats the round did not record are left off.
  assert.deepEqual(pickStats({ firPct: null, girPct: 50, putts: null, ...noSg }).stats.map(s => s.key), ['greens'])
  assert.deepEqual(pickStats({ firPct: null, girPct: null, putts: null, ...noSg }).stats, [])
  // 0% fairways is a real number, not a missing one.
  assert.equal(pickStats({ firPct: 0, girPct: 50, putts: 30, ...noSg }).stats[0].value, 0)
})

test('text fitting: short text untouched, long text cut with an ellipsis and never over the width', () => {
  const measure = s => s.length * 10
  assert.equal(fitText('Bromborough', 200, measure), 'Bromborough')
  const cut = fitText('Royal Liverpool Golf Club Hoylake', 200, measure)
  assert.ok(cut.endsWith('…'))
  assert.ok(measure(cut) <= 200)
  assert.equal(cut, 'Royal Liverpool Gol…')
  assert.equal(fitText('Royal Liverpool', 60, measure), 'Royal…') // no space left before the ellipsis
  assert.equal(fitText('Anything', 5, measure), '…')
  assert.equal(fitText('  padded  ', 200, measure), 'padded')
})

test('font shrinking: keeps the start size when it fits, steps down, stops at the minimum', () => {
  const measureAt = (px, s) => s.length * px * 0.6
  assert.equal(shrinkToFit('72', 200, 132, 60, measureAt), 132)
  const px = shrinkToFit('102', 200, 132, 60, measureAt)
  assert.ok(px < 132 && px >= 60)
  assert.ok(measureAt(px, '102') <= 200)
  assert.equal(shrinkToFit('LEVEL PAR LEVEL PAR', 50, 60, 26, measureAt), 26)
})

test('dates read as plain calendar dates', () => {
  assert.equal(formatOverlayDate('2026-12-14'), '14 Dec 2026')
  assert.equal(formatOverlayDate('2026-01-05T00:00:00Z'), '5 Jan 2026')
  assert.equal(formatOverlayDate('nonsense'), '')
  assert.equal(formatOverlayDate('2026-13-01'), '')
})

function inside(inner, outer) {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w + 0.001 && inner.y + inner.h <= outer.y + outer.h + 0.001
}

test('bar layout: 1080 wide, everything inside the panel, cells do not overlap', () => {
  for (const n of [0, 1, 2, 3, 4]) {
    const g = barGeometry(n)
    assert.equal(g.width, OVERLAY_WIDTH)
    assert.ok(inside(g.panel, { x: 0, y: 0, w: g.width, h: g.height }), `panel ${n}`)
    assert.ok(inside(g.scoreBlock, g.panel))
    assert.ok(inside(g.logo, g.panel))
    assert.ok(g.courseMaxWidth > 400)
    assert.equal(g.cells.length, n)
    g.cells.forEach((c, i) => {
      assert.ok(inside(c, g.panel), `cell ${i} of ${n}`)
      assert.ok(c.x >= g.scoreBlock.x + g.scoreBlock.w)
      if (i > 0) assert.ok(c.x >= g.cells[i - 1].x + g.cells[i - 1].w)
    })
    assert.deepEqual(overlaySize('bar', n), { width: g.width, height: g.height })
  }
  assert.equal(barGeometry(9).cells.length, 4)
})

test('badge layout: four stats make a 2 by 2 grid, three sit in one row, panel grows to fit', () => {
  const four = badgeGeometry(4)
  assert.equal(four.width, OVERLAY_WIDTH)
  assert.equal(four.cells[0].y, four.cells[1].y)
  assert.equal(four.cells[2].y, four.cells[3].y)
  assert.ok(four.cells[2].y >= four.cells[0].y + four.cells[0].h)
  assert.equal(four.cells[0].x, four.cells[2].x)
  const three = badgeGeometry(3)
  assert.ok(three.cells.every(c => c.y === three.cells[0].y))
  assert.ok(three.height < four.height)
  assert.ok(badgeGeometry(0).height < three.height)
  for (const n of [0, 1, 2, 3, 4]) {
    const g = badgeGeometry(n)
    assert.ok(inside(g.panel, { x: 0, y: 0, w: g.width, h: g.height }))
    g.cells.forEach(c => assert.ok(inside(c, g.panel)))
    assert.ok(inside(g.logo, g.panel))
    assert.deepEqual(overlaySize('badge', n), { width: g.width, height: g.height })
  }
})

test('cover fit: fills the frame, keeps the frame shape, crops evenly about the centre', () => {
  // Landscape clip into a vertical frame: full height, sides cropped.
  const land = coverFit(1920, 1080, 1080, 1920)
  assert.equal(land.sh, 1080)
  assert.ok(Math.abs(land.sw / land.sh - 1080 / 1920) < 1e-9)
  assert.ok(Math.abs(land.sx - (1920 - land.sw) / 2) < 1e-9)
  assert.equal(land.sy, 0)
  // Already 9:16: nothing cropped.
  assert.deepEqual(coverFit(1080, 1920, 1080, 1920), { sx: 0, sy: 0, sw: 1080, sh: 1920 })
  assert.deepEqual(coverFit(720, 1280, 1080, 1920), { sx: 0, sy: 0, sw: 720, sh: 1280 })
  // Square clip: sides cropped.
  const sq = coverFit(1000, 1000, 1080, 1920)
  assert.equal(sq.sh, 1000)
  assert.equal(sq.sw, 562.5)
  // Taller than 9:16: top and bottom cropped.
  const tall = coverFit(1080, 2400, 1080, 1920)
  assert.equal(tall.sw, 1080)
  assert.equal(tall.sh, 1920)
  assert.equal(tall.sy, 240)
  // Clip with no size yet.
  assert.deepEqual(coverFit(0, 0, 1080, 1920), { sx: 0, sy: 0, sw: 0, sh: 0 })
})

test('placement: bar in the lower third clear of the bottom fifth, badge top right inside the frame', () => {
  const bar = overlaySize('bar', 4)
  const b = overlayPlacement('bar', 1080, 1920, bar.width, bar.height)
  assert.equal(b.scale, 1)
  assert.equal(b.x, 0)
  assert.ok(b.y >= 1920 * 0.55)
  assert.ok(b.y + bar.height * b.scale <= 1920 * 0.8 + 1)
  const badge = overlaySize('badge', 4)
  const c = overlayPlacement('badge', 1080, 1920, badge.width, badge.height)
  assert.ok(c.scale > 0.3 && c.scale < 0.6)
  assert.ok(c.x > 1080 / 2)
  assert.ok(c.x + badge.width * c.scale <= 1080)
  assert.ok(c.y >= 1920 * 0.1 && c.y + badge.height * c.scale < 1920 / 2)
})

test('recording format: mp4 with avc1 first, then mp4, then webm vp9, then webm, else none', () => {
  assert.ok(CLIP_MIME_CANDIDATES[0].startsWith('video/mp4;codecs=avc1'))
  assert.deepEqual(pickMimeType(() => true), { mimeType: CLIP_MIME_CANDIDATES[0], container: 'mp4', extension: 'mp4' })
  assert.equal(pickMimeType(m => m === 'video/mp4' || m.startsWith('video/webm')).mimeType, 'video/mp4')
  const webm = pickMimeType(m => m.startsWith('video/webm'))
  assert.deepEqual(webm, { mimeType: 'video/webm;codecs=vp9', container: 'webm', extension: 'webm' })
  assert.equal(pickMimeType(m => m === 'video/webm').mimeType, 'video/webm')
  assert.equal(pickMimeType(() => false), null)
  assert.equal(pickMimeType(() => { throw new Error('boom') }), null)
  // Order check: every mp4 option comes before every webm option.
  const firstWebm = CLIP_MIME_CANDIDATES.findIndex(m => m.startsWith('video/webm'))
  assert.ok(CLIP_MIME_CANDIDATES.slice(0, firstWebm).every(m => m.startsWith('video/mp4')))
  assert.ok(CLIP_MIME_CANDIDATES.slice(firstWebm).every(m => m.startsWith('video/webm')))
})

test('clip length: whole clip up to 60 seconds, progress clamped', () => {
  assert.equal(MAX_CLIP_SECONDS, 60)
  assert.equal(clipLimitSeconds(12.5), 12.5)
  assert.equal(clipLimitSeconds(95), 60)
  assert.equal(clipLimitSeconds(Infinity), 60)
  assert.equal(clipLimitSeconds(NaN), 60)
  assert.equal(clipProgress(5, 10), 0.5)
  assert.equal(clipProgress(12, 10), 1)
  assert.equal(clipProgress(-1, 10), 0)
  assert.equal(clipProgress(3, 0), 0)
})
