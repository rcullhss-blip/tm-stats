import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planAfterStripe } from '../src/lib/stripe-plan.ts'

const f = (o) => ({ current: 'pro', subs: [], apple: null, promoRunning: false, ...o })

test('a late payment keeps the plan while Stripe retries', () => {
  assert.deepEqual(planAfterStripe(f({ subs: [{ status: 'past_due', tier: 'pro' }] })), { set: null, clearPromo: true })
})
test('unpaid or cancelled with nothing else drops to free', () => {
  assert.equal(planAfterStripe(f({ subs: [{ status: 'unpaid', tier: 'pro' }] })).set, 'free')
  assert.equal(planAfterStripe(f({ subs: [{ status: 'canceled', tier: 'elite' }], current: 'elite' })).set, 'free')
  assert.equal(planAfterStripe(f({ subs: [] })).set, 'free')
})
test('a coach account is never touched', () => {
  assert.deepEqual(planAfterStripe(f({ current: 'team', subs: [{ status: 'canceled', tier: 'pro' }] })), { set: null, clearPromo: false })
  assert.equal(planAfterStripe(f({ current: 'team', subs: [{ status: 'active', tier: 'pro' }] })).set, null)
})
test('an Apple subscription survives a cancelled card subscription', () => {
  assert.equal(planAfterStripe(f({ current: 'elite', apple: 'elite', subs: [{ status: 'canceled', tier: 'pro' }] })).set, null)
  assert.equal(planAfterStripe(f({ current: 'elite', apple: 'pro', subs: [{ status: 'canceled', tier: 'elite' }] })).set, 'pro')
})
test('a running free period survives a cancelled card subscription', () => {
  assert.equal(planAfterStripe(f({ promoRunning: true, subs: [{ status: 'canceled', tier: 'pro' }] })).set, null)
})
test('a second live subscription keeps access when one is cancelled', () => {
  assert.equal(planAfterStripe(f({ subs: [{ status: 'canceled', tier: 'pro' }, { status: 'active', tier: 'elite' }] })).set, 'elite')
})
test('moving up and down follows the card, but Apple Elite wins over card Pro', () => {
  assert.deepEqual(planAfterStripe(f({ current: 'free', subs: [{ status: 'active', tier: 'pro' }] })), { set: 'pro', clearPromo: true })
  assert.equal(planAfterStripe(f({ current: 'elite', subs: [{ status: 'active', tier: 'pro' }] })).set, 'pro')
  assert.equal(planAfterStripe(f({ current: 'elite', apple: 'elite', subs: [{ status: 'active', tier: 'pro' }] })).set, null)
})
test('a free account with a dead subscription stays as it is', () => {
  assert.deepEqual(planAfterStripe(f({ current: 'free', subs: [{ status: 'incomplete_expired', tier: 'pro' }] })), { set: null, clearPromo: false })
})
