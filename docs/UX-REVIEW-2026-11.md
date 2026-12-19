# UX review: the core interview loop (2026-11-27)

A walkthrough as a new invited member, at 1280 px and 390 px, covering the
landing page, sign-in, the dashboard, a mock interview and its report, target
readiness, peer practice, interview reports, practice and history. It looked
for friction against the loop the strategy depends on: **set a target → mock
under exam conditions → see what would fail → fix the weakest dimension →
repeat until readiness is stable → report the real interview.**

## Findings and changes

| # | Friction found | Change |
|---|---|---|
| 1 | The dashboard's first call to action was a 3-minute article. The target and readiness sat at the bottom, so new members never met the core value. | The "Your next step" panel follows `nextInterviewStep`: resume an open mock, then the soonest target's readiness action. Without a target it asks "When is your next interview?" with a three-field form; learning and a first mock are secondary links. The target and readiness panel moved above the learning paths, and the metrics count mock interviews. |
| 2 | The Practice archive left out mock interviews: "I just did one and it's not there". | History shows mock interviews (with verdict and exam badge) and practice attempts together, newest first. It is renamed **History**. |
| 3 | Mock setup had six fields, with exam conditions off by default and nothing prefilled. | Company and level are prefilled from the soonest target, a fresh exercise is chosen from the company's curated tracks, exam conditions are the default, and the copy says what the report will tell you. |
| 4 | The report had no next step, kept the old keyword panels that contradicted the verdict, and marked every turn "Below the bar". | A **Your next step** bar sits directly below the heading, with the weakest dimension's probe, its lesson, and "New exercise, exam conditions". Assessed sessions hide the keyword panels and the per-turn badges; the transcript shows the question, the answer, the whiteboard and any examiner note. |
| 5 | Follow-ups asked two questions at once: a keyword topic plus the probe. | When a dimension is missing, the follow-up is that probe alone. |
| 6 | The whiteboard sat below Submit, the countdown scrolled away (worst on phones), and the fine print used queue jargon. | The countdown is pinned at the top of the answer panel. The whiteboard is inside the answer panel, above Submit, and its buttons no longer submit the form. Plain-language save and grading text replaces the jargon, including the expected AI grading time. The subtitle reflects exam conditions. |
| 7 | Navigation hid mock interviews under Practice and scattered the three peer features among content links. | Workspace now holds Overview, **Mock interviews**, History and Study plans. A **Practice with people** section groups live peer mocks, peer reviews and interview reports. Perspective adds "How we check the examiner". |
| 8 | Practice defaulted to Mid-level whatever the target was. | Practice and behavioral setup default to the target level. |
| 9 | Without email, a booked peer session or an arrived review was invisible until you visited the page. | A **Waiting for you** panel on the dashboard lists live or upcoming sessions, unfinished reviews, reviews received in the last 14 days, and how many peers need help. |
| 10 | The interview report form listed all 62 topics. | Topics are filtered to the round's discipline, with a "Show all topics" toggle. |

## Second pass before deployment

| Found | Change |
|---|---|
| **Blocker:** production had no entitlement grants and billing is off, so every member was locked out of mock interviews, AI grading, projects and plans. | Audited private-beta Pro grants at registration, plus a backfill command ([71](production/71-owner-approvals.md#private-beta-access)). |
| The landing page sold a content library ("Understand it / Work through it / Make it stick"). | The pitch and the three steps now describe the exam room, the examiner and the record. Workspace first, library second. |
| The privacy notice said managed AI runs "only when configured", but it is live, and it did not mention peer sharing. | The notice states the actual AI processing (with abuse monitoring), what peers see, and how interview reports aggregate. It lists the stored data types. |
| The AI wait gave up after 60 seconds, shorter than the provider timeout plus queue time. | It waits about three minutes. |
| Exam sessions kept the full navigation, an easy way to wander off mid-exam. | Focus mode hides navigation while an exam runs; the back link says the clock keeps running. |
| The month field is a plain text box in Safari and Firefox. | A list of the last 24 months (the server accepts the same window). |
| The search index and studio hub still described the old "adaptive" heuristic. | Updated names and copy; the new pages are searchable. |

## Not changed, and why

- **The Premium Studio hub** still lists curated packs. It is reachable but no
  longer on the main path; folding it into mock setup can come later without
  losing its company filter.
- **The learning library** stays on the dashboard, below the interview panels:
  it is remediation, linked from failing dimensions.
- **Email notifications** (session booked, review received) need the account
  mail worker and a configured sender; the in-app inbox covers it meanwhile.

## Density pass (2026-12-19)

A second walkthrough with a seeded test member (a target, two finished
exam-conditions interviews, one open interview and a practice draft) at
1440 × 900 and 390 × 844. ClearBar is an information-dense workspace; the
review looked for space spent on decoration rather than work, and for primary
actions that fall out of reach.

| Found | Change |
|---|---|
| The navigation did not fit a 900 px window; "How we check the examiner" sat under the profile block. | Tighter item heights, section spacing and profile block: every item fits without scrolling. |
| Every page opened with a 46 px headline and a two-line description. | Page headings are 24–32 px with a one-line description; about 80 px more work above the fold on every page. |
| The dashboard spent 400 px on a greeting and a decorative "one step forward" arrow before the next step. | A one-line welcome, and the next step as one bar with its action on the right. Learning paths are a two-column list; the review card no longer uses a 33 px headline. The page is 27% shorter. |
| In a mock interview, Submit was 1,600 px down, below the whiteboard, and the brief column stretched to the full page height with nothing in it. | The action bar (status, Save draft, Submit) is sticky at the bottom of the answer panel, the brief stays in view beside it, and the header carries turn count and progress on one line. |
| Reports showed the same sentence twice as evidence when an answer repeated it across turns, and listed four dimensions one under another. | Quoted evidence is de-duplicated (local and AI judges); dimensions sit two by two on wide screens; the exam record is one line. |
| Mock setup overflowed a phone screen horizontally (441 px on a 390 px screen) because a long option label could not shrink. | Single-column grids use `minmax(0,1fr)`, so long labels truncate instead. |
| Account settings stretched the profile panel to the height of its neighbour, stacked panels with no gap, and gave each password field the full 1,060 px width. | Panels align to their content, stacked panels are separated, and the password fields share one row. |
| Empty states used 60 px of padding; checkbox rows 20 px margins. | 28 px and 6 px. |
| Learning tracks listed 24 lessons in one column (3,675 px) under full-width promotional banners. | Lessons sit two per row on wide screens and the banners side by side: 2,571 px. |
| Practice and learning indexes used three large cards per row for one-line descriptions. | Four compact cards per row. |
| Search listed up to 80 results in one column (8,900 px). | Two columns with tighter rows: 4,665 px. |
| Two-column pages stretched an empty right panel to the height of the form beside it, and the next panel touched the grid. | Panels align to their content and are separated. |
| The FAQ still described the old keyword-based follow-up heuristic. | It describes the AI interviewer, the rubric fallback and whole-interview grading. |

