# Original premium workflow design

These workflows are independent designs based on common interview-preparation
needs, not recovered implementations of the reference product's locked features.
They use the existing local demo entitlement: no payment is required.

## Entry and access

Open **Premium Studio** in the sidebar, or activate a demo plan from **Plans**
and follow **Open Premium Studio**. The hub connects four complete workflows
and company-focused practice packs. Company suggestions are original study
curation, not insider reports or verified current company interview loops.

Free users can discover the tools but cannot create or mutate premium sessions.
Authorization is enforced by the API, not just hidden buttons. Saved completed
reports, quiz results, study schedules, and project snapshots remain available
after access ends; starting or editing premium work requires active access.
Account JSON export includes the new records.

## Mock interviews

Routes: `/premium/mock` and `/premium/mock/:id`.

1. Choose an exercise, company context, level, length (three, five or eight
   turns), conditions (practice or exam) and, where managed AI runs, the
   examiner (the AI examiner, with consent for the whole interview, or the
   local evidence check).
2. Answer the opening question. Save a draft to pause, or submit to continue.
3. Before the final turn, the follow-up comes from the AI interviewer, which
   asks one question about what you actually said and steers toward the
   weakest rubric dimension. Without AI, or when the interviewer is slow or
   unavailable, a rubric follow-up probes the weakest dimension not yet probed.
   Behavioral follow-ups cover context, responsibility, personal actions,
   results and reflection.
4. Each answer becomes a permanent transcript turn. The final answer completes
   the interview, and the whole transcript is graded (see below). The report
   has a verdict, what would keep you below the bar, evidence by dimension,
   the exam record, a next step and a JSON export. Members can delete their
   own interviews from the report; a peer-review request keeps its own
   anonymized snapshot.

Configured AI receives the original brief, the level, the company context,
the transcript, the whiteboard and the level's rubric brief. It never receives
answer keys, worked cases or keyword lists.

### Evidence assessment against level rubrics

Every interview is assessed against the versioned rubric for its discipline
(`shared/rubrics.ts`: `design-v1`, `object-design-v1`, `coding-v1`,
`behavioral-v1`). Each dimension lists observable signals and a per-level bar.
The local assessor (`shared/assessment.ts`) only credits a signal it can quote
from the answer. It rates each dimension `insufficient` (nothing quotable),
`below`, `approaching`, `at` or `above` the target level's bar. The verdict is
never "at the bar" while any dimension is below the bar or has no evidence.

Signals accumulate over an interview, so an interview is always graded as a
whole. Setup chooses the examiner:

- With the **AI examiner** (shown only when managed AI is configured, and only
  after the candidate consents for the whole interview):
  - Each answer before the final turn is followed by one interviewer call. It
    asks a single follow-up grounded in that answer and steered toward the
    weakest rubric dimension the candidate has not shown yet.
  - The final answer completes the interview at once. One examiner call then
    grades the whole transcript against the original brief, and the session
    stays "awaiting grade" until that result is published.
- The **local evidence check** grades the whole session when the final turn is
  saved.

Every turn also keeps a local check of its own answer. When the AI
interviewer does not answer within about a minute, the client cancels the
request if it has not been sent. The turn then continues with the rubric
follow-up, which probes the weakest dimension not yet probed. A late AI
result is settled but never applied over the newer turn. When grading fails,
the interview stays saved with a **Grade the interview** action, and it counts
toward nothing until it is graded. The report shows the verdict, up to three dimensions that would keep the
answer below the bar (each with the failure pattern, the level expectation, a
quote or its absence, and a lesson and a quiz), evidence for every dimension,
and changes since the previous completed session with the same rubric and
level. Legacy sessions keep their original report.

Without managed AI, the assessment is a local evidence check, labeled "not AI".
With managed AI (input policy `sandbox-ai-input-v3`), the examiner prompt
receives the rubric brief for the target level: each dimension's expectation,
failure pattern and signals. For an interview, it also receives the whole
transcript and the final whiteboard. It returns a rating, up to two verbatim
quotes, a one-sentence rationale and, for a dimension below the bar, one
sentence of advice per dimension. The report labels that advice as an examiner
suggestion, not evidence. The server (`verifyJudgedAssessment`)
keeps only quotes it finds in the candidate's own text (whitespace and
typographic quotes normalized, at least eight characters). It drops ratings
without a verified quote to `insufficient`, ignores unknown dimensions, and
computes the verdict itself. Sessions graded before `v3` judged each turn
separately and kept each dimension's best rating. They are marked as such, and
readiness does not count them. Neither judge predicts any
company's decision. Practice attempts and project reviews carry the same kind
of assessment; projects use the `ai-collaboration-v1` rubric. Optional `assessment`
fields are forward-compatible. Rolling back to a build without them would
reject stored sessions under the strict state schema, so roll forward instead.

### Exam conditions

Setup offers **Practice** (untimed, paste allowed) or **Exam conditions**. The
per-turn limit depends on the interview's length:

| Length | Limit per turn |
|---|---|
| Three turns | 10 minutes |
| Five turns | 7 minutes |
| Eight turns, a full-length interview of about 40 minutes ([#75](https://github.com/huangyingting/ClearBar/issues/75)) | 5 minutes |

The server records each turn's start. The countdown is derived from that
record and from the server's clock (read from response `Date` headers), so a
wrong device clock, saving, reloading or leaving never pauses or skews it. A
turn's time runs to its final saved answer, as measured by the server.

When the time runs out, the interviewer moves on: after a 15-second grace
period to finish the sentence, the answer so far is saved and submitted. An
answer shorter than a sentence is not submitted, and the candidate is asked to
write one. Overtime is recorded, never discarded.

Paste and drop are blocked in the answer field. Blocked attempts and times the
candidate leaves the tab are counted in the browser, saved with the draft
(counts only increase), and appear only in the candidate's own report, under a
rehearsal-not-proctoring label. Answers can be spoken through the browser's
speech recognition where it exists. The control discloses that the browser's
speech service may process audio outside ClearBar. Practice sessions are
unchanged.

### Design whiteboard

System and AI design mocks, design practice and live peer mocks share one
whiteboard (`src/components/Whiteboard.tsx`, model in `shared/whiteboard.ts`).

- **Components** come from a fixed palette (client, CDN, load balancer, API
  gateway, service, worker, database, cache, queue, object storage, search
  index, model, retriever, vector index, tool executor, or a generic component).
  Click an item to place it in the next free spot, or drag it onto the board.
  Each component has an icon for its type and a label the candidate can change,
  such as "Redis".
- **Connections** are directed and may carry a short label such as "async".
  - Click a component's **+** handle, then the component it talks to.
  - Or drag from the handle to the target.
  - A dashed line follows the pointer, and Escape or clicking empty board
    cancels.
  - A connection and its reverse are drawn side by side.
- **Editing:** select a component or connection to rename, retype, label,
  reverse or remove it in the inspector below the board. Undo and redo keep the
  last 50 changes.
- **Keyboard:** Tab reaches every component and connection. Arrow keys move a
  component, and Shift moves it further. C starts a connection and Enter on the
  target finishes it. Delete removes the selection, and Ctrl/Cmd+Z undoes.
- **Board size:** coordinates are on a fixed 800×480 board that scales with the
  page and scrolls sideways on phones. A board holds 30 components and 60
  connections.

A mock's board starts empty, so drawing earns credit only when the candidate
draws. One board evolves across the interview. It is saved with each draft, and
each submitted turn keeps a snapshot. In a live peer mock, the interviewer sees a
read-only copy of the board the candidate shares.

Every route that accepts a board validates it with one schema
(`server/whiteboard-schema.ts`). It rejects:
- unknown component types;
- positions off the board;
- duplicate component IDs;
- connections that loop, repeat, or point at missing components;
- boards outside the design disciplines.

The assessor reads the board as quotable sentences: "Whiteboard components:
Client, Redis (cache), …" and "Whiteboard connections: API gateway → Redis
(reads); …". Drawn components and labelled connections therefore count as
solution-design evidence. "What the examiner reads", under the board, shows
that exact text. Managed AI turns receive the same text.

### Readiness for target interviews

Each target on the dashboard (company, level, optional date) shows a readiness
record (`shared/readiness.ts`) for the target's disciplines: the curated tracks
for a known company, otherwise the disciplines the candidate has assessed
evidence for. For each discipline, it uses the five most recent counted
interviews at the target level. Only evidence that is hard to fake counts
([#73](https://github.com/huangyingting/ClearBar/issues/73)):

- **Exam conditions.** A practice-mode interview (untimed, paste allowed) does
  not count.
- **The trusted judge.** Where managed AI runs, only interviews the AI examiner
  graded as a whole count. Local keyword checks and the earlier per-turn AI
  grades do not. Without managed AI, local checks count.
- **One per exercise.** Only the latest attempt at an exercise counts, so a
  memorized repeat is not new evidence.
- **The last 60 days.**

The record shows how many counted interviews met the bar, how many were not
counted and why, the range of ratings for each dimension, and a status.
Interview reports attach readiness under the same rules. Readiness is never claimed from
fewer than three sessions ("Gathering evidence"), because one interview is
noise. With enough sessions, at least 80% at the bar is "Reliably at the bar",
at least a third is "Inconsistent", and less is "Not at the bar yet".

A single next best action follows from the evidence:

1. Gather evidence (an exam-conditions mock) in the first discipline with fewer
   than three sessions.
2. Otherwise, study the lesson that remediates the weakest dimension from the
   latest sessions.
3. Within two days of the interview date, rehearse that dimension in a mock
   instead of studying new material.
4. "Keep it warm" when every dimension met the bar.

Readiness is computed in the browser from saved sessions and stores nothing new.

Draft saving precedes grading. Provider failures leave the draft intact.
Revision checks prevent a late response or another tab from overwriting newer
work. Access is checked again when asynchronous grading finishes. The archive
currently accepts up to 100 sessions per account.

Draft, reflection, and project editing fields are disabled during pending
saves or grading so a response cannot discard newly typed input in that screen.
Browser tests hold requests open to verify this behavior.

## Custom quiz sessions

Routes: `/quiz/custom` and `/quiz/custom/:id`.

Choose one or more original topics, a title, a question count (up to 20), and
either the whole selected pool or only missed questions. The server selects
distinct questions and stores their order. Requests exceeding the matching
pool are rejected rather than silently changing the requested length.

Checking or skipping commits one answer before returning its explanation.
Advancing moves the screen to the next question without changing the saved answer.
Reload resumes the next unanswered
question. Every question must be answered or explicitly skipped before the
server computes the score; the browser cannot supply a trusted score.
Misses enter the existing review deck, correct answers remove those questions,
and repeated finalization does not award duplicate recognition.

New sessions pin their question order, options, keys, explanations, and sources
in an immutable server snapshot; scoring and completed reports do not silently
switch to the current catalog. The browser receives only the next unanswered
prompt/options until it commits an answer. Completed sessions show
answers/explanations, appear in the quiz library, and can be exported with their
question snapshots even after access expires. Unversioned legacy reports are
labeled separately. The original question bank is still much smaller than the
reference catalog. The custom archive holds up to 100 sessions.

## Company-focused preparation plans

Routes: `/premium/plans` and `/premium/plans/:id`.

Choose a company, level, valid start date, two/four weeks, and three/five
sessions per week. The schedule combines original lessons, quizzes, practice,
mock interviews, and (at the five-session pace) written reflections.

Company curation orders the learning disciplines. Level influences exercise
difficulty. Missed quiz topics influence the next checks. Resources are spread
across the schedule rather than assigning the same lesson/quiz several times.
Dates are UTC calendar dates, including month/year boundaries.

Progress is derived from actual saved actions: read lessons, completed quizzes,
evaluated practice, and completed mocks matching the plan's company/level.
Only reflections use a directly saved written note. This avoids a second set
of detached completion checkboxes. Previously completed learning remains
recognized. Plans can be revisited/exported and the archive holds 20 plans.

## Snapshot-based project workbench

Routes: `/premium/projects` and `/premium/projects/:id`.

Choose one of the original coding acceptance tasks and use its starter file,
or import UTF-8 text source snapshots. Limits are 16 tracked files, 20,000 characters
per file, and 120,000 current-content characters per snapshot.

Relative paths are validated. Traversal, credential/generated paths, and
unsupported paths are rejected before browser reading and again by the server.
Invalid UTF-8 and binary NUL content are rejected rather than silently decoded.
This is **not a secret scanner**: sensitive information inside otherwise valid
files cannot be guaranteed absent. Do not import confidential code or secrets.

The initial contents are immutable baselines. Editing, adding, and deleting
files produces a diff against that baseline. Saving never replaces it with a
client-supplied baseline. Code whitespace and final newlines are preserved.
UTF-8 byte-order marks and ordinary LF/CRLF line endings are preserved. Patch
export supports additions, deletions, empty files, and missing final
newlines, and is checked by actually applying generated patches in tests.

The editor can run the selected JavaScript file's synchronous `solve(input)`
against the original task's example cases in the existing browser sandbox.
Other language files can be viewed/edited, but imports, dependency installation,
and backend execution are not supported. Example results are session-local;
verification notes are explicitly user-reported, not certified test execution.

Review requires a real file change, explanation, and verification notes. It
uses the local rubric or configured AI. Configured review sends the explanation,
verification notes, and diff, not a remote repository credential. Editing a
reviewed snapshot invalidates its previous feedback. Revision/access checks
also protect asynchronous reviews. Export the current snapshot or a patch to
continue in your own editor. The archive holds 20 workspaces.

### AI-assisted coding simulator

The workbench's **AI assistant** tab rehearses AI-enabled coding rounds. Each
request (5 to 1,500 characters, at most 12 per project) is recorded in the
project's assistant log. With managed AI, the request becomes a tutor-kind
input. It carries a bounded context captured at request time: the task, its
acceptance criteria, the current files (at most 18,000 characters, with
truncation marked) and the last six turns. The reply is published into the
project log, not the tutor chat (`managed-ai-tutor-v2` assistant mode, which
never introduces deliberate mistakes). Without managed AI, requests are
recorded with a labeled non-AI reply. Assistant turns do not bump the project
revision, so unsaved editor work is never reset. A new request clears an
earlier review so that the review always covers the whole conversation.
Reviews use the `ai-collaboration-v1` rubric: task decomposition, specific
requests, verifying assistant output, and ownership of the change. The
candidate's requests count as evidence, and the managed AI review receives the
whole log, with assistant replies truncated to 800 characters.

**This is not a live BYOE/IDE bridge.** No repository is cloned, no terminal is
exposed, and no remote upload is performed.

## Validation

`npm run test:unit` covers follow-up focus selection, interview inputs, unique/bounded quiz sets,
canonical grading, every company/level/schedule combination, progress rules,
source paths, and actual Git patch application.

The managed-AI and Next runtime suites use loopback provider fixtures to verify mock/project grading,
stale-response protection, access ending during grading, and persistence of
all premium record types across an application-process restart. No real AI key
or external provider is used by these tests.

`npm test` exercises access gates, mock draft/branch/report/export, custom quiz
resume/scoring/review, plan progress/reflections, real file import and baseline
preservation, project execution/diff/review/invalidation, ownership, stale
revisions, and mobile layout alongside all existing free workflows.

Screenshots `31` through `40` in `docs/screenshots/` show the new workflows.
Live identity, payments, email delivery, production moderation, external IDE
connectivity, and proprietary content parity remain separate integration gaps.

## Post-interview reports

Route: `/interview-reports`. After a real interview, a member records its
company (from the curated list, or "Other"), level, round, month, format, AI
tool policy, one to six topics from the ClearBar topic list, a self-rating and the
outcome. There is deliberately no free text and no exact date, so a report
cannot carry question wording, confidential content or identifying detail.
Owners can update the outcome (revision-checked) or delete a report, which
removes it from every aggregate. Reports are included in the owner data export.

Aggregates cover the last twelve months. A company and round appears only after
three *different* people report it, and a topic appears only when at least two
of them mention it. Each topic counts once per person. With opt-in, the server
attaches the member's current readiness for the round's discipline
(`roundTracks`). The calibration table then shows the share of decided outcomes
(advanced or offer, versus not advanced) per readiness level, but only after
ten decided outcomes per level.

## Peer review

Routes: `/peer-reviews` and the "Peer review" panel on completed mock reports.
A candidate who confirms that another member will read the answers can request
a review of an assessed interview (at most three waiting requests). The request
snapshots the questions, answers, whiteboards and the examiner's assessment.
Reviewers see none of the candidate's identity, and candidates see none of the
reviewer's. A reviewer claims an interview from the queue (two at a time;
claims expire after 48 hours) and rates every rubric dimension. Any rating other
than "No evidence" needs a quote that the server finds verbatim in the answers.
Comments with links, email addresses or phone numbers are rejected. After
submitting, the reviewer sees how the examiner rated the same interview. The
candidate sees the peer ratings beside the examiner's and can report a review,
which excludes it from measurement. Candidates can withdraw waiting requests.

With the candidate's optional consent, unreported reviews become independent
labels. `/api/evaluation/peer` compares them with the examiner that rated each
interview, and the evaluation page publishes the agreement only after 20
reviews per judge. Peer reviews are asynchronous by design: there is no
real-time call, contact exchange or scheduling.

## Live peer mock interviews

Routes: `/peer-mocks` and `/peer-mocks/:id`. A candidate schedules a 30-, 45- or
60-minute slot up to 14 days ahead, choosing a discipline and level; the
server picks a non-premium exercise the candidate has not used recently.
Another member books the interviewer seat. Blocked pairs never see each
other's slots. The room opens ten minutes before the start and accepts
messages until five minutes after the end. It is a text conversation that
polls every two seconds, with no external real-time service, recording or
contact exchange; links, email addresses and phone numbers are rejected.

Only the interviewer seat sees the rubric's expectations for the level, the
suggested probes and the failure patterns. In design disciplines the candidate
shares a whiteboard. After the start, and up to 24 hours after the end, the
interviewer rates every rubric dimension with quotes copied from the
candidate's messages (the same verbatim rule as peer review). The candidate
sees the rating beside the local check of their own messages.

Either participant can report a session: it ends, is excluded from
measurement, and the reporter blocks the other member from future matching.
Members can hold three upcoming sessions. A member absent from two booked
sessions in 30 days cannot schedule or book until those absences age out.
Hosts can cancel before the start, and interviewers can release their seat.
With the candidate's consent, completed sessions add independent labels to the
evaluation page. Sessions, the owner's own messages and blocks are included in
the owner data export.

### Enabling peer practice

Peer reviews and live peer mocks carry member-to-member text, so the
mutations that create or exchange it require `PEER_PRACTICE_ENABLED=true`. It
defaults to off, in line with the managed-writing gate in #12: enable it once
moderation covers these surfaces. Reading existing reviews and sessions,
withdrawing, cancelling and reporting keep working while it is off. Structured
interview reports are not affected.

## Product signals

Staff with an active role see aggregate product signals on `/staff`
(`/api/staff/product-metrics`). These are the strategy's metrics: activation
(an exam-conditions mock within seven days of joining), honest signal (reports
naming a below-bar or missing dimension), habit (three mocks within fourteen
days) and improvement (the median rating change on the first mock's weakest
dimension, from mock one to mock three). Only counts are returned, never
individual records.
