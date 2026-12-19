import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessEvidence } from '../shared/assessment';
import { problems } from '../shared/catalog';
import { contactPattern, minimumCalibration } from '../shared/network';
import type { Assessment } from '../shared/types';
import { aggregateReports, calibrate, checkedPeerReview, peerAgreementFrom } from '../server/next/network';
import { countAbsences, sessionStatus } from '../server/next/peer-mocks';

const row = (user: string, company = 'Meta', topics = ['caching', 'sharding'], round = 'system-design' as const) =>
  ({ user_id: user, company, round, format: 'virtual', ai_policy: 'not-allowed', topics });

test('report aggregates need three different people and count each topic once per person', () => {
  assert.deepEqual(aggregateReports([row('a'), row('a'), row('b')]), []);
  const [cell] = aggregateReports([row('a'), row('a', 'Meta', ['caching', 'caching', 'queues']), row('b', 'Meta', ['caching']), row('c', 'Meta', ['queues'])]);
  assert.equal(cell.reporters, 3);
  assert.deepEqual(cell.topics, [{ id: 'caching', count: 2 }, { id: 'queues', count: 2 }]);
  assert.equal(cell.formats.virtual, 4);
  assert.deepEqual(aggregateReports([row('a', 'Google'), row('b', 'Google'), row('c', 'Meta')]), []);
});

test('calibration publishes a pass rate only after enough decided outcomes per readiness bucket', () => {
  const reliable = Array.from({ length: minimumCalibration }, (_, i) => ({ readiness: { status: 'reliable' as const }, outcome: i < 7 ? 'offer' as const : 'rejected' as const }));
  const buckets = calibrate([...reliable, { readiness: { status: 'not-yet' }, outcome: 'rejected' }, { readiness: { status: 'not-yet' }, outcome: 'pending' }, { readiness: null, outcome: 'offer' }]);
  assert.deepEqual(buckets.find(b => b.status === 'reliable'), { status: 'reliable', decided: 10, advanced: 7 });
  assert.deepEqual(buckets.find(b => b.status === 'not-yet'), { status: 'not-yet', decided: 1, advanced: null });
});

const transcript = [{ question: 'Design a short-link service.', answer: 'The API is POST /links and a table stores each code. I assume 10k reads per second.' }];
const review = (overrides: Record<string, unknown> = {}) => ({
  dimensions: [
    { id: 'navigation', rating: 'approaching', evidence: ['I assume 10k reads per second'] },
    { id: 'solution', rating: 'at', evidence: ['The API is POST /links'] },
    { id: 'depth', rating: 'insufficient', evidence: [] },
    { id: 'communication', rating: 'below', evidence: ['a table stores each code'] },
  ],
  comment: 'Clear API, but no trade-offs or failure handling yet.',
  ...overrides,
});

test('peer reviews rate every dimension and credit only verbatim quotes, with no contact details', () => {
  assert.equal(checkedPeerReview(review(), 'design-v1', transcript).dimensions.length, 4);
  const status = (code: number) => (error: { status?: number }) => error.status === code;
  assert.throws(() => checkedPeerReview(review({ dimensions: review().dimensions.slice(1) }), 'design-v1', transcript), status(400));
  assert.throws(() => checkedPeerReview(review({ dimensions: [...review().dimensions.slice(0, 3), { id: 'communication', rating: 'at', evidence: [] }] }), 'design-v1', transcript), /Quote the answer/);
  assert.throws(() => checkedPeerReview(review({ dimensions: [...review().dimensions.slice(0, 3), { id: 'communication', rating: 'at', evidence: ['an invented sentence here'] }] }), 'design-v1', transcript), /word for word/);
  assert.throws(() => checkedPeerReview(review({ comment: 'Great job, email me at someone@example.com for tips.' }), 'design-v1', transcript), /anonymous/);
  assert.throws(() => checkedPeerReview(review(), 'retired-v0', transcript), status(409));
  for (const text of ['see https://example.com', 'call +1 (555) 010-2030', 'www.example.org']) assert.ok(contactPattern.test(text), text);
  assert.ok(!contactPattern.test('p99 under 200 ms and 3 replicas'));
});

test('peer agreement is published only after enough consented reviews per judge', () => {
  const problem = problems.find(p => p.id === 'short-links')!;
  const local = assessEvidence(problem, 'Senior', transcript[0].answer);
  const peer = checkedPeerReview(review(), 'design-v1', transcript);
  assert.equal(peerAgreementFrom([{ judge: local, review: peer }]).local.agreement, null);
  const many = peerAgreementFrom(Array.from({ length: 20 }, () => ({ judge: local, review: peer })));
  assert.equal(many.local.reviews, 20);
  assert.equal(many.local.agreement?.n, 80);
  assert.equal(many.ai.agreement, null);
  const ai: Assessment = { ...local, judge: 'ai' };
  assert.equal(peerAgreementFrom([{ judge: ai, review: peer }]).ai.reviews, 1);
});

test('live peer mock rooms open early, close after a grace period, and count absences only once sessions end', () => {
  const now = Date.parse('2026-11-27T12:00:00Z');
  const row = (start: string, extra: Record<string, unknown> = {}) => ({ status: 'booked', starts_at: start, duration_minutes: 45, host_id: 'host', guest_id: 'guest', host_joined_at: null, guest_joined_at: null, ...extra });
  assert.equal(sessionStatus(row('2026-11-27T12:30:00Z'), now), 'booked');
  assert.equal(sessionStatus(row('2026-11-27T12:09:00Z'), now), 'live');
  assert.equal(sessionStatus(row('2026-11-27T11:00:00Z'), now), 'missed');
  assert.equal(sessionStatus(row('2026-11-27T11:00:00Z', { host_joined_at: 'x', guest_joined_at: 'y' }), now), 'live');
  assert.equal(sessionStatus(row('2026-11-27T11:00:00Z', { status: 'completed' }), now), 'completed');
  assert.equal(sessionStatus({ ...row('2026-11-27T13:00:00Z'), status: 'open' }, now), 'open');
  const rows = [row('2026-11-27T10:00:00Z', { guest_joined_at: 'y' }), row('2026-11-26T10:00:00Z', { host_joined_at: 'x' }), row('2026-11-27T11:50:00Z'), row('2026-10-01T10:00:00Z')];
  assert.equal(countAbsences('host', rows, now), 1);
  assert.equal(countAbsences('guest', rows, now), 1);
  assert.equal(countAbsences('someone-else', rows, now), 0);
});
