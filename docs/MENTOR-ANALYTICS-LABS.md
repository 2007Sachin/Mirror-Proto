# MIRROR: two guided analytics investigations

The lab is optional feedback, not setup: role → question → first answer → feedback with a closed lab → same-question retry. The practice session can be completed without loading the lab. On the analyst funnel case, the comparison also offers a separate revenue investigation. That case is available on Today for returning users.

| Lab | What the candidate tests | What the sample demonstrates |
| --- | --- | --- |
| Funnel Detective | Compare signup cohorts by channel, switch people counts to rates, then hold the prior channel mix fixed | 200 to 400 signups and 40 to 60 purchases imply 20% to 15% overall conversion. Within-channel purchase rates did not fall in the fixture; traffic shifted toward a lower-converting channel. That is not, by itself, a verdict on what to spend. |
| Revenue Drop Investigation | Compare order volume, product mix and within-product prices; inspect product rows and check a proposed explanation | Revenue fell from ₹100,000 to ₹88,000. Mix contributes −₹6,400, order volume −₹4,000 and within-product prices −₹1,600 under the lab's fixed decomposition order. This is an arithmetic bridge, not a causal study. |

Both cases run read-only queries on bundled synthetic data in the browser with the repository’s existing [sql.js](https://github.com/sql-js/sql.js). The charts use native elements and visible numbers; neither lab adds a new runtime package or sends candidate answers to the lab. They load only if the candidate opens them.

For browser acceptance, set `MIRROR_QA_ANALYTICS_ONLY=1` on `scripts/neon-local-browser.mjs`. That selects the synthetic invited-account journey, verifies the labs stay closed before feedback, and goes through both retakes. See the harness header for environment requirements.
