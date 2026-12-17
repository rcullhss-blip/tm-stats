import { NextResponse } from 'next/server'
import { getStripe, tierForPrices } from '@/lib/stripe'
import { createServiceClient } from '@/lib/supabase/service'
import type Stripe from 'stripe'
import { planAfterStripe, type Plan, type PaidPlan } from '@/lib/stripe-plan'
import { fetchIapPlan } from '@/lib/revenuecat'

// Stripe requires the raw body for signature verification
export const config = { api: { bodyParser: false } }

async function updateSubscription(
  supabaseUserId: string,
  status: 'pro' | 'elite' | 'free',
  customerId?: string,
) {
  // Service-role client: a Stripe webhook has no logged-in user, so the
  // cookie-based client would be blocked by row-level security.
  const supabase = createServiceClient()
  // Paying now, so any old free-promo end date must go: otherwise the promo
  // sweep drops this paying member to free when that date passes.
  // A coach account keeps its team plan whatever is bought by card
  const { data: me } = await supabase.from('users').select('subscription_status').eq('id', supabaseUserId).maybeSingle()
  const update: Record<string, unknown> = me?.subscription_status === 'team' ? {} : { subscription_status: status }
  if (status !== 'free' && me?.subscription_status !== 'team') update.promo_expires_at = null
  if (customerId) update.stripe_customer_id = customerId
  if (Object.keys(update).length) await supabase.from('users').update(update).eq('id', supabaseUserId)
}

// A subscription changed or ended. Rather than trust the one event, look at
// everything this customer has (events can arrive out of order, and someone
// can hold more than one subscription), then decide. See src/lib/stripe-plan.ts.
async function syncFromStripe(userId: string, sub: Stripe.Subscription): Promise<'ok' | 'retry'> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = createServiceClient() as any
  const { data: me } = await sb.from('users').select('subscription_status, promo_expires_at').eq('id', userId).maybeSingle()
  if (!me) return 'ok'
  const current = (me.subscription_status ?? 'free') as Plan

  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id
  let subs: { status: string; tier: PaidPlan }[]
  try {
    const all = await getStripe().subscriptions.list({ customer: customerId, status: 'all', limit: 20 })
    subs = all.data.map(s => ({ status: s.status, tier: tierForPrices(s.items.data.map(i => i.price.id)) }))
  } catch {
    // Could not list them: go on the subscription in the event alone
    subs = [{ status: sub.status, tier: tierForPrices(sub.items.data.map(i => i.price.id)) }]
  }

  // Only ask Apple when the card no longer gives access, or might pull Elite down
  const iap = current === 'team' ? { plan: null } : await fetchIapPlan(userId)
  const apple = iap?.plan ?? null
  const promoRunning = !!me.promo_expires_at && new Date(me.promo_expires_at) > new Date()
  const change = planAfterStripe({ current, subs, apple: apple === 'pro' || apple === 'elite' ? apple : null, promoRunning })

  // About to take access away but Apple could not be asked: let Stripe send
  // the event again later rather than risk dropping an Apple subscriber.
  if (change.set === 'free' && !iap && process.env.REVENUECAT_SECRET_KEY) return 'retry'

  const update: Record<string, unknown> = {}
  if (change.set) update.subscription_status = change.set
  if (change.clearPromo && me.promo_expires_at) update.promo_expires_at = null
  if (Object.keys(update).length) await sb.from('users').update(update).eq('id', userId)
  return 'ok'
}

export async function POST(request: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!webhookSecret || webhookSecret.startsWith('replace_')) {
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 503 })
  }

  const body = await request.text()
  const signature = request.headers.get('stripe-signature')
  if (!signature) return NextResponse.json({ error: 'Missing signature' }, { status: 400 })

  let event: Stripe.Event
  try {
    event = getStripe().webhooks.constructEvent(body, signature, webhookSecret)
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
  }

  const getUserId = (obj: Stripe.Subscription | Stripe.Checkout.Session): string | null =>
    (obj.metadata?.supabase_user_id) ?? null

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session
      const userId = getUserId(session)
      if (userId) {
        await updateSubscription(userId, session.metadata?.tier === 'elite' ? 'elite' : 'pro', session.customer as string)
      }
      break
    }

    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object as Stripe.Subscription
      const userId = getUserId(sub)
      if (userId && (await syncFromStripe(userId, sub)) === 'retry') {
        return NextResponse.json({ error: 'Try again later' }, { status: 503 })
      }
      break
    }

    case 'invoice.payment_failed': {
      // Payment failed — subscription will be handled by customer.subscription.deleted event
      break
    }
  }

  return NextResponse.json({ received: true })
}
