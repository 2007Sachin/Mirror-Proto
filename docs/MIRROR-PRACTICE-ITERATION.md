# MIRROR first-practice loop

A candidate chooses a role and optional focus, sees one interview question, answers, gets one specific cue, retries, and compares the same criterion. They can then test that skill in a different situation. Today is available when they choose it; it is not the next setup step.

## Five build-and-check rounds

| Round | What got in the candidate’s way | Change | Check |
| --- | --- | --- | --- |
| 1. First useful answer | Setup repeatedly asked people to choose what to do next | Direct role/focus → one-question orb preview → first take → specific feedback → second take | A fresh account arrives at the question without a dashboard, file upload, or mic permission; both takes are separately saved |
| 2. Think time | Silence and fear of interruption can make spoken practice feel rushed | Deliberate think-time control in coached voice, clear mic state, optional captions and typing; no submission on silence or inferred mood | Hold, resume, and submit once; the answer accrued before the hold is not discarded |
| 3. Transfer | Repeating the same wording can look like learning | Offer a sibling problem in different tables or context; describe observable evidence rather than offer a mastery score | The SQL check accepts evidence for the new 80-ticket/137-row example, not numbers memorized from the order case |
| 4. Make it visible | Advice about row grain is abstract if the candidate cannot see the rows | Optional SQL Join Lab appears after the retake. Run fixed sample SQL in the browser to compare INNER and LEFT joins, remove a match, and inspect duplicates | On sample data, 147 rows still represent 120 orders. A missing payment drops the order in an inner join but leaves an unmatched row in a left join |
| 5. Safe recovery | Reloads, a misheard term or a permission race can lose work or restart the mic | Recover scoped saved takes using session IDs, resume an open rep without auto-enabling the mic, let users correct what MIRROR heard for coaching, and cancel stale mic starts | Refresh during a typed draft and after first feedback; check cross-account isolation, voice cancellation, and the existing typed fallback |

## Open-source decisions

- Reuse [sql.js](https://github.com/sql-js/sql.js), already in the repository under the MIT license, for SQLite in the browser. The Join Lab uses a generated, fictional dataset and fixed read-only queries. It is not a query executor for account data.
- [DuckDB-Wasm](https://github.com/duckdb/duckdb-wasm) is useful for browser analytics with larger tabular files; adding a second engine for this small join case would add maintenance without improving the exercise.
- [Vosk](https://alphacephei.com/vosk/) is useful for a local voice smoke test with synthetic audio. Do not infer Indian English or code-switching quality from that one test, and do not replace the live provider based on it.
- [Structured interview guidance](https://www.opm.gov/policy-data-oversight/assessment-and-selection/other-assessment-methods/structured-interviews/) informed using a stable criterion for both takes. MIRROR is a coaching aid, not a hiring assessment.

## Run the loop again

Observe a fresh candidate from setup through feedback, pick the single biggest point of friction, change one thing, run the acceptance case and a regression check, and review what changed. Track time to question, first answers, completed second takes and fresh-case attempts. Review whether the second answer includes the requested detail, not how long someone stays in the app. Test with five candidates preparing for a real Data Analyst interview before broadening the path. No engagement, retention or learning improvement has been established by synthetic tests.
