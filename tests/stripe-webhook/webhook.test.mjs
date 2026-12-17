import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import Stripe from 'stripe'

process.env.STRIPE_SECRET_KEY = 'sk_test_fake'
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_fake'
process.env.STRIPE_PRICE_MONTHLY = 'price_pro_m'
process.env.STRIPE_PRICE_YEARLY = 'price_pro_y'
process.env.STRIPE_PRICE_ELITE_MONTHLY = 'price_elite_m'
process.env.STRIPE_PRICE_ELITE_YEARLY = 'price_elite_y'
process.env.REVENUECAT_SECRET_KEY = 'rc_fake'

const { db } = await import('./stubs/supabase.mjs')
const { iap } = await import('./stubs/revenuecat.mjs')
const { getStripe } = await import('../../src/lib/stripe.ts')
const { POST } = await import('../../src/app/api/stripe/webhook/route.ts')

// Every Stripe subscription the customer holds, as Stripe would list them
let customerSubs = []
getStripe().subscriptions.list = async () => ({ data: customerSubs })

const sub = (status, price, userId = 'u1') => ({
  id: 'sub_' + Math.random().toString(36).slice(2), object: 'subscription', status, customer: 'cus_1',
  metadata: { supabase_user_id: userId }, items: { data: [{ price: { id: price } }] },
})

async function send(type, object, { badSig = false } = {}) {
  const payload = JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object } })
  const header = Stripe.webhooks.generateTestHeaderString({ payload, secret: badSig ? 'whsec_wrong' : 'whsec_test_fake' })
  const req = new Request('http://x/api/stripe/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': header } })
  return POST(req)
}
const user = (o) => db.users.set('u1', { id: 'u1', subscription_status: 'free', promo_expires_at: null, stripe_customer_id: null, ...o })
const future = new Date(Date.now() + 30 * 864e5).toISOString()
const past = new Date(Date.now() - 864e5).toISOString()

beforeEach(() => { customerSubs = []; iap.answer = { plan: null } })

test('forged event is refused and changes nothing', async () => {
  user({ subscription_status: 'free' })
  const r = await send('checkout.session.completed', { object: 'checkout.session', customer: 'cus_1', metadata: { supabase_user_id: 'u1', tier: 'elite' } }, { badSig: true })
  assert.equal(r.status, 400)
  assert.equal(db.users.get('u1').subscription_status, 'free')
})
test('checkout: free player on a promo pays for Pro, promo date cleared, customer saved', async () => {
  user({ promo_expires_at: future })
  const r = await send('checkout.session.completed', { object: 'checkout.session', customer: 'cus_1', metadata: { supabase_user_id: 'u1', tier: 'pro' } })
  assert.equal(r.status, 200)
  assert.deepEqual(db.users.get('u1'), { id: 'u1', subscription_status: 'pro', promo_expires_at: null, stripe_customer_id: 'cus_1' })
})
test('checkout: Elite purchase sets elite', async () => {
  user({})
  await send('checkout.session.completed', { object: 'checkout.session', customer: 'cus_1', metadata: { supabase_user_id: 'u1', tier: 'elite' } })
  assert.equal(db.users.get('u1').subscription_status, 'elite')
})
test('checkout by a coach leaves the team plan alone', async () => {
  user({ subscription_status: 'team', promo_expires_at: future })
  await send('checkout.session.completed', { object: 'checkout.session', customer: 'cus_1', metadata: { supabase_user_id: 'u1', tier: 'pro' } })
  assert.equal(db.users.get('u1').subscription_status, 'team')
  assert.equal(db.users.get('u1').promo_expires_at, future)
})
test('late payment (past_due) keeps Pro while Stripe retries the card', async () => {
  user({ subscription_status: 'pro' })
  const s = sub('past_due', 'price_pro_m'); customerSubs = [s]
  await send('customer.subscription.updated', s)
  assert.equal(db.users.get('u1').subscription_status, 'pro')
})
test('Stripe gives up (unpaid) drops to free', async () => {
  user({ subscription_status: 'pro' })
  const s = sub('unpaid', 'price_pro_m'); customerSubs = [s]
  await send('customer.subscription.updated', s)
  assert.equal(db.users.get('u1').subscription_status, 'free')
})
test('cancel drops to free', async () => {
  user({ subscription_status: 'elite' })
  const s = sub('canceled', 'price_elite_y'); customerSubs = [s]
  const r = await send('customer.subscription.deleted', s)
  assert.equal(r.status, 200)
  assert.equal(db.users.get('u1').subscription_status, 'free')
})
test('cancel keeps an Apple Elite subscriber on Elite', async () => {
  user({ subscription_status: 'elite' }); iap.answer = { plan: 'elite' }
  const s = sub('canceled', 'price_pro_m'); customerSubs = [s]
  await send('customer.subscription.deleted', s)
  assert.equal(db.users.get('u1').subscription_status, 'elite')
})
test('cancel while Apple cannot be reached asks Stripe to retry (503), no change', async () => {
  user({ subscription_status: 'pro' }); iap.answer = null
  const s = sub('canceled', 'price_pro_m'); customerSubs = [s]
  const r = await send('customer.subscription.deleted', s)
  assert.equal(r.status, 503)
  assert.equal(db.users.get('u1').subscription_status, 'pro')
})
test('cancel during a running free period keeps access; expired period does not', async () => {
  user({ subscription_status: 'pro', promo_expires_at: future })
  let s = sub('canceled', 'price_pro_m'); customerSubs = [s]
  await send('customer.subscription.deleted', s)
  assert.equal(db.users.get('u1').subscription_status, 'pro')
  user({ subscription_status: 'pro', promo_expires_at: past })
  await send('customer.subscription.deleted', s)
  assert.equal(db.users.get('u1').subscription_status, 'free')
})
test('cancel of one sub while a second (Elite) is live moves to Elite', async () => {
  user({ subscription_status: 'pro' })
  const s = sub('canceled', 'price_pro_m'); customerSubs = [s, sub('active', 'price_elite_m')]
  await send('customer.subscription.deleted', s)
  assert.equal(db.users.get('u1').subscription_status, 'elite')
})
test('upgrade Pro to Elite and back down follows the card', async () => {
  user({ subscription_status: 'pro', promo_expires_at: future })
  let s = sub('active', 'price_elite_y'); customerSubs = [s]
  await send('customer.subscription.updated', s)
  assert.equal(db.users.get('u1').subscription_status, 'elite')
  assert.equal(db.users.get('u1').promo_expires_at, null)
  s = sub('active', 'price_pro_y'); customerSubs = [s]
  await send('customer.subscription.updated', s)
  assert.equal(db.users.get('u1').subscription_status, 'pro')
})
test('team account ignores subscription cancel', async () => {
  user({ subscription_status: 'team' })
  const s = sub('canceled', 'price_pro_m'); customerSubs = [s]
  await send('customer.subscription.deleted', s)
  assert.equal(db.users.get('u1').subscription_status, 'team')
})
test('out-of-order event: stale "canceled" arrives but customer has an active sub, stays Pro', async () => {
  user({ subscription_status: 'pro' })
  const old = sub('canceled', 'price_pro_m'); customerSubs = [old, sub('active', 'price_pro_m')]
  await send('customer.subscription.deleted', old)
  assert.equal(db.users.get('u1').subscription_status, 'pro')
})
test('Stripe listing fails: falls back to the event itself', async () => {
  user({ subscription_status: 'pro' })
  getStripe().subscriptions.list = async () => { throw new Error('network') }
  const s = sub('past_due', 'price_pro_m')
  await send('customer.subscription.updated', s)
  assert.equal(db.users.get('u1').subscription_status, 'pro')
  getStripe().subscriptions.list = async () => ({ data: customerSubs })
})
