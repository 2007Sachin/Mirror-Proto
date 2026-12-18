import type { SqlProblem } from './problems'
import { T } from './topics'

export const subscriptionTables = [
  { name: 'billing_invoices', columns: ['id (invoice ID)', 'account_id', 'method', 'cohort'] },
  { name: 'billing_events', columns: ['delivery_id', 'event_id (stable across replays)', 'invoice_id', 'event_type', 'event_at (UTC)'] },
]

export const subscriptionSeed = `
  CREATE TABLE billing_invoices (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, method TEXT NOT NULL, cohort TEXT NOT NULL);
  INSERT INTO billing_invoices VALUES
     ('I01','A01','wallet','control'), ('I02','A02','wallet','control'),
     ('I03','A03','wallet','pilot'), ('I04','A03','wallet','pilot'),
     ('I05','A05','card','control'), ('I06','A06','card','control'),
     ('I07','A07','card','pilot'), ('I08','A08','card','pilot'),
     ('I09','A09','wallet','pilot'), ('I10','A10','card','control'),
     ('I11','A11','wallet','control'), ('I12','A12','card','pilot');
  CREATE TABLE billing_events (
    delivery_id INTEGER PRIMARY KEY, event_id TEXT NOT NULL,
    invoice_id TEXT NOT NULL REFERENCES billing_invoices(id), event_type TEXT NOT NULL, event_at TEXT NOT NULL
  );
  INSERT INTO billing_events VALUES
    (1,'F01','I01','payment_failed','2026-11-01 10:00:00'),
    (2,'F01','I01','payment_failed','2026-11-01 10:00:00'),
    (3,'P01','I01','payment_succeeded','2026-11-02 09:00:00'),
    (4,'F02','I02','payment_failed','2026-11-01 10:00:00'),
    (5,'P02','I02','payment_succeeded','2026-11-03 10:01:00'),
    (6,'P02','I02','payment_succeeded','2026-11-03 10:01:00'),
    (7,'F03','I03','payment_failed','2026-11-01 10:00:00'),
    (8,'P03','I03','payment_succeeded','2026-11-03 10:00:00'),
    (9,'F04','I04','payment_failed','2026-11-02 07:00:00'),
    (10,'P04','I04','payment_succeeded','2026-11-02 07:00:00'),
    (11,'P05','I05','payment_succeeded','2026-11-01 09:00:00'),
    (12,'F05','I05','payment_failed','2026-11-01 10:00:00'),
    (13,'F06','I06','payment_failed','2026-11-03 10:00:00'),
    (14,'P06','I06','payment_succeeded','2026-11-04 10:00:00'),
    (15,'F07','I07','payment_failed','2026-11-03 10:00:00'),
    (16,'P07','I07','payment_succeeded','2026-11-03 13:00:00'),
    (17,'P07','I07','payment_succeeded','2026-11-03 13:00:00'),
    (18,'F08','I08','payment_failed','2026-11-04 09:00:00'),
    (19,'F09','I09','payment_failed','2026-11-07 09:00:00'),
    (20,'P09','I09','payment_succeeded','2026-11-07 11:00:00'),
    (21,'P10','I10','payment_succeeded','2026-11-01 12:00:00'),
    (22,'F11','I11','payment_failed','2026-10-31 13:00:00'),
    (23,'P11','I11','payment_succeeded','2026-11-03 13:00:00'),
    (24,'F12','I12','payment_failed','2026-11-06 12:00:00'),
    (25,'P12','I12','payment_succeeded','2026-11-08 12:00:01');
`

const firstFailure = `SELECT invoice_id, MIN(event_at) AS failed_at
  FROM billing_events WHERE event_type='payment_failed' GROUP BY invoice_id`

export const subscriptionProblems: SqlProblem[] = [
  {
    id: 'sql-subscription-failed-invoices', topic: T.b2, level: 1, title: 'Which invoices failed this week?', minutes: 4,
    scenario: 'Support needs one ticket per affected invoice. The same event can be delivered more than once.',
    prompt: 'List each distinct invoice ID with a payment failure from 1 November 2026 through 3 November 2026 (UTC). Sort by invoice ID.',
    output: 'invoice_id, sorted by invoice ID', tables: ['billing_events'],
    hint: 'Filter event_type and the date range first. Return invoice_id once even if it appears in several delivery rows.',
    explain: 'A delivery is not an invoice. A half-open date range includes the whole third day, and DISTINCT keeps one row per invoice.',
    edgeCases: ['October 31 and November 4 are outside the window', 'A replay of a failure must not add an invoice'],
    solution: `SELECT DISTINCT invoice_id FROM billing_events
      WHERE event_type='payment_failed' AND event_at >= '2026-11-01' AND event_at < '2026-11-04'
      ORDER BY invoice_id`, ordered: true,
  },
  {
    id: 'sql-subscription-method-recovery', topic: T.p8, level: 2, title: 'Count recoveries without counting retries', minutes: 8,
    scenario: 'Finance wants to compare payment methods for the early November failure cohort, not add up callback rows.',
    prompt: 'Use invoices whose first-ever failure in this dataset falls on 1–3 November 2026 (UTC). By payment method, count eligible invoices and invoices with a success strictly after their first failure and on or before 8 November 2026 at 12:00:00 UTC. This question has no 48-hour limit. Sort by payment method.',
    output: 'method, failed_invoices, recovered_invoices', tables: ['billing_invoices', 'billing_events'],
    hint: 'Reduce failures to one row per invoice. For each invoice, use EXISTS to check for any qualifying success.',
    explain: 'Start from invoices, not successful events. This keeps failures with no later success in the denominator and avoids multiplying successes from replayed events.',
    edgeCases: ['An invoice with a pre-failure success is not necessarily recovered', 'Success at the failure timestamp is not strictly later', 'Keep unrecovered invoices in failed_invoices'],
    solution: `WITH first_failure AS (${firstFailure})
      SELECT i.method, COUNT(*) AS failed_invoices, SUM(EXISTS (
        SELECT 1 FROM billing_events e WHERE e.invoice_id=i.id AND e.event_type='payment_succeeded'
          AND e.event_at > f.failed_at AND e.event_at <= '2026-11-08 12:00:00'
      )) AS recovered_invoices
      FROM first_failure f JOIN billing_invoices i ON i.id=f.invoice_id
      WHERE f.failed_at >= '2026-11-01' AND f.failed_at < '2026-11-04'
      GROUP BY i.method ORDER BY i.method`, ordered: true,
  },
  {
    id: 'sql-subscription-matured-cohorts', topic: T.a16, level: 3, title: 'Compare 48-hour recovery without bias', minutes: 14,
    scenario: 'The pilot shows more successful attempts. Check whether more invoices recovered when both groups had the same time to recover.',
    prompt: 'At the report cutoff (8 November 2026 12:00:00 UTC), take invoices whose first failure was on or after 1 November and whose full 48-hour window has elapsed. By cohort and payment method, report eligible invoices, recovered within 48 hours, and recovery rate as a decimal rounded to 3 places. Success must be strictly after the first failure and may be exactly at +48 hours. Sort by cohort then method.',
    output: 'cohort, method, eligible_invoices, recovered_invoices, recovery_rate', tables: ['billing_invoices','billing_events'],
    hint: 'First create one row per invoice with a failure timestamp and window end. Filter on maturity before grouping; mark recovery with EXISTS to ignore replayed deliveries.',
    explain: 'Equal observation windows avoid counting newly failed invoices as misses. A higher cohort rate is descriptive here; it does not prove the retry strategy caused the difference.',
    edgeCases: ['Include a cohort whose observation window ends exactly at the cutoff', 'A success one second beyond the window is too late', 'Keep zero-recovery groups', 'Two invoices on one account are still two invoices'],
    solution: `WITH first_failure AS (${firstFailure}),
      observations AS (
        SELECT i.id, i.cohort, i.method, f.failed_at, datetime(f.failed_at,'+48 hours') AS window_end
        FROM first_failure f JOIN billing_invoices i ON i.id=f.invoice_id
        WHERE f.failed_at >= '2026-11-01' AND datetime(f.failed_at,'+48 hours') <= '2026-11-08 12:00:00'
      ), outcomes AS (
        SELECT o.cohort, o.method, EXISTS (SELECT 1 FROM billing_events e
          WHERE e.invoice_id=o.id AND e.event_type='payment_succeeded'
            AND e.event_at > o.failed_at AND e.event_at <= o.window_end) AS recovered
        FROM observations o
      ) SELECT cohort, method, COUNT(*) AS eligible_invoices, SUM(recovered) AS recovered_invoices,
        ROUND(1.0 * SUM(recovered) / COUNT(*),3) AS recovery_rate
      FROM outcomes GROUP BY cohort,method ORDER BY cohort,method`, ordered: true,
  },
]
