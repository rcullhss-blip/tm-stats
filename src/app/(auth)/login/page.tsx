'use client'

import Link from 'next/link'
import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import Turnstile from '@/components/auth/Turnstile'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [captchaToken, setCaptchaToken] = useState('')
  const [captchaKey, setCaptchaKey] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const supabase = createClient()

  // Arrived from a confirmation link that could not sign them in (already used,
  // or opened in a different browser). The email is confirmed, so just ask them to log in.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('confirmed') === '1') {
      setNotice('Your email is confirmed. Log in below to get started.')
    }
  }, [])

async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: { captchaToken: captchaToken || undefined },
    })

    if (error) {
      setCaptchaToken('')
      setCaptchaKey(k => k + 1) // single-use token — refresh for the retry
      if (error.message.toLowerCase().includes('confirm')) {
        setError('Please confirm your email before logging in.')
      } else {
        setError('Incorrect email or password.')
      }
      setLoading(false)
      return
    }

    // Accounts confirmed by email may not have a profile row or their promo code
    // applied yet. The server finishes both (lib/onboarding.ts); no-op otherwise.
    try { await fetch('/api/auth/finish', { method: 'POST' }) } catch {}
    // A promo link opened on this device before sign-up (?ref=...) that was never applied
    try {
      const ref = localStorage.getItem('tmstats_ref')
      if (ref) {
        await fetch('/api/promo/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: ref }) })
        localStorage.removeItem('tmstats_ref')
      }
    } catch {}

    router.push(email.toLowerCase() === 'rcullhss@gmail.com' ? '/admin' : '/dashboard')
  }

  return (
    <div className="w-full max-w-sm">
      <div className="text-center mb-8">
        <h1
          className="text-2xl font-bold mb-2"
          style={{ fontFamily: 'var(--font-dm-sans)', color: '#F0F0F0' }}
        >
          Welcome back
        </h1>
        <p className="text-sm" style={{ color: '#9A9DB0' }}>
          Log in to your TM Stats account
        </p>
      </div>

      <form onSubmit={handleLogin} noValidate className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-2" style={{ color: '#9A9DB0' }}>
            Email
          </label>
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            autoComplete="email"
            className="w-full px-4 py-3 rounded-xl text-sm outline-none transition-colors"
            style={{
              backgroundColor: '#1A1D27',
              border: '1px solid #2E3247',
              color: '#F0F0F0',
            }}
            placeholder="you@example.com"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2" style={{ color: '#9A9DB0' }}>
            Password
          </label>
          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            className="w-full px-4 py-3 rounded-xl text-sm outline-none transition-colors"
            style={{
              backgroundColor: '#1A1D27',
              border: '1px solid #2E3247',
              color: '#F0F0F0',
            }}
            placeholder="••••••••"
          />
        </div>

        {notice && !error && (
          <p className="text-sm text-center py-2" style={{ color: '#22C55E' }}>
            {notice}
          </p>
        )}

        {error && (
          <p className="text-sm text-center py-2" style={{ color: '#EF4444' }}>
            {error}
          </p>
        )}

        <Turnstile key={captchaKey} onToken={setCaptchaToken} />

        <button
          type="submit"
          disabled={loading}
          className="w-full py-4 rounded-xl font-semibold text-base transition-opacity disabled:opacity-60"
          style={{ backgroundColor: '#CC2222', color: '#F0F0F0' }}
        >
          {loading ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      <p className="text-center text-sm mt-4" style={{ color: '#9A9DB0' }}>
        <Link href="/forgot-password" className="font-medium" style={{ color: '#9A9DB0' }}>
          Forgot password?
        </Link>
      </p>

      <p className="text-center text-sm mt-4" style={{ color: '#9A9DB0' }}>
        No account?{' '}
        <Link href="/signup" className="font-medium" style={{ color: '#F0F0F0' }}>
          Sign up free
        </Link>
      </p>
    </div>
  )
}
