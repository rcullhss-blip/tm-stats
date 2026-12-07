// Admin only: a year of Search Console rows plus Google's index status and
// chosen canonical for every sitemap URL, as JSON. Used for SEO reviews.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/admin-email'
import { getRows, inspectUrls, isConfigured } from '@/lib/search-console'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function GET(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!isAdminEmail(user.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (!isConfigured()) return NextResponse.json({ error: 'Search Console not configured' }, { status: 503 })

  const days = Math.min(480, Number(req.nextUrl.searchParams.get('days')) || 365)
  const [queryPage, queries, pages] = await Promise.all([
    getRows(['query', 'page'], days, 25000),
    getRows(['query'], days, 25000),
    getRows(['page'], days, 1000),
  ])
  let inspection = null
  if (req.nextUrl.searchParams.get('inspect') === '1') {
    const xml = await (await fetch('https://www.tmstatsgolf.com/sitemap.xml', { cache: 'no-store' })).text()
    const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1])
    inspection = await inspectUrls(urls)
  }
  return NextResponse.json({ days, queryPage, queries, pages, inspection })
}
