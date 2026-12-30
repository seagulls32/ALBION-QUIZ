# Albion Games Hub release checklist

## Baseline and safeguards
- [x] Clone the existing GitHub repository and verify a complete Git bundle of the original history at `de4f24238f64b2b66c817763ceaa319c8280cfd8`.
- [x] Confirm the published Hub HTML matches the baseline Hub file.
- [x] Keep both manifests, icons, Hub URL and existing Firebase configuration unchanged.
- [ ] Verify which commit GitHub Pages serves after release. Retain the baseline for rollback; use a revert if the new release causes a regression.

## Gameplay
- [x] Starting XI: two independent users can open an invite, join by code, start from the host, fill one board and end or finish together.
- [x] Top Ten Solo: replace out-of-window and unsourced transfer categories with a sourced 25-year bank.
- [x] Top Ten shared: improve invites, rejoin and shared scoring; retain the working original bank and old rooms.
- [ ] Turn on the 25-year shared bank after the narrowly scoped Firebase rules addition is authorized, reviewed and tested. Existing rules reject the new bank marker, so the feature remains off in this release.
- [x] Who Am I?: improve aliases and independent guest scoring; verify the banks stay in sync, have no exact duplicate clues, and correct the sourced issues found in this pass.
- [ ] Finish independent source verification for every historical Who Am I? clue and archived Starting XI selection. See the accompanying source notes for the checks completed.
- [x] Penalties: validate player aim and keeper outcomes, computer can both score and miss, regulation and early end work in solo and multiplayer.
- [x] Verify room join/rejoin, scoring, duplicate answers, legacy room compatibility and end states without changing Firebase settings.
- [ ] When deploying, recheck cross-version join with the actual served build.

- [ ] Matchday: verify each public fixture ID and kick-off has a matching Firebase registration before opening picks.
- [ ] Matchday: test private group prediction acknowledgement after reopening and failed-sync retry before kick-off; verify group standings separately from local points after settlement.

## Experience and release
- [x] Test from the existing Hub entry point with narrow and wide mobile viewports; verify optional audio and Amex artwork.
- [x] Run independent browser sessions and identify what requires a real handset or authenticated Firebase check.
- [ ] Publish only the validated changes and rerun checks against the live Pages URL.
- [ ] Treat store readiness as a separate phase: real iOS/Android device QA, permissions and privacy review, brand and artwork rights, and store packaging. Do not equate PWA browser tests with native store approval.

## Verification log · 6 December 2026

- Backup restored to a fresh clone and passed `git fsck --full`.
- Starting XI Play Together: genuine Firebase, independent mobile-profile browsers, using the candidate files at the current GitHub Pages origin without deploying. Invitation, join, shared score, reload recovery and host end passed. Simultaneous duplicate answers and timeout were additionally checked with an isolated test backend.
- Who Am I? Battle: genuine Firebase with independent mobile profiles; invitation, authenticated anonymous join, scoring, round advance and end passed. Solo aliases and End Game covered in browser regression tests.
- Penalty Shootout: solo regulation/sudden-death, CPU miss and save paths, opt-in sound and end/replay passed. Real Firebase Battle also passed guest join, both roles, shared score, end, rematch and reload.
- Top Ten: real Firebase with the original shared bank passed independent mobile-profile create, copy invite, join, shared score, duplicate guess, life loss, guest reload, reveal, next and end. The same browser flow passed for the new scoped bank with a test backend; live rules block the new version marker. No Firebase changes were made.
- Hub smoke tests passed in compact Android, iPhone-sized and desktop Chromium profiles. These are not physical devices or Safari.
- All 21 app assets on the live site matched the backed-up baseline before any deployment.
- Production URL: https://seagulls32.github.io/ALBION-QUIZ/hub.html


## 30 December 2026 — Top Ten rotation
- [x] Add five sourced, dated Solo boards (35 total); accept Bruno and Igor aliases.
- [x] Test the 35-board rotation, prior deck migration, historical weekly choices and intact legacy answer positions.
- [x] Keep live Play Together at 30 boards; two independent mobile-browser sessions confirmed room creation, copied invitation, joining, correct scoring, duplicates, mistakes, reconnect, reveal, advance and end against real Firebase.
- [ ] Expand shared bank to 35 only after the new version is accepted by Firebase and a real two-player test passes. The candidate version 6 passed a mocked two-player flow, but live Firebase rejected new room creation; no settings were changed.
