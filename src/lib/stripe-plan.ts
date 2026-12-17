// Works out a golfer's plan after something changes on their card subscription.
// Pure, so it can be tested: the webhook gathers the facts and this decides.

export type Plan = 'free' | 'pro' | 'elite' | 'team'
export type PaidPlan = 'pro' | 'elite'

/** Card subscriptions in these states still give access. A late payment
 *  (past_due) keeps access while Stripe retries the card; when Stripe gives up
 *  the subscription moves to unpaid or cancelled and access ends then. */
export const ENTITLED = ['active', 'trialing', 'past_due']

export interface PlanFacts {
  /** What the account is on now */
  current: Plan
  /** Every card subscription the customer has, any state */
  subs: { status: string; tier: PaidPlan }[]
  /** What Apple says they have, or null for nothing (or not checked) */
  apple: PaidPlan | null
  /** A free period (promo or team year) that has not run out yet */
  promoRunning: boolean
}

export interface PlanChange {
  /** The plan to write, or null to leave the account as it is */
  set: Plan | null
  /** Paying by card now, so an old free-period end date must go */
  clearPromo: boolean
}

const best = (plans: (PaidPlan | null)[]): PaidPlan | null =>
  plans.includes('elite') ? 'elite' : plans.includes('pro') ? 'pro' : null

export function planAfterStripe(f: PlanFacts): PlanChange {
  // A coach account is never changed by a card subscription
  if (f.current === 'team') return { set: null, clearPromo: false }

  const card = best(f.subs.filter(s => ENTITLED.includes(s.status)).map(s => s.tier))
  if (card) {
    // Elite bought through Apple is not pulled down by a Pro card subscription
    const plan = best([card, f.apple])!
    return { set: plan === f.current ? null : plan, clearPromo: true }
  }

  // No card subscription gives access any more
  if (f.current === 'free') return { set: null, clearPromo: false }
  if (f.apple) return { set: f.apple === f.current ? null : f.apple, clearPromo: false }
  if (f.promoRunning) return { set: null, clearPromo: false }
  return { set: 'free', clearPromo: false }
}
