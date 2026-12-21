import assert from 'node:assert/strict';
import { test } from 'node:test';
import { transcriptEvidenceText, verifyJudgedAssessment, verifyJudgedSamples } from '../shared/assessment';
import { problems } from '../shared/catalog';
import { emptyState } from '../shared/domain';
import { awaitingGrade, followUpInput, gradeInput, recordMockTurn, weakestDimension } from '../shared/interview';
import { nextInterviewStep } from '../shared/preparation';
import { rubricFor } from '../shared/rubrics';
import type { MockSession } from '../shared/types';

const problem = problems.find(p => p.id === 'short-links')!;
function session(overrides: Partial<MockSession> = {}): MockSession {
  return { id: 'mock', problemId: problem.id, company: 'Meta', level: 'Senior', length: 3, question: 'Design a link shortener.', focus: -1,
    draft: '', revision: 0, turns: [], createdAt: '2026-12-01T00:00:00.000Z', grader: 'ai', ...overrides };
}

test('the interviewer receives the original brief, the transcript, the latest answer and the weakest dimension, never answer keys', () => {
  const mock = session({ draft: 'The API is POST /links and a table in the database stores each code, with a cache in front of storage.' });
  recordMockTurn(problem, mock);
  mock.question = 'How does a redirect flow through it?';
  mock.draft = 'A redirect hits the load balancer, then the cache, then the database on a miss.';
  const input = followUpInput(problem, mock);
  assert.equal(input.phase, 'follow-up');
  assert.equal(input.exercise.id, 'short-links');
  assert.equal(input.exercise.description, problem.description);
  assert.deepEqual(input.transcript.map(turn => turn.question), ['Design a link shortener.']);
  assert.equal(input.answer, mock.draft);
  assert.equal(input.turn, 2);
  assert.equal(input.turns, 3);
  assert.equal(input.focus, weakestDimension(problem, mock));
  assert.equal(input.focus, 'navigation');
  assert.ok(!JSON.stringify(input).includes('"keywords"'));
  assert.ok(!JSON.stringify(input).includes('"workedCase"'));
});

test('the examiner grades the whole transcript, and quotes verify against every answer and the final whiteboard', () => {
  const mock = session({ board: { nodes: [{ id: 'a', kind: 'cache', label: 'Cache', x: 0, y: 0 }], edges: [] } });
  for (const answer of ['First, I assume 10k redirects per second at peak and 100 million links a month.',
    'The API is POST /links; a table keyed by code sits behind a cache.', 'To summarize, reads dominate, so the cache absorbs them.']) {
    mock.draft = answer;
    recordMockTurn(problem, mock);
    mock.focus = 0;
  }
  const input = gradeInput(problem, mock);
  assert.equal(input.phase, 'grade');
  assert.equal(input.transcript.length, 3);
  assert.equal(input.whiteboard, 'Whiteboard components: Cache.');
  const text = transcriptEvidenceText(mock);
  const judged = verifyJudgedAssessment(rubricFor(problem.track), 'Senior', [
    { id: 'navigation', rating: 'at', evidence: ['I assume 10k redirects per second at peak'] },
    { id: 'solution', rating: 'approaching', evidence: ['a table keyed by code sits behind a cache', 'Whiteboard components: Cache.'], advice: 'Walk one request end to end.' },
    { id: 'depth', rating: 'below', evidence: ['sharded across five regions with quorum writes'], advice: 'Name what breaks first.' },
    { id: 'communication', rating: 'above', evidence: ['To summarize, reads dominate'], advice: 'Not needed above the bar.' },
  ], text);
  assert.deepEqual(judged.dimensions.map(d => [d.id, d.rating]), [['navigation', 'at'], ['solution', 'approaching'], ['depth', 'insufficient'], ['communication', 'above']]);
  assert.deepEqual(judged.dimensions[1].evidence, ['a table keyed by code sits behind a cache', 'Whiteboard components: Cache.']);
  assert.equal(judged.dimensions[1].advice, 'Walk one request end to end.');
  assert.equal(judged.dimensions[2].advice, 'Name what breaks first.');
  assert.equal(judged.dimensions[3].advice, undefined);
});

test('an AI-graded interview awaits its grade and becomes the next step until it is graded', () => {
  const done = session({ completedAt: '2026-12-02T00:00:00.000Z', turns: [] });
  assert.equal(awaitingGrade(done), true);
  assert.equal(awaitingGrade({ ...done, grader: 'local' }), false);
  assert.equal(awaitingGrade({ ...done, completedAt: undefined }), false);
  const state = { ...emptyState(), mocks: [done] };
  assert.equal(nextInterviewStep(state)?.action, 'Grade the interview');
  assert.equal(nextInterviewStep(state)?.to, '/premium/mock/mock');
});

test('independent gradings combine by the median verified rating, so an unverifiable quote cannot raise it', () => {
  const rubric = rubricFor(problem.track), text = 'First, I assume 10k redirects per second at peak.';
  const grading = (rating: 'below' | 'at' | 'above', quote: string) => [{ id: 'navigation', rating, evidence: [quote], rationale: `Rated ${rating}.` }];
  const median = verifyJudgedSamples(rubric, 'Senior', [grading('above', 'I assume 10k redirects per second'), grading('at', 'I assume 10k redirects'), grading('below', 'First, I assume')], text);
  assert.equal(median.dimensions[0].rating, 'at');
  assert.equal(median.dimensions[0].rationale, 'Rated at.');
  const fabricated = verifyJudgedSamples(rubric, 'Senior', [grading('above', 'quorum writes across regions'), grading('above', 'quorum writes across regions'), grading('at', 'I assume 10k redirects')], text);
  assert.equal(fabricated.dimensions[0].rating, 'insufficient', 'Two unverifiable gradings outvote one verified grading.');
  const even = verifyJudgedSamples(rubric, 'Senior', [grading('above', 'I assume 10k redirects'), grading('at', 'I assume 10k redirects')], text);
  assert.equal(even.dimensions[0].rating, 'at', 'With two gradings the lower one counts.');
});
