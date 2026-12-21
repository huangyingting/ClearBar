import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessEvidence, failingDimensions, mockEvidenceText, rateSignals, sessionAssessment, verdictFor, verifyJudgedAssessment, whiteboardText } from '../shared/assessment';
import { levels, practiceTracks, problems, quizTopics, tracks } from '../shared/catalog';
import { emptyState } from '../shared/domain';
import { nextMockQuestion } from '../shared/premium';
import { remediationFor, rubricFor, rubrics } from '../shared/rubrics';
import { userStateSchema } from '../server/db/state-schema';
import type { Feedback, MockSession, MockTurn, Whiteboard } from '../shared/types';

const strongDesign = `First, the functional requirements: users can create a short link and users can resolve it. Out of scope: analytics.
Non-functional: resolution latency under 50 ms at p99 and high availability. I assume 100 million new links per month and 10k reads per second.
The API is POST /links returning a code, and GET /:code redirects. The data model is a table keyed by code in a database, with a cache in front of it for hot links.
When a user resolves a link, the request flow goes from the load balancer to the redirect service, then the cache, then storage.
Codes come from a hash with collision checks so each code is unique; we rate limit creation to stop abuse.
The trade-off: a counter-based ID instead of a hash avoids collisions but leaks volume. If the cache fails we fall back to the database and retry with backoff.
We shard the table by code to remove the write bottleneck, accept eventual consistency for replicas, and alert on p99 latency metrics.
To summarize, the design favors read latency; should I go deeper on the ID generator?`;

test('every practice discipline has a complete, monotonic, level-anchored rubric with real remediation', () => {
  const ids = rubrics.map(rubric => rubric.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const track of practiceTracks) assert.ok(rubricFor(track));
  const lessons = new Set(tracks.flatMap(track => track.lessons.map(lesson => `${track.id}/${lesson.id}`)));
  for (const rubric of rubrics) {
    assert.match(rubric.id, /-v\d+$/);
    assert.equal(new Set(rubric.dimensions.map(d => d.id)).size, rubric.dimensions.length);
    for (const dimension of rubric.dimensions) {
      assert.equal(new Set(dimension.signals.map(s => s.id)).size, dimension.signals.length, dimension.id);
      for (const level of levels) {
        assert.ok(dimension.expectations[level].length > 10, `${rubric.id}/${dimension.id}/${level}`);
        assert.ok(dimension.bar[level] >= 1 && dimension.bar[level] <= dimension.signals.length, `${rubric.id}/${dimension.id}/${level}`);
      }
      const ladder = (['Junior', 'Mid-level', 'Senior', 'Staff'] as const).map(level => dimension.bar[level]);
      assert.deepEqual(ladder, [...ladder].sort((a, b) => a - b), `${rubric.id}/${dimension.id} bars rise with level`);
      for (const item of dimension.remediation) {
        assert.ok(lessons.has(item.lesson), item.lesson);
        assert.ok(quizTopics.some(topic => topic.id === item.quiz), item.quiz);
      }
      for (const track of rubric.tracks) assert.ok(remediationFor(dimension, track));
    }
  }
});

test('signal counts map to ratings, and a missing or failing dimension blocks an at-bar verdict', () => {
  assert.equal(rateSignals(0, 1, 4), 'insufficient');
  assert.equal(rateSignals(1, 3, 4), 'below');
  assert.equal(rateSignals(2, 3, 4), 'approaching');
  assert.equal(rateSignals(3, 3, 5), 'at');
  assert.equal(rateSignals(4, 3, 4), 'above');
  assert.equal(rateSignals(5, 3, 5), 'above');
  assert.equal(verdictFor([{ rating: 'at' }, { rating: 'above' }, { rating: 'at' }, { rating: 'at' }]), 'at');
  assert.equal(verdictFor([{ rating: 'above' }, { rating: 'above' }, { rating: 'at' }, { rating: 'at' }]), 'above');
  assert.equal(verdictFor([{ rating: 'above' }, { rating: 'above' }, { rating: 'approaching' }, { rating: 'above' }]), 'approaching');
  assert.equal(verdictFor([{ rating: 'above' }, { rating: 'insufficient' }, { rating: 'above' }, { rating: 'above' }]), 'approaching');
  assert.equal(verdictFor([{ rating: 'below' }, { rating: 'insufficient' }, { rating: 'above' }, { rating: 'above' }]), 'below');
});

test('local assessment quotes only the candidate’s own words and credits nothing it cannot quote', () => {
  const problem = problems.find(p => p.id === 'short-links')!;
  const thin = assessEvidence(problem, 'Senior', 'I would use some servers and make it work well for everyone involved.');
  assert.equal(thin.rubric, 'design-v1');
  assert.equal(thin.verdict, 'below');
  assert.ok(thin.dimensions.every(d => d.rating === 'insufficient' || d.rating === 'below'));
  assert.equal(failingDimensions(thin).length, 3);

  const strong = assessEvidence(problem, 'Senior', strongDesign);
  for (const dimension of strong.dimensions) {
    assert.ok(['at', 'above'].includes(dimension.rating), `${dimension.id} was ${dimension.rating}`);
    assert.ok(dimension.evidence.length > 0 && dimension.evidence.length <= 2);
    for (const quote of dimension.evidence) assert.ok(strongDesign.includes(quote), quote);
  }
  assert.ok(['at', 'above'].includes(strong.verdict));
  assert.deepEqual(failingDimensions(strong), []);
  const ratingIndex = (r: string) => ['insufficient', 'below', 'approaching', 'at', 'above'].indexOf(r);
  const junior = assessEvidence(problem, 'Junior', strongDesign), staff = assessEvidence(problem, 'Staff', strongDesign);
  strong.dimensions.forEach((d, i) => {
    assert.ok(ratingIndex(junior.dimensions[i].rating) >= ratingIndex(d.rating));
    assert.ok(ratingIndex(staff.dimensions[i].rating) <= ratingIndex(d.rating));
  });
});

test('behavioral ownership requires the candidate’s own actions, not the team’s', () => {
  const problem = problems.find(p => p.id === 'conflict-story')!;
  const team = assessEvidence(problem, 'Senior', 'We had a disagreement about the database. We discussed it and we chose Postgres. It went fine.');
  assert.equal(team.dimensions.find(d => d.id === 'ownership')!.rating, 'insufficient');
  const owned = assessEvidence(problem, 'Senior', 'My role was tech lead. I decided to benchmark both options and I proposed Postgres to the other team. As a result, p99 latency dropped 40%. I learned to bring data early, and since then I start design reviews with a benchmark.');
  assert.ok(['at', 'above'].includes(owned.dimensions.find(d => d.id === 'ownership')!.rating));
  assert.ok(['at', 'above'].includes(owned.dimensions.find(d => d.id === 'results')!.rating));
});

test('follow-ups probe the weakest assessed dimension once, deterministically', () => {
  const problem = problems.find(p => p.id === 'short-links')!;
  const turn = (answer: string, question = 'Opening'): MockTurn => {
    const feedback: Feedback = { source: 'rubric', score: 40, strengths: [], improvements: [], summary: 'Fixture.', assessment: assessEvidence(problem, 'Senior', answer) };
    return { question, focus: -1, answer, feedback };
  };
  const session: MockSession = { id: 'mock', problemId: problem.id, company: 'Meta', level: 'Senior', length: 5, question: '', focus: -1, draft: '', revision: 0, createdAt: '',
    turns: [turn('The API is POST /links and a table in the database stores codes, with a cache and a service behind a load balancer. When a user resolves a link the request flow hits the cache first. Codes use a hash to stay unique and we rate limit abuse.')] };
  const rubric = rubricFor(problem.track);
  const first = nextMockQuestion(problem, session);
  assert.equal(first.question, nextMockQuestion(problem, session).question);
  assert.ok(first.question.includes(rubric.dimensions.find(d => d.id === 'navigation')!.probe), first.question);
  session.turns.push(turn('More components and a bigger cache in the service.', first.question));
  const second = nextMockQuestion(problem, session);
  assert.ok(!second.question.includes(rubric.dimensions.find(d => d.id === 'navigation')!.probe));
  assert.ok(rubric.dimensions.some(d => d.id !== 'navigation' && second.question.includes(d.probe)), second.question);
});

test('assessments persist with feedback while legacy feedback without them stays valid', () => {
  const problem = problems.find(p => p.id === 'short-links')!;
  const assessment = assessEvidence(problem, 'Senior', strongDesign);
  const legacy: MockTurn = { question: 'q', focus: -1, answer: 'a', feedback: { source: 'rubric', score: 10, strengths: [], improvements: [], summary: 's' } };
  const assessed: MockTurn = { ...legacy, answer: strongDesign, feedback: { ...legacy.feedback, assessment } };
  const mock = (turns: MockTurn[]): MockSession => ({ id: `m${turns.length}`, problemId: problem.id, company: 'Meta', level: 'Senior', length: 3, question: 'q', focus: 0, draft: '', revision: 1, createdAt: '2026-11-26T00:00:00.000Z', turns });
  const state = userStateSchema.parse({ ...emptyState(), mocks: [mock([legacy]), mock([assessed, assessed])] });
  assert.deepEqual(state.mocks[1].turns[0].feedback.assessment, assessment);
  assert.equal(sessionAssessment(problem, state.mocks[0]), null);
  assert.equal(sessionAssessment(problem, state.mocks[1])!.rubric, 'design-v1');
  assert.throws(() => userStateSchema.parse({ ...emptyState(), mocks: [mock([{ ...assessed, feedback: { ...assessed.feedback, assessment: { ...assessment, verdict: 'insufficient' as never } } }])] }));
});

test('whiteboard components and connections become quotable solution-design evidence', () => {
  const problem = problems.find(p => p.id === 'short-links')!;
  const board: Whiteboard = {
    nodes: [{ id: 'c', kind: 'client', label: 'Client', x: 8, y: 8 }, { id: 'k', kind: 'cache', label: 'Redis', x: 320, y: 8 }, { id: 'd', kind: 'database', label: 'Database', x: 640, y: 8 }],
    edges: [{ from: 'c', to: 'k' }, { from: 'k', to: 'd', label: 'cache miss' }, { from: 'k', to: 'missing' }],
  };
  assert.equal(whiteboardText(board), 'Whiteboard components: Client, Redis (cache), Database.\nWhiteboard connections: Client → Redis; Redis → Database (cache miss).');
  assert.equal(whiteboardText({ nodes: [], edges: [] }), '');
  assert.equal(mockEvidenceText('answer'), 'answer');
  const spoken = 'I would keep the mapping somewhere and return a redirect quickly for every visitor.';
  const without = assessEvidence(problem, 'Senior', spoken).dimensions.find(d => d.id === 'solution')!;
  const drawn = assessEvidence(problem, 'Senior', mockEvidenceText(spoken, board)).dimensions.find(d => d.id === 'solution')!;
  assert.ok(drawn.signals.includes('components') && drawn.signals.includes('data-model'));
  assert.ok(drawn.signals.length > without.signals.length);
  assert.ok(drawn.evidence.some(quote => quote.startsWith('Whiteboard components:')));
  const turn: MockTurn = { question: 'q', focus: -1, answer: spoken, board, feedback: { source: 'rubric', score: 0, strengths: [], improvements: [], summary: 's', assessment: assessEvidence(problem, 'Senior', spoken) } };
  assert.ok(sessionAssessment(problem, { level: 'Senior', turns: [turn] })!.dimensions.find(d => d.id === 'solution')!.signals.includes('components'));
});

test('AI judgements keep only verbatim quotes, earn no credit without them, and never set their own verdict', () => {
  const problem = problems.find(p => p.id === 'short-links')!, rubric = rubricFor(problem.track);
  const answer = 'Users can create a link and resolve it; I assume 10k reads per second.\nThe API is POST /links and a table stores codes.';
  const judged = verifyJudgedAssessment(rubric, 'Senior', [
    { id: 'navigation', rating: 'above', evidence: ['users can   create a link', 'we handle a billion users globally'], rationale: 'Scopes the core flow and scale.' },
    { id: 'solution', rating: 'at', evidence: ['The API is POST /links'] },
    { id: 'depth', rating: 'above', evidence: ['sharding with consistent hashing'] },
    { id: 'communication', rating: 'insufficient', evidence: ['I assume 10k reads per second'] },
    { id: 'invented', rating: 'above', evidence: ['The API is POST /links'] },
  ], answer);
  assert.equal(judged.judge, 'ai');
  assert.deepEqual(judged.dimensions.map(d => d.id), rubric.dimensions.map(d => d.id));
  const byId = Object.fromEntries(judged.dimensions.map(d => [d.id, d]));
  assert.deepEqual(byId.navigation.evidence, ['users can   create a link']);
  assert.equal(byId.navigation.rating, 'above');
  assert.equal(byId.navigation.rationale, 'Scopes the core flow and scale.');
  assert.equal(byId.depth.rating, 'insufficient');
  assert.deepEqual(byId.depth.evidence, []);
  assert.equal(byId.communication.rating, 'insufficient');
  assert.deepEqual(byId.communication.evidence, []);
  assert.equal(judged.verdict, 'below');
  assert.equal(verifyJudgedAssessment(rubric, 'Senior', [], answer).dimensions.every(d => d.rating === 'insufficient'), true);
  assert.equal(verifyJudgedAssessment(rubric, 'Senior', [{ id: 'solution', rating: 'at', evidence: ['POST'] }], answer).dimensions[1].rating, 'insufficient');

  const turn = (assessment: typeof judged): MockTurn => ({ question: 'q', focus: -1, answer, feedback: { source: 'ai', score: 50, strengths: [], improvements: [], summary: 's', assessment } });
  const later = { ...judged, dimensions: judged.dimensions.map(d => d.id === 'depth' ? { ...d, rating: 'at' as const, evidence: ['The API is POST /links'] } : d.id === 'navigation' ? { ...d, rating: 'below' as const } : d) };
  const merged = sessionAssessment(problem, { level: 'Senior', turns: [turn(judged), turn(later)] })!;
  assert.equal(merged.judge, 'ai');
  assert.equal(merged.dimensions.find(d => d.id === 'navigation')!.rating, 'above');
  assert.equal(merged.dimensions.find(d => d.id === 'depth')!.rating, 'at');
  assert.equal(merged.verdict, 'approaching');
  const mixed = sessionAssessment(problem, { level: 'Senior', turns: [turn(judged), { ...turn(judged), feedback: { ...turn(judged).feedback, assessment: assessEvidence(problem, 'Senior', answer) } }] })!;
  assert.equal(mixed.judge, undefined);
});
