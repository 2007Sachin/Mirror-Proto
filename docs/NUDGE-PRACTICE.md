# Nudge in coached practice

Nudge is the approved oatmeal plush companion with an apricot stitch. Only the first-question preview and coached interview room use it. Timed screening and mock interviews keep the original orb. Existing room colors and controls are unchanged.

- Ready / listening: relaxed face and a small, slow movement while listening.
- Think time or pause: resting pose with no loop; only the current room state controls it. No inference about the candidate.
- MIRROR speaking: speaking pose with movement from the existing output level.
- Reduced motion: discrete poses without translation, easing or idle motion.
- If an image fails: use the original orb. Existing text statuses remain accessible; the art is decorative.

The three WebP cutouts are first-party generated art based on the design approved for MIRROR, not assets from a reference site. They do not fetch audio, use external requests or require new credentials. No activation of hosted voice is included.

## Local checks
`npm run build` and `npm test`. For a browser check, use `scripts/orb-voice-browser.mjs` with its Playwright and Chromium environment settings. Its loopback synthetic audio covers listening, hold, resume, the explicit finish, and screening isolation. Use `MIRROR_QA_ANALYTICS_ONLY=1` with `scripts/neon-local-browser.mjs` for the signed-in typed first-question flow and labs. These runs do not exercise live speech providers.
