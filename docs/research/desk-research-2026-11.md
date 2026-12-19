# Desk research: public candidate evidence (November 2026)

Secondary research for [#67](https://github.com/huangyingting/ClearBar/issues/67),
done on 2026-11-27 while the primary candidate interviews
([guide](candidate-interview-guide.md)) are still to be run. Everything here
comes from public posts, vendor pages and surveys. It shows what candidates
*say in public*, which is biased toward vocal users, and is **weaker evidence
than interviews**. Treat it as a prior for the interviews to confirm or
overturn, not as validation.

## Against the four hypotheses

| Hypothesis | Public evidence | Direction | Strength |
|---|---|---|---|
| LLM feedback is not trusted for readiness | Practitioners describe ChatGPT voice mocks as "far too nice" and say chatbots miss rambling unless told exactly how to assess ([Morpheos](https://dispatch.morpheos.llc/p/how-to-make-a-chatgpt-job-interview)). Prompt guides tell candidates to forbid praise without evidence ([Proficiently](https://proficiently.com/prompts/mock-interview/)). Reddit users call ChatGPT useful for rehearsing explanations but warn it confidently states wrong technical details and is "a practice partner, not an authority" ([r/leetcode](https://www.reddit.com/r/leetcode/comments/1djastf)). | Supports | Moderate: consistent across sources, but self-selected |
| No good readiness signal exists | Students grinding LeetCode and system design ask how to cope with "not knowing if you're ready". The advice is to test under interview-like conditions rather than wait to feel ready ([r/csMajors](https://www.reddit.com/r/csMajors/comments/1v14mpo/rising_senior_grinding_leetcode_system_design_how/)). interviewing.io data shows that only ~25% of candidates perform consistently, so single sessions mislead ([Aline Lerner](https://www.linkedin.com/posts/alinelerner_most-candidates-dont-realize-how-much-of-activity-7371195752565501952-N9f9)). No AI mock vendor publishes evidence that its verdicts predict offers ([Interview Index](https://theinterviewindex.com/best-ai-mock-interview-tools/)). | Supports | Moderate |
| Pressure is the gap | Candidates who freeze report that practising with a real person who challenges and pushes back helped most, along with timed, unfamiliar, spoken practice ([Thinksters](https://forum.thethinksters.com/t/anyone-else-completely-freeze-during-their-first-consulting-case-interview-what-actually-helped-you-get-past-that/5009), [r/interviews](https://www.reddit.com/r/interviews/comments/1vbqq0g/how_do_you_stop_interview_anxiety_from_erasing/)). | Supports | Moderate; partly from outside software engineering |
| Candidates pay for a trustworthy verdict | Human mocks start around $179 a session and are judged "worth it as a one-off final test" but hard to justify for building fundamentals ([TrueInterview review](https://trueinterview.io/study/interviewing-io-review-2026), [r/leetcode comparison](https://www.reddit.com/r/leetcode/comments/1eaohaz/mock_interview_websites_pay_comparison/)). The leading incumbent sells AI system-design mocks at about $10 each with a hire/no-hire call ([Hello Interview Live](https://www.hellointerview.com/live)). | Supports a two-tier market | Weak to moderate: price points exist, but our own willingness to pay is unknown |

Adoption context: general job-seeker surveys put AI use for interview
preparation at 11–36% depending on wording
([Criteria 2026](https://images.g2crowd.com/uploads/attachment/file/1736969/Criteria-Research-2026CandidateExperienceReport1.pdf),
[Omni 2026](https://www.omnirms.com/wp-content/uploads/2026/03/Omni-Candidate-Experience-Report-2026.pdf),
[iHire 2025](https://www.ihireveterinary.com/resourcecenter/employer/pages/40-7-of-candidates-have-used-ai-in-their-job-search-but-adoption-varies-by-generation),
[Employ 2026](https://pages.employinc.com/rs/659-JST-226/images/2026-Job-Seeker-Nation-Report.pdf)).
None of these is specific to developers.

## What this changes

- **No reordering.** All four hypotheses lean the same way as the strategy.
- **Human practice matters more than assumed.** The strongest anti-freeze
  evidence names a *real person* who pushes back, which supports investing
  in live peer mocks rather than treating them as optional.
- **Pricing has two anchors.** About $10 per AI mock with a verdict, and
  about $179 per human mock used as a final check. Free peer mocks on a
  shared rubric, plus a calibrated AI examiner, sit between them; the
  interviews should test that position directly.
- **Trust must be earned visibly.** Prompt guides that tell users to ban
  unearned praise show that candidates already know general models flatter.
  Quoted evidence and the public evaluation page answer that directly.

## Still unknown (needs the primary interviews)

- How candidates *actually* decide they are ready, versus what they post.
- What they would pay *us*, and what would make them distrust a verdict.
- Whether interviewing in a second language changes any of the above.
- Whether non-vocal users share the "too nice" complaint at all.
