import type { Level } from '../types'
import { familyWise, mean, median, sampleSizePerArm, srm, twoProp } from './math'

// Every number in the text below is computed here from math.ts, so the words cannot drift from the maths.
export interface Option { text: string; why: string }
export interface StatsItem {
  id: string; topic: string; level: Level; title: string; minutes: number
  scenario: string; question: string
  options: Option[]
  best: number // index of the one best option
  summary: string
  working?: string[] // set on numeric items: shown under "Show the working"
}

const n = (x: number) => x.toLocaleString('en-US')
const pc = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`
const pts = (x: number) => (x * 100).toFixed(2)
const pv = (p: number) => (p < 0.001 ? '< 0.001' : `= ${p.toFixed(3)}`)

// 1. Mean vs median
const orders = [24, 26, 28, 30, 31, 33, 35, 38, 40, 950]
const oMean = mean(orders), oMed = median(orders)

// 2. Average of rates
const mobU = 1000, mobC = 50, deskU = 200, deskC = 20
const naive = (mobC / mobU + deskC / deskU) / 2, real = (mobC + deskC) / (mobU + deskU)

// 3. First read of a test
const t1 = twoProp(820, 20000, 900, 20000)
// 4. What a p-value says
const t2 = twoProp(500, 10000, 570, 10000)
// 5. Interval that touches zero
const t3 = twoProp(1000, 20000, 1080, 20000)
// 6/7. Sample size
const perArm = sampleSizePerArm(0.04, 0.045), perDay = 3000, days = Math.ceil((2 * perArm) / perDay)
const perArmHalf = sampleSizePerArm(0.04, 0.0425)
// 8. Small test
const t4 = twoProp(8, 200, 11, 200), need4 = sampleSizePerArm(0.04, 0.055)
// 9. Many metrics
const fw = familyWise(20)
// 10. SRM
const s = srm([52000, 48000])
// 11. Peeking
const day5 = twoProp(400, 10000, 462, 10000), day14 = twoProp(1120, 28000, 1198, 28000)
// 12. Novelty
const w1 = twoProp(1000, 10000, 1200, 10000), w2 = twoProp(1010, 10000, 1040, 10000)
// 13. Small real lift
const t5 = twoProp(50000, 1000000, 51500, 1000000)
// 14. Guardrail
const gp = twoProp(1500, 50000, 1650, 50000), gg = twoProp(500, 50000, 650, 50000)

// Subscription retries & recovery: fictional billing counts. One eligible failed subscription per account.
const recoveryWeek = { mature: 2400, recovered: 900, attempts: 3800, fresh: 300 }
const recoveryTrial = { size: 6000, recovered: [2160, 2340], complained: [84, 156], minimum: .01, maxExtraComplaints: .005 }
const recoveryLift = twoProp(recoveryTrial.recovered[0], recoveryTrial.size, recoveryTrial.recovered[1], recoveryTrial.size)
const complaintLift = twoProp(recoveryTrial.complained[0], recoveryTrial.size, recoveryTrial.complained[1], recoveryTrial.size)
const recoveryPilot = { size: 4000, recovered: [1440, 1500], attempts: [7200, 5000] }
const pilotLift = twoProp(recoveryPilot.recovered[0], recoveryPilot.size, recoveryPilot.recovered[1], recoveryPilot.size)
const attemptRates = recoveryPilot.recovered.map((paid, i) => pc(paid / recoveryPilot.attempts[i]))
const ciText = (t: ReturnType<typeof twoProp>) => `${pts(t.ci[0])} to ${pts(t.ci[1])} percentage points`

export const items: StatsItem[] = [
  {
    id: 'stats-mean-vs-median', topic: 'Descriptive stats', level: 1, title: 'Average order value with one huge order', minutes: 3,
    scenario: `A shop sends you ten order values from today, in dollars: ${orders.join(', ')}. The finance lead wants one number for "what a typical order looks like".`,
    question: 'Which number should you report as the typical order?',
    options: [
      { text: `The median, ${oMed} dollars`, why: `Right. Nine of ten orders sit between 24 and 40 dollars, and the median of ${oMed} describes them. One giant order cannot drag the median around.` },
      { text: `The mean, ${oMean} dollars`, why: `Tempting because "average" usually means the mean. But one 950 dollar order lifts it to ${oMean}, a value that none of the nine ordinary orders is anywhere near.` },
      { text: 'Both, and let the finance lead choose', why: 'Showing both is fine as a footnote, but you were asked for one typical number. The job is to pick the one that is honest here.' },
      { text: 'Drop the 950 order and report the mean', why: `Tempting, but deleting data because it is inconvenient hides a real customer. Report the median and mention the large order.` },
    ],
    best: 0,
    summary: 'When a few values are far larger than the rest, the median tells you what is typical and the mean tells you about the total.',
    working: [`Mean = ${orders.reduce((a, b) => a + b, 0)} / ${orders.length} = ${oMean}`, `Median = middle of the sorted values = (31 + 33) / 2 = ${oMed}`],
  },
  {
    id: 'stats-average-of-rates', topic: 'Descriptive stats', level: 2, title: 'Averaging two conversion rates', minutes: 4,
    scenario: `Mobile had ${n(mobU)} visitors and ${mobC} signups (${pc(mobC / mobU)}). Desktop had ${n(deskU)} visitors and ${deskC} signups (${pc(deskC / deskU)}). A teammate says the overall rate is the average of the two, ${pc(naive, 2)}.`,
    question: 'What is the overall signup rate?',
    options: [
      { text: `${pc(naive, 2)}, the average of the two rates`, why: `Tempting because it is quick. But it treats a group of ${n(deskU)} the same as a group of ${n(mobU)}. Desktop is small, yet it gets half the say.` },
      { text: `${pc(real, 2)}, total signups over total visitors`, why: `Right. Add up all signups (${mobC + deskC}) and all visitors (${n(mobU + deskU)}). Each visitor counts once, so the bigger group counts for more.` },
      { text: `${pc(deskC / deskU)}, because desktop converts best`, why: 'The best segment is not the overall rate. It ignores the larger mobile group completely.' },
      { text: 'It cannot be known without the daily numbers', why: 'The totals are enough. Daily numbers would only matter if you wanted a trend.' },
    ],
    best: 1,
    summary: 'Combine counts, not rates. A rate is only meaningful with its denominator.',
    working: [`Naive: (${pc(mobC / mobU)} + ${pc(deskC / deskU)}) / 2 = ${pc(naive, 2)}`, `Correct: (${mobC} + ${deskC}) / (${n(mobU)} + ${n(deskU)}) = ${pc(real, 2)}`],
  },
  {
    id: 'stats-first-read', topic: 'Hypothesis tests', level: 1, title: 'A borderline test result', minutes: 4,
    scenario: `An A/B test ran on ${n(20000)} users per group. Control converted ${pc(t1.p1)} (820 users), the variant ${pc(t1.p2)} (900 users). The two-proportion test gives p ${pv(t1.p)}. The 95% interval for the lift runs from ${pts(t1.ci[0])} to ${pts(t1.ci[1])} percentage points.`,
    question: 'What is the fairest reading?',
    options: [
      { text: 'Not significant, since 0.4 points is a tiny lift', why: `Tempting because the lift looks small. But significance depends on the p-value, and p ${pv(t1.p)} is just under 0.05. Small and significant can go together.` },
      { text: 'Proven: the variant adds exactly 0.4 points', why: 'The 0.4 is the measured gap, not a fixed truth. The interval shows the real lift could be anywhere from about zero to 0.8 points.' },
      { text: `Just significant at 5%, but the lift could be close to zero`, why: `Right. p ${pv(t1.p)} clears 0.05 by a hair, and the interval starts at ${pts(t1.ci[0])}. Say it is promising, name the range, and decide with the cost in mind.` },
      { text: `There is a ${pc(t1.p)} chance the variant is no better`, why: 'A very common misreading. A p-value is about how surprising the data is if there were no difference. It is not the chance that the variant is useless.' },
    ],
    best: 2,
    summary: 'Read the p-value and the interval together. The interval shows how big or small the lift could really be.',
    working: [`z = ${t1.z.toFixed(3)}, p ${pv(t1.p)}`, `Difference = ${pts(t1.diff)} points, 95% interval ${pts(t1.ci[0])} to ${pts(t1.ci[1])} points`],
  },
  {
    id: 'stats-p-value-meaning', topic: 'Hypothesis tests', level: 1, title: 'What a p-value of 0.03 says', minutes: 3,
    scenario: `A new onboarding email: ${n(10000)} users per group, 500 signed up in control and 570 in the variant. The test reports p = ${t2.p.toFixed(2)}.`,
    question: 'Which sentence about that p-value is correct?',
    options: [
      { text: `There is a ${pc(1 - t2.p, 0)} chance the variant really works`, why: 'Tempting, because it flips the number into good news. A p-value does not give the chance that the variant works.' },
      { text: 'If the email did nothing, a gap this big or bigger would show up only about 3 times in 100 tests like this', why: 'Right. That is what a p-value is: how surprising the data would be if there were no real difference.' },
      { text: 'The variant lifts signups by 3 percent', why: 'Mixes up two different numbers. The p-value says nothing about the size of the lift. The gap in rates does.' },
      { text: 'Three percent of users were affected by the email', why: 'The p-value is not about users. It is about how the result compares with pure chance.' },
    ],
    best: 1,
    summary: 'A p-value measures surprise under "no difference". It is not the chance you are right and not the size of the effect.',
    working: [`Rates: ${pc(t2.p1)} and ${pc(t2.p2)}, z = ${t2.z.toFixed(3)}, p = ${t2.p.toFixed(3)}`],
  },
  {
    id: 'stats-interval-zero', topic: 'Hypothesis tests', level: 2, title: 'A lift whose interval touches zero', minutes: 5,
    scenario: `A checkout button test with ${n(20000)} users per group. Control: 1,000 purchases (${pc(t3.p1)}). Variant: 1,080 purchases (${pc(t3.p2)}). The 95% interval for the difference is ${pts(t3.ci[0])} to ${pts(t3.ci[1])} points and p ${pv(t3.p)}. A manager says "it won, ship it."`,
    question: 'What do you tell the manager?',
    options: [
      { text: 'Ship it: the variant has more purchases', why: 'Tempting because the variant did get more purchases. But with this much random wobble, a gap of this size can appear even when the button does nothing.' },
      { text: 'The variant is worse, since the interval has a negative end', why: 'The negative end is just the edge of what is plausible, and it is almost zero. It does not show harm.' },
      { text: 'This test cannot separate the button from chance. It is not a win yet.', why: `Right. The interval runs from ${pts(t3.ci[0])} to ${pts(t3.ci[1])} points, so "no change" is still plausible, and p ${pv(t3.p)} is above 0.05. Report the uncertainty. If the decision needs more precision, plan a new, adequately sized test.` },
      { text: 'Run a different test, since this one failed', why: 'The test did not fail. It gave an honest answer: it is not sure. Switching tests until one wins is how false wins happen.' },
    ],
    best: 2,
    summary: 'If the interval includes zero, the data does not rule out "no effect". Report the range, not just the gap.',
    working: [`Difference = ${pts(t3.diff)} points`, `95% interval = ${pts(t3.ci[0])} to ${pts(t3.ci[1])} points`, `z = ${t3.z.toFixed(3)}, p ${pv(t3.p)}`],
  },
  {
    id: 'stats-sample-size', topic: 'Power and sample size', level: 1, title: 'How long should the test run?', minutes: 5,
    scenario: `Your conversion rate is 4.0%. You want to be able to detect a lift to 4.5%, using the usual settings (5% significance, 80% power). The site gets ${n(perDay)} eligible users a day, split evenly across two groups.`,
    question: 'About how long must the test run?',
    options: [
      { text: 'About 3 days, since 3,000 users is plenty', why: 'Tempting because 3,000 sounds like a lot. At a rate near 4%, that is only about 60 conversions per group per day, too few to see a half-point change in one day.' },
      { text: `About ${days} days, since each group needs about ${n(perArm)} users`, why: `Right. The size formula gives about ${n(perArm)} users per group, ${n(2 * perArm)} in total. At ${n(perDay)} a day that is about ${days} days.` },
      { text: 'Until the result turns significant', why: 'Tempting and common, but stopping when it looks good inflates false wins. Decide the size before you start.' },
      { text: 'One week, because tests always run a week', why: 'A week is a sensible minimum for weekday patterns, but the size comes from the lift you want to detect, not the calendar.' },
    ],
    best: 1,
    summary: 'Size comes from the base rate and the smallest lift you care about. Calculate it before launch.',
    working: [`Per group: ceil((1.96 + 0.84)^2 x (0.04 x 0.96 + 0.045 x 0.955) / 0.005^2) = ${n(perArm)}`, `Total ${n(2 * perArm)} users / ${n(perDay)} a day = ${(2 * perArm / perDay).toFixed(1)}, so ${days} days`],
  },
  {
    id: 'stats-half-effect', topic: 'Power and sample size', level: 2, title: 'Detecting a smaller lift', minutes: 5,
    scenario: `The plan was to detect 4.0% to 4.5%, which needs about ${n(perArm)} users per group. The PM now says the team would also care about a lift to just 4.25%, half as large.`,
    question: 'Roughly how many users per group does the smaller lift need?',
    options: [
      { text: `About half as many, around ${n(Math.round(perArm / 2))}`, why: 'Tempting, because a smaller effect feels cheaper to check. It is the reverse: smaller effects are harder to see.' },
      { text: `About the same, around ${n(perArm)}`, why: 'The size depends strongly on the lift. It does not stay put when the lift changes.' },
      { text: `About four times as many, around ${n(perArmHalf)}`, why: `Right. The gap sits in the denominator squared, so halving the lift needs about four times the users. The formula gives ${n(perArmHalf)}.` },
      { text: 'About twice as many, around ' + n(perArm * 2), why: 'Tempting, because halving suggests doubling. But the lift is squared in the formula, so the cost grows faster.' },
    ],
    best: 2,
    summary: 'Users needed grow with the square of how small the lift is. Halve the lift and you need about four times the traffic.',
    working: [`4.0% to 4.5%: ${n(perArm)} per group`, `4.0% to 4.25%: ${n(perArmHalf)} per group`, `Ratio = ${(perArmHalf / perArm).toFixed(2)}`],
  },
  {
    id: 'stats-small-test', topic: 'Power and sample size', level: 2, title: 'A small test with no result', minutes: 5,
    scenario: `A quick test on ${n(200)} users per group: control had 8 conversions (${pc(8 / 200)}), the variant 11 (${pc(11 / 200)}). The test gives p = ${t4.p.toFixed(2)}. A colleague writes in the report: "the new design has no effect."`,
    question: 'What is the right correction?',
    options: [
      { text: '"No effect" is right: p is far above 0.05', why: 'Tempting, since a large p-value feels like proof of nothing. It only means this small test could not tell.' },
      { text: '"Not enough data to say." The test was too small to see a lift this size.', why: `Right. To detect 4.0% to 5.5% you would need about ${n(need4)} users per group. With 200, even a real lift would usually be missed.` },
      { text: '"The variant is better: 11 is more than 8"', why: 'With counts this small, that gap shows up by luck all the time.' },
      { text: '"The variant is worse because p is large"', why: 'A large p-value does not point either way. It only says the data is not surprising under "no difference".' },
    ],
    best: 1,
    summary: 'No significant result is not the same as no effect. A small test often cannot see an effect that is really there.',
    working: [`z = ${t4.z.toFixed(3)}, p = ${t4.p.toFixed(3)}`, `Needed per group for 4.0% to 5.5%: ${n(need4)}`],
  },
  {
    id: 'stats-many-metrics', topic: 'A/B test pitfalls', level: 3, title: 'One green metric out of twenty', minutes: 6,
    scenario: 'The test dashboard shows 20 metrics: clicks, pages per visit, search use, and so on. The headline metric is flat. One secondary metric, "saved items", has p = 0.04. A designer wants to announce "the new layout increases saves".',
    question: 'How should you treat that result?',
    options: [
      { text: 'Announce it: p is below 0.05', why: 'Tempting, because the rule says p below 0.05 counts. But the rule assumes you ran one test. Here there were twenty.' },
      { text: 'Treat it as a lead to test again, not a finding', why: `Right. With 20 independent tests at the 0.05 level, the chance of at least one false alarm is about ${pc(fw, 0)}, so one green metric is expected even if nothing changed. Run a follow-up test with "saved items" as the planned main metric.` },
      { text: 'Discard the whole test', why: 'Too harsh. The headline result is still valid. Only the one-of-twenty surprise needs care.' },
      { text: 'Lower the bar: call p below 0.10 a win', why: 'This makes false alarms even more likely, not less.' },
    ],
    best: 1,
    summary: 'The more things you check, the more likely one looks special by luck. Pick the main metric before the test starts.',
    working: [`P(at least one false alarm in 20 tests) = 1 - 0.95^20 = ${fw.toFixed(3)}`],
  },
  {
    id: 'stats-srm-split', topic: 'A/B test pitfalls', level: 3, title: 'The split is not 50/50', minutes: 6,
    scenario: `You planned a 50/50 test on 100,000 users. The logs show ${n(52000)} users in control and ${n(48000)} in the variant. The variant's conversion rate looks great. A teammate says "4,000 users is a small gap, the result is fine."`,
    question: 'What is the right call?',
    options: [
      { text: 'The result is fine: 52 and 48 are close enough', why: 'Tempting because the numbers look close. But with 100,000 users, random assignment almost never strays this far from half.' },
      { text: 'Do not trust the result yet. Find out why the split is off.', why: `Right. A split this far from 50/50 gives a chi-square of ${s.chi2.toFixed(0)}, a chance (p ${pv(s.p)}) under a fair split. Something like a bug, a bot filter, or a redirect broke the assignment, and that can fake a win.` },
      { text: 'Use the larger group only, since it has more data', why: 'This does not fix the cause. The missing users in the other group were probably not missing at random.' },
      { text: 'Re-weight the variant to match', why: 'Weighting hides the symptom. If the lost users differ from the rest, you would still compare different kinds of people.' },
    ],
    best: 1,
    summary: 'An uneven split (sample ratio mismatch) means the groups may not be comparable. Fix the cause before you read any result.',
    working: [`Expected 50,000 in each group`, `chi-square = (2,000^2 / 50,000) x 2 = ${s.chi2.toFixed(0)}`, `p ${pv(s.p)}`],
  },
  {
    id: 'stats-peeking', topic: 'A/B test pitfalls', level: 3, title: 'Stopping when it turns green', minutes: 6,
    scenario: `A 14-day test was planned. On day 5 (${n(10000)} users per group so far) control had 400 conversions and the variant 462, p = ${day5.p.toFixed(3)}. The team wants to stop and ship. If it runs the full 14 days (${n(28000)} per group), the totals are 1,120 and 1,198, p = ${day14.p.toFixed(3)}.`,
    question: 'What is the problem with stopping on day 5?',
    options: [
      { text: 'Nothing: p was below 0.05, so it is a win', why: 'Tempting, since the number crossed the line. But the line only works if you look once, at the planned end.' },
      { text: 'Checking every day and stopping at the first green gives many chances to be fooled', why: `Right. The p-value moves around as data arrives. Here it was ${day5.p.toFixed(3)} on day 5 and ${day14.p.toFixed(3)} at the planned end, which is not below 0.05. Stopping early would have shipped a result that did not hold.` },
      { text: 'Day 5 has too few users to compute a p-value', why: 'A p-value can be computed at any size. The problem is the habit of stopping when it looks good.' },
      { text: 'Weekends were missing', why: 'Weekly cycles are a real concern, but they are not the main issue in this scenario.' },
    ],
    best: 1,
    summary: 'Fix the stopping time in advance. If you must look early, use a method built for repeated looks.',
    working: [`Day 5: z = ${day5.z.toFixed(3)}, p = ${day5.p.toFixed(3)}`, `Day 14: z = ${day14.z.toFixed(3)}, p = ${day14.p.toFixed(3)}`],
  },
  {
    id: 'stats-novelty', topic: 'A/B test pitfalls', level: 3, title: 'A lift that fades', minutes: 6,
    scenario: `A redesigned banner. Week 1: control clicked ${pc(w1.p1)}, variant ${pc(w1.p2)} (${n(10000)} users per group, p ${pv(w1.p)}). Week 2, with a new set of users per group: control ${pc(w2.p1)}, variant ${pc(w2.p2)} (p = ${w2.p.toFixed(2)}). The PM wants to put the week 1 lift in the quarterly plan.`,
    question: 'What should you say?',
    options: [
      { text: 'Use week 1: it had the strongest result', why: 'Tempting because it is the biggest number. Picking the best week is a form of cherry-picking.' },
      { text: 'Average the two weeks and use that', why: 'This blends a short-lived effect into the long run. The average still overstates what you will see later.' },
      { text: 'It could be novelty. Use week 2 as the cautious planning case and keep watching.', why: `Right. Users click new things at first. The lift dropped from ${pts(w1.diff)} to ${pts(w2.diff)} points and the second week is no longer clearly different from chance (p = ${w2.p.toFixed(2)}). The pattern is consistent with novelty, but it cannot establish the cause or the lasting effect.` },
      { text: 'Week 2 is noise, so ignore it', why: 'Week 2 had the same number of users as week 1. Ignoring it only because it is less exciting is the wrong way round.' },
    ],
    best: 2,
    summary: 'Check whether a lift persists. If it fades, use a cautious planning assumption and confirm with more data.',
    working: [`Week 1: ${pc(w1.p1)} vs ${pc(w1.p2)}, diff ${pts(w1.diff)} points, p ${pv(w1.p)}`, `Week 2: ${pc(w2.p1)} vs ${pc(w2.p2)}, diff ${pts(w2.diff)} points, p = ${w2.p.toFixed(3)}`],
  },
  {
    id: 'stats-small-lift', topic: 'Ship or not', level: 2, title: 'Significant, but is it big enough?', minutes: 5,
    scenario: `A checkout change on ${n(1000000)} users per group raised purchases from ${pc(t5.p1, 2)} to ${pc(t5.p2, 2)}, with p ${pv(t5.p)}. The interval for the lift is ${pts(t5.ci[0])} to ${pts(t5.ci[1])} points. The team agreed before the test that anything under 0.5 points is not worth the extra upkeep of the new flow.`,
    question: 'Ship or not?',
    options: [
      { text: 'Ship it: the result is highly significant', why: 'Tempting, because the p-value is tiny. But with a million users per group, even a trivial lift gets a tiny p-value. Significant does not mean big.' },
      { text: 'Do not ship on this result: the estimated lift is below the bar', why: `Right. The whole interval (${pts(t5.ci[0])} to ${pts(t5.ci[1])} points) sits below the 0.5 point bar agreed up front. Record it and spend the upkeep elsewhere.` },
      { text: 'Rerun with more users to make it bigger', why: 'More users make the estimate sharper. They do not make the lift bigger.' },
      { text: 'Ship it to half the users', why: 'This only delays the same decision and keeps the upkeep cost.' },
    ],
    best: 1,
    summary: 'Compare the interval with the smallest lift worth having. Statistical significance alone does not make an effect large enough to matter.',
    working: [`Rates: ${pc(t5.p1, 2)} vs ${pc(t5.p2, 2)}, difference ${pts(t5.diff)} points`, `95% interval ${pts(t5.ci[0])} to ${pts(t5.ci[1])} points, p ${pv(t5.p)}`],
  },
  {
    id: 'stats-guardrail', topic: 'Ship or not', level: 3, title: 'The main metric wins, a guardrail slips', minutes: 7,
    scenario: `A redesigned signup page, ${n(50000)} users per group. Signups rose from ${pc(gp.p1)} to ${pc(gp.p2)} (p ${pv(gp.p)}). A guardrail metric, "cancelled within a week", rose from ${pc(gg.p1)} to ${pc(gg.p2)} (p ${pv(gg.p)}). The PM says "the goal metric won, ship."`,
    question: 'What do you recommend?',
    options: [
      { text: 'Ship: the goal metric is what we set out to move', why: 'Tempting because the plan named signups as the goal. But the guardrail exists to catch harm, and it moved the wrong way with a clear result.' },
      { text: 'Hold the launch and find out why people cancel more, then decide on net value', why: `Right. Cancels went from ${pc(gg.p1)} to ${pc(gg.p2)} while signups gained ${pts(gp.diff)} points. Some of the new signups may be low-quality ones. Check who cancels and how much the extra cancels cost before shipping.` },
      { text: 'Ignore the guardrail: it is a secondary metric', why: 'Guardrails are agreed in advance so that a win on the goal cannot hide a loss elsewhere.' },
      { text: 'Ship and fix cancels later', why: 'Tempting, since it keeps momentum. But it spreads a known problem to every user.' },
    ],
    best: 1,
    summary: 'A win on the goal metric does not count if a guardrail gets clearly worse. Understand the trade before shipping.',
    working: [`Signups: ${pc(gp.p1)} vs ${pc(gp.p2)}, z = ${gp.z.toFixed(2)}, p ${pv(gp.p)}`, `Cancels: ${pc(gg.p1)} vs ${pc(gg.p2)}, z = ${gg.z.toFixed(2)}, p ${pv(gg.p)}`],
  },
  {
    id: 'stats-recovery-denominator', topic: 'Descriptive stats', level: 1, title: 'The Monday recovery report', minutes: 3,
    scenario: `In a fictional billing report, ${n(recoveryWeek.mature)} unique subscriptions had a failed renewal with a full seven days of follow-up. Of those, ${n(recoveryWeek.recovered)} paid within seven days and ${n(recoveryWeek.attempts)} automated retries were logged. Another ${n(recoveryWeek.fresh)} failed renewals have not had a full week yet. Count each subscription at its first qualifying failure.`,
    question: 'What should Finance report as the 7-day recovery rate?',
    options: [
      { text: `${pc(recoveryWeek.recovered / recoveryWeek.attempts)}. Divide by all retry attempts.`, why: 'A subscription can produce several attempts, and some pay manually. This mixes two different units and does not measure the share of subscriptions recovered.' },
      { text: `${pc(recoveryWeek.recovered / recoveryWeek.mature)}. Divide by failed subscriptions observed for all 7 days.`, why: 'Right. Count each eligible subscription once, include those that never retried, and use the same seven-day observation window for everyone.' },
      { text: `${pc(recoveryWeek.recovered / (recoveryWeek.mature + recoveryWeek.fresh))}. Include newer failures too.`, why: 'This puts newer failures in the denominator before they have had a fair chance to pay. Their status is still incomplete, not necessarily unrecovered.' },
      { text: 'Count only subscriptions with at least one retry', why: 'This leaves out eligible subscriptions that were never reached or paid manually. The report is about the whole failed cohort, not only automated retry traffic.' },
    ],
    best: 1,
    summary: 'Count subscriptions with the same follow-up window. An attempt log measures a different thing.',
    working: [`${n(recoveryWeek.recovered)} paid by day 7 ÷ ${n(recoveryWeek.mature)} failed subscriptions with all 7 days observed = ${pc(recoveryWeek.recovered / recoveryWeek.mature)}`],
  },
  {
    id: 'stats-recovery-guardrail', topic: 'Ship or not', level: 2, title: 'Should we expand payment retries?', minutes: 5,
    scenario: `For a fictional trial, ${n(recoveryTrial.size)} failed subscriptions were randomized per arm, at the first failure, with seven full days observed for each. Paid: ${n(recoveryTrial.recovered[0])} on current cadence and ${n(recoveryTrial.recovered[1])} on new cadence. Complained at least once: ${recoveryTrial.complained[0]} and ${recoveryTrial.complained[1]}. The recovery lift interval is ${ciText(recoveryLift)} and the complaint lift interval is ${ciText(complaintLift)} (both 95%). Before launch the team required at least +${pts(recoveryTrial.minimum)} points in recovery, with no more than +${pts(recoveryTrial.maxExtraComplaints)} points in complaints. Use the full intervals to assess these limits.`,
    question: 'What should the team do with the new retry schedule?',
    options: [
      { text: 'Roll it out: the recovery interval clears the minimum', why: 'The recovery result meets its threshold, but that is only one of the two pre-agreed launch conditions.' },
      { text: 'Roll out only to people who did not complain in the trial', why: 'Complaint status is only known after exposure. Selecting customers based on a result of treatment does not establish a safe audience for a rollout.' },
      { text: 'Hold the rollout. Investigate complaints and retest.', why: `Right. Recovery clears the minimum, but even the lower end of the complaint lift (${pts(complaintLift.ci[0])} points) exceeds the permitted increase of ${pts(recoveryTrial.maxExtraComplaints)} points. Both conditions matter.` },
      { text: 'Run the same trial for longer until complaint significance disappears', why: 'The planned trial already produced a decision. Adding users until a result looks better changes the test rule without addressing the customer problem.' },
    ],
    best: 2,
    summary: 'A stronger recovery rate cannot override a customer harm limit set before the trial.',
    working: [
      `Recovery: ${pc(recoveryLift.p1)} → ${pc(recoveryLift.p2)}; +${pts(recoveryLift.diff)} points, 95% interval ${ciText(recoveryLift)}.`,
      `Complaints: ${pc(complaintLift.p1)} → ${pc(complaintLift.p2)}; +${pts(complaintLift.diff)} points, 95% interval ${ciText(complaintLift)}.`,
    ],
  },
  {
    id: 'stats-recovery-unit', topic: 'A/B test pitfalls', level: 3, title: 'A retry metric looks too good', minutes: 6,
    scenario: `A fictional follow-up compares a lighter retry cadence with the current cadence. ${n(recoveryPilot.size)} eligible subscriptions per arm were randomized at the first failed renewal; each account has one eligible subscription, seven days of follow-up, and at most one successful payment. Each payment was logged as a successful attempt. Current: ${n(recoveryPilot.recovered[0])} paid after ${n(recoveryPilot.attempts[0])} logged attempts. Lighter cadence: ${n(recoveryPilot.recovered[1])} paid after ${n(recoveryPilot.attempts[1])} attempts. The retry policy itself changes how many attempts get logged. The 95% interval per assigned subscription is ${ciText(pilotLift)}.`,
    question: `The dashboard says a ${attemptRates[0]} → ${attemptRates[1]} win per attempt. What do you tell the launch team?`,
    options: [
      { text: 'Ship: the per-attempt increase is our experiment lift', why: 'The policy changes the number of tries. A smaller denominator can make the per-attempt rate climb even if the subscription recovery rate barely moves.' },
      { text: 'Make both groups have the same number of attempts by dropping excess retries', why: 'Trimming attempts does not recreate random assignment and can remove harder-to-recover subscriptions or their later successful payments.' },
      { text: 'Use subscriptions, but ship because more of them paid', why: `This uses the right unit, but the 95% interval (${ciText(pilotLift)}) includes no lift. The point estimate is not enough to establish a recovery win.` },
      { text: 'Report recovery per assigned subscription. Don’t call this a recovery win.', why: `Right. Recovery is ${pc(pilotLift.p1)} vs ${pc(pilotLift.p2)} and the 95% interval includes zero. Attempts can describe operational load, but they are created by treatment and several can belong to the same subscription; they are not independent experiment units.` },
    ],
    best: 3,
    summary: 'Use the randomized unit for the causal comparison. Track attempts separately to understand the operational cost of the policy.',
    working: [
      `Current: ${n(recoveryPilot.recovered[0])}/${n(recoveryPilot.size)} = ${pc(pilotLift.p1)}; lighter: ${n(recoveryPilot.recovered[1])}/${n(recoveryPilot.size)} = ${pc(pilotLift.p2)}.`,
      `Recovery difference: +${pts(pilotLift.diff)} points; 95% interval ${ciText(pilotLift)}.`,
      `Operational volume: ${(recoveryPilot.attempts[0] / recoveryPilot.size).toFixed(2)} vs ${(recoveryPilot.attempts[1] / recoveryPilot.size).toFixed(2)} attempts per assigned subscription.`,
    ],
  },
]

interface StudyTable {
  caption: string
  labels: readonly string[]
  rows: readonly (readonly string[])[]
}
interface StudyInterval { lower: number; estimate: number; upper: number; threshold?: number; label?: string; limit?: string }
interface RecoveryLesson {
  chapter: string
  stakeholder: string
  request: string
  helpLabel: string
  helpSteps?: readonly string[]
  reasoning: string
  supported: string
  uncertain: string
  next: string
}
export interface StatsBrief {
  context: string
  hint: string
  table?: StudyTable
  values?: readonly number[]
  interval?: StudyInterval
  secondInterval?: StudyInterval
  cohort?: { complete: number; open: number }
  lesson?: RecoveryLesson
}
const conversion = (...rows: string[][]): StudyTable =>
  ({ caption: 'Conversion by group', labels: ['Group', 'Users', 'Converted', 'Rate'], rows })
const arm = (name: string, converted: number, users: number, digits = 1) =>
  [name, n(users), n(converted), pc(converted / users, digits)]
const difference = (test: ReturnType<typeof twoProp>, threshold?: number): StudyInterval =>
  ({ lower: test.ci[0] * 100, estimate: test.diff * 100, upper: test.ci[1] * 100, threshold })

// Same fixtures and formulas as the original scenarios, without recalculating user responses.
export const statsBriefs: Record<string, StatsBrief> = {
  'stats-mean-vs-median': {
    context: 'Finance wants one number for what a typical order looks like.',
    values: orders,
    hint: 'Think about what would happen to each statistic if only the largest order doubled.',
  },
  'stats-average-of-rates': {
    context: `A teammate says the overall signup rate is ${pc(naive, 2)}, the average of the two rates.`,
    table: conversion(arm('Mobile', mobC, mobU), arm('Desktop', deskC, deskU)),
    hint: 'Do the two groups contain the same number of people? Think about what the overall denominator should count.',
  },
  'stats-first-read': {
    context: `The two-proportion test reports p ${pv(t1.p)}. Use the conversion rates and the 95% interval together.`,
    table: conversion(arm('Control', 820, 20000), arm('Variant', 900, 20000)),
    interval: difference(t1),
    hint: 'Separate two questions: does the result clear the statistical threshold, and how large could the change be?',
  },
  'stats-p-value-meaning': {
    context: `A new onboarding email is tested. The team reports p = ${t2.p.toFixed(2)}.`,
    table: conversion(arm('Control', 500, 10000), arm('Variant', 570, 10000)),
    hint: 'Ask which world the probability statement starts in: no effect, or a known effect.',
  },
  'stats-interval-zero': {
    context: `A checkout button test reports p ${pv(t3.p)}. A manager sees more purchases and wants to ship.`,
    table: { ...conversion(arm('Control', 1000, 20000), arm('Variant', 1080, 20000)), caption: 'Purchases by group' },
    interval: difference(t3),
    hint: 'On a lift scale, what does zero represent? Check where the interval sits relative to it.',
  },
  'stats-sample-size': {
    context: 'Estimate the number of days the team should plan before seeing the test results.',
    table: { caption: 'Planning assumptions', labels: ['Input', 'Value'], rows: [
      ['Baseline → target', '4.0% → 4.5%'], ['Significance / power', '5% / 80%'], ['Eligible users/day', `${n(perDay)}, split evenly`],
    ] },
    hint: 'A sample-size plan gives users per group. How would you turn that into days for the whole test?',
  },
  'stats-half-effect': {
    context: 'The PM wants to detect a smaller lift without changing significance or power.',
    table: { caption: 'The original and revised goals', labels: ['Goal', 'Rates', 'Users per group'], rows: [
      ['Original', '4.0% → 4.5%', n(perArm)], ['Revised', '4.0% → 4.25%', 'To estimate'],
    ] },
    hint: 'Look at the size of the gap, not just the new target rate. How does that gap enter the sample-size formula?',
  },
  'stats-small-test': {
    context: `A colleague writes “the design has no effect” after a short test reports p = ${t4.p.toFixed(2)}.`,
    table: conversion(arm('Control', 8, 200), arm('Variant', 11, 200)),
    hint: 'If a change were real, would a test with only a handful of conversions reliably pick it up?',
  },
  'stats-many-metrics': {
    context: 'Across 20 measured outcomes, the main metric stayed flat. Only “saved items,” a secondary metric, reported p = 0.04. A teammate wants to announce that the new layout increases saves.',
    hint: 'Imagine running the same “is this unusual?” check twenty times, even when nothing has changed.',
  },
  'stats-srm-split': {
    context: 'The variant seems to convert well. A teammate says the split is close enough to the planned 50/50.',
    table: { caption: 'User assignment', labels: ['Group', 'Planned', 'Observed'], rows: [
      ['Control', n(50000), n(52000)], ['Variant', n(50000), n(48000)],
    ] },
    hint: 'Think about how surprising the difference would be with 100,000 randomly assigned users, not just how the percentages look.',
  },
  'stats-peeking': {
    context: 'A 14-day test was planned. The team wanted to stop and ship on day 5. These are the cumulative results.',
    table: { caption: 'Conversion counts at each checkpoint', labels: ['Checkpoint', 'Users / arm', 'Control', 'Variant', 'p'], rows: [
      ['Day 5', n(10000), n(400), n(462), day5.p.toFixed(3)],
      ['Day 14', n(28000), n(1120), n(1198), day14.p.toFixed(3)],
    ] },
    hint: 'Would the usual rule behave the same if you applied it once, or every day and took the first win?',
  },
  'stats-novelty': {
    context: 'A redesigned banner had 10,000 users per group each week, with new users in week 2. The PM wants to base the quarterly plan on week 1.',
    table: { caption: 'Click rates by week', labels: ['Week', 'Control', 'Variant', 'p'], rows: [
      ['1', pc(w1.p1), pc(w1.p2), pv(w1.p)], ['2', pc(w2.p1), pc(w2.p2), pv(w2.p)],
    ] },
    hint: 'Compare the gaps in each week, not just the two variant rates. What does the second gap tell you about using the first as a forecast?',
  },
  'stats-small-lift': {
    context: `The checkout test reports p ${pv(t5.p)}. The team agreed that a lift under 0.5 percentage points would not justify extra upkeep.`,
    table: { ...conversion(arm('Control', 50000, 1000000, 2), arm('Variant', 51500, 1000000, 2)), caption: 'Purchases by group' },
    interval: difference(t5, .5),
    hint: 'Compare the full interval with the team’s minimum worthwhile lift, not only with zero.',
  },
  'stats-guardrail': {
    context: 'A signup page was tested on 50,000 users per group. The PM wants to ship because signups improved.',
    table: { caption: 'Rates among users assigned to each group', labels: ['Metric', 'Control', 'Variant', 'p'], rows: [
      ['Signups', pc(gp.p1), pc(gp.p2), pv(gp.p)], ['Cancelled in a week', pc(gg.p1), pc(gg.p2), pv(gg.p)],
    ] },
    hint: 'What harm was the team trying to detect with the second metric? Is that harm relevant to a launch decision?',
  },
  'stats-recovery-denominator': {
    context: 'Fictional billing case. Count from the first failed renewal. Paid by day 7 counts as recovered, whether the payment was automatic or manual.',
    table: { caption: 'Monday billing export', labels: ['Count', 'Total'], rows: [
      ['Failures with all 7 days observed', n(recoveryWeek.mature)],
      ['Of those, paid by day 7', n(recoveryWeek.recovered)],
      ['Automated retries for that group', n(recoveryWeek.attempts)],
      ['Failures still in their 7-day window', n(recoveryWeek.fresh)],
    ] },
    cohort: { complete: recoveryWeek.mature, open: recoveryWeek.fresh },
    hint: 'Same idea, different setting: a store measures orders delivered within 24 hours. The unit is orders, not warehouse scans.',
    lesson: {
      chapter: '01 · Define the metric',
      stakeholder: 'Finance lead · Monday',
      request: 'We set next week’s billing target today. What share of failed subscriptions got paid within seven days?',
      helpLabel: 'See a worked example',
      helpSteps: [
        'Start with 50 shipped orders that have all had 24 hours to arrive. Eight newer orders are still in their window.',
        'Fourteen of those 50 arrived in time. The delivery rate is 14 ÷ 50 = 28%.',
        'The warehouse logged 72 scans. An order can be scanned more than once, so scans do not go in the denominator.',
      ],
      reasoning: 'Which count belongs below the fraction, and why?',
      supported: `${n(recoveryWeek.recovered)} of ${n(recoveryWeek.mature)} subscriptions recovered within seven days (${pc(recoveryWeek.recovered / recoveryWeek.mature)}).`,
      uncertain: 'How many of the newer failures will recover. The report also cannot tell whether retries caused payment.',
      next: 'Report the completed cohort and show the still-open cohort separately. Add it to the rate after day 7.',
    },
  },
  'stats-recovery-guardrail': {
    context: `Fictional randomized trial: ${n(recoveryTrial.size)} per group, followed for seven days. The minimum and cap were set before the trial.`,
    table: { caption: 'Raw seven-day counts', labels: ['By day 7', 'Current', 'New'], rows: [
      ['Paid', n(recoveryTrial.recovered[0]), n(recoveryTrial.recovered[1])],
      ['Complained', n(recoveryTrial.complained[0]), n(recoveryTrial.complained[1])],
    ] },
    interval: { ...difference(recoveryLift, recoveryTrial.minimum * 100), label: 'Recovery lift', limit: 'minimum' },
    secondInterval: { ...difference(complaintLift, recoveryTrial.maxExtraComplaints * 100), label: 'Complaint increase', limit: 'maximum' },
    hint: 'Two promises were made before the trial. Read each range against its own limit.',
    lesson: {
      chapter: '02 · Read the trial',
      stakeholder: 'Support lead · Rollout review',
      request: 'Billing wants to expand the retry schedule tomorrow. More subscriptions paid, but Support saw more billing complaints. Have we met both launch conditions?',
      helpLabel: 'Open the decision checklist',
      helpSteps: [
        'Is the lower end of the recovery range at or above the minimum gain?',
        'Is the upper end of the complaint range at or below the cap?',
        'If just one condition passes, does the agreement permit expansion?',
      ],
      reasoning: 'Which outcome and boundary decide whether you expand?',
      supported: `Recovery clears its ${pts(recoveryTrial.minimum)}-point minimum. Even the low end of the complaint range (${pts(complaintLift.ci[0])} points) exceeds the ${pts(recoveryTrial.maxExtraComplaints)}-point cap.`,
      uncertain: 'Which part of the schedule caused the complaints. The trial varied the whole schedule, not each timing change separately.',
      next: 'Hold expansion. Read the complaint reasons alongside retry timing, then test a revised schedule against the same two limits.',
    },
  },
  'stats-recovery-unit': {
    context: 'Fictional follow-up. One failed subscription per account was assigned before retries and followed for seven days. A recovered subscription had one successful attempt.',
    table: { caption: 'Seven-day trial totals', labels: ['Count', 'Current', 'Lighter'], rows: [
      ['Assigned subscriptions', n(recoveryPilot.size), n(recoveryPilot.size)],
      ['Logged attempts', n(recoveryPilot.attempts[0]), n(recoveryPilot.attempts[1])],
      ['Subscriptions paid', n(recoveryPilot.recovered[0]), n(recoveryPilot.recovered[1])],
    ] },
    interval: { ...difference(pilotLift), label: 'Recovery per assigned subscription' },
    hint: 'Which column could the schedule change even if the same subscriptions eventually pay?',
    lesson: {
      chapter: '03 · Audit the follow-up',
      stakeholder: 'Product lead · Executive readout',
      request: 'The lighter schedule’s dashboard shows a jump per attempt. Can I call it a recovery win in the launch brief?',
      helpLabel: 'Get one nudge',
      reasoning: 'What would you replace the headline with, and why?',
      supported: `${attemptRates[0]} → ${attemptRates[1]} per attempt and fewer attempts. Recovery per assigned subscription moved from ${pc(pilotLift.p1)} to ${pc(pilotLift.p2)}, with a 95% interval spanning zero.`,
      uncertain: 'Whether the lighter schedule improves recovery. Attempts are generated by the policy and repeated within subscriptions; the attempt rate is not the randomized comparison.',
      next: 'Replace the headline with recovery per assigned subscription and its interval. Report attempts per subscription separately and check complaints before expansion.',
    },
  },
}
