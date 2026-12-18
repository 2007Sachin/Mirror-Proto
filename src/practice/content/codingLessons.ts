import type { TeachingLesson } from './teachingTypes'

// Original exercises following IES What Works Clearinghouse recommendations 2, 5 and 7:
// worked examples with fading support, retrieval practice and explanatory questions.
// https://ies.ed.gov/ncee/WWC/PracticeGuide/1
export const codingLessons: Record<string, TeachingLesson> = {
  'sql-subscription-failed-invoices': {
    goal: 'Find the entities that had an event, even when the log repeats it.',
    strategy: [
      'Decide what one result row represents before choosing columns.',
      'Keep the relevant event type and use the start of the following day as an exclusive upper bound.',
      'Return just the identifier, remove duplicates, and sort.',
    ],
    example: {
      prompt: 'List the device IDs that went offline on May 2. The log has D2 offline at 23:59 twice, D1 online at noon, and D3 offline at midnight on May 3.',
      walkthrough: 'Keep offline rows at or after May 2 00:00 and before May 3 00:00. Both D2 rows pass. Select DISTINCT device_id so the answer is one row: D2.',
    },
    selfExplain: 'Why can adding the event timestamp to SELECT DISTINCT bring back multiple rows for the same invoice?',
    transfer: {
      scenario: 'The matching rows in a building log are A at 09:00, A at 09:05, and B at 10:00. The report needs one row per affected door.',
      question: 'Which selection gives the report exactly the rows it needs?',
      choices: ['DISTINCT door_id, logged_at', 'DISTINCT door_id', 'door_id ordered by logged_at'],
      correct: 1,
      reason: 'DISTINCT compares everything selected. The timestamps differ, so including them keeps both A rows; selecting only door_id yields A and B.',
    },
  },
  'sql-subscription-method-recovery': {
    goal: 'Measure a later outcome without losing entities that never reach it.',
    strategy: [
      'Find each invoice’s first failure using its full history before filtering the cohort.',
      'Keep one row per eligible invoice and ask whether any strictly later success exists by the cutoff.',
      'Group those invoice rows by method and count both the full group and the successes.',
    ],
    selfExplain: 'Why would an inner join to the raw success rows risk changing both the denominator and the recovery count?',
    transfer: {
      scenario: 'Six applicants were invited. Two booked an interview after their invite; one produced three booking callbacks. A third booked only before their invite.',
      question: 'How many invited applicants booked after invitation, out of how many invited?',
      choices: ['2 out of 6', '4 out of 6', '3 out of 6'],
      correct: 0,
      reason: 'Count each invited applicant once, regardless of callback count or whether they book. A booking before an invitation does not satisfy the timing rule.',
    },
  },
  'sql-subscription-matured-cohorts': {
    goal: 'Compare cohorts using the same opportunity to reach an outcome.',
    strategy: [
      'Build a row per invoice with its first failure and the end of its observation window.',
      'Include only windows that end by the reporting cutoff; mark each eligible outcome within its own window.',
      'Aggregate the eligible and recovered counts before dividing. Keep groups with zero recoveries.',
    ],
    selfExplain: 'What direction could the comparison shift if one group has more newly failed invoices and you treat all of them as misses?',
    transfer: {
      scenario: 'Two signup flows are being compared for seven-day activation. Most signups in the new flow are two days old; in the old flow they are more than a week old.',
      question: 'Which comparison gives both groups the same opportunity to activate?',
      choices: [
        'Count everyone and treat users who have not activated yet as misses.',
        'Use only signups with at least seven days of follow-up in each flow; count activation within each signup’s first seven days.',
        'Include any user who has already activated and exclude only users who are still waiting.',
      ],
      correct: 1,
      reason: 'Require a complete observation window for everyone, regardless of outcome. Counting recent signups as misses or selectively keeping early wins skews the comparison.',
    },
  },
  'python-subscription-outcomes': {
    goal: 'Turn messy status values into a count with dependable keys.',
    strategy: [
      'Start with zero for every required output category.',
      'Check that a value is text before removing whitespace and lowercasing it.',
      'Increment only categories the report is meant to include.',
    ],
    example: {
      prompt: 'Count "open" and "closed" in task statuses [" OPEN ", None, "parked", "Open"].',
      walkthrough: 'Start with {"open": 0, "closed": 0}. Both text variants normalize to "open". Skip None and the unrecognized "parked". Return {"open": 2, "closed": 0}.',
    },
    selfExplain: 'Why check the value’s type before calling a string method, and why return a zero total rather than omitting that key?',
    transfer: {
      scenario: 'A lab counts only "pass" and "fail". The import gives [" PASS ", 1, "pending"], and the dashboard expects both count fields.',
      question: 'What should the cleaned summary contain?',
      choices: [
        '{"pass": 1, "fail": 2}',
        '{"pass": 1}',
        '{"pass": 1, "fail": 0}',
      ],
      correct: 2,
      reason: 'Only the text value " PASS " matches after normalization. Neither 1 nor "pending" is a failure, and the dashboard still expects the fail field.',
    },
  },
  'python-subscription-replayed-retries': {
    goal: 'Track a change in state without counting replayed events as new activity.',
    strategy: [
      'Validate rows before reserving their event IDs, then process each valid ID once.',
      'Remember which invoices have failed so far; only a later paid event can mark one as recovered.',
      'Keep recovered IDs unique and sort them when returning the result.',
    ],
    selfExplain: 'What would you misclassify if you kept only two sets, one for invoices that ever failed and one for invoices that ever paid, and intersected them?',
    transfer: {
      scenario: 'A support ticket counts as reopened only when a reopen event follows a close. In order: A reopens (e1), B closes (e2), A closes (e3), A’s e1 is replayed, B reopens (e4).',
      question: 'After dropping replays, which tickets count as reopened?',
      choices: ['A and B', 'B only', 'A only'],
      correct: 1,
      reason: 'A’s only genuine reopen came before its close. Its replay adds no activity. B has a distinct reopen after its close.',
    },
  },
  'python-subscription-cohort-reconciliation': {
    goal: 'Reconstruct who belongs in a cohort and what state they were in at a cutoff.',
    strategy: [
      'Keep first valid deliveries before applying the cutoff; sort retained events with a deterministic tie-breaker.',
      'Track the first qualifying event separately from the latest observable state.',
      'Use the first event to decide membership and the latest state to choose exactly one output bucket.',
    ],
    selfExplain: 'Why can sorting before deduplicating choose the wrong event when two deliveries share an ID but disagree about the day?',
    transfer: {
      scenario: 'A warehouse reports damaged shipments. Shipment A is first damaged on day 2, repaired on day 4, damaged again on day 5, and repaired on day 7. Membership uses first damage on days 1–3; state is reported at the end of day 5.',
      question: 'How should the report classify shipment A?',
      choices: ['In the cohort and still damaged', 'In the cohort and repaired', 'Outside the cohort because its latest damage was on day 5'],
      correct: 0,
      reason: 'Day 2 determines membership. Day 5 is the latest state available at the report cutoff, so the later repair cannot change this report.',
    },
  },
}
