import type { TeachingLesson } from './teachingTypes'

export const decisionLessons: Record<string, TeachingLesson> = {
  'stats-recovery-denominator': {
    goal: 'Pick the denominator before calculating a rate.',
    strategy: ['Name the unit being judged.', 'Set one observation window for the whole eligible cohort.'],
    selfExplain: 'Why would a metric per payment attempt change when someone retries three times instead of once?',
    transfer: {
      scenario: 'A tutor sends résumé feedback. Of 80 drafts sent a full week ago, 32 were revised within seven days. Another 20 went out yesterday; some learners opened the email several times.',
      question: 'What is the week-one revision rate for the mature cohort?',
      choices: ['32 / 100, because all 100 received feedback.', '32 / 80, because each of these drafts had a full seven-day window.', '32 divided by the total number of email opens.'],
      correct: 1,
      reason: 'The unit is one draft, and the window is seven days. Use the 80 eligible drafts, not recent arrivals or repeated opens. 32 / 80 equals 40%.',
    },
  },
  'stats-recovery-guardrail': {
    goal: 'Make a launch decision using both benefit and guardrails.',
    strategy: ['Read the full interval against each threshold.', 'Do not treat “not proven harmful” as “demonstrated safe.”'],
    selfExplain: 'How could an experiment pass its primary metric but still fail the launch rule?',
    transfer: {
      scenario: 'A grocery app tests a checkout shortcut. Conversion lift is +1.2 to +1.8 percentage points; the launch minimum is +1.0. Refund lift is +0.1 to +0.4 points; the refund cap is +0.2. These are the prespecified confidence intervals and both conditions must pass.',
      question: 'What can the team conclude right now?',
      choices: ['Ship: the conversion interval clears the launch minimum.', 'Reject: the shortcut has been shown to increase refunds beyond the cap.', 'Hold: the benefit clears its minimum, but the refund interval has not demonstrated the cap is met.'],
      correct: 2,
      reason: 'The refund interval extends above the cap but also includes values below it. That is inconclusive on safety, not proof of exceeding the cap. Hold under the agreed rule.',
    },
  },
  'stats-recovery-unit': {
    goal: 'Keep a comparison anchored to the unit randomized.',
    strategy: ['Ask whether the treatment created the rows you are counting.', 'Use the randomized unit for impact, and the event rate separately for operational load.'],
    selfExplain: 'Why can fewer retries raise the per-attempt success rate even if recovery per assigned subscription barely moves?',
    transfer: {
      scenario: 'A search assistant is randomized by learner account. It asks fewer follow-up queries. Helpful ratings per query rise, but the share of assigned accounts that finish a task is unchanged.',
      question: 'Which comparison should the product team use for task completion?',
      choices: ['Tasks completed per assigned account; report queries per account separately.', 'Helpful ratings per query, because there are more query rows than accounts.', 'Exclude people with more than one query so both groups look comparable.'],
      correct: 0,
      reason: 'Account assignment is independent of the later number of queries. The assistant creates or removes query rows, so a query-level denominator answers a different question.',
    },
  },
  'case-trial-first-value': {
    goal: 'Locate the step where the customer journey changed.',
    strategy: ['Start from the outcome the stakeholder wants people to complete.', 'For each step, compare completions with the number of people who reached it.'],
    selfExplain: 'Which step changed, and what would you check before naming a cause?',
    transfer: {
      scenario: 'In a budgeting app, 100 new users entered onboarding in both weeks. In each week, 70 finished the tutorial. First categorized budgets fell from 49 to 28.',
      question: 'Which step should the onboarding lead investigate first?',
      choices: ['Getting users into onboarding, because every account begins there.', 'From finishing the tutorial to completing a first budget: 49/70 fell to 28/70.', 'Tutorial completion: the numbers prove there is a bug in the tutorial.'],
      correct: 1,
      reason: 'Entry and tutorial completions were flat. The gap emerged after the tutorial, before a first budget. The rates show where to look, not what caused the gap.',
    },
  },
  'case-recovery-segments': {
    goal: 'Separate a change in group mix from a change inside groups.',
    strategy: ['Check the overall rate, then compare the same eligible groups.', 'Check who makes up each group before treating an average as a change in the experience.'],
    selfExplain: 'Why can the headline fall when both like-for-like groups improve?',
    transfer: {
      scenario: 'A job board pilots a new application form. Returning users completed 36/60 applications with the old form and 14/20 with the pilot. New users completed 6/20 with the old form and 24/60 with the pilot. The overall rate fell from 42/80 to 38/80. The groups were not randomized.',
      question: 'What is the strongest takeaway?',
      choices: ['The pilot hurt both groups because the overall completion rate fell.', 'The new form caused higher completion, so ship it to everyone today.', 'Both groups improved, but the pilot had more lower-converting new users. Check assignment before claiming causality.'],
      correct: 2,
      reason: 'Returning completion moved from 60% to 70%, and new-user completion moved from 30% to 40%. The mix changed toward lower baseline completion. This explains the arithmetic, not what the form caused.',
    },
  },
  'case-subscription-retries': {
    goal: 'Turn a segmented observation into a careful recommendation.',
    strategy: ['Compare eligible groups on the same window.', 'Propose a decision and one check that could change it.'],
    selfExplain: 'What finding supports holding wallet expansion, and what would you need before saying the retry policy caused it?',
    transfer: {
      scenario: 'A help desk pilot touches more tickets. Within 24 hours, fewer urgent tickets are resolved, while low-priority results stay flat. Urgent ticket complexity may also have changed between the pilot and comparison weeks.',
      question: 'What do you tell the operations lead?',
      choices: ['Hold expansion for urgent tickets, check case mix, and compare a fresh cohort with equal follow-up.', 'Expand the pilot because ticket touches increased.', 'Tell the team that the routing policy caused the decline and must be removed everywhere.'],
      correct: 0,
      reason: 'The observed harm is concentrated, so hold that part of the rollout. More touches do not imply more resolutions. Complexity may differ, so the observed gap does not establish causation.',
    },
  },
}
