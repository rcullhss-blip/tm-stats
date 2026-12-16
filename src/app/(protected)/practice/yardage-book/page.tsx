export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { parseBook, type BagClub } from '@/lib/yardage-book'
import YardageBookClient from '@/components/yardage-book/YardageBookClient'

export default async function YardageBookPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // A failed read (for example the table is not there yet) is treated as an empty book.
  let clubs: BagClub[] = []
  let updatedAt: string | null = null
  let playerName: string | null = null
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sb = supabase as any
    const [{ data: book }, { data: me }] = await Promise.all([
      sb.from('yardage_books').select('clubs, updated_at').eq('user_id', user.id).maybeSingle(),
      sb.from('users').select('name').eq('id', user.id).maybeSingle(),
    ])
    clubs = parseBook(book?.clubs)
    updatedAt = clubs.length > 0 && typeof book?.updated_at === 'string' ? book.updated_at : null
    playerName = typeof me?.name === 'string' && me.name.trim() ? me.name.trim() : null
  } catch {
    clubs = []
  }

  return <YardageBookClient userId={user.id} initial={clubs} updatedAt={updatedAt} playerName={playerName} />
}
