import type { SkillLevel } from './sg-engine'

/** The golfer a level stands for, as it reads in a sentence: "against a 5 to 9 handicap golfer". */
export function levelPhrase(level: SkillLevel): string {
  const hcp: Partial<Record<SkillLevel, string>> = {
    h1_4: 'a 1 to 4 handicap golfer', h5_9: 'a 5 to 9 handicap golfer', h10_14: 'a 10 to 14 handicap golfer',
    h15_19: 'a 15 to 19 handicap golfer', h20_28: 'a 20 to 28 handicap golfer', h29: 'a 29 and over handicap golfer',
  }
  if (level === 'tour') return 'the PGA Tour'
  if (level === 'scratch') return 'a scratch golfer'
  if (hcp[level]) return hcp[level]!
  const m = /^d([123])_(men|women)$/.exec(level)
  if (m) return `a college Division ${m[1]} ${m[2] === 'men' ? "men's" : "women's"} golfer`
  return 'golfers of your level'
}
