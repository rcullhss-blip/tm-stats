import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { finishAccount } from '@/lib/onboarding'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  // Only ever send people to a page on this site. Anything that is not a plain
  // local path (e.g. "@evil.com", "//evil.com") falls back to the dashboard.
  const requested = searchParams.get('next') ?? '/dashboard'
  const next = /^\/(?![\/\\])/.test(requested) ? requested : '/dashboard'

  if (code) {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error && data.user) {
      // First sign-in after confirming the email: make the profile row and apply their promo code
      try { await finishAccount(data.user) } catch (e) { console.error('finishAccount failed', e) }
      return NextResponse.redirect(`${origin}${next}`)
    }
  }

  // The link was already used, has expired, or was opened in a different browser
  // from the one they signed up in. Supabase has still confirmed the email, so
  // send them to log in with a note rather than dumping them on the homepage.
  if (next === '/reset-password') return NextResponse.redirect(`${origin}/forgot-password?expired=1`)
  return NextResponse.redirect(`${origin}/login?confirmed=1`)
}
