import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { finishAccount } from '@/lib/onboarding'

// Called by the login page after a successful sign-in, so accounts confirmed
// before the callback fix (or whose link failed) still get their profile row
// and promo code. Does nothing for accounts that are already finished.
export async function POST() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  await finishAccount(user)
  return NextResponse.json({ ok: true })
}
