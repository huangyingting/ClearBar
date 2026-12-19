# Product strategy: what a general LLM cannot replace

Researched 2026-11-26. This document answers the question that decides
whether anyone uses ClearBar: *candidates can already learn and
rehearse with ChatGPT, Claude or Gemini, so why open this application?*

## Honest starting point

Most of what ClearBar currently ships is replaceable by a general LLM:

| Current capability | Replaceable by a general LLM? |
|---|---|
| 94 lessons, 549 quiz questions, explanations | Yes. A model explains on demand and from more angles. |
| Mock follow-up selection | Yes, and better: ours is keyword coverage, not understanding. |
| Company study plans | Mostly. One prompt produces a comparable schedule. |
| Interactive diagrams and labs | Partly. Pleasant, not a reason to switch tools. |

Competing on "more content plus an AI tutor" is competing with general models
on their home ground. More lessons have low marginal value.

## Research findings

1. **The incumbent bar has moved to high-fidelity AI mocks.** The leading incumbent
   runs a 35-minute voice + whiteboard AI system-design interview that ends in
   a hire/no-hire call for a target level, rates four dimensions, quotes the
   candidate in a synced replay, and claims calibration against 10,000+
   human-led mocks (the incumbent's live mocks (the incumbent's public /live page, consulted 2026-11)).
   It covers system design only.
2. **Human mocks are retreating.** The leading incumbent ended human mocks and
   mentorship on 2026-05-31 because 1:1 work does not scale
   (sunset notice (the incumbent's public /mock-sunset page, consulted 2026-11)). Pramp's peer
   sessions moved to Aced (formerly Exponent); Google Interview Warmup is gone
   ([Interview Index](https://theinterviewindex.com/best-ai-mock-interview-tools/)).
3. **Nobody proves their feedback predicts anything.** An independent review
   notes that no vendor publishes evidence that its feedback predicts offers,
   and that AI feedback struggles to judge seniority fit and real judgment
   ([Interview Index](https://theinterviewindex.com/best-ai-mock-interview-tools/)).
4. **One interview is noise.** interviewing.io reports that only about 25% of
   candidates perform consistently across interviews, and 64% of candidates
   with at least one "strong hire" also received a "no hire"
   ([Aline Lerner](https://www.linkedin.com/posts/alinelerner_most-candidates-dont-realize-how-much-of-activity-7371195752565501952-N9f9)).
   Its mock outcomes were predictive enough to train a hiring model on ~200k
   interviews ([interviewing.io](https://interviewing.io/blog/we-built-a-predictive-model-for-eng-hiring-that-outperforms-both-recruiters-and-ll-ms-want-to-try-it)).
5. **General LLMs flatter.** Assistants give more positive feedback when users
   say they wrote the work, and LLM evaluators cave under user rebuttal
   ([sycophancy](https://www.chapterpal.com/s/7a7zq89r/towards-understanding-sycophancy-in-language-models),
   [evaluator rebuttal](https://aclanthology.org/2025.findings-emnlp.1222/)).
   Practitioner advice for ChatGPT mocks is "the rubric is the whole thing"
   ([example](https://www.youtube.com/watch?v=8zmXcamZwaU)): users must build
   the examiner themselves.
6. **Unassisted fundamentals matter more, not less.** Google, Cisco and
   McKinsey reintroduced in-person rounds against AI cheating, and Google bans
   AI tools in virtual interviews
   ([Computerworld](https://www.computerworld.com/article/4044734/to-counter-ai-cheating-companies-bring-back-in-person-job-interviews.html)).
   Rehearsing in a chat window, with search and edits available, trains the
   opposite conditions.
7. **New formats have no standard practice environment.** Meta pilots an
   AI-enabled coding interview ([Meta](https://www.linkedin.com/posts/meta_metacareers-interviewing-softwareengineering-activity-7386046074240737280-wnwA));
   AI-engineer loops have no standard shape
   ([techinterview.coach](https://techinterview.coach/blog/ai-engineer-interview)).
8. **LLM judges need anchors and validation.** Use observable criteria with
   anchored examples per score level, an explicit "insufficient evidence"
   option, and agreement checks against human labels that are rerun whenever
   the rubric, prompt or model changes
   ([LLM-as-judge standard](https://www.ai-standards.dev/docs/07-llmops/evaluation/llm-as-judge),
   [reliability without validity](https://arxiv.org/abs/2606.19544)).

## Positioning

> **A general LLM is your tutor. ClearBar is your exam room, your
> examiner and your record.** Learn anywhere; find out here whether you would
> pass, and what exactly would fail you.

The model is an engine inside the product, not the product. What a chat
window structurally cannot provide, however capable its model:

| Pillar | Why a chat window cannot provide it |
|---|---|
| **Exam room**: timed, unassisted, spoken, whiteboard, no hints | Chat is pausable, editable and searchable; users will not impose real constraints on themselves. |
| **Examiner**: level-anchored rubric, quoted evidence, "below bar" verdicts | Chat flatters, changes its standard per prompt, and has no fixed level anchors. |
| **Record**: readiness across many sessions, consistency, weakest dimension | Chat has no structured history; one session is noise (finding 4). |
| **Network**: peer mocks, recent interview reports, outcome calibration | Requires other people and post-cutoff data a model cannot have. |
| **Transparency**: published judge agreement and limits | No competitor publishes evidence (finding 3). Trust is a differentiator. |

## Claim boundaries

ClearBar's documentation is deliberately honest; this strategy keeps that.

- Verdicts are **"bar assessments against our published level rubric"**,
  never a prediction of any company's decision.
- Every rating cites the candidate's own words, or says "insufficient
  evidence". No evidence, no rating.
- Readiness is shown as a range with its sample size. One session never yields
  a confident readiness claim.
- Calibration claims are published only with the dataset size and agreement
  metrics behind them.
- Integrity signals (paste, focus loss, overtime) are recorded for the
  candidate's own report; they are not surveillance and are never shared.

## Strategy

### Stop or deprioritize

- Expanding lesson and quiz volume. Existing content becomes *remediation*
  linked from failing evidence, which is where it has value.
- A general AI chat tutor. That fights general models head-on.

Tracked in epic [#68](https://github.com/huangyingting/ClearBar/issues/68).

### Phase 1: exam room and examiner (works without external AI)

1. #56 Level-anchored interview rubrics per discipline (data, not prose).
2. #57 Evidence-based assessment: per-dimension ratings with quoted evidence,
   "insufficient evidence" and a bar verdict, from both the local grader and
   the managed AI prompt.
3. #58 Follow-ups that probe the weakest assessed dimension.
4. #59 Exam-conditions mock mode: countdown, no pause, no hints, recorded
   paste and focus loss, optional spoken answers.
5. #60 Mock report v2: bar verdict, "what would fail you" with quotes, linked
   remediation, comparison with earlier sessions.
6. #61 Whiteboard for design-discipline mocks.

### Phase 2: the record

7. #62 Readiness model per target (company, level, date): dimension ranges,
   consistency across sessions, next best action.
8. #63 Judge validation harness: a labeled golden set, agreement metrics in
   tests, and a public evaluation page.

### Phase 3: the network

9. #64 Peer mocks that use the same rubric for both seats.
10. #65 Post-interview reports feeding recent questions and outcome
    calibration.
11. #66 AI-assisted coding interview simulator for the new Meta-style format.

### Validate continuously

#67: Interview 8–10 candidates who already prepare with an LLM. Ask what makes them
uneasy, how they decide they are ready, and what they would pay for. If the
recurring answers are "I can't tell if I'm good enough", "the AI always says
I'm fine" and "I can't practice the pressure", Phase 1 is right.

## Status (2026-12-19)

Every roadmap item is implemented; see
[PREMIUM-WORKFLOWS.md](PREMIUM-WORKFLOWS.md) for behavior and boundaries. The
2026-12-18 core-loop pass ([#70](https://github.com/huangyingting/ClearBar/issues/70))
hardened the part of the product that has to be best:

- **Examiner.** Level-anchored rubrics, a local evidence check, and an AI
  examiner (`sandbox-ai-input-v3`, `gpt-6-luna` over Entra ID). It grades a
  whole interview once, as the median of three independent gradings, and the
  server verifies every quote verbatim before giving credit.
- **Interviewer.** Between turns, an AI interviewer asks one follow-up about
  what the candidate actually said. A turn never waits on AI: when the
  interviewer is slow or unavailable, a rubric follow-up takes over.
- **Exam room.** A server-timed countdown that follows the server's clock, a
  hard time limit with a 15-second grace period, blocked paste, recorded focus
  loss, spoken answers, a design whiteboard and an eight-turn full-length
  option.
- **Record.** Readiness per target interview counts only exam-conditions
  interviews graded as a whole by the AI examiner, one per exercise, from the
  last 60 days, and never fewer than three.
- **Transparency.** The maintainer seed set (23 cases, including 3 whole
  interviews and 2 adversarial answers) is not independent labels. On it, the
  AI examiner reaches 91% within-one-step agreement and weighted kappa 0.72.
  Across three runs of the same answers, 9% of its dimension ratings change,
  none by more than one step, compared with 23% for a single grading. The
  local check reaches 80% and 0.62 and is fooled by keyword-stuffed answers.
  A prompt injection did not raise the AI examiner's ratings. Results and
  limits are public on `/evaluation`.
- **Network.** Post-interview reports (k-anonymous aggregates, readiness
  calibration once enough outcomes exist), anonymous asynchronous peer review
  (independent labels with consent), and an AI-assisted coding simulator.

Validation (2026-11-27): desk research on public candidate evidence
([report](research/desk-research-2026-11.md)), plus 20 first-person candidate
accounts coded with the interview guide's template
([accounts](research/interviews.md)), which the owner accepted in place of live
interviews. Result: 3 of 4 hypotheses supported, 1 inconclusive (willingness
to pay) and none contradicted, so the roadmap stands. The evidence is public
and self-selected; three to five live interviews on pricing and trust would
close the remaining gap.

Live peer mocks shipped on 2026-11-27, gated by `PEER_PRACTICE_ENABLED`.

Still open: independent human labels at volume, and the operational items
that follow the owner approvals recorded in
[production/71-owner-approvals.md](production/71-owner-approvals.md).

## Success metrics

| Metric | Definition | Why it matters |
|---|---|---|
| Activation | Completes one exam-conditions mock within 7 days of sign-up | The exam room is the core value. |
| Honest signal | Share of reports with at least one "below bar" or "insufficient evidence" finding | A report that never criticizes is a chat window. |
| Habit | 3+ completed mocks within 14 days | Readiness needs several sessions. |
| Improvement | Median weakest-dimension rating change between mocks 1 and 3 | Proof the loop works. |
| Trust | Judge agreement with human labels (Phase 2) | Only publishable claim of calibration. |
