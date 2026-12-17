# MIRROR Mentor: earn the next visit

## Decision

Do not relaunch MIRROR as a better résumé uploader. Target India-based early-career Data Analysts who already have an interview in the next 14 days. Promise: *Give me three minutes. I’ll help you make one answer stronger, and next time we’ll practise that same skill in a different situation.* Validate this with candidates; it is not a claim of product-market fit.

The job to be done is specific: “I know enough to have got the interview. I don’t know which part of my answer will fall apart under a follow-up.” A good candidate session can end after one useful rep. A successful interview is a reason to graduate, not a retention problem to engineer around.

## What the desk research changes

| Reference | What exists | Decision for MIRROR |
| --- | --- | --- |
| [Yoodli interview practice](https://support.yoodli.ai/en/articles/9550465-practice-with-yoodli) and [Roleplay Builder](https://yoodli.ai/feature-announcements/meet-new-roleplay-builder) | Dynamic follow-ups, feedback, and roleplays from the JD are already available. | Do not present roleplay, uploading a JD, or multiple bots as differentiation. Test whether a candidate values a coach that remembers a specific gap and tests it in a new situation. |
| [Huru’s product details](https://huru.ai/press/) | A direct comparison: practice by role without a JD, answer-level feedback, skill levels and a personal practice plan. | Removing the upload and adding a mentor label are table stakes. Test a specific wedge: one analyst reasoning cue now, then an unseen scenario that checks transfer, without a readiness score. |
| [DataLemur question bank](https://datalemur.com/questions) | Dedicated SQL, statistics, ML, and Python interview practice. | Do not compete on the size of a question bank. Pair a drill with explaining the underlying reasoning to a skeptical interviewer. |
| [EA SPORTS FC Skill Games](https://www.ea.com/games/ea-sports-fc/fc-futures/practices) | Focused drills around individual skills, not just full matches. | Make each rep short, replayable and immediately legible. Introduce variety through a changed scenario, not randomized rewards. |
| [Duolingo’s streak experiment](https://blog.duolingo.com/improving-the-streak/) | The product tested changes to the ritual independently of a daily XP goal. | Borrow the clarity of a next action and measure it. Do not copy loss aversion, daily pressure, push notifications, or a feed. |
| [Karpicke & Roediger’s retrieval experiment](https://pubmed.ncbi.nlm.nih.gov/18276894/) | Repeated retrieval improved delayed recall in a vocabulary experiment. | Ask the candidate to explain their reasoning again in a fresh scenario. Transfer to interview performance is a hypothesis, not a result of that paper. |

The current app has useful building blocks: a role picker, saved rehearsals, typed sessions, and SQL drills. The missing handoff is between “I did a task” and “this is why my mentor has picked this next task.” Before the change, the saved-rehearsal branch primarily took candidates back to their rehearsal, and the usual entry asked for a requirement. More navigation or animation alone would not solve this.

## The loop to test

1. **Start without uploads.** Show an authored situation and why it was chosen. Role and focus inform the selection when known; the general lane still works without them.
2. **One challenge, one useful correction.** The candidate explains how they would investigate a data mismatch. The coach points to one check missing from the first take. If the candidate is stuck, offer a smaller starting move; do not demand a fabricated example.
3. **Try again and compare.** Preserve the same question. Show both responses and say only what changed in the text. Finding a cue does not prove technical correctness, readiness or hiring potential.
4. **Save explicitly and stop.** Use the existing account-scoped rehearsal API. The next session reads saved practice and picks a contrasting scenario or a different angle; no background AI, new API keys, unsolicited contact, or fake streak.

The orchestration is purposeful: a **Planner** chooses the task, an **Interviewer** supplies the authored scenario, a **Coach** picks one bounded cue, and a **Reviewer** checks the same cue in the retake. This slice uses local rules, not independent live LLM calls. The UI talks as one mentor, never a committee. Keep the existing unfinished-session and upcoming-interview paths ahead of the mentor suggestion.

## What to measure before widening the beta

- **Watch five candidates:** give no product tour; observe whether they can start a first take without a file and tell you what they would change after feedback. Ask what they currently use and which part of their next interview they fear, before showing the app.
- **Invite 15 more** after fixing observed blockers. Initial goals, not estimates: at least 10 of 20 finish both takes unaided; at least 5 of 20 complete a different saved rep within seven days **while they still have an interview ahead**. Also report the eligible denominator, raw counts, and why people dropped off. No outreach has been sent.
- **Check transfer, not screen time:** on a small opt-in sample with both answers stripped of identity and shuffled, compare the original and a fresh equivalent scenario for the same named criterion. A cue detector is not the evaluation rubric; have a reviewer judge whether the explanation makes sense. Log only consented event labels and timings, not answer text. Do not treat a 20-person pilot as a causal or market-fit finding.
- A useful qualitative signal: candidates can tell you why the next recommendation fits and bring back a question unprompted. A failure: they say it feels like a new random prompt, or they can game feedback by adding a keyword. Replace the rubric or the scenario before adding rewards.

## Expansion gates

If candidates actually return for the follow-up, let a model write a natural reply around the selected rubric, then run it against a human-labelled set of examples including vague, short, negated, contradictory, and “I don’t know” answers. Require an exact excerpt or none; reject invented facts, contradictory feedback and unsupported claims. Keep task selection, data permissions, and completion deterministic. Add optional low-latency voice only after fidelity, interruption handling, and consent are tested; do not pay for multiple model calls when one well-routed call can do the job. Do not make first-run usability depend on a model credential.
