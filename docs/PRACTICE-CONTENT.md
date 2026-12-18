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

The first pack links ten exercises: three each in SQL, Python and Stats, plus one advanced SQL-backed case. All datasets are synthetic. Separate exercises are independently seeded, so their numbers need not match. Field notes explain the mental model in the product. [Stripe's webhook guidance](https://docs.stripe.com/webhooks#handle-duplicate-events) is a source for delivery behavior; [Microsoft's experimentation guidance](https://learn.microsoft.com/en-us/xbox/playfab/live-service-management/game-configuration/experiments/experimentation-keys) is a source for deciding whether a test can support a rollout. The questions, datasets and solutions are original.

## Lifecycle for an evolving library

1. **Pick one real decision.** Example: support queue prioritization, checkout or pricing regressions, renewal recovery, or experiments on AI workflow adoption. Ground it in official product documentation or consented, aggregate learner feedback. Never reproduce confidential employer materials or actual interview leaks.
2. **Write a three-tier ladder.** Same underlying skill, higher ambiguity at each step. Add a short reference note, one non-spoiling hint, and a worked answer that explains why a plausible wrong answer fails. An LLM can draft or suggest variants; it does not publish or set the ground truth.
3. **Use a versioned catalog.** Each exercise has a stable ID, track, topic, level and runtime estimate. The pack registry maps version, data origin and item IDs to existing runners. For future packs, record date, owner/reviewer, skill/prerequisite, source/license, fixture version, expected output or rubric and last validation date. If the answer or intended skill changes, assign a new ID/version and keep prior attempt history readable. Cosmetic edits can keep the same ID.
4. **Test before release.** SQL: known expected rows plus duplicate, NULL, ordering and time-boundary cases; allow equivalent SQL and reject a plausible shortcut. Python: correct solution, failing starter, edge inputs and expected outputs. Stats: recompute denominators, intervals and decision thresholds from fixtures. Cases: executable evidence query plus explicit uncertainty about causality. Review a rendered exercise on mobile and desktop. Require a human reviewer to sign off on the answer and source before promoting.
5. **Measure and refresh.** In a small pilot, check whether candidates choose the right level, complete a drill, improve on the second attempt, and solve a different problem testing the same skill. Use aggregate completion, hint use, unexpected failure rate and wrong-answer patterns to pick what to revise. Do not treat time-on-site or raw question count as success. Until there is usage, prioritize coverage and external references. Start with a fortnightly editorial review and ship one small pack when it passes the gate. Keep the pipeline review-only; never publish generated questions based on a timer.

## What's implemented now

The versioned first pack, track and difficulty filters over the catalog, paginated browsing, and runnable exercises. Existing stats/attempt storage is unchanged. No new tracking, automatic generation, scheduler, database migration or auto-publishing is included. The longer-term backlog is to add opt-in aggregate reporting, review metadata per item, and a second equivalent fixture to live SQL grading for high-value questions; the initial SQL pack already tests fixed and perturbed datasets offline.
