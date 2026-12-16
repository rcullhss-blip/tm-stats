/**
 * Practice tests: set drills with a score, so practice can be measured and
 * beaten next time. Plain data in, plain data out, so it can be unit tested.
 *
 * The "guide" scores by handicap are TM Stats' rough guide, not tour data:
 * they are there to give a golfer something to aim at, and are labelled so.
 */

export type TestCategory = 'putting' | 'aroundGreen' | 'approach' | 'offTee'

type Lie = 'fairway' | 'rough' | 'bunker' | 'fringe' | 'green'
type Quality = 'good' | 'awkward' | 'severe'

/**
 * How a station turns into Strokes Gained. Not every station can: "greens hit"
 * says nothing about how close the ball finished, so those tests keep a score only.
 *  putt:   `of` putts from `feet`. A holed putt is 1 stroke, a miss is counted as 2.
 *  lag:    `of` putts from `feet`, counted when they stop within `within` feet.
 *          A good one is taken to finish at half that, a poor one at twice it.
 *  upDown: `of` shots from `yards`, each played out. Up and down is 2 strokes, a miss is counted as 3.
 *  prox:   each ball from `yards`, measured where it finished, as if it then had that putt.
 */
export type StationSG =
  | { t: 'putt'; feet: number }
  | { t: 'lag'; feet: number; within: number }
  | { t: 'upDown'; yards: number; lie: Lie; quality?: Quality }
  | { t: 'prox'; yards: number; lie: Lie }

export interface Station {
  label: string
  // 'count': how many of `of` went in (or hit). 'feet': one distance from the hole per ball.
  kind: 'count' | 'feet'
  of: number
  // A running total (strokes or putts) with `of` as the most that can be entered, not "out of"
  total?: boolean
  sg?: StationSG
}

export interface PracticeTest {
  key: string
  name: string
  category: TestCategory
  short: string
  setup: string[]
  stations: Station[]
  // How the stations make one score
  scoring: 'sum' | 'avgFeet' | 'streak'
  max: number | null          // best possible score, when there is one
  higherIsBetter: boolean
  unit: string                // shown after the score
  guide: Guide
}

export interface Guide { scratch: number; h5: number; h10: number; h18: number }

const C = (label: string, of: number, sg?: StationSG): Station => ({ label, kind: 'count', of, sg })
const F = (label: string, of: number, sg?: StationSG): Station => ({ label, kind: 'feet', of, sg })
const T = (label: string, of: number): Station => ({ label, kind: 'count', of, total: true })
const putt = (feet: number): StationSG => ({ t: 'putt', feet })
const lag = (feet: number, within: number): StationSG => ({ t: 'lag', feet, within })
const upDown = (yards: number, lie: Lie, quality?: Quality): StationSG => ({ t: 'upDown', yards, lie, quality })
const prox = (yards: number, lie: Lie): StationSG => ({ t: 'prox', yards, lie })

export const CATEGORY_LABEL: Record<TestCategory, string> = {
  putting: 'Putting', aroundGreen: 'Short game', approach: 'Approach', offTee: 'Driving',
}

// Guide scores for the tests that can be turned into Strokes Gained: the score
// that is exactly level (0.0) for a scratch, 5 to 9, 10 to 14 and 15 to 19
// handicap golfer in the TM Stats engine. tests/practice.test.mjs checks these
// still match the engine, so they cannot drift if the baselines change.
const SG_GUIDES: Record<string, Guide> = {
  short_circle: { scratch: 15.9, h5: 15.4, h10: 15, h18: 14.6 },
  six_footers: { scratch: 12.6, h5: 11.8, h10: 11.3, h18: 10.7 },
  eight_ten: { scratch: 8.1, h5: 7.1, h10: 6.3, h18: 5.6 },
  makeable: { scratch: 2.5, h5: 1.6, h10: 1.1, h18: 0.7 },
  clock_5: { scratch: 8.9, h5: 8.5, h10: 8.3, h18: 8 },
  lag_long: { scratch: 3.4, h5: 2, h10: 1.4, h18: 0.9 },
  lag_proximity: { scratch: 4, h5: 5, h10: 5, h18: 6 },
  chip_prox: { scratch: 6, h5: 7, h10: 8, h18: 9 },
  pitch_prox: { scratch: 10, h5: 13, h10: 16, h18: 20 },
  bunker_prox: { scratch: 10, h5: 13, h10: 16, h18: 21 },
  fringe_prox: { scratch: 5, h5: 5, h10: 6, h18: 6 },
  chip_putt_10: { scratch: 5.4, h5: 4, h10: 2.9, h18: 1.8 },
  pitch_putt_9: { scratch: 3.2, h5: 1.7, h10: 0.6, h18: 0 },
  sand_saves_6: { scratch: 2.2, h5: 1.1, h10: 0.2, h18: 0 },
  bad_lies: { scratch: 1.2, h5: 0.3, h10: 0, h18: 0 },
  wedge_ladder: { scratch: 16, h5: 24, h10: 30, h18: 36 },
  hundred: { scratch: 24, h5: 37, h10: 44, h18: 51 },
  scoring_irons: { scratch: 35, h5: 50, h10: 59, h18: 67 },
}

export const PRACTICE_TESTS: PracticeTest[] = [
  {
    key: 'putt_ladder', name: 'Putting ladder', category: 'putting',
    short: '10 putts each from 3, 6 and 9 feet. How many go in?',
    setup: ['Pick a fairly flat hole on the practice green.', 'Put a tee at 3, 6 and 9 feet.', 'Hit 10 putts from each tee, one ball at a time, full routine on every putt.'],
    stations: [C('3 feet', 10, putt(3)), C('6 feet', 10, putt(6)), C('9 feet', 10, putt(9))],
    scoring: 'sum', max: 30, higherIsBetter: true, unit: 'of 30',
    guide: { scratch: 22, h5: 20, h10: 18, h18: 15 },
  },
  {
    key: 'lag', name: 'Lag putting', category: 'putting',
    short: '3 putts each from 30, 40 and 50 feet. How many finish within 3 feet?',
    setup: ['Pick a hole with some slope.', 'Pace out 30, 40 and 50 feet.', 'Three balls from each. Count the ones that stop within 3 feet (about a putter length) of the hole, or go in.'],
    stations: [C('30 feet', 3, lag(30, 3)), C('40 feet', 3, lag(40, 3)), C('50 feet', 3, lag(50, 3))],
    scoring: 'sum', max: 9, higherIsBetter: true, unit: 'of 9',
    guide: { scratch: 7, h5: 6, h10: 5, h18: 3 },
  },
  {
    key: 'pressure_3ft', name: 'Pressure 3 footers', category: 'putting',
    short: 'How many 3 footers in a row before you miss? Stop at 25.',
    setup: ['Put tees in a circle 3 feet from the hole, round the clock.', 'Go round the circle. One miss ends it.', 'Your score is how many you holed in a row (25 is the most).'],
    stations: [{ label: 'Holed in a row', kind: 'count', of: 25 }],
    scoring: 'streak', max: 25, higherIsBetter: true, unit: 'in a row',
    guide: { scratch: 20, h5: 15, h10: 10, h18: 6 },
  },
  {
    key: 'up_down', name: 'Up and down 9', category: 'aroundGreen',
    short: '3 chips, 3 pitches and 3 bunker shots, each played out. How many up and downs?',
    setup: ['3 chips from just off the green, 3 pitches from 20 to 30 yards, 3 bunker shots.', 'Change the spot every ball: good lies and bad.', 'Putt each one out. Count the ones you get down in two or fewer.'],
    stations: [C('Chips', 3, upDown(5, 'fairway')), C('Pitches', 3, upDown(25, 'fairway')), C('Bunker', 3, upDown(12, 'bunker'))],
    scoring: 'sum', max: 9, higherIsBetter: true, unit: 'of 9',
    guide: { scratch: 6, h5: 5, h10: 4, h18: 2 },
  },
  {
    key: 'wedge', name: 'Wedge distance', category: 'approach',
    short: '3 balls each to 50, 70 and 90 yards. Average distance from the hole, in feet.',
    setup: ['Use a range with flags at known yardages, or pace them out on the course.', 'Three balls at each distance, full routine.', 'Pace or guess how far each one finished from the flag, in feet.'],
    stations: [F('50 yards', 3, prox(50, 'fairway')), F('70 yards', 3, prox(70, 'fairway')), F('90 yards', 3, prox(90, 'fairway'))],
    scoring: 'avgFeet', max: null, higherIsBetter: false, unit: 'ft average',
    guide: { scratch: 15, h5: 19, h10: 24, h18: 32 },
  },
  {
    key: 'greens_9', name: '9 greens', category: 'approach',
    short: '9 approach shots from 120 to 180 yards. How many finish on the green?',
    setup: ['On the course, or on the range picking a green-sized target.', 'Change club and distance every ball, from 120 to 180 yards.', 'Count the ones that would be on the green.'],
    stations: [{ label: 'Greens hit', kind: 'count', of: 9 }],
    scoring: 'sum', max: 9, higherIsBetter: true, unit: 'of 9',
    guide: { scratch: 6, h5: 5, h10: 4, h18: 2 },
  },
  {
    key: 'fairway_finder', name: 'Fairway finder', category: 'offTee',
    short: '14 drives at a 30 yard wide fairway. How many stay in?',
    setup: ['On the range, pick two targets about 30 yards apart as the edges of a fairway.', 'Hit 14 drives, one per "hole", full routine, using your tee club for each hole.', 'Count the ones that finish between the targets.'],
    stations: [{ label: 'Fairways', kind: 'count', of: 14 }],
    scoring: 'sum', max: 14, higherIsBetter: true, unit: 'of 14',
    guide: { scratch: 9, h5: 8, h10: 7, h18: 5 },
  },
  // ── Putting ────────────────────────────────────────────────────────────────
  {
    key: 'short_circle', name: 'Short putt circle', category: 'putting',
    short: '10 putts each from 4 and 5 feet, round the hole. How many go in?',
    setup: ['Put five tees in a circle 4 feet from the hole and five more at 5 feet.', 'Go round each circle twice, one ball, full routine.', 'Count the ones you hole from each distance.'],
    stations: [C('4 feet', 10, putt(4)), C('5 feet', 10, putt(5))],
    scoring: 'sum', max: 20, higherIsBetter: true, unit: 'of 20', guide: SG_GUIDES.short_circle,
  },
  {
    key: 'six_footers', name: '20 six footers', category: 'putting',
    short: '20 putts from 6 feet, a different line every time. How many go in?',
    setup: ['Pick a hole with a little break.', 'Put four tees 6 feet from the hole: uphill, downhill, left to right and right to left.', 'Five putts from each tee, moving on after every putt.'],
    stations: [C('Holed from 6 feet', 20, putt(6))],
    scoring: 'sum', max: 20, higherIsBetter: true, unit: 'of 20', guide: SG_GUIDES.six_footers,
  },
  {
    key: 'eight_ten', name: '8 and 10 feet', category: 'putting',
    short: '10 putts from 8 feet and 10 from 10 feet. The birdie range.',
    setup: ['Pace out 8 feet and 10 feet from a hole.', 'Ten putts from each, changing the line every two or three balls.', 'Count the ones you hole.'],
    stations: [C('8 feet', 10, putt(8)), C('10 feet', 10, putt(10))],
    scoring: 'sum', max: 20, higherIsBetter: true, unit: 'of 20', guide: SG_GUIDES.eight_ten,
  },
  {
    key: 'makeable', name: 'Makeable range', category: 'putting',
    short: '5 putts each from 12, 15 and 20 feet. How many drop?',
    setup: ['Pace out 12, 15 and 20 feet.', 'Five putts from each, one ball at a time.', 'Count the ones you hole. Not many go in from here, so every one counts.'],
    stations: [C('12 feet', 5, putt(12)), C('15 feet', 5, putt(15)), C('20 feet', 5, putt(20))],
    scoring: 'sum', max: 15, higherIsBetter: true, unit: 'of 15', guide: SG_GUIDES.makeable,
  },
  {
    key: 'clock_5', name: 'Round the clock', category: 'putting',
    short: '12 putts from 5 feet, one from every hour of the clock.',
    setup: ['Put 12 tees round a hole at 5 feet, like a clock face. Use a hole on a slope.', 'One putt from each tee, all the way round.', 'Count the ones you hole.'],
    stations: [C('Holed from 5 feet', 12, putt(5))],
    scoring: 'sum', max: 12, higherIsBetter: true, unit: 'of 12', guide: SG_GUIDES.clock_5,
  },
  {
    key: 'pressure_6ft', name: 'Pressure 6 footers', category: 'putting',
    short: 'How many 6 footers in a row before you miss? Stop at 15.',
    setup: ['Four tees 6 feet from the hole, one on each side.', 'Move to the next tee after every putt. One miss ends it.', 'Your score is how many you holed in a row (15 is the most).'],
    stations: [C('Holed in a row', 15)],
    scoring: 'streak', max: 15, higherIsBetter: true, unit: 'in a row', guide: { scratch: 7, h5: 5, h10: 4, h18: 3 },
  },
  {
    key: 'start_line', name: 'Start line gate', category: 'putting',
    short: '20 putts from 6 feet through a gate. How many go through clean?',
    setup: ['Find a straight 6 foot putt.', 'Push two tees into the green a foot in front of the ball, just wider than the ball.', 'Hit 20 putts. Count the ones that go through without touching a tee.'],
    stations: [C('Through the gate', 20)],
    scoring: 'sum', max: 20, higherIsBetter: true, unit: 'of 20', guide: { scratch: 17, h5: 15, h10: 13, h18: 11 },
  },
  {
    key: 'lag_long', name: 'Long lag', category: 'putting',
    short: '3 putts each from 60, 75 and 90 feet. How many finish within 5 feet?',
    setup: ['Find the longest putts the practice green gives you: about 20, 25 and 30 paces.', 'Three balls from each.', 'Count the ones that stop within 5 feet of the hole, or go in.'],
    stations: [C('60 feet', 3, lag(60, 5)), C('75 feet', 3, lag(75, 5)), C('90 feet', 3, lag(90, 5))],
    scoring: 'sum', max: 9, higherIsBetter: true, unit: 'of 9', guide: SG_GUIDES.lag_long,
  },
  {
    key: 'lag_proximity', name: 'Lag proximity', category: 'putting',
    short: '3 putts each from 30, 45 and 60 feet. How far does each one finish?',
    setup: ['Pace out 30, 45 and 60 feet (10, 15 and 20 paces).', 'Three balls from each.', 'Pace or measure with your putter how far each one finished from the hole, in feet.'],
    stations: [F('30 feet', 3, prox(10, 'green')), F('45 feet', 3, prox(15, 'green')), F('60 feet', 3, prox(20, 'green'))],
    scoring: 'avgFeet', max: null, higherIsBetter: false, unit: 'ft average', guide: SG_GUIDES.lag_proximity,
  },
  {
    key: 'two_putt_18', name: 'Two putt 18', category: 'putting',
    short: '18 long putts, each holed out. How many do you get down in two or fewer?',
    setup: ['Play 18 "holes" on the practice green, one ball, each first putt from 25 to 60 feet.', 'Hole everything out. No gimmes.', 'Count the holes you finished in two putts or fewer.'],
    stations: [C('Two putts or fewer', 18)],
    scoring: 'sum', max: 18, higherIsBetter: true, unit: 'of 18', guide: { scratch: 16, h5: 15, h10: 14, h18: 12 },
  },
  {
    key: 'putt_course_9', name: '9 hole putting course', category: 'putting',
    short: '9 holes on the practice green, one ball. Fewest putts wins.',
    setup: ['Pick 9 holes: three short (6 to 10 feet), three medium (15 to 25) and three long (35 feet or more).', 'One ball, hole everything out.', 'Your score is the total number of putts.'],
    stations: [T('Total putts', 36)],
    scoring: 'sum', max: null, higherIsBetter: false, unit: 'putts', guide: { scratch: 16, h5: 17, h10: 18, h18: 19 },
  },

  // ── Short game ─────────────────────────────────────────────────────────────
  {
    key: 'chip_prox', name: 'Chip proximity', category: 'aroundGreen',
    short: '5 chips from a tidy lie and 5 from the rough, about 10 yards. How close?',
    setup: ['Find a spot about 10 yards from a hole with short grass, and another in the rough.', 'Five balls from each.', 'Pace how far each one finished from the hole, in feet.'],
    stations: [F('10 yards, short grass', 5, prox(10, 'fairway')), F('10 yards, rough', 5, prox(10, 'rough'))],
    scoring: 'avgFeet', max: null, higherIsBetter: false, unit: 'ft average', guide: SG_GUIDES.chip_prox,
  },
  {
    key: 'pitch_prox', name: 'Pitch proximity', category: 'aroundGreen',
    short: '3 pitches each from 20, 30 and 40 yards. How close?',
    setup: ['Pace out 20, 30 and 40 yards from a flag.', 'Three balls from each, off a fairway lie.', 'Pace how far each one finished from the hole, in feet.'],
    stations: [F('20 yards', 3, prox(20, 'fairway')), F('30 yards', 3, prox(30, 'fairway')), F('40 yards', 3, prox(40, 'fairway'))],
    scoring: 'avgFeet', max: null, higherIsBetter: false, unit: 'ft average', guide: SG_GUIDES.pitch_prox,
  },
  {
    key: 'bunker_prox', name: 'Bunker proximity', category: 'aroundGreen',
    short: '6 greenside bunker shots, about 15 yards. How close?',
    setup: ['Drop six balls in a greenside bunker about 15 yards from the flag.', 'Rake between shots so every lie is fair.', 'Pace how far each one finished from the hole, in feet. One left in the sand counts as 60.'],
    stations: [F('15 yards, bunker', 6, prox(15, 'bunker'))],
    scoring: 'avgFeet', max: null, higherIsBetter: false, unit: 'ft average', guide: SG_GUIDES.bunker_prox,
  },
  {
    key: 'fringe_prox', name: 'From the fringe', category: 'aroundGreen',
    short: '6 balls from the fringe, about 30 feet. Putter or chip, how close?',
    setup: ['Drop six balls on the fringe about 10 paces from a hole.', 'Use whichever club you would use on the course.', 'Pace how far each one finished from the hole, in feet.'],
    stations: [F('Fringe, 30 feet', 6, prox(10, 'fringe'))],
    scoring: 'avgFeet', max: null, higherIsBetter: false, unit: 'ft average', guide: SG_GUIDES.fringe_prox,
  },
  {
    key: 'chip_putt_10', name: 'Chip and putt 10', category: 'aroundGreen',
    short: '10 chips from the rough, each putted out. How many up and downs?',
    setup: ['Ten different spots in the rough, about 10 yards from the hole.', 'One ball. Chip it, then hole out.', 'Count the ones you get down in two or fewer.'],
    stations: [C('Up and downs', 10, upDown(10, 'rough'))],
    scoring: 'sum', max: 10, higherIsBetter: true, unit: 'of 10', guide: SG_GUIDES.chip_putt_10,
  },
  {
    key: 'pitch_putt_9', name: 'Pitch and putt 9', category: 'aroundGreen',
    short: '9 pitches from about 30 yards, each putted out. How many up and downs?',
    setup: ['Nine different spots about 30 yards from the hole, off short grass.', 'One ball. Pitch it, then hole out.', 'Count the ones you get down in two or fewer.'],
    stations: [C('Up and downs', 9, upDown(30, 'fairway'))],
    scoring: 'sum', max: 9, higherIsBetter: true, unit: 'of 9', guide: SG_GUIDES.pitch_putt_9,
  },
  {
    key: 'sand_saves_6', name: 'Sand saves', category: 'aroundGreen',
    short: '6 greenside bunker shots, each putted out. How many sand saves?',
    setup: ['Six balls in a greenside bunker, about 15 yards from the hole. Vary the lie a little.', 'One ball. Splash it out, then hole out.', 'Count the ones you get down in two or fewer.'],
    stations: [C('Sand saves', 6, upDown(15, 'bunker'))],
    scoring: 'sum', max: 6, higherIsBetter: true, unit: 'of 6', guide: SG_GUIDES.sand_saves_6,
  },
  {
    key: 'bad_lies', name: 'Bad lies', category: 'aroundGreen',
    short: '6 chips from lies you would not choose, each putted out.',
    setup: ['Six poor lies within 15 yards of the green: sitting down in rough, a bare patch, a downslope.', 'One ball. Play it as it lies, then hole out.', 'Count the ones you get down in two or fewer.'],
    stations: [C('Up and downs', 6, upDown(15, 'rough', 'awkward'))],
    scoring: 'sum', max: 6, higherIsBetter: true, unit: 'of 6', guide: SG_GUIDES.bad_lies,
  },
  {
    key: 'par_18', name: 'Par 18', category: 'aroundGreen',
    short: '9 spots round the green, par 2 on each. What do you shoot?',
    setup: ['Pick nine spots off the green: three easy, three medium, three hard.', 'One ball from each. Play it and hole out. Par is 2 a hole, so 18 for the nine.', 'Your score is the total number of shots.'],
    stations: [T('Total shots', 45)],
    scoring: 'sum', max: null, higherIsBetter: false, unit: 'shots', guide: { scratch: 20, h5: 22, h10: 24, h18: 27 },
  },
  {
    key: 'landing_spot', name: 'Landing spot', category: 'aroundGreen',
    short: '10 chips at a towel. How many land on it?',
    setup: ['Lay a towel on the green two or three paces on from the fringe.', 'Chip ten balls from about 5 yards off the green.', 'Count the ones whose first bounce is on the towel.'],
    stations: [C('Landed on the towel', 10)],
    scoring: 'sum', max: 10, higherIsBetter: true, unit: 'of 10', guide: { scratch: 6, h5: 5, h10: 4, h18: 3 },
  },

  // ── Approach ───────────────────────────────────────────────────────────────
  {
    key: 'wedge_ladder', name: 'Wedge ladder', category: 'approach',
    short: '3 balls each to 40, 60 and 80 yards. How close?',
    setup: ['Flags or targets at 40, 60 and 80 yards.', 'Three balls at each, changing target after every ball if you can.', 'Pace or judge how far each one finished from the flag, in feet.'],
    stations: [F('40 yards', 3, prox(40, 'fairway')), F('60 yards', 3, prox(60, 'fairway')), F('80 yards', 3, prox(80, 'fairway'))],
    scoring: 'avgFeet', max: null, higherIsBetter: false, unit: 'ft average', guide: SG_GUIDES.wedge_ladder,
  },
  {
    key: 'hundred', name: '100 yard test', category: 'approach',
    short: '9 balls from 100 yards. Average distance from the hole.',
    setup: ['A flag at 100 yards, off a fairway lie or a mat.', 'Nine balls, full routine on each.', 'Pace or judge how far each one finished from the flag, in feet.'],
    stations: [F('100 yards', 9, prox(100, 'fairway'))],
    scoring: 'avgFeet', max: null, higherIsBetter: false, unit: 'ft average', guide: SG_GUIDES.hundred,
  },
  {
    key: 'scoring_irons', name: 'Scoring irons', category: 'approach',
    short: '3 balls each from 110, 130 and 150 yards. How close?',
    setup: ['Targets at 110, 130 and 150 yards.', 'Three balls at each, a different club each time.', 'Judge how far each one finished from the flag, in feet. A big miss counts as 90.'],
    stations: [F('110 yards', 3, prox(110, 'fairway')), F('130 yards', 3, prox(130, 'fairway')), F('150 yards', 3, prox(150, 'fairway'))],
    scoring: 'avgFeet', max: null, higherIsBetter: false, unit: 'ft average', guide: SG_GUIDES.scoring_irons,
  },
  {
    key: 'carry_control', name: 'Carry control', category: 'approach',
    short: '6 wedges to 6 different yardages you pick on the spot. How close?',
    setup: ['Have a mate call a yardage from 50 to 120, or pick one at random yourself.', 'One ball to each of six yardages. No second go.', 'Judge how far each one finished from the target, in feet.'],
    stations: [F('Six different yardages', 6)],
    scoring: 'avgFeet', max: null, higherIsBetter: false, unit: 'ft average', guide: { scratch: 17, h5: 22, h10: 28, h18: 36 },
  },
  {
    key: 'three_swings', name: 'Three swings', category: 'approach',
    short: 'One wedge, three swing lengths, 3 balls each. How many carry the number?',
    setup: ['Pick one wedge and your carry for a half, three quarter and full swing.', 'Three balls with each swing.', 'Count the ones that carry within 5 yards of the number you expected.'],
    stations: [C('Half swing', 3), C('Three quarter', 3), C('Full', 3)],
    scoring: 'sum', max: 9, higherIsBetter: true, unit: 'of 9', guide: { scratch: 7, h5: 6, h10: 5, h18: 3 },
  },
  {
    key: 'mid_irons', name: 'Mid irons', category: 'approach',
    short: '3 balls each from 160, 175 and 190 yards. How many find the green?',
    setup: ['Targets at about 160, 175 and 190 yards. Move forward a club or two if those are out of range.', 'Three balls at each.', 'Count the ones that would finish on the green.'],
    stations: [C('160 yards', 3), C('175 yards', 3), C('190 yards', 3)],
    scoring: 'sum', max: 9, higherIsBetter: true, unit: 'of 9', guide: { scratch: 5, h5: 4, h10: 3, h18: 2 },
  },
  {
    key: 'par_3_nine', name: 'Par 3 nine', category: 'approach',
    short: '9 tee shots to par 3 distances, a different club each time. Greens hit?',
    setup: ['Pick nine yardages from 120 up to your longest par 3 club.', 'One ball each, off a tee, full routine.', 'Count the ones that would finish on the green.'],
    stations: [C('Greens hit', 9)],
    scoring: 'sum', max: 9, higherIsBetter: true, unit: 'of 9', guide: { scratch: 6, h5: 5, h10: 4, h18: 2 },
  },
  {
    key: 'rough_approach', name: 'From the rough', category: 'approach',
    short: '9 approach shots from the rough, 100 to 160 yards. Greens hit?',
    setup: ['On the course in a quiet spell, or the rough beside the practice ground.', 'Nine balls from 100 to 160 yards, as they lie.', 'Count the ones that finish on the green.'],
    stations: [C('Greens hit', 9)],
    scoring: 'sum', max: 9, higherIsBetter: true, unit: 'of 9', guide: { scratch: 5, h5: 4, h10: 3, h18: 2 },
  },
  {
    key: 'nine_shots', name: 'Nine shots', category: 'approach',
    short: 'Low, medium and high, each as a draw, a straight one and a fade.',
    setup: ['One mid iron. Call the shot out loud before you hit it.', 'Low draw, low straight, low fade, then the same at medium and high.', 'Count the ones that did what you called.'],
    stations: [C('Did what you called', 9)],
    scoring: 'sum', max: 9, higherIsBetter: true, unit: 'of 9', guide: { scratch: 6, h5: 5, h10: 3, h18: 2 },
  },

  // ── Driving ────────────────────────────────────────────────────────────────
  {
    key: 'tight_fairway', name: 'Tight fairway', category: 'offTee',
    short: '10 drives at a 20 yard wide fairway. How many stay in?',
    setup: ['On the range, pick two targets about 20 yards apart.', 'Ten drives, full routine, with the club you would hit on a tight hole.', 'Count the ones that finish between the targets.'],
    stations: [C('Fairways', 10)],
    scoring: 'sum', max: 10, higherIsBetter: true, unit: 'of 10', guide: { scratch: 5, h5: 4, h10: 3, h18: 2 },
  },
  {
    key: 'driver_or_three', name: 'Driver or 3 wood', category: 'offTee',
    short: '7 drivers and 7 three woods at a 30 yard fairway. Which finds more?',
    setup: ['Two targets about 30 yards apart.', 'Alternate: driver, then 3 wood, seven of each.', 'Count the fairways with each club. The split tells you what to hit on a tight hole.'],
    stations: [C('Driver', 7), C('3 wood', 7)],
    scoring: 'sum', max: 14, higherIsBetter: true, unit: 'of 14', guide: { scratch: 10, h5: 9, h10: 8, h18: 6 },
  },
  {
    key: 'three_off_tee', name: 'Three clubs off the tee', category: 'offTee',
    short: 'Driver, fairway wood and your safe club, 4 each at a 30 yard fairway.',
    setup: ['Two targets about 30 yards apart.', 'Four balls with the driver, four with a fairway wood, four with the club you trust most off a tee.', 'Count the fairways with each.'],
    stations: [C('Driver', 4), C('Fairway wood', 4), C('Safe club', 4)],
    scoring: 'sum', max: 12, higherIsBetter: true, unit: 'of 12', guide: { scratch: 9, h5: 8, h10: 7, h18: 5 },
  },
  {
    key: 'call_the_shape', name: 'Call the shape', category: 'offTee',
    short: '10 drives. Call a draw or a fade first. How many do what you said?',
    setup: ['Pick a target line on the range.', 'Before each drive say out loud which way it will move.', 'Count the ones that started and curved the way you called.'],
    stations: [C('Did what you called', 10)],
    scoring: 'sum', max: 10, higherIsBetter: true, unit: 'of 10', guide: { scratch: 7, h5: 6, h10: 4, h18: 3 },
  },
  {
    key: 'fairways_in_row', name: 'Fairways in a row', category: 'offTee',
    short: 'How many drives in a row into a 30 yard fairway? Stop at 10.',
    setup: ['Two targets about 30 yards apart.', 'Full routine on every drive. One miss ends it.', 'Your score is how many you hit in a row (10 is the most).'],
    stations: [C('In a row', 10)],
    scoring: 'streak', max: 10, higherIsBetter: true, unit: 'in a row', guide: { scratch: 4, h5: 3, h10: 2, h18: 1 },
  },
]

export function testByKey(key: string): PracticeTest | null {
  return PRACTICE_TESTS.find(t => t.key === key) ?? null
}

/** Check and score one go at a test. `values` has one array per station. */
export function scoreTest(test: PracticeTest, values: unknown): { score: number; detail: number[][] } | { error: string } {
  if (!Array.isArray(values) || values.length !== test.stations.length) return { error: 'Fill in every part of the test' }
  const detail: number[][] = []
  for (let i = 0; i < test.stations.length; i++) {
    const st = test.stations[i]
    const v = values[i]
    if (st.kind === 'count') {
      const n = Array.isArray(v) ? v[0] : v
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > st.of) return { error: `${st.label}: enter a number from 0 to ${st.of}` }
      if (st.total && n === 0) return { error: `${st.label}: enter your total` }
      detail.push([n])
    } else {
      if (!Array.isArray(v) || v.length !== st.of || v.some(x => typeof x !== 'number' || !isFinite(x) || x < 0 || x > 300)) return { error: `${st.label}: enter how far each ball finished, in feet` }
      detail.push(v.map(x => Math.round(x * 10) / 10))
    }
  }
  let score: number
  if (test.scoring === 'avgFeet') {
    const all = detail.flat()
    score = Math.round((all.reduce((s, x) => s + x, 0) / all.length) * 10) / 10
  } else {
    score = detail.reduce((s, d) => s + d[0], 0)
  }
  return { score, detail }
}

export interface TestResult { score: number; taken_on: string; created_at?: string }

export function better(test: PracticeTest, a: number, b: number): boolean {
  return test.higherIsBetter ? a > b : a < b
}

export interface TestProgress {
  taken: number
  last: number | null
  best: number | null
  bestOn: string | null
  avgLast5: number | null
  first: number | null
  change: number | null       // last 5 average against the first 5, in "better" terms (positive = improved)
  isNewBest: boolean          // the latest go is the best ever (and not the only one)
  level: 'scratch' | 'h5' | 'h10' | 'h18' | 'below' | null  // which guide level the last 5 average reaches
}

/** Results oldest first. */
export function testProgress(test: PracticeTest, results: TestResult[]): TestProgress {
  const list = [...results].sort((a, b) => (a.taken_on + (a.created_at ?? '')).localeCompare(b.taken_on + (b.created_at ?? '')))
  if (list.length === 0) return { taken: 0, last: null, best: null, bestOn: null, avgLast5: null, first: null, change: null, isNewBest: false, level: null }
  const scores = list.map(r => r.score)
  let bestIdx = 0
  scores.forEach((s, i) => { if (better(test, s, scores[bestIdx]) || (s === scores[bestIdx] && i > bestIdx)) bestIdx = i })
  const avg = (xs: number[]) => Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10
  const last5 = scores.slice(-5)
  const first5 = scores.slice(0, Math.min(5, scores.length))
  const avgLast5 = avg(last5)
  const change = scores.length >= 4 ? Math.round((test.higherIsBetter ? avgLast5 - avg(first5) : avg(first5) - avgLast5) * 10) / 10 : null
  const prevBest = scores.slice(0, -1).reduce<number | null>((b, s) => (b === null || better(test, s, b) ? s : b), null)
  const isNewBest = prevBest !== null && better(test, scores[scores.length - 1], prevBest)
  const g = test.guide
  const reaches = (target: number) => (test.higherIsBetter ? avgLast5 >= target : avgLast5 <= target)
  const level = reaches(g.scratch) ? 'scratch' : reaches(g.h5) ? 'h5' : reaches(g.h10) ? 'h10' : reaches(g.h18) ? 'h18' : 'below'
  return { taken: scores.length, last: scores[scores.length - 1], best: scores[bestIdx], bestOn: list[bestIdx].taken_on, avgLast5, first: scores[0], change, isNewBest, level }
}

export const LEVEL_LABEL: Record<NonNullable<TestProgress['level']>, string> = {
  scratch: 'scratch golfer', h5: '5 handicap', h10: '10 handicap', h18: '18 handicap', below: 'over 18 handicap',
}

/** Weeks in a row (up to this week) with at least one test or session. Dates are YYYY-MM-DD. */
export function practiceStreakWeeks(dates: string[], today = new Date()): number {
  const weekStart = (d: Date) => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10) }
  const weeks = new Set(dates.map(d => weekStart(new Date(d + 'T12:00:00Z'))))
  let n = 0
  const cursor = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()))
  // This week counts if practised; otherwise start from last week so the streak is not lost on Monday morning
  if (!weeks.has(weekStart(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 7)
  while (weeks.has(weekStart(cursor))) { n++; cursor.setUTCDate(cursor.getUTCDate() - 7) }
  return n
}

/** Tests that work on a part of the game, for "suggested for you". */
export function testsFor(category: TestCategory): PracticeTest[] {
  return PRACTICE_TESTS.filter(t => t.category === category)
}

// ─── Strokes Gained from a practice test ─────────────────────────────────────

/** Expected strokes to hole out, from the TM Stats engine at the golfer's level. Passed in so this file stays plain. */
export type Expected = (yards: number, lie: Lie, quality?: Quality) => number

export interface TestSG { total: number; shots: number; perShot: number }

/** True when every station of the test can be turned into Strokes Gained. */
export function hasSG(test: PracticeTest): boolean {
  return test.stations.every(st => !!st.sg)
}

// Strokes Gained for one ball at a station. `v` is 1/0 for count stations (good or not), or feet for 'feet' stations.
function ballSG(sg: StationSG, v: number, exp: Expected): number {
  switch (sg.t) {
    case 'putt': return exp(sg.feet / 3, 'green') - (v ? 1 : 2)
    case 'lag': return exp(sg.feet / 3, 'green') - 1 - exp((v ? sg.within / 2 : sg.within * 2) / 3, 'green')
    case 'upDown': return exp(sg.yards, sg.lie, sg.quality) - (v ? 2 : 3)
    case 'prox': return exp(sg.yards, sg.lie) - 1 - (v <= 0 ? 0 : exp(v / 3, 'green'))
  }
}

/** Strokes Gained for one go at a test, or null when the test (or the saved detail) cannot give one. */
export function testSG(test: PracticeTest, detail: number[][] | null | undefined, exp: Expected): TestSG | null {
  if (!hasSG(test) || !Array.isArray(detail) || detail.length !== test.stations.length) return null
  let total = 0
  let shots = 0
  for (let i = 0; i < test.stations.length; i++) {
    const st = test.stations[i]
    const d = detail[i]
    if (!Array.isArray(d)) return null
    if (st.kind === 'count') {
      const good = Number(d[0])
      if (!isFinite(good) || good < 0 || good > st.of) return null
      total += good * ballSG(st.sg!, 1, exp) + (st.of - good) * ballSG(st.sg!, 0, exp)
      shots += st.of
    } else {
      for (const feet of d) {
        if (typeof feet !== 'number' || !isFinite(feet)) return null
        total += ballSG(st.sg!, feet, exp)
        shots++
      }
    }
  }
  if (shots === 0) return null
  return { total: Math.round(total * 100) / 100, shots, perShot: Math.round((total / shots) * 1000) / 1000 }
}

/** The score that is exactly level (Strokes Gained 0.0) for whoever `exp` describes. Used to build and check SG_GUIDES. */
export function levelScore(test: PracticeTest, exp: Expected): number | null {
  if (!hasSG(test)) return null
  const clamp = (p: number) => Math.max(0, Math.min(1, p))
  if (test.scoring === 'avgFeet') {
    // Per station, the finishing distance worth exactly one shot less than the start
    let sum = 0
    let n = 0
    for (const st of test.stations) {
      const sg = st.sg as Extract<StationSG, { t: 'prox' }>
      const target = exp(sg.yards, sg.lie) - 1
      let lo = 0, hi = 200
      for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (exp(mid / 3, 'green') < target) lo = mid; else hi = mid }
      sum += lo * st.of; n += st.of
    }
    return Math.round(sum / n)
  }
  let score = 0
  for (const st of test.stations) {
    const good = ballSG(st.sg!, 1, exp)
    const bad = ballSG(st.sg!, 0, exp)
    score += st.of * clamp(-bad / (good - bad))
  }
  return Math.round(score * 10) / 10
}

// ─── Practice against the course ─────────────────────────────────────────────

export type BandKey = 'putt_short' | 'putt_mid' | 'putt_long' | 'chip' | 'sand' | 'wedge' | 'iron'

export const BAND_LABEL: Record<BandKey, string> = {
  putt_short: 'Putts from 3 to 6 feet',
  putt_mid: 'Putts from 7 to 20 feet',
  putt_long: 'Putts from 30 feet and over',
  chip: 'Chips and pitches inside 40 yards',
  sand: 'Greenside bunker shots',
  wedge: 'Wedges from 40 to 100 yards',
  iron: 'Irons from 100 to 160 yards',
}

/** Which band a shot belongs to, from where it was played. Distances in yards (putts too: feet / 3). */
export function bandOf(yards: number, lie: string): BandKey | null {
  if (lie === 'green') {
    const feet = yards * 3
    if (feet >= 2.5 && feet <= 6.5) return 'putt_short'
    if (feet > 6.5 && feet <= 20.5) return 'putt_mid'
    if (feet >= 29.5) return 'putt_long'
    return null
  }
  if (lie === 'bunker') return yards <= 30 ? 'sand' : null
  if (lie === 'fringe') return 'chip'
  if (lie === 'fairway' || lie === 'rough') {
    if (yards < 40) return 'chip'
    if (yards <= 100) return 'wedge'
    if (yards <= 160) return 'iron'
  }
  return null
}

export interface BandRow {
  band: BandKey
  practice: number   // Strokes Gained a shot in practice tests
  course: number     // Strokes Gained a shot in tracked rounds
  practiceShots: number
  courseShots: number
  gap: number        // practice minus course
  verdict: 'practice' | 'course' | 'level'
}

const MIN_PRACTICE_SHOTS = 10
const MIN_COURSE_SHOTS = 8

/**
 * Practice test results beside the same kind of shot on the course, both as
 * Strokes Gained a shot against the same level. Only bands with enough of both.
 */
export function practiceVsCourse(
  results: { test_key: string; detail: number[][] | null }[],
  courseShots: { yards: number; lie: string; sg: number }[],
  exp: Expected,
): BandRow[] {
  const acc = new Map<BandKey, { p: number; pn: number; c: number; cn: number }>()
  const slot = (b: BandKey) => { if (!acc.has(b)) acc.set(b, { p: 0, pn: 0, c: 0, cn: 0 }); return acc.get(b)! }
  for (const r of results) {
    const test = testByKey(r.test_key)
    if (!test || !hasSG(test) || !Array.isArray(r.detail) || r.detail.length !== test.stations.length) continue
    test.stations.forEach((st, i) => {
      const sg = st.sg!
      const band = sg.t === 'putt' || sg.t === 'lag' ? bandOf(sg.feet / 3, 'green') : bandOf(sg.yards, sg.lie)
      const one = testSG({ ...test, stations: [st] }, [r.detail![i]], exp)
      if (!band || !one) return
      const s = slot(band); s.p += one.total; s.pn += one.shots
    })
  }
  for (const sh of courseShots) {
    const band = bandOf(sh.yards, sh.lie)
    if (!band || !isFinite(sh.sg)) continue
    const s = slot(band); s.c += sh.sg; s.cn++
  }
  const order: BandKey[] = ['putt_short', 'putt_mid', 'putt_long', 'chip', 'sand', 'wedge', 'iron']
  const rows: BandRow[] = []
  for (const band of order) {
    const s = acc.get(band)
    if (!s || s.pn < MIN_PRACTICE_SHOTS || s.cn < MIN_COURSE_SHOTS) continue
    const practice = Math.round((s.p / s.pn) * 100) / 100
    const course = Math.round((s.c / s.cn) * 100) / 100
    const gap = Math.round((practice - course) * 100) / 100
    rows.push({ band, practice, course, practiceShots: s.pn, courseShots: s.cn, gap, verdict: gap >= 0.08 ? 'practice' : gap <= -0.08 ? 'course' : 'level' })
  }
  return rows
}
