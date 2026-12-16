import type { HoleRow } from '@/lib/types'

/**
 * Every hole for a list of rounds. Supabase hands back 1,000 rows at most per
 * request, and 60 rounds of 18 holes is already past that, so the rounds are
 * asked for in batches of 50.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadHolesForRounds(supabase: any, roundIds: string[]): Promise<HoleRow[]> {
  const out: HoleRow[] = []
  for (let i = 0; i < roundIds.length; i += 50) {
    const { data } = await supabase.from('holes').select('*').in('round_id', roundIds.slice(i, i + 50))
    if (data) out.push(...(data as HoleRow[]))
  }
  return out
}
