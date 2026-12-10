import type { User } from '@supabase/supabase-js'
import { createServiceClient } from '@/lib/supabase/service'

// Server only. Finishes a new account the first time we see a session for it:
// creates the profile row from the sign-up metadata (name, handicap) and redeems
// the promo code they arrived with (?ref=TMSTATS3FREE and friends).
//
// Why: with email confirmation on, signUp returns no session, so the signup page
// never got to create the profile row or redeem the code. People who confirmed by
// email had no row (so the lifecycle emails skipped them) and never got the
// 3 months free their email or poster promised. Safe to call on every sign-in.
export async function finishAccount(user: User): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = createServiceClient() as any
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>

  const { data: existing } = await service.from('users').select('id').eq('id', user.id).maybeSingle()
  if (!existing) {
    await service.from('users').insert({
      id: user.id,
      email: user.email,
      name: typeof meta.name === 'string' && meta.name ? meta.name : null,
      handicap: typeof meta.handicap === 'number' ? meta.handicap : null,
      subscription_status: 'free',
    })
  }

  const ref = typeof meta.ref === 'string' ? meta.ref.trim().toUpperCase() : ''
  if (ref && !meta.ref_redeemed) {
    await redeemPromo(user.id, ref)
    // Mark it done whatever the outcome, so a bad code is not retried on every login
    await service.auth.admin.updateUserById(user.id, { user_metadata: { ...meta, ref_redeemed: true } })
  }
}

export type RedeemResult =
  | { ok: true; months: number; expiresAt: string }
  | { ok: false; error: string }

export async function redeemPromo(userId: string, rawCode: string): Promise<RedeemResult> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const service = createServiceClient() as any
  const code = rawCode.trim().toUpperCase()
  if (!code) return { ok: false, error: 'Code required' }

  const { data: promo } = await service.from('promo_codes').select('*').eq('code', code).eq('active', true).maybeSingle()
  if (!promo) return { ok: false, error: 'Invalid or expired code' }
  if (promo.max_uses !== null && promo.use_count >= promo.max_uses) {
    return { ok: false, error: 'This code has reached its maximum uses' }
  }

  const { data: used } = await service.from('promo_redemptions').select('id').eq('code_id', promo.id).eq('user_id', userId).maybeSingle()
  if (used) return { ok: false, error: 'You have already used this code' }

  // Never downgrade someone who already pays or has a longer free period
  const { data: me } = await service.from('users').select('subscription_status, promo_expires_at').eq('id', userId).maybeSingle()
  const expiresAt = new Date()
  expiresAt.setMonth(expiresAt.getMonth() + promo.duration_months)
  // Pro with no promo end date is paid for (Stripe, GoCardless or Apple). Giving them
  // an end date would let the promo sweep drop a paying member to free.
  const paying = me && (['elite', 'team'].includes(me.subscription_status) || (me.subscription_status === 'pro' && !me.promo_expires_at))
  const longer = me?.promo_expires_at && new Date(me.promo_expires_at) > expiresAt
  if (!paying && !longer) {
    await service.from('users').update({ subscription_status: 'pro', promo_expires_at: expiresAt.toISOString() }).eq('id', userId)
  }

  await service.from('promo_redemptions').insert({ code_id: promo.id, user_id: userId, expires_at: expiresAt.toISOString() })
  await service.from('promo_codes').update({ use_count: promo.use_count + 1 }).eq('id', promo.id)
  return { ok: true, months: promo.duration_months, expiresAt: expiresAt.toISOString() }
}
