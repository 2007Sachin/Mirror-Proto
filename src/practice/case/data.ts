import type { Database } from 'sql.js'
import type { Level } from '../types'

export interface Pick { id: string; text: string; why: string }
export interface Rec extends Pick { kind: 'best' | 'tempting' | 'harmful' }
export interface CaseTeaching {
  frame: string; inspect: string; compare: string; recommend: string; hint: string; starter: string; memo: string
  analogy?: string
  exhibit?: { label: string; current: number; recent: number }[]
}
export interface CaseDef {
  id: string; topic: string; level: Level; title: string; minutes: number
  from: string; brief: string
  tables: { name: string; columns: string[] }[]
  seed: () => string
  causes: Pick[]; cause: string // id of the real cause
  recs: Rec[]
  debrief: { cause: string; queries: { label: string; sql: string }[]; strong: string }
  /** A query that reveals the cause, and a check on its rows. Used by the test. */
  proof: { sql: string; ok: (rows: unknown[][]) => boolean }
  teaching?: CaseTeaching
}

// Small deterministic wobble so the data looks messy but never changes between runs.
const wob = (i: number, k: number, amp: number) => ((i * 7 + k * 13 + i * k) % 11 - 5) / 5 * amp
const ins = (table: string, rows: (string | number)[][]) => rows.map(r => `INSERT INTO ${table} VALUES (${r.map(v => (typeof v === 'string' ? `'${v}'` : v)).join(', ')});`).join('\n')
const date = (d: number) => new Date(Date.UTC(2025, 2, d)).toISOString().slice(0, 10) // day 1 = 2025-03-01

// ---- Case 1: signups dropped. Android build 4.2 (rolled out on day 8) barely converts. ----
function signupsSeed(): string {
  const base: Record<string, number> = { 'web-organic': 60, 'web-paid': 40, 'web-referral': 20, 'ios-organic': 50, 'ios-paid': 30, 'ios-referral': 15, 'android-organic': 50, 'android-paid': 30, 'android-referral': 15 }
  const rows: (string | number)[][] = []
  for (let d = 1; d <= 14; d++) {
    Object.entries(base).forEach(([key, b], k) => {
      const [device, channel] = key.split('-')
      const visits = (v: number) => Math.round(v * 10 * (1 + wob(d, k, 0.06)))
      const rate = (r: number) => r * (1 + wob(d + 3, k, 0.05))
      const add = (version: string, share: number, r: number) => {
        const v = visits(b * share)
        rows.push([date(d), channel, device, version, v, Math.round(v * rate(r))])
      }
      if (device === 'android') {
        if (d < 8) add('4.1', 1, 0.1)
        else { add('4.1', 0.55, 0.1); add('4.2', 0.45, 0.01) } // build 4.2 shipped on day 8
      } else add(device === 'ios' ? '5.0' : 'web', 1, 0.1)
    })
  }
  return `CREATE TABLE signups (day TEXT, channel TEXT, device TEXT, app_version TEXT, visits INTEGER, signups INTEGER);\n${ins('signups', rows)}`
}

// ---- Case 2: checkout conversion fell. Mobile web payments break on day 8; traffic is up (a decoy). ----
function funnelSeed(): string {
  const steps = ['view_product', 'add_to_cart', 'begin_checkout', 'add_payment', 'purchase']
  const rows: (string | number)[][] = []
  const dev = { desktop: [4000, .12, .62, .82, .86], mweb: [5000, .10, .55, .78, .85], app: [2000, .15, .65, .85, .88] } as const
  for (let d = 1; d <= 14; d++) {
    Object.entries(dev).forEach(([device, p], k) => {
      let u = Math.round(p[0] * (device === 'mweb' && d >= 8 ? 1.12 : 1) * (1 + wob(d, k, 0.05)))
      rows.push([date(d), device, steps[0], u])
      for (let s = 1; s < 5; s++) {
        let r = p[s] * (1 + wob(d + s, k, 0.03))
        if (device === 'mweb' && d >= 8 && s === 4) r = 0.38 * (1 + wob(d, s, 0.05)) // payment step regressed
        u = Math.round(u * r)
        rows.push([date(d), device, steps[s], u])
      }
    })
  }
  return `CREATE TABLE funnel_daily (day TEXT, device TEXT, step TEXT, users INTEGER);\n${ins('funnel_daily', rows)}`
}

// ---- Case 3: A/B test. Headline lift is positive, Android regresses and crashes. ----
function abSeed(): string {
  const rows: (string | number)[][] = [
    ['control', 'web', 20000, 800, 40], ['control', 'ios', 15000, 600, 30], ['control', 'android', 15000, 600, 45],
    ['treatment', 'web', 20000, 1000, 35], ['treatment', 'ios', 15000, 700, 28], ['treatment', 'android', 15000, 480, 900],
  ]
  return `CREATE TABLE ab_results (variant TEXT, platform TEXT, users INTEGER, purchases INTEGER, crashed_users INTEGER);\n${ins('ab_results', rows)}`
}

// ---- Case 4: a retry pilot ran more attempts, but completed wallet recoveries fell. ----
function renewalRetrySeed(): string {
  const invoices: (string | number)[][] = []
  const attempts: (string | number)[][] = []
  for (const policy of ['current', 'pilot']) {
    for (const method of ['saved_card', 'digital_wallet']) {
      const recovered = policy === 'pilot' && method === 'digital_wallet' ? 7 : 12
      for (let n = 1; n <= 25; n++) {
        const invoice = `${policy}-${method}-${n}`
        const mature = n <= 20
        const day = mature ? '2026-12-10' : '2026-12-13'
        invoices.push([invoice, policy, method, `${day} 00:00:00`])
        attempts.push([invoice, 1, `${day} 06:00:00`, 'failed'])
        if (mature && n <= recovered) {
          attempts.push([invoice, 2, '2026-12-11 06:00:00', 'succeeded'])
        } else {
          attempts.push([invoice, 2, `${day} 12:00:00`, 'failed'])
          if (policy === 'pilot') {
            attempts.push([invoice, 3, `${day} 18:00:00`, 'failed'])
            if (mature) attempts.push([invoice, 4, '2026-12-12 08:00:00', n % 3 === 0 ? 'succeeded' : 'failed'])
          }
        }
      }
    }
  }
  return [
    'CREATE TABLE failed_invoices (invoice_id TEXT PRIMARY KEY, retry_policy TEXT, payment_method TEXT, first_failed_at TEXT);',
    'CREATE TABLE retry_attempts (invoice_id TEXT, retry_number INTEGER, attempted_at TEXT, result TEXT, PRIMARY KEY (invoice_id, retry_number));',
    ins('failed_invoices', invoices),
    ins('retry_attempts', attempts),
  ].join('\n')
}

const renewalRecoveryByMethod = `WITH mature AS (
  SELECT invoice_id, retry_policy, payment_method, first_failed_at
  FROM failed_invoices
  WHERE datetime(first_failed_at, '+48 hours') <= '2026-12-14 00:00:00'
), recovery AS (
  SELECT m.*,
    EXISTS (
      SELECT 1 FROM retry_attempts a
      WHERE a.invoice_id = m.invoice_id
        AND a.result = 'succeeded'
        AND a.attempted_at > m.first_failed_at
        AND a.attempted_at <= datetime(m.first_failed_at, '+48 hours')
    ) AS recovered
  FROM mature m
)
SELECT payment_method, retry_policy, COUNT(*) AS eligible_invoices,
       SUM(recovered) AS recovered_invoices,
       ROUND(100.0 * AVG(recovered), 1) AS recovered_pct
FROM recovery
GROUP BY payment_method, retry_policy
ORDER BY payment_method, retry_policy`

const trialExhibit = [
  { label: 'Started a trial', current: 100, recent: 100 },
  { label: 'Reached setup', current: 80, recent: 80 },
  { label: 'Opened first report', current: 64, recent: 40 },
]
const trialProof = "SELECT step, earlier, recent FROM trial_steps ORDER BY step_order"

const segmentRows = [
  ['existing', 'new_account', 20, 8], ['pilot', 'new_account', 80, 36],
  ['existing', 'returning_account', 80, 64], ['pilot', 'returning_account', 20, 17],
]
const segmentProof = `SELECT account_type, flow, SUM(eligible) AS eligible, SUM(restored) AS restored,
  ROUND(100.0 * SUM(restored)/SUM(eligible), 1) AS restored_pct
FROM recovery_cohorts
GROUP BY account_type, flow
ORDER BY account_type, flow`

export const cases: CaseDef[] = [
  {
    id: 'case-signups-drop', topic: 'Metric drop', level: 2, title: 'Signups dropped this week', minutes: 15,
    from: 'Head of Growth',
    brief: 'Signups dropped sharply week over week. Marketing says it is seasonal and nothing to worry about. I need to know by end of day: what happened, and what do we do?',
    tables: [{ name: 'signups', columns: ['day (2025-03-01 to 2025-03-14)', 'channel (organic, paid, referral)', 'device (web, ios, android)', 'app_version', 'visits', 'signups'] }],
    seed: signupsSeed,
    causes: [
      { id: 'season', text: 'A seasonal dip, as marketing says', why: 'Tempting, but a seasonal dip would lower every device and channel a little. Here most segments are flat.' },
      { id: 'paid', text: 'The paid channel was paused or cut', why: 'A very common cause, but paid visits look the same in both weeks. Nothing was cut.' },
      { id: 'android', text: 'The new Android build (4.2) is not converting visitors into signups', why: 'Right. From 8 March, Android visitors on version 4.2 sign up at a tiny fraction of the usual rate, while 4.1 and every other device stay normal.' },
      { id: 'ios', text: 'iOS users are leaving for a competitor', why: 'Nothing in the iOS rows moved. Naming a competitor without data in hand is a story, not a finding.' },
    ],
    cause: 'android',
    recs: [
      { id: 'a', kind: 'best', text: 'Tell the stakeholder the Android 4.2 build is the cause. Ask engineering to check the signup screen and roll back or hotfix, then re-measure the rate for 4.2.', why: 'Right. It names the cause, the owner, the fix and how you will confirm it worked.' },
      { id: 'b', kind: 'tempting', text: 'Agree it is seasonal, and review again next week.', why: 'Tempting because it is the easy story and nobody has to act. But the data points to one broken segment, and every day of waiting loses signups.' },
      { id: 'c', kind: 'harmful', text: 'Raise paid marketing spend across all devices to win signups back.', why: 'Harmful. It sends more visitors into the broken Android flow and burns budget without fixing the cause.' },
    ],
    debrief: {
      cause: 'Android build 4.2 rolled out on 8 March. Visitors on that build sign up at about one tenth of the normal rate. All other segments are flat.',
      queries: [
        { label: 'Weekly total, to confirm the drop', sql: "SELECT CASE WHEN day < '2025-03-08' THEN 'week 1' ELSE 'week 2' END AS week, SUM(signups) AS signups FROM signups GROUP BY 1" },
        { label: 'Signup rate by device and version, this week', sql: "SELECT device, app_version, SUM(visits) AS visits, SUM(signups) AS signups, ROUND(SUM(signups) * 1.0 / SUM(visits), 3) AS rate FROM signups WHERE day >= '2025-03-08' GROUP BY 1, 2 ORDER BY rate" },
      ],
      strong: 'A strong answer confirms the size of the drop, splits it by channel, device and version, finds the one segment whose rate collapsed, names the likely cause (build 4.2), says what you are not sure of (why the build fails), proposes a fix and says how you will check it worked.',
    },
    proof: {
      sql: "SELECT device, app_version, SUM(signups) * 1.0 / SUM(visits) AS rate FROM signups WHERE day >= '2025-03-08' GROUP BY 1, 2 ORDER BY rate LIMIT 2",
      ok: rows => rows[0][0] === 'android' && rows[0][1] === '4.2' && (rows[0][2] as number) < 0.02 && (rows[1][2] as number) > 0.07,
    },
  },
  {
    id: 'case-checkout-funnel', topic: 'Funnel analysis', level: 3, title: 'Checkout conversion fell', minutes: 18,
    from: 'Head of Product',
    brief: 'Fewer people are buying since last week, even though traffic is up. The team thinks visitors are just browsing more. Where in the checkout are we losing people?',
    tables: [{ name: 'funnel_daily', columns: ['day (2025-03-01 to 2025-03-14)', 'device (desktop, mweb, app)', "step ('view_product', 'add_to_cart', 'begin_checkout', 'add_payment', 'purchase')", 'users (distinct users who reached the step that day)'] }],
    seed: funnelSeed,
    causes: [
      { id: 'browse', text: 'More casual browsers, so the rate looks lower', why: 'Tempting and partly true that traffic is up, but the early steps (view to cart to checkout) convert as before. Browsers do not explain a drop at the last step.' },
      { id: 'cart', text: 'Add-to-cart is broken on all devices', why: 'The add-to-cart rate is steady in both weeks on every device.' },
      { id: 'pay', text: 'The payment step on mobile web stopped completing', why: 'Right. On mobile web, users who add payment details now complete the purchase far less often. Desktop and the app are normal.' },
      { id: 'price', text: 'A price increase scared people off', why: 'A price rise would hit the early steps and all devices, not one step on one device. There is also no price data here to say so.' },
    ],
    cause: 'pay',
    recs: [
      { id: 'a', kind: 'best', text: 'Tell them the add-payment to purchase step on mobile web regressed from the 8th. Ask engineering to check the payment form and recent releases for mobile web, and track that step daily.', why: 'Right. It points at one step on one device and a clear next action.' },
      { id: 'b', kind: 'tempting', text: 'Run a discount campaign to lift overall conversion.', why: 'Tempting because it feels like action. But it costs margin and leaves a broken payment step in place.' },
      { id: 'c', kind: 'harmful', text: 'Redesign the whole checkout flow next quarter.', why: 'Harmful. It spends months on a flow that is only broken at one step, and meanwhile mobile web keeps losing orders.' },
    ],
    debrief: {
      cause: 'From 8 March the step from add_payment to purchase on mobile web completes far less often. Other steps and devices did not move.',
      queries: [
        { label: 'Step counts by device, this week', sql: "SELECT device, step, SUM(users) AS users FROM funnel_daily WHERE day >= '2025-03-08' GROUP BY 1, 2 ORDER BY device, users DESC" },
        { label: 'Payment to purchase rate, by device and week', sql: "SELECT device, CASE WHEN day < '2025-03-08' THEN 'week 1' ELSE 'week 2' END AS week, ROUND(SUM(CASE WHEN step = 'purchase' THEN users END) * 1.0 / SUM(CASE WHEN step = 'add_payment' THEN users END), 2) AS pay_to_buy FROM funnel_daily GROUP BY 1, 2" },
      ],
      strong: 'A strong answer builds the funnel by device, compares step-to-step rates across weeks, shows that only one step on one device changed, rules out the browsing story, and asks for a technical check of that step.',
    },
    proof: {
      sql: "SELECT device, SUM(CASE WHEN step = 'purchase' THEN users END) * 1.0 / SUM(CASE WHEN step = 'add_payment' THEN users END) AS r FROM funnel_daily WHERE day >= '2025-03-08' GROUP BY 1 ORDER BY r LIMIT 2",
      ok: rows => rows[0][0] === 'mweb' && (rows[0][1] as number) < 0.45 && (rows[1][1] as number) > 0.78,
    },
  },
  {
    id: 'case-ab-android', topic: 'A/B decision', level: 3, title: 'The test won, but should we ship?', minutes: 15,
    from: 'Product Manager',
    brief: 'The new purchase flow beat control overall. I would like to ship it to everyone this afternoon. Anything I should know first?',
    tables: [{ name: 'ab_results', columns: ['variant (control, treatment)', 'platform (web, ios, android)', 'users', 'purchases', 'crashed_users'] }],
    seed: abSeed,
    causes: [
      { id: 'fine', text: 'It is a clean win everywhere', why: 'Tempting because the headline is positive. The split by platform tells a different story.' },
      { id: 'android', text: 'Android is worse and crashes more under the new flow, hidden by gains on web', why: 'Right. Web and iOS improved, but Android purchases fell and crashed users jumped about twenty times over.' },
      { id: 'noise', text: 'The overall lift is just noise', why: 'The overall lift is clear with this many users. The issue is where it came from, not whether it is random.' },
      { id: 'ios', text: 'iOS is the weak segment', why: 'iOS improved a little. Check the table before blaming a segment.' },
    ],
    cause: 'android',
    recs: [
      { id: 'a', kind: 'best', text: 'Do not ship to Android yet. Ship to web and iOS if the team agrees, and ask engineering to fix the Android crash first, then retest.', why: 'Right. It keeps the real gains, protects Android users and names the next step.' },
      { id: 'b', kind: 'tempting', text: 'Ship to everyone: the overall result is positive.', why: 'Tempting because the headline is a win. But a good total can hide a segment that is clearly worse, and here that segment also crashes.' },
      { id: 'c', kind: 'harmful', text: 'Throw the test out and keep the old flow everywhere.', why: 'Harmful. It throws away real gains on web and iOS because of one fixable problem.' },
    ],
    debrief: {
      cause: 'On Android the new flow lowers purchases and about 900 users crashed, compared with about 45 in control. Web and iOS gained, which lifts the total.',
      queries: [
        { label: 'Headline by variant', sql: 'SELECT variant, SUM(users) AS users, SUM(purchases) AS purchases, ROUND(SUM(purchases) * 1.0 / SUM(users), 4) AS rate FROM ab_results GROUP BY 1' },
        { label: 'By platform', sql: 'SELECT platform, variant, users, purchases, ROUND(purchases * 1.0 / users, 4) AS rate, crashed_users FROM ab_results ORDER BY platform, variant' },
      ],
      strong: 'A strong answer reports the headline, then splits by platform before agreeing to ship, spots that Android is worse and crashing, recommends a split rollout and a fix, and says how you would retest.',
    },
    proof: {
      sql: "SELECT platform, MAX(CASE WHEN variant = 'treatment' THEN purchases * 1.0 / users END) - MAX(CASE WHEN variant = 'control' THEN purchases * 1.0 / users END) AS lift FROM ab_results GROUP BY 1 ORDER BY lift LIMIT 1",
      ok: rows => rows[0][0] === 'android' && (rows[0][1] as number) < -0.005,
    },
  },
  {
    id: 'case-trial-first-value', topic: 'Funnel analysis', level: 1, title: 'Where did trial users get stuck?', minutes: 7,
    from: 'Maya, the onboarding lead at LedgerLane',
    brief: 'Trial users need to connect sample data before opening their first report. Fewer are reaching that report this week. Support has one engineer for tomorrow’s fix. Tell me by 4 pm which part to investigate first.',
    tables: [{ name: 'trial_steps', columns: ['step_order', 'step', 'earlier (people)', 'recent (people)'] }],
    seed: () => 'CREATE TABLE trial_steps (step_order INTEGER PRIMARY KEY, step TEXT, earlier INTEGER, recent INTEGER);'
      + ins('trial_steps', trialExhibit.map((x, n) => [n + 1, x.label, x.current, x.recent])),
    causes: [
      { id: 'acquisition', text: 'Fewer people began a trial', why: 'Both groups started with 100 people.' },
      { id: 'setup', text: 'The biggest change is after reaching setup and before opening the first report', why: '80 people reached setup in both groups. The report count then fell from 64 to 40.' },
      { id: 'setup-start', text: 'Fewer trial users reached setup', why: 'Both groups had 80 people reach setup.' },
      { id: 'bug', text: 'The counts prove the data connector is broken', why: 'The counts show where the drop occurred, not which specific action or defect caused it.' },
    ],
    cause: 'setup',
    recs: [
      { id: 'replay', kind: 'best', text: 'Watch recent setup sessions and check errors from setup to the first report before changing the flow.', why: 'This sends the engineer to the part of the journey where the numbers diverge and leaves room for several explanations.' },
      { id: 'redesign', kind: 'tempting', text: 'Rebuild the trial signup screen this week.', why: 'Trial starts are flat. You would use the engineer before checking the part that changed.' },
      { id: 'growth', kind: 'harmful', text: 'Buy more trial signups and leave onboarding unchanged.', why: 'This spends acquisition budget without checking why fewer trial users get their first report.' },
    ],
    debrief: {
      cause: 'Setup-to-report completion fell from 64/80 to 40/80. The same number started and reached setup. The table does not explain why the later step changed.',
      queries: [{ label: 'Read the same exhibit in SQLite', sql: trialProof }],
      strong: '“Maya, use tomorrow’s engineer to inspect the path from setup to the first report. Completion fell from 64/80 to 40/80, while trial starts and setup entries stayed flat. We don’t know whether the connector, guidance, or reporting changed. First reproduce the flow and compare the setup errors with last week.”',
    },
    proof: { sql: trialProof, ok: rows => JSON.stringify(rows) === JSON.stringify(trialExhibit.map(x => [x.label, x.current, x.recent])) },
    teaching: {
      frame: 'Find the step that needs one engineer first.', inspect: 'Read each row in order. The exhibit counts people, not events.',
      compare: 'For each step, compare how many reached it with how many came from the previous step.',
      recommend: 'Name the first place to investigate and a quick check that would explain the change.',
      analogy: 'If 10 people reach a checkout screen on both days, but 8 buy on Monday and 5 buy on Tuesday, the changed step is checkout completion. Compare 8/10 to 5/10; the counts alone do not explain why.',
      hint: 'Start by checking which rows did not change. You can solve this without SQL.',
      starter: 'I would inspect the step from ___ to ___. The count changed from ___ to ___. Next I would check ___.',
      memo: '“Maya, inspect the path from setup to the first report before changing signup. Completion fell from 64/80 to 40/80, while the earlier steps stayed flat. The counts don’t explain the cause. I’d reproduce the setup flow tomorrow and compare error logs with last week.”',
      exhibit: trialExhibit,
    },
  },
  {
    id: 'case-recovery-segments', topic: 'Funnel analysis', level: 2, title: 'The recovery pilot looks worse. Is it?', minutes: 12,
    from: 'Maya, now running subscription recovery',
    brief: 'A clearer payment-update page is in pilot. Finance sees fewer accounts restored overall and wants to pull it at the 11 am review. The flow was assigned by invitation window, not random draw. Compare like accounts before recommending what we should do this week.',
    tables: [{ name: 'recovery_cohorts', columns: ['flow (existing, pilot)', 'account_type (new_account, returning_account)', 'eligible (accounts with a full seven days)', 'restored (accounts restored within seven days)'] }],
    seed: () => 'CREATE TABLE recovery_cohorts (flow TEXT, account_type TEXT, eligible INTEGER, restored INTEGER, PRIMARY KEY(flow, account_type));'
      + ins('recovery_cohorts', segmentRows),
    causes: [
      { id: 'universal', text: 'The pilot has lower recovery in every account type', why: 'The overall rate is lower, but rates within both account types are numerically higher in the pilot.' },
      { id: 'composition', text: 'The comparison changes when we separate new and returning accounts', why: 'The pilot contains proportionally more new accounts, which recover less often. Within similar account types the raw pilot rates go in the other direction.' },
      { id: 'random', text: 'The pilot has proved the page improves recovery', why: 'Assignment was not random, and some groups are small. The segment comparison is descriptive, not a causal result.' },
      { id: 'exposure', text: 'The pilot group is too small to compare because fewer accounts were invited', why: 'Both groups include 100 fully observed accounts. The difference is which types make up each group.' },
    ],
    cause: 'composition',
    recs: [
      { id: 'trial', kind: 'best', text: 'Keep the pilot limited and compare both flows with random assignment within each account type.', why: 'Holding expansion while improving the comparison gives a defensible answer without assuming either a win or harm from the headline.' },
      { id: 'undo', kind: 'tempting', text: 'Roll back solely because 53 accounts recovered versus 72.', why: 'The totals are true but compare different mixes of account types. Check the support and error guardrails before making a rollback decision.' },
      { id: 'ship', kind: 'harmful', text: 'Ship to everyone because the pilot rates are higher within both groups.', why: 'That commits all accounts on an observational comparison with small cohorts. A balanced trial can distinguish the page from other differences.' },
    ],
    debrief: {
      cause: 'Overall: 53/100 in pilot versus 72/100 existing. Within new accounts: 36/80 versus 8/20. Within returning accounts: 17/20 versus 64/80. The pilot has many more new accounts, so the headline and within-type comparisons tell different stories.',
      queries: [
        { label: 'Compare total recovery by flow', sql: 'SELECT flow, SUM(eligible) AS eligible, SUM(restored) AS restored FROM recovery_cohorts GROUP BY flow ORDER BY flow' },
        { label: 'Compare recovery rates within each account type', sql: segmentProof },
      ],
      strong: '“Keep the pilot limited. The apparent loss changes direction within both account types, and the pilot has a larger share of new accounts. These are small, nonrandom groups. Randomise future eligible accounts within type, follow both flows for seven days, and watch payment errors and support contacts.”',
    },
    proof: { sql: segmentProof, ok: rows => JSON.stringify(rows) === JSON.stringify([
      ['new_account', 'existing', 20, 8, 40], ['new_account', 'pilot', 80, 36, 45],
      ['returning_account', 'existing', 80, 64, 80], ['returning_account', 'pilot', 20, 17, 85],
    ]) },
    teaching: {
      frame: 'Decide whether the 11 am headline justifies a rollback.', inspect: 'Identify which rows share the same account type and follow-up window.',
      compare: 'Does the story stay the same if you use one denominator per account type?',
      recommend: 'Say what you can decide today and what would make the next comparison fair.',
      hint: 'Summarise restored accounts and eligible accounts by flow first; then add account type to the same grouping.',
      starter: 'Overall ___. Within comparable groups ___. Since assignment ___, I recommend ___ and would measure ___.',
      memo: '“Maya, keep the pilot limited rather than rolling it back on the headline. Pilot recovery is 53/100 overall, but its rate is numerically higher within both account types. Pilot contains more new accounts, and invitation window is not random assignment. Next, assign accounts randomly within each type and compare seven-day recovery and support contacts.”',
    },
  },
  {
    id: 'case-subscription-retries', topic: 'Funnel analysis', level: 3, title: 'More retries, fewer renewals?', minutes: 18,
    from: 'Maya, the billing product lead at LedgerLane',
    brief: 'Finance wants to expand the retry pilot at tomorrow’s 10 am review: more payment attempts are running, but support is getting repeat-debit concerns. Decide whether to expand, hold, or roll back. The snapshot is 14 December 2026, 00:00 UTC. Finance defines recovery as a successful retry within 48 hours of the first failure.',
    tables: [
      { name: 'failed_invoices', columns: ['invoice_id (one row per failed invoice)', 'retry_policy (current, pilot)', 'payment_method (saved_card, digital_wallet)', 'first_failed_at (UTC)'] },
      { name: 'retry_attempts', columns: ['invoice_id', 'retry_number', 'attempted_at (UTC)', 'result (failed, succeeded)'] },
    ],
    seed: renewalRetrySeed,
    causes: [
      { id: 'volume', text: 'More retry attempts mean more invoices were recovered within 48 hours', why: 'An invoice can generate several retry attempts. The attempt count is not an invoice recovery count.' },
      { id: 'wallet', text: 'Wallet invoices recover less often within 48 hours in the pilot, while saved cards are unchanged', why: 'Wallet recovery is 7/20 with the pilot and 12/20 with the current policy. Saved cards recover 12/20 under either policy.' },
      { id: 'cards', text: 'Saved cards are the only affected payment method', why: 'The saved-card recovery rate is the same for both policies (12/20). The measured gap is in digital wallets.' },
      { id: 'young', text: 'The gap disappears once we exclude invoices less than 48 hours old', why: 'Excluding those invoices gives a fair recovery window, but the gap still appears among eligible wallet invoices.' },
    ],
    cause: 'wallet',
    recs: [
      { id: 'hold', kind: 'best', text: 'Hold the wallet rollout. Check provider and failure-code mix, then compare policies on a fresh cohort with a full 48-hour window.', why: 'This protects the observed weak segment without assuming the retry policy caused the gap. Watch repeat attempts and delayed recovery before expanding.' },
      { id: 'expand', kind: 'tempting', text: 'Expand the pilot to every payment method because the team made more attempts.', why: 'Attempt volume measures activity, not recovery. Expanding now risks more failed attempts for wallet invoices.' },
      { id: 'hammer', kind: 'harmful', text: 'Retry every failed wallet payment more often until an attempt succeeds.', why: 'Unlimited repeats can annoy subscribers or add processing cost; the current data cannot tell you that more attempts caused recovery.' },
    ],
    debrief: {
      cause: 'The pilot generated more retries but recovered 7/20 eligible wallet invoices within 48 hours versus 12/20 under the current policy. Saved cards were 12/20 for both. The wallet gap is a reason to hold expansion, not proof that the schedule caused it.',
      queries: [
        { label: 'Measure 48-hour recovery once per eligible invoice', sql: renewalRecoveryByMethod },
        { label: 'Compare attempt volume with invoice count in the same 48-hour window', sql: `SELECT i.retry_policy, COUNT(*) AS retry_attempts,
  COUNT(DISTINCT i.invoice_id) AS invoices
FROM failed_invoices i JOIN retry_attempts a USING (invoice_id)
WHERE datetime(i.first_failed_at, '+48 hours') <= '2026-12-14 00:00:00'
  AND a.attempted_at > i.first_failed_at
  AND a.attempted_at <= datetime(i.first_failed_at, '+48 hours')
GROUP BY i.retry_policy ORDER BY i.retry_policy` },
      ],
      strong: '“The wallet pilot recovered 7/20 eligible invoices in 48 hours, versus 12/20 under the current policy. Hold wallet expansion and check provider mix and failure codes. Compare fresh cohorts with the same follow-up window, and monitor attempts per invoice and late recoveries.” Say invoices, not customers: the tables cannot de-duplicate subscribers or prove causation.',
    },
    teaching: {
      frame: 'Separate the rollout decision from a claim about what caused any change.',
      inspect: 'Check the grain of both tables and decide which invoices can enter the comparison at the snapshot.',
      compare: 'Choose a like-for-like comparison and a check on whether more retries is a useful signal.',
      recommend: 'Give a reversible action, what is still unknown, and how you would reopen the decision.',
      hint: 'An attempt is not the unit of recovery. Ask whether every invoice had the same chance to be observed.',
      starter: 'I would ___ now. Within ___, the comparison was ___. This does not establish ___. I would revisit after checking ___.',
      memo: '“Maya, hold wallet expansion before tomorrow’s review. Among fully observed invoices, the pilot recovered 7/20 wallet invoices within 48 hours versus 12/20 on the current policy; saved cards were 12/20 in both. The pilot made more attempts, not more recoveries. We lack provider and failure-code data, and the cohorts may differ. Check those first, then compare fresh cohorts with identical windows and track repeated attempts, later successes and repeat-debit contacts.”',
    },
    proof: {
      sql: renewalRecoveryByMethod,
      ok: rows => JSON.stringify(rows) === JSON.stringify([
        ['digital_wallet', 'current', 20, 12, 60], ['digital_wallet', 'pilot', 20, 7, 35],
        ['saved_card', 'current', 20, 12, 60], ['saved_card', 'pilot', 20, 12, 60],
      ]),
    },
  },
]

export async function createCaseDb(id: string, locate?: () => string): Promise<Database> {
  const c = cases.find(x => x.id === id)
  if (!c) throw new Error('Unknown case')
  const { loadSql } = await import('../../pages/target/sqlEngine') // lazy: keeps sql.js out of the catalog bundle
  const SQL = await loadSql(locate)
  const db = new SQL.Database()
  db.run(c.seed())
  return db
}
