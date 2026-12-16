/**
 * TM Stats Coach course: the ten question check, with its answers.
 *
 * SERVER ONLY. Never import this file from a client component: the answers
 * would be sent to the browser. Pages hand the browser publicQuestions().
 */

import { PASS_MARK, type PublicQuestion } from '@/lib/coach-course'

export interface CourseQuestion extends PublicQuestion {
  answer: number        // index into options. Server only.
}

export const COURSE_QUESTIONS: CourseQuestion[] = [
  {
    id: 'q1', module: 1,
    question: 'A player hits 10 of 14 fairways. What does that number leave out?',
    options: [
      'How many par 3s were on the course',
      'How far off line the four misses were and what they cost',
      'How many putts the player took',
      'Nothing. Fairways hit is the full picture off the tee',
    ],
    answer: 1,
  },
  {
    id: 'q2', module: 1,
    question: 'The benchmark is 3.0 shots from where a player stands. They hit it to a spot where the benchmark is 1.7. What did that shot gain?',
    options: ['1.3', '0.7', '0.3', 'Minus 0.3'],
    answer: 2,
  },
  {
    id: 'q3', module: 1,
    question: 'Which rounds give Strokes Gained in TM Stats?',
    options: [
      'Full Tracking rounds, where each shot is entered',
      'Any round, including quick entry',
      'Only qualifying rounds',
      'Only rounds played in competitions',
    ],
    answer: 0,
  },
  {
    id: 'q4', module: 2,
    question: 'A 3 handicapper averages plus 0.4 off the tee, minus 0.9 on approach, minus 0.1 around the green and plus 0.2 putting. Where do you start?',
    options: ['Putting', 'Off the tee', 'Around the green', 'Approach'],
    answer: 3,
  },
  {
    id: 'q5', module: 2,
    question: 'How many rounds should you look at before calling something a leak?',
    options: [
      'One, while it is fresh',
      'Two',
      'Five to ten, because one round is noise',
      'A full season at least',
    ],
    answer: 2,
  },
  {
    id: 'q6', module: 3,
    question: "After a qualifying round with live scoring, what is already in each player's account?",
    options: [
      'Nothing until the coach types the scores in',
      'Their card, with pars and scores filled in, ready for them to add stats',
      'Their full Strokes Gained for the round',
      'Only the leaderboard position',
    ],
    answer: 1,
  },
  {
    id: 'q7', module: 3,
    question: 'A player on your team has not logged a round for a week. What does TM Stats do?',
    options: [
      'Removes them from the squad',
      'Nothing',
      'Sends them a reminder email, stopping after three in a row',
      'Emails them every day until they log one',
    ],
    answer: 2,
  },
  {
    id: 'q8', module: 4,
    question: "A player's biggest leak is wedge play. Which practice test fits best?",
    options: ['Wedge distance', 'Fairway finder', 'Putting ladder', 'Pressure 3 footers'],
    answer: 0,
  },
  {
    id: 'q9', module: 5,
    question: 'What is the fairest way to use the Selection page?',
    options: [
      'Change the rule after each round until the right names come out',
      'Count only each player\'s single best round',
      'Leave out any round you did not watch',
      'Agree the rule before the rounds are played, tell the squad, then rank on it',
    ],
    answer: 3,
  },
  {
    id: 'q10', module: 6,
    question: 'A player is three weeks into a swing change and their approach numbers have dipped. What is the best use of coach context on their round?',
    options: [
      'Leave the AI feedback as it is so the player works it out',
      'Tell the player to ignore their stats until the change is finished',
      'Add what the stats cannot show, so the feedback is rewritten with the swing change in mind',
      'Delete the round',
    ],
    answer: 2,
  },
]

/** The questions without their answers: the only form the browser is given. */
export function publicQuestions(): PublicQuestion[] {
  return COURSE_QUESTIONS.map(q => ({ id: q.id, module: q.module, question: q.question, options: q.options }))
}

export interface CheckResult {
  score: number
  total: number
  passed: boolean
  revisit: number[]     // modules with a wrong or missing answer, for a retake
}

/** Mark a set of answers ({ q1: 2, q2: 0, ... }). Anything missing or malformed is simply wrong. */
export function scoreCheck(raw: unknown): CheckResult {
  const answers = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>
  let score = 0
  const revisit = new Set<number>()
  for (const q of COURSE_QUESTIONS) {
    if (answers[q.id] === q.answer) score++
    else revisit.add(q.module)
  }
  return { score, total: COURSE_QUESTIONS.length, passed: score >= PASS_MARK, revisit: [...revisit].sort((a, b) => a - b) }
}
