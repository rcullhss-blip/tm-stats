import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { redeemPromo } from '@/lib/onboarding'

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { code } = await request.json().catch(() => ({}))
  if (typeof code !== 'string' || !code.trim()) return NextResponse.json({ error: 'Code required' }, { status: 400 })

  const res = await redeemPromo(user.id, code)
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 })
  return NextResponse.json({
    ok: true,
    message: `Pro access activated for ${res.months} month${res.months !== 1 ? 's' : ''}`,
    expiresAt: res.expiresAt,
  })
}
