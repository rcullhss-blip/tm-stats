// A new feature goes live for the admin account first, so Rob can check it on
// his own phone, then for everyone. To open it to everyone, set
// NEW_FEATURES_FOR_ALL=1 in Vercel (or change this function) and redeploy.
//   Today: scorecard scan on New round, swing videos.
import { isAdminEmail } from '@/lib/admin-email'

export function seesNewFeature(email: string | null | undefined): boolean {
  return process.env.NEW_FEATURES_FOR_ALL === '1' || isAdminEmail(email)
}
