import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseKey || supabaseUrl === 'your-project-url-here') {
    return NextResponse.next({ request })
  }

  // Confirmation links that land on a page instead of /auth/callback (for example
  // when Supabase falls back to the Site URL) still sign the person in.
  const code = request.nextUrl.searchParams.get('code')
  if (code && request.nextUrl.pathname === '/') {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/callback'
    url.search = ''
    url.searchParams.set('code', code)
    url.searchParams.set('next', '/dashboard')
    return NextResponse.redirect(url)
  }

  // Only job of proxy: refresh the Supabase session cookie if needed.
  // Page-level server components handle their own auth redirects.
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        )
        supabaseResponse = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, {
            ...options,
            secure: process.env.NODE_ENV === 'production',   // Secure flag in prod (HTTPS); off in local dev so HTTP/IP phone testing still works
            sameSite: 'lax',
          })
        )
      },
    },
  })

  // Refresh session — this is the only thing the proxy does
  await supabase.auth.getUser()

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon-only-logo.png|logo.*|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
