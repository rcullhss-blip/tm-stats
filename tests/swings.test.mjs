import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canUseSwings, cleanDrawings, angleDegrees, tracerPoint, tracerProgress, containRect, targetSize, trimLength, baseMime, extensionFor, MAX_DRAWINGS } from '../src/lib/swings.ts'

test('Elite, coaches and team players can use swings; free and Pro cannot', () => {
  assert.equal(canUseSwings('elite', false), true)
  assert.equal(canUseSwings('team', false), true)
  assert.equal(canUseSwings('pro', true), true)
  assert.equal(canUseSwings('pro', false), false)
  assert.equal(canUseSwings('free', false), false)
  assert.equal(canUseSwings(null, false), false)
})
test('drawings from a browser are checked: bad shapes dropped, points clamped, colours fixed', () => {
  const out = cleanDrawings([
    { kind: 'line', color: '#EF4444', a: { x: 0.1, y: 0.2 }, b: { x: 1.5, y: -3 } },
    { kind: 'line', color: 'javascript:alert(1)', a: { x: 0.1, y: 0.1 }, b: { x: 0.2, y: 0.2 } },
    { kind: 'circle', c: { x: 'a', y: 1 }, r: { x: 0, y: 0 } },
    { kind: 'free', color: '#FACC15', pts: [{ x: 0, y: 0 }] },
    { kind: 'tracer', color: '#F0F0F0', start: { x: 0.5, y: 0.9 }, end: { x: 0.6, y: 0.5 }, height: 9, curve: -4, t0: -1, dur: 100 },
    { kind: 'evil' },
    null,
  ])
  assert.equal(out.length, 3)
  assert.deepEqual(out[0].b, { x: 1, y: 0 })
  assert.equal(out[1].color, '#EF4444')
  assert.deepEqual([out[2].height, out[2].curve, out[2].t0, out[2].dur], [1, -1, 0, 6])
  assert.equal(cleanDrawings('nope').length, 0)
  assert.equal(cleanDrawings(Array.from({ length: 99 }, () => ({ kind: 'line', a: { x: 0, y: 0 }, b: { x: 1, y: 1 } }))).length, MAX_DRAWINGS)
})
test('angles are measured on the real picture shape', () => {
  assert.equal(angleDegrees({ x: 0, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0 }), 90)
  assert.equal(angleDegrees({ x: 0, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 1, y: 0.5 }), 180)
  // On a tall 9:16 picture a "diagonal" in 0..1 coordinates is steeper than 45 degrees
  assert.equal(angleDegrees({ x: 1, y: 1 }, { x: 0, y: 1 }, { x: 1, y: 0 }, 9 / 16), 61)
})
test('the tracer starts at the ball, ends where it finished, and climbs above both', () => {
  const t = { start: { x: 0.5, y: 0.9 }, end: { x: 0.55, y: 0.5 }, height: 0.6, curve: 0 }
  assert.deepEqual(tracerPoint(t, 0), t.start)
  const e = tracerPoint(t, 1)
  assert.ok(Math.abs(e.x - 0.55) < 1e-9 && Math.abs(e.y - 0.5) < 1e-9)
  const ys = Array.from({ length: 21 }, (_, i) => tracerPoint(t, i / 20).y)
  assert.ok(Math.min(...ys) < 0.5, 'peak is above the finish')
  const higher = { ...t, height: 1 }
  assert.ok(Math.min(...Array.from({ length: 21 }, (_, i) => tracerPoint(higher, i / 20).y)) < Math.min(...ys))
  // A fade bends right of the straight line, a draw left
  const mid = s => tracerPoint({ ...t, curve: s }, 0.5).x
  assert.ok(mid(0.8) > mid(0) && mid(-0.8) < mid(0))
})
test('the tracer draws itself over the flight time, from the strike', () => {
  assert.equal(tracerProgress(2, 1.5, 1), 0)
  assert.equal(tracerProgress(2, 1.5, 3.5), 1)
  const half = tracerProgress(2, 2, 3)
  assert.ok(half > 0.5 && half < 1, 'ball leaves fast and slows')
})
test('video sits letterboxed inside its box', () => {
  assert.deepEqual(containRect(1080, 1920, 400, 400), { x: 87.5, y: 0, w: 225, h: 400 })
  assert.deepEqual(containRect(1920, 1080, 400, 400), { x: 0, y: 87.5, w: 400, h: 225 })
})
test('clips are shrunk to 720p, even sizes, never enlarged', () => {
  assert.deepEqual(targetSize(2160, 3840), { w: 720, h: 1280 })
  assert.deepEqual(targetSize(1920, 1080), { w: 1280, h: 720 })
  assert.deepEqual(targetSize(640, 360), { w: 640, h: 360 })
  assert.deepEqual(targetSize(1081, 1921).w % 2, 0)
})
test('trim keeps at most 15 seconds and never runs past the end', () => {
  assert.equal(trimLength(40, 10), 15)
  assert.equal(trimLength(40, 35), 5)
  assert.equal(trimLength(8, 0), 8)
  assert.equal(trimLength(NaN, 0), 15)
})
test('video types', () => {
  assert.equal(baseMime('video/mp4;codecs=avc1'), 'video/mp4')
  assert.equal(baseMime('video/x-msvideo'), null)
  assert.equal(extensionFor('video/quicktime'), 'mov')
  assert.equal(extensionFor('video/webm;codecs=vp9'), 'webm')
})
