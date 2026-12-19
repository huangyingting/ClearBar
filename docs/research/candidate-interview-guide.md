# Candidate interview guide: does the positioning hold?

Tracks [#67](https://github.com/huangyingting/ClearBar/issues/67). The
product strategy rests on one hypothesis: candidates who already prepare with a
general LLM lack a trustworthy answer to "would I pass, and what would fail
me?", and they cannot rehearse real pressure in a chat window. These
interviews test that hypothesis before more is built on it.

## Who to talk to

Eight to ten candidates, each of whom:

- has a real technical interview scheduled or finished in the last 60 days;
- used ChatGPT, Claude, Gemini or similar to prepare at least three times;
- is not a studio maintainer, friend of one, or paid tester.

Aim for a spread: at least three senior-or-above, two career switchers or
juniors, and two who interview in a second language.

## Session (30 minutes, recorded only with consent)

1. **Context (3 min).** What role and level? Which company, and which rounds?
2. **Last preparation session (8 min).** "Walk me through the last time you
   used an AI to prepare. What did you ask? What did you do with the answer?"
   Ask for the actual prompt if they still have it. Do not mention the studio.
3. **Trust (6 min).** "How did you decide whether its feedback was right?"
   "Did it ever tell you something was weak? Did you believe it?"
4. **Readiness (5 min).** "How did you decide you were ready?" "What would
   have changed your mind?"
5. **Pressure (4 min).** "How was the real interview different from
   practice?" Probe for time pressure, speaking aloud, drawing, being
   interrupted and not being allowed to look things up.
6. **Willingness to pay (4 min).** "If something could tell you reliably
   whether you'd pass, what would that be worth before an interview that
   matters?" Ask for an amount, then ask what would make them distrust it.

Only after step 6, optionally show one mock interview report and ask what they
would do next because of it.

## What counts as support

| Hypothesis | Supported when most participants... | Contradicted when... |
|---|---|---|
| LLM feedback is not trusted for readiness | describe doubting, re-prompting or ignoring praise | report confidently calibrating from the LLM alone |
| No good readiness signal exists | cannot say how they decided they were ready, or used a gut feeling | name a reliable method they already use |
| Pressure is the gap | describe differences in time, speaking, drawing or interruption | say practice felt the same as the real interview |
| Paying for a verdict | give a non-trivial amount and conditions for trust | see no value beyond free LLM use |

## Synthesis template

Record one row per participant in `docs/research/interviews.md` (keep names
and employers out; use P1–P10):

```text
P#: role/level · rounds · LLM tools used
Last session: what they asked, what they did with it
Trust: quote
Readiness method: quote
Pressure gap: quote
Price and trust conditions: amount · conditions
Surprise: anything that contradicts the strategy
```

Then update the "Validate continuously" section of
[PRODUCT-STRATEGY.md](../PRODUCT-STRATEGY.md) with the tally against the table
above. If two or more hypotheses are contradicted, reorder the roadmap before
building further.

## Instrumented signals

The strategy's quantitative metrics are live for staff on `/staff`
(activation, honest signal, habit and improvement). The interviews explain
*why* those numbers move; review both together each month.
