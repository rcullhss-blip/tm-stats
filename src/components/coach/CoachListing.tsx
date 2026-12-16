'use client'

import { useState } from 'react'
import Link from 'next/link'
import { LISTING_LIMITS, type CoachListing as Listing } from '@/lib/coach-course'

interface Props {
  initialListed: boolean
  initialListing: Listing
  suggestedName: string     // the coach's account name, offered as a start, never published until they save
  suggestedClub: string     // their team name, likewise
}

const input = { backgroundColor: '#22263A', color: '#F0F0F0', border: '1px solid #2E3247', minHeight: '44px' } as const

// A stored contact is an href. Show an email as the plain address so it reads the way the coach typed it.
function contactText(href: string | null): string {
  if (!href) return ''
  return href.startsWith('mailto:') ? href.slice(7) : href
}

// The coach's public listing on /coaches. Off until they switch it on, and only what they fill in here shows.
export default function CoachListing({ initialListed, initialListing, suggestedName, suggestedClub }: Props) {
  const [listed, setListed] = useState(initialListed)
  const [savedListed, setSavedListed] = useState(initialListed)
  const [displayName, setDisplayName] = useState(initialListing.displayName ?? suggestedName)
  const [club, setClub] = useState(initialListing.club ?? (initialListed ? '' : suggestedClub))
  const [town, setTown] = useState(initialListing.town ?? '')
  const [country, setCountry] = useState(initialListing.country ?? '')
  const [contact, setContact] = useState(contactText(initialListing.contact))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  async function save() {
    setError('')
    setSaved(false)
    if (listed && !displayName.trim()) { setError('Add the name you want shown before switching your listing on.'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/coach/course', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'listing', listed, listing: { displayName, club, town, country, contact } }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) setError(typeof data.error === 'string' ? data.error : 'Could not save your listing yet. Try again shortly.')
      else { setSaved(true); setSavedListed(listed) }
    } catch {
      setError('Could not save your listing yet. Try again shortly.')
    }
    setSaving(false)
  }

  const field = (id: string, text: string, value: string, set: (v: string) => void, max: number, hint?: string, type: string = 'text') => (
    <div>
      <label htmlFor={id} className="text-sm font-medium block mb-1" style={{ color: '#F0F0F0' }}>{text}</label>
      <input
        id={id}
        type={type}
        value={value}
        maxLength={max}
        onChange={e => { set(e.target.value); setSaved(false) }}
        className="w-full px-3 rounded-lg text-sm"
        style={input}
        autoComplete="off"
      />
      {hint && <p className="text-xs mt-1" style={{ color: '#9A9DB0' }}>{hint}</p>}
    </div>
  )

  return (
    <div className="p-4 rounded-xl" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
      <p className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: '#9A9DB0' }}>Public coach listing</p>
      <p className="text-sm mb-3" style={{ color: '#9A9DB0', lineHeight: 1.6 }}>
        If you would like golfers to find you, you can appear on the <Link href="/coaches" style={{ color: '#F0F0F0', textDecoration: 'underline' }}>TM Stats coaches page</Link>. It is off unless you switch it on, and only what you fill in below is shown. Nothing else from your account or your squad appears.
      </p>

      <label className="flex items-center justify-between gap-4 mb-3" style={{ minHeight: '44px' }}>
        <span>
          <span className="text-sm font-medium block" style={{ color: '#F0F0F0' }}>Show me on the coaches page</span>
          <span className="text-xs" style={{ color: '#9A9DB0' }}>{savedListed ? 'Your listing is on.' : 'Your listing is off.'}</span>
        </span>
        <input
          type="checkbox"
          checked={listed}
          disabled={saving}
          onChange={e => { setListed(e.target.checked); setSaved(false) }}
          style={{ width: '22px', height: '22px', accentColor: '#CC2222' }}
        />
      </label>

      {(listed || savedListed) && (
        <div className="space-y-3 mb-4">
          {field('listing-name', 'Name to show', displayName, setDisplayName, LISTING_LIMITS.displayName)}
          {field('listing-club', 'Club or team (optional)', club, setClub, LISTING_LIMITS.club)}
          {field('listing-town', 'Town or county (optional)', town, setTown, LISTING_LIMITS.town)}
          {field('listing-country', 'Country (optional)', country, setCountry, LISTING_LIMITS.country)}
          {field('listing-contact', 'Web link or email (optional)', contact, setContact, LISTING_LIMITS.contact, 'Anyone can see this, so use one you are happy to share.')}
        </div>
      )}

      {error && <p className="text-sm mb-3" style={{ color: '#EF4444' }} role="alert">{error}</p>}
      {saved && (
        <p className="text-sm mb-3" style={{ color: '#22C55E' }} role="status">
          {savedListed ? 'Saved. You are on the coaches page.' : 'Saved. You are not on the coaches page.'}
        </p>
      )}

      {(listed || savedListed) && (
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="w-full rounded-xl text-sm font-semibold"
          style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '48px', opacity: saving ? 0.6 : 1 }}
        >
          {saving ? 'Saving…' : listed ? (savedListed ? 'Save my listing' : 'Switch my listing on') : 'Switch my listing off'}
        </button>
      )}
    </div>
  )
}
