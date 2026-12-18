# Practice Lab: a living content library

**Goal:** Candidates can learn a skill, apply it to plausible analyst work, and tell what to improve. Adding more questions is not the same as improving coverage.

## Start with a catalog, not a generator

The existing bank is useful for fundamentals. It already had 508 SQL items, including concepts and advanced patterns, alongside 11 Python, 14 Stats and three cases. The immediate gap is not raw SQL volume. It is finding the right level and working through believable decisions using realistic data.

The Practice library keeps the older exercises available by track, difficulty and search. It features one reviewed pack at a time. No account data or production customer information is part of these packs.

| Tier | What changes | Example from the subscription-recovery pack |
| --- | --- | --- |
| Beginner | One skill, clear inputs and expected shape. | List affected invoices once, even if a webhook is replayed. |
| Intermediate | Combine two ideas and document the denominator or data grain. | Separate failed from recovered invoices by payment method; don't count delivery rows. |
| Advanced | Add incomplete observation, an edge condition and a decision. | Compare mature 48-hour cohorts and decide whether to expand the wallet retry pilot. |

The first pack now links twelve exercises: one Beginner, Intermediate and Advanced exercise each in SQL, Python, Stats and Case Simulator. The three cases are distinct decision scenarios, not the same question with larger numbers. All datasets are synthetic. Separate exercises are independently seeded, so their numbers need not match. Field notes explain the mental model in the product. [Stripe's webhook guidance](https://docs.stripe.com/webhooks#handle-duplicate-events) is a source for delivery behavior; [Microsoft's experimentation guidance](https://learn.microsoft.com/en-us/xbox/playfab/live-service-management/game-configuration/experiments/experimentation-keys) is a source for deciding whether a test can support a rollout. The questions, datasets and solutions are original.

## Lifecycle for an evolving library

1. **Pick one real decision.** Example: support queue prioritization, checkout or pricing regressions, renewal recovery, or experiments on AI workflow adoption. Ground it in official product documentation or consented, aggregate learner feedback. Never reproduce confidential employer materials or actual interview leaks.
2. **Write a three-tier ladder.** Same underlying skill, higher ambiguity at each step. Add a short reference note, one non-spoiling hint, and a worked answer that explains why a plausible wrong answer fails. An LLM can draft or suggest variants; it does not publish or set the ground truth.
3. **Use a versioned catalog.** Each exercise has a stable ID, track, topic, level and runtime estimate. The pack registry maps version, data origin and item IDs to existing runners. For future packs, record date, owner/reviewer, skill/prerequisite, source/license, fixture version, expected output or rubric and last validation date. If the answer or intended skill changes, assign a new ID/version and keep prior attempt history readable. Cosmetic edits can keep the same ID.
4. **Test before release.** SQL: known expected rows plus duplicate, NULL, ordering and time-boundary cases; allow equivalent SQL and reject a plausible shortcut. Python: correct solution, failing starter, edge inputs and expected outputs. Stats: recompute denominators, intervals and decision thresholds from fixtures. Cases: executable evidence query plus explicit uncertainty about causality. Review a rendered exercise on mobile and desktop. Require a human reviewer to sign off on the answer and source before promoting.
5. **Measure and refresh.** In a small pilot, check whether candidates choose the right level, complete a drill, improve on the second attempt, and solve a different problem testing the same skill. Use aggregate completion, hint use, unexpected failure rate and wrong-answer patterns to pick what to revise. Do not treat time-on-site or raw question count as success. Until there is usage, prioritize coverage and external references. Start with a fortnightly editorial review and ship one small pack when it passes the gate. Keep the pipeline review-only; never publish generated questions based on a timer.

## What's implemented now

The versioned first pack, track and difficulty filters over the catalog, paginated browsing, and runnable exercises. Existing stats/attempt storage is unchanged. No new tracking, automatic generation, scheduler, database migration or auto-publishing is included. The longer-term backlog is to add opt-in aggregate reporting, review metadata per item, and a second equivalent fixture to live SQL grading for high-value questions; the initial SQL pack already tests fixed and perturbed datasets offline.

## Teaching standard: understand, solve, explain, apply

- Start with a stakeholder, a decision and a consequence. In Stats, name the unit, observation window and decision rule. In a case, ask which fact changes the action. In SQL/Python, the candidate still writes and runs real code.
- **Beginner:** model the reasoning on a different miniature example, then let the candidate do the original work. **Intermediate:** provide a comparison or checklist without solving the final step. **Advanced:** offer one nudge on the decision boundary, then leave the analysis to the learner.
- After submission, explain why the result supports a particular decision and what it does not establish. A short written reason is optional; do not present a rubric or generated score for free text that the app cannot assess.
- Offer one fresh scenario that tests the same principle. It is a low-stakes, in-session transfer check, not another attempt at the same data, not a substitute for writing SQL or Python, and not a mastery score. Neither the check nor the optional note is stored in the current version.

Research basis: the [Institute of Education Sciences practice guide](https://ies.ed.gov/ncee/wwc/PracticeGuide/1) recommends alternating worked examples with problem solving and asking explanatory questions. [Atkinson, Renkl and Merrill](https://asu.elsevierpure.com/en/publications/transitioning-from-studying-examples-to-solving-problems-effects-/) studied fading worked-example steps and found results differ for near and far transfer; the first pack uses a fresh context, but successful retrieval here is not proof of independent job performance. The [ASA GAISE resources](https://www.amstat.org/education/guidelines-for-assessment-and-instruction-in-statistics-education-%28gaise%29-reports) support an investigative approach rather than memorizing procedures. For launch decisions, [Microsoft’s sample-ratio mismatch taxonomy](https://www.microsoft.com/en-us/research/publication/diagnosing-sample-ratio-mismatch-in-online-controlled-experiments-a-taxonomy-and-rules-of-thumb-for-practitioners/) illustrates why data quality comes before interpreting a lift.

The pilot success criterion is independent success on a new scenario, followed by a later unassisted rep, not clicks or a completed walkthrough. No learning or customer-outcome improvement is asserted until real candidates demonstrate it.
