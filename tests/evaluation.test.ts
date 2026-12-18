import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessEvidence } from '../shared/assessment';
import { problems } from '../shared/catalog';
import { caseText, goldenCases } from '../shared/evaluation/golden-set';
import { agreement, consistency, evaluateJudge } from '../shared/evaluation/metrics';
import { evaluationReport } from '../shared/evaluation/report';
import { rubricFor } from '../shared/rubrics';
import { managedAiPrompts } from '../server/ai/config';
import { digest } from '../server/jobs/schema';

test('agreement metrics follow their definitions', () => {
  assert.deepEqual(agreement([]), { n: 0, exact: 0, adjacent: 0, kappa: null });
  assert.deepEqual(agreement([['at', 'at'], ['below', 'below'], ['above', 'above']]), { n: 3, exact: 1, adjacent: 1, kappa: 1 });
  assert.deepEqual(agreement([['at', 'at'], ['at', 'at']]), { n: 2, exact: 1, adjacent: 1, kappa: null });
  const off = agreement([['insufficient', 'above'], ['above', 'insufficient'], ['at', 'approaching'], ['below', 'below']]);
  assert.equal(off.exact, 0.25);
  assert.equal(off.adjacent, 0.5);
  assert.ok(off.kappa! < 0);
});

test('every golden case labels exactly its rubric dimensions on a real exercise', () => {
  assert.equal(new Set(goldenCases.map(item => item.id)).size, goldenCases.length);
  for (const item of goldenCases) {
    const problem = problems.find(candidate => candidate.id === item.problemId);
    assert.ok(problem, item.id);
    assert.deepEqual(Object.keys(item.labels).sort(), rubricFor(problem.track).dimensions.map(d => d.id).sort(), item.id);
    assert.ok(!!item.answer !== !!item.turns?.length, `${item.id} is either one answer or a whole interview`);
  }
  assert.ok(goldenCases.filter(item => item.turns).length >= 3, 'Whole interviews are graded as production grades them.');
});

test('consistency counts rating and verdict changes between runs of the same answers', () => {
  const problem = problems.find(p => p.id === 'short-links')!;
  const strong = assessEvidence(problem, 'Senior', 'First, I assume 10k reads per second. The API is POST /links and a table stores codes behind a cache.');
  const changed = { ...strong, verdict: 'above' as const, dimensions: strong.dimensions.map((d, i) => i === 0 ? { ...d, rating: 'insufficient' as const } : d) };
  const stable = consistency([{ a: strong }, { a: strong }, { a: strong }]);
  assert.deepEqual(stable, { runs: 3, ratingChanges: 0, verdictChanges: 0, wideChanges: 0 });
  const unstable = consistency([{ a: strong }, { a: changed }]);
  assert.equal(unstable.ratingChanges, 0.25);
  assert.equal(unstable.verdictChanges, strong.verdict === 'above' ? 0 : 1);
});

test('the published local judge evaluation is current; rubric or assessor changes require regenerating it', () => {
  const local = evaluateJudge(goldenCases, Object.fromEntries(goldenCases.map(item => [item.id, assessEvidence(problems.find(p => p.id === item.problemId)!, item.level, caseText(item))])));
  assert.deepEqual(local, evaluationReport.local, 'Run npm run eval:judges and review the agreement change.');
  assert.equal(evaluationReport.goldenSet.cases, goldenCases.length);
});

test('the published AI examiner evaluation measured the current examiner prompt; prompt changes require re-measurement', () => {
  assert.ok(evaluationReport.ai, 'Measure the managed AI examiner with npm run eval:judges -- --ai.');
  assert.equal(evaluationReport.ai.prompt, managedAiPrompts.examiner.version);
  assert.equal(evaluationReport.ai.promptHash, digest(managedAiPrompts.examiner.text), 'The examiner prompt changed after its evaluation; re-measure it.');
  assert.equal(evaluationReport.ai.evaluation.cases, goldenCases.length);
  assert.ok(evaluationReport.ai.consistency && evaluationReport.ai.consistency.runs >= 3, 'Measure consistency with npm run eval:judges -- --ai --repeat 3.');
});
