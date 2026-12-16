/**
 * TM Stats Coach course: six short written modules on coaching with numbers,
 * a ten question check, and the optional public listing a coach can switch on
 * after passing. Plain data in, plain data out.
 *
 * This file is safe to import in the browser. The check questions and their
 * answers live in coach-course-check.ts, which is used on the server only.
 *
 * Honest wording matters: this is TM Stats' own short course. It is not a
 * coaching qualification and nothing here should suggest it is.
 */

export const COURSE_NAME = 'TM Stats Coach course'
export const COURSE_COMPLETED = 'TM Stats Coach course: completed'
export const COURSE_DISCLAIMER =
  "This is a record of completing TM Stats' own short course on coaching with stats. It is not a coaching qualification and it is not accredited by the PGA or any golf governing body."
export const PASS_MARK = 8

export interface CourseModule {
  id: number
  title: string
  summary: string
  body: string[]        // paragraphs
  takeaway: string
}

export const COURSE_MODULES: CourseModule[] = [
  {
    id: 1,
    title: 'What Strokes Gained tells you that fairways and greens do not',
    summary: 'Why yes or no stats hide where the shots really go.',
    body: [
      'Fairways and greens are yes or no. A drive that finishes a yard into the first cut counts the same as one out of bounds. A green hit from 190 yards to 40 feet counts the same as a wedge to 4 feet. Putts per round is worse still: miss more greens, chip close, and the putts number looks great.',
      'Strokes Gained measures every shot against a benchmark. Before the shot, the benchmark golfer expects to take a certain number of shots to hole out from there. After it, they expect fewer. The value of the shot is the first number, minus the second, minus one for the shot played. Say the benchmark is 3.0 from 150 yards in the fairway and 1.7 from 10 feet. Hit it to 10 feet and that shot gained 0.3. Plus is better than the benchmark. Minus is worse.',
      'Take a 4 handicapper who shoots 76 with 10 fairways and 11 greens. That looks tidy, and it tells you nothing about where the shots went. Strokes Gained splits the round into off the tee, approach, around the green and putting, so you can see whether the putter cost two shots.',
      'In TM Stats, Strokes Gained needs Full Tracking rounds, where the player enters each shot. Quick entry gives score, fairways, greens and putts only. Each player is measured against golfers at their own handicap level, unless you set one benchmark for the whole squad in Squad settings.',
    ],
    takeaway: 'Fairways and greens tell you what happened. Strokes Gained tells you what it cost.',
  },
  {
    id: 2,
    title: "Reading a player's four categories and finding the biggest leak",
    summary: 'Benchmark first, then several rounds, then the biggest minus.',
    body: [
      'Every Full Tracking round is split four ways. Off the tee is tee shots on par 4s and par 5s. Approach is shots from outside 30 yards, including tee shots on par 3s. Around the green is shots from the fringe or within 30 yards that are not putts. Putting is everything on the green.',
      'Start with the benchmark. Check which level the player is being measured against before you read anything. Minus 0.5 against scratch and minus 0.5 against a 5 handicap are different stories.',
      'Then look for the most negative category over several rounds, never one. One round is noise. Five to ten rounds is a pattern. As a rough guide, anything inside 0.3 of a shot a round is normal variation, 0.3 to 0.7 is worth working on, and beyond 0.7 is where the shots are really going.',
      "Example: a 3 handicapper averaging plus 0.4 off the tee, minus 0.9 on approach, minus 0.1 around the green and plus 0.2 putting. More time on the putting green is not the answer. On the player's page, Biggest leaks goes one level deeper. It lists up to three distances or shot types costing the most shots a round over their Full Tracking rounds, so you can see whether that approach number is wedges or long irons.",
    ],
    takeaway: 'Find the biggest minus over five to ten rounds, then use Biggest leaks to see which shots are behind it.',
  },
  {
    id: 3,
    title: 'Getting a squad to actually log rounds',
    summary: 'The tools that get rounds in without you chasing.',
    body: [
      'This is the objection every coach raises, and it is a fair one. Stats only help if the rounds go in. TM Stats gives you four tools for it.',
      "Joining. Your coach page has a join link, a QR code and an 8 character code. Put the QR code up at a team meeting and the whole squad is on in a minute. Players who join get Pro free for the team's first year, so cost is no excuse.",
      "Qualifying and live scoring. This is the big one. Set up a qualifier and scores go in hole by hole from any phone in the group. When the round is finished, each player's card is already in their own account with pars and scores filled in. They only add their stats, which takes about two minutes. The habit starts with a job that is already half done.",
      "Results upload. After a tournament, upload the results as a PDF, a photo or pasted text. The hole scores are read into each player's account for you to check.",
      'The weekly reminder. A player on your team who has not logged a round for a week gets a reminder email. It stops after three in a row, so nobody is nagged for ever.',
      'Then make it matter. Bring their numbers into every session. Players log rounds when they can see their coach uses them.',
    ],
    takeaway: 'Let qualifying fill the cards in, let the reminder do the chasing, and use the numbers in front of the player.',
  },
  {
    id: 4,
    title: 'Turning a leak into scored practice',
    summary: 'Over 40 practice tests, each with a score to beat.',
    body: [
      'A leak is only useful if it changes what the player does on Tuesday. Practice tests are set drills with a score, so practice can be measured and beaten next time.',
      "There are over 40, split into putting, short game, approach and driving: Putting ladder, Lag putting, Up and down 9, Wedge distance, 9 greens, Fairway finder and many more. About half are also scored in Strokes Gained against golfers of the player's level, so a practice score reads the same way as a round. Each player's Practice page suggests tests from their weakest area, worked out from their own rounds.",
      "Match the test to the leak. Say a 5 handicapper is losing most on approach and Biggest leaks points at wedges. Set Wedge distance: three balls each to 50, 70 and 90 yards, scored as the average distance from the hole in feet. The guide score for a 5 handicap is 19 feet and for scratch it is 15. Those guides are TM Stats' own rough targets, not tour data, so treat them as something to aim at.",
      'Each test keeps a personal best. Your Practice tests page shows the best and latest score for every player side by side, so you can see who has done the work and whether it is moving. Set one test a week for a month and watch the Strokes Gained category it belongs to. If the test score improves and the rounds do not, the problem is probably on the course, not on the range. A Pro player sees this on their own Practice page, where practice sits beside the same shots from their tracked rounds.',
    ],
    takeaway: 'One leak, one matching test, one score to beat each week.',
  },
  {
    id: 5,
    title: 'Qualifying and picking a travel team fairly',
    summary: 'Set the rule first, then let the cards do the talking.',
    body: [
      'Selection arguments usually come from rules nobody wrote down. Decide how the team is picked before a ball is hit, tell the squad, and then let the cards do the talking.',
      "Set up qualifying with the course, the players, the number of rounds, and groups and tee times. Scores go in hole by hole on the players' phones and there is a live leaderboard. Several groups can score at once.",
      'The Selection page then ranks every complete qualifying and tournament card in one table, by average score to par. You choose what counts. Filter by date, by event, or by qualifying or tournament rounds only. Pick a rule: every round, best 4 of the last 6, best 3 of the last 4, best 2 of the last 3, or the last 3 rounds. You can leave a single round out, for example one played with an injury, and keep a private note against a player. Where a player has added full stats, their Strokes Gained against scratch sits beside the scores.',
      'Then mark your travel squad and download the table as a spreadsheet. Example: two players both average plus 1.5 over their counted rounds. One has a worst round of 75, the other an 81. You can see that and decide which you want on the bus. The table gives you the facts. The pick is still yours, and now you can explain it.',
    ],
    takeaway: 'Agree the rule before the rounds are played. The table shows the facts and you make the pick.',
  },
  {
    id: 6,
    title: 'Talking to a player about their numbers, and where AI feedback fits',
    summary: 'One strength, one leak, one job. Your judgement comes first.',
    body: [
      'Numbers start the conversation. They do not finish it. Lead with a strength, then one leak, then one job. A player told about four problems fixes none of them.',
      'Put it in shots, not jargon. "Your approach play is costing you about a shot a round against other 3 handicappers" lands better than a table. Then ask what they think is behind it. They were there.',
      "After a round, TM Stats writes AI feedback from that round's Strokes Gained, the basic stats, recent rounds, the player's notes and what they have said they are working on. It is good at spotting where the shots went. It cannot see the range, the swing change, the sore wrist or the nerves on the first tee. You can.",
      'That is what coach context is for. Open a player\'s round, read the AI feedback, and add what the stats cannot show. For example: "We are three weeks into a grip change, so the iron numbers will dip. Keep the focus on wedges." The feedback is rewritten with that in mind and the player sees it on their round as feedback from their coach. They see the rewritten feedback, not your note.',
      'Use it when you know something that changes the reading. Leave it alone when the AI has it right. Your judgement comes first. The AI covers the days between sessions.',
    ],
    takeaway: 'The numbers and the AI show where the shots went. You know why, so you decide what happens next.',
  },
]

/** A check question as the browser sees it: no answer. */
export interface PublicQuestion {
  id: string
  module: number        // which module it is drawn from
  question: string
  options: string[]
}

/** A short certificate id, e.g. TMC-7KQ4MX2P. No lookalike characters. */
export function makeCertificateId(random: () => number = Math.random): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 8; i++) out += chars[Math.floor(random() * chars.length)]
  return `TMC-${out}`
}

// ── Public listing ──────────────────────────────────────────────────────────

export interface CoachListing {
  displayName: string | null
  club: string | null       // club or team name
  town: string | null       // town or county
  country: string | null
  contact: string | null    // a safe href: https://, http:// or mailto:
}

export const LISTING_LIMITS = { displayName: 60, club: 80, town: 60, country: 56, contact: 200 } as const
export const EMPTY_LISTING: CoachListing = { displayName: null, club: null, town: null, country: null, contact: null }

const EMAIL = /^[^\s@<>"'():/\\,;]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i

function line(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  // One line of plain text: no control characters, no angle brackets, single spaces
  const s = v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim()
  return s ? s.slice(0, max) : null
}

/**
 * A contact a coach typed (web link or email address) as a safe href.
 * Returns null when empty, undefined when it is not a web link or an email.
 * Only http, https and mailto ever come out of here.
 */
export function contactHref(v: unknown): string | null | undefined {
  if (typeof v !== 'string') return null
  const s = v.trim()
  if (!s) return null
  if (s.length > LISTING_LIMITS.contact + 8 || /[\s<>"'`\\\u0000-\u001f]/.test(s)) return undefined
  if (/^mailto:/i.test(s)) {
    const address = s.slice(7)
    return EMAIL.test(address) ? `mailto:${address}` : undefined
  }
  if (EMAIL.test(s)) return `mailto:${s}`
  const withScheme = /^https?:\/\//i.test(s) ? s : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(s) ? `https://${s}` : null
  if (!withScheme) return undefined
  try {
    const url = new URL(withScheme)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
    if (!url.hostname.includes('.') || url.username || url.password) return undefined
    return url.href.length <= LISTING_LIMITS.contact + 8 ? url.href : undefined
  } catch {
    return undefined
  }
}

/** Clean a listing from a form or from the database. A bad contact is dropped; use contactHref to tell the coach why. */
export function parseListing(raw: unknown): CoachListing {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>
  return {
    displayName: line(r.displayName, LISTING_LIMITS.displayName),
    club: line(r.club, LISTING_LIMITS.club),
    town: line(r.town, LISTING_LIMITS.town),
    country: line(r.country, LISTING_LIMITS.country),
    contact: contactHref(r.contact) ?? null,
  }
}

/** How a stored contact reads on the page: the address for an email, the host for a link. */
export function contactLabel(href: string): string {
  if (href.startsWith('mailto:')) return href.slice(7)
  try {
    return new URL(href).hostname.replace(/^www\./, '')
  } catch {
    return 'Website'
  }
}
