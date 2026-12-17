const here = new URL('.', import.meta.url)
const map = {
  'next/server': 'stubs/next-server.mjs',
  '@/lib/supabase/service': 'stubs/supabase.mjs',
  '@/lib/revenuecat': 'stubs/revenuecat.mjs',
  '@/lib/stripe': '../../src/lib/stripe.ts',
  '@/lib/stripe-plan': '../../src/lib/stripe-plan.ts',
}
export async function resolve(spec, ctx, next) {
  if (map[spec]) return { url: new URL(map[spec], here).href, shortCircuit: true }
  return next(spec, ctx)
}
