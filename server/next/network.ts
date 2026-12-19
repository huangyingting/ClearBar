import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { mockEvidenceText, quoteFound } from '../../shared/assessment';
import { companies, levels, problems, quizTopics } from '../../shared/catalog';
import { agreement } from '../../shared/evaluation/metrics';
import {
  aiPolicies, contactPattern, interviewFormats, interviewRounds, maximumAssignments, maximumOpenRequests, minimumCalibration,
  minimumReporters, outcomes, peerClaimHours, roundTracks,
  type CalibrationBucket, type InterviewReport, type InterviewReportsView, type PeerReview, type PeerReviewAssignment,
  type PeerReviewRequest, type PeerReviewsView, type PeerTranscriptTurn, type ReportCell,
} from '../../shared/network';
import { disciplineReadiness, type ReadinessStatus } from '../../shared/readiness';
import { nextAiCapability } from './ai';
import { rubricById, rubricFor } from '../../shared/rubrics';
import type { Assessment, BarRating, MockSession } from '../../shared/types';
import { loadAuthSettings } from '../auth/config';
import { assertCsrf } from '../auth/csrf';
import { currentManagedAuthSession } from '../auth/session';
import type { ManagedAuthSession } from '../auth/adapter';
import type { Database } from '../db/connection';
import { prismaConnection } from '../db/prisma';
import { StateRepository } from '../db/state-repository';
import { HttpError } from '../http-error';
import { IdentityLimits } from '../identity/limits';
import { assertAccountSession } from './identity';
import { currentStaffRoles } from './staff';
import { assertPeerPractice } from './capabilities';

const activeStatus = ['active'] as const;
const identifier = z.string().min(1).max(200);
const ratings = ['insufficient', 'below', 'approaching', 'at', 'above'] as const;
const reportCompanies = [...companies, 'Other'] as const;

export function checked<T>(schema: z.ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new HttpError(400, message);
  return parsed.data;
}

async function contributionLimit(db: Database, owner: string) {
  const settings = loadAuthSettings();
  if (!settings) throw new HttpError(503, 'Authentication is not configured.');
  const decision = await new IdentityLimits(db, settings.secret).consume('community-account', owner);
  if (!decision.allowed) {
    throw new HttpError(429, 'Too many contributions. Wait before trying again.', { 'Retry-After': String(decision.retryAfter) });
  }
}

export async function memberOperation<T>(request: Request, mutation: boolean, operation: (db: Database, session: ManagedAuthSession) => Promise<T>) {
  const session = await currentManagedAuthSession(request);
  if (!session) throw new HttpError(401, 'Sign in to use interview reports and peer reviews.');
  if (session.status !== 'active') throw new HttpError(403, 'This account is not available for community contributions.');
  if (mutation) assertCsrf(request, session);
  const db = prismaConnection();
  if (mutation) await contributionLimit(db, session.userId);
  return db.transaction(async () => {
    await assertAccountSession(db, session, false, activeStatus);
    const result = await operation(db, session);
    await assertAccountSession(db, session, false, activeStatus);
    return result;
  });
}

export function json<T>(value: unknown): T {
  return (typeof value === 'string' ? JSON.parse(value) : value) as T;
}
export function iso(value: unknown) {
  return value instanceof Date ? value.toISOString() : String(value);
}

// Post-interview reports

function currentMonth(now = new Date()) {
  return now.toISOString().slice(0, 7);
}
function monthOffset(month: string, months: number) {
  const [year, value] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, value - 1 + months, 1));
  return date.toISOString().slice(0, 7);
}
const reportSchema = z.strictObject({
  company: z.enum(reportCompanies),
  level: z.enum(levels),
  round: z.enum(interviewRounds),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  format: z.enum(interviewFormats),
  aiPolicy: z.enum(aiPolicies),
  topics: z.array(z.string().min(1).max(80)).min(1).max(6),
  selfRating: z.enum(['below', 'approaching', 'at', 'above']),
  outcome: z.enum(outcomes),
  linkReadiness: z.boolean(),
});
const outcomeSchema = z.strictObject({ revision: z.number().int().min(0).max(100000), outcome: z.enum(outcomes) });

function reportFromRow(row: Record<string, unknown>): InterviewReport {
  return {
    id: String(row.id), company: String(row.company), level: row.level as InterviewReport['level'], round: row.round as InterviewReport['round'],
    month: String(row.month), format: row.format as InterviewReport['format'], aiPolicy: row.ai_policy as InterviewReport['aiPolicy'],
    topics: json<string[]>(row.topics), selfRating: row.self_rating as InterviewReport['selfRating'], outcome: row.outcome as InterviewReport['outcome'],
    readiness: row.readiness === null ? null : json(row.readiness), revision: Number(row.revision), createdAt: iso(row.created_at),
  };
}

/** Cells require several different reporters, and each topic is counted once per person. */
export function aggregateReports(rows: { user_id: string; company: string; round: InterviewReport['round']; format: string; ai_policy: string; topics: string[] }[]): ReportCell[] {
  const groups = new Map<string, typeof rows>();
  for (const row of rows) groups.set(`${row.company}\u0000${row.round}`, [...groups.get(`${row.company}\u0000${row.round}`) ?? [], row]);
  return [...groups.values()].flatMap(group => {
    const people = new Set(group.map(row => row.user_id));
    if (people.size < minimumReporters) return [];
    const topicPeople = new Map<string, Set<string>>();
    for (const row of group) for (const topic of new Set(row.topics)) topicPeople.set(topic, (topicPeople.get(topic) ?? new Set()).add(row.user_id));
    const formats: Record<string, number> = {};
    for (const row of group) formats[row.format] = (formats[row.format] ?? 0) + 1;
    return [{
      company: group[0].company, round: group[0].round, reporters: people.size, formats,
      aiAllowed: group.filter(row => row.ai_policy === 'allowed').length,
      topics: [...topicPeople].map(([id, set]) => ({ id, count: set.size })).filter(topic => topic.count >= 2)
        .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)).slice(0, 8),
    }];
  }).sort((a, b) => b.reporters - a.reporters || a.company.localeCompare(b.company));
}

/** Pass rates by pre-interview readiness, shown only once enough outcomes are decided to mean anything. */
export function calibrate(rows: { readiness: { status: ReadinessStatus } | null; outcome: InterviewReport['outcome'] }[]): CalibrationBucket[] {
  const statuses: ReadinessStatus[] = ['no-evidence', 'gathering', 'not-yet', 'inconsistent', 'reliable'];
  return statuses.map(status => {
    const decided = rows.filter(row => row.readiness?.status === status && ['advanced', 'offer', 'rejected'].includes(row.outcome));
    const advanced = decided.filter(row => row.outcome !== 'rejected').length;
    return { status, decided: decided.length, advanced: decided.length >= minimumCalibration ? advanced : null };
  });
}

async function reportsView(db: Database, owner: string): Promise<InterviewReportsView> {
  const to = currentMonth(), from = monthOffset(to, -11);
  const mine = (await db.prepare('SELECT * FROM interview_reports WHERE user_id=? ORDER BY created_at DESC,id LIMIT 50').all(owner)).map(reportFromRow);
  const recent = await db.prepare('SELECT user_id,company,round,format,ai_policy,topics FROM interview_reports WHERE month>=? AND month<=? ORDER BY created_at DESC LIMIT 5000').all(from, to);
  const linked = await db.prepare(`SELECT readiness,outcome FROM interview_reports WHERE readiness IS NOT NULL AND outcome IN ('advanced','offer','rejected')
    ORDER BY created_at DESC LIMIT 5000`).all();
  return {
    mine,
    cells: aggregateReports(recent.map(row => ({ user_id: String(row.user_id), company: String(row.company), round: row.round as InterviewReport['round'],
      format: String(row.format), ai_policy: String(row.ai_policy), topics: json<string[]>(row.topics) }))),
    calibration: calibrate(linked.map(row => ({ readiness: json(row.readiness), outcome: row.outcome as InterviewReport['outcome'] }))),
    window: { from, to },
  };
}

export function interviewReports(request: Request) {
  return memberOperation(request, false, (db, session) => reportsView(db, session.userId));
}

export function createInterviewReport(request: Request, input: unknown) {
  const value = checked(reportSchema, input, 'Choose a company, level, round, month, format, AI policy, one to six known topics, a self-rating and an outcome.');
  const now = currentMonth();
  if (value.month > now || value.month < monthOffset(now, -23)) throw new HttpError(400, 'Report interviews from the last two years, not future months.');
  if (new Set(value.topics).size !== value.topics.length || value.topics.some(topic => !quizTopics.some(candidate => candidate.id === topic))) {
    throw new HttpError(400, 'Choose distinct topics from the ClearBar topic list.');
  }
  return memberOperation(request, true, async (db, session) => {
    const count = await db.prepare('SELECT count(*)::integer AS count FROM interview_reports WHERE user_id=?').get(session.userId);
    if (Number(count?.count) >= 50) throw new HttpError(400, 'You can keep up to 50 interview reports.');
    const track = roundTracks[value.round];
    let readiness = null;
    if (value.linkReadiness && track) {
      const state = await new StateRepository(db).read(session.userId);
      const discipline = disciplineReadiness(rubricFor(track), value.level, state.mocks, nextAiCapability() ? 'ai' : 'local');
      readiness = { rubric: discipline.rubric.id, status: discipline.status, sessions: discipline.sessions, atBar: discipline.atBar };
    }
    await db.prepare(`INSERT INTO interview_reports (id,user_id,company,level,round,month,format,ai_policy,topics,self_rating,outcome,readiness)
      VALUES (?,?,?,?,?,?,?,?,?::jsonb,?,?,?::jsonb)`).run(randomUUID(), session.userId, value.company, value.level, value.round, value.month,
      value.format, value.aiPolicy, JSON.stringify(value.topics), value.selfRating, value.outcome, readiness === null ? null : JSON.stringify(readiness));
    return reportsView(db, session.userId);
  });
}

export function updateInterviewOutcome(request: Request, id: string, input: unknown) {
  const reportId = checked(identifier, id, 'Invalid interview report.');
  const value = checked(outcomeSchema, input, 'Provide the saved revision and an outcome.');
  return memberOperation(request, true, async (db, session) => {
    const changed = await db.prepare(`UPDATE interview_reports SET outcome=?,revision=revision+1,updated_at=clock_timestamp()
      WHERE id=? AND user_id=? AND revision=? RETURNING id`).get(value.outcome, reportId, session.userId, value.revision);
    if (!changed) throw new HttpError(409, 'This report changed or is not yours. Reload before updating it.');
    return reportsView(db, session.userId);
  });
}

export function deleteInterviewReport(request: Request, id: string) {
  const reportId = checked(identifier, id, 'Invalid interview report.');
  return memberOperation(request, true, async (db, session) => {
    const removed = await db.prepare('DELETE FROM interview_reports WHERE id=? AND user_id=? RETURNING id').get(reportId, session.userId);
    if (!removed) throw new HttpError(404, 'Interview report not found.');
    return reportsView(db, session.userId);
  });
}

// Peer reviews

const peerRequestSchema = z.strictObject({ mockId: identifier, acknowledged: z.literal(true), labelConsent: z.boolean() });
const peerReviewSchema = z.strictObject({
  dimensions: z.array(z.strictObject({ id: z.string().min(1).max(80), rating: z.enum(ratings), evidence: z.array(z.string().trim().max(300)).max(2) })).min(1).max(12),
  comment: z.string().trim().min(20).max(1500),
});

function transcriptText(transcript: PeerTranscriptTurn[]) {
  return transcript.map(turn => mockEvidenceText(turn.answer, turn.board)).join('\n');
}
function requestFromRow(row: Record<string, unknown>): PeerReviewRequest {
  return {
    id: String(row.id), mockId: String(row.mock_id), problemId: String(row.problem_id), track: String(row.track), rubric: String(row.rubric),
    level: row.level as PeerReviewRequest['level'], status: row.status as PeerReviewRequest['status'], labelConsent: row.label_consent === true,
    createdAt: iso(row.created_at), review: row.review === null ? null : json<PeerReview>(row.review),
    reviewedAt: row.reviewed_at === null ? null : iso(row.reviewed_at), flagged: row.flagged === true,
  };
}

/** Validates a peer review against the rubric: every dimension rated, and credit only with a verbatim quote. */
export function checkedPeerReview(input: unknown, rubricId: string, transcript: PeerTranscriptTurn[]): PeerReview {
  const value = checked(peerReviewSchema, input, 'Rate every rubric dimension with up to two quotes, and write a 20 to 1,500 character comment.');
  const rubric = rubricById(rubricId);
  if (!rubric) throw new HttpError(409, 'This review uses a retired rubric.');
  const ids = rubric.dimensions.map(d => d.id);
  if (value.dimensions.length !== ids.length || ids.some(id => !value.dimensions.some(d => d.id === id))) {
    throw new HttpError(400, 'Rate each rubric dimension exactly once.');
  }
  if (contactPattern.test(value.comment)) throw new HttpError(400, 'Remove links, email addresses and phone numbers; peer reviews stay anonymous.');
  const text = transcriptText(transcript);
  const dimensions = ids.map(id => {
    const dimension = value.dimensions.find(d => d.id === id)!;
    const evidence = dimension.evidence.filter(Boolean);
    if (evidence.some(quote => !quoteFound(text, quote))) throw new HttpError(400, `Quotes for ${id} must be copied word for word from the answers (at least 8 characters).`);
    if (dimension.rating !== 'insufficient' && !evidence.length) throw new HttpError(400, `Quote the answer to support your ${id} rating, or rate it as no evidence.`);
    return { id, rating: dimension.rating as BarRating, evidence: dimension.rating === 'insufficient' ? [] : evidence };
  });
  return { dimensions, comment: value.comment };
}

async function releaseExpiredClaims(db: Database) {
  await db.prepare(`UPDATE peer_review_requests SET status='open',reviewer_id=NULL,claimed_at=NULL,revision=revision+1
    WHERE status='claimed' AND claimed_at < clock_timestamp() - interval '${peerClaimHours} hours'`).run();
}

async function peerView(db: Database, owner: string): Promise<PeerReviewsView> {
  await releaseExpiredClaims(db);
  const requests = (await db.prepare('SELECT * FROM peer_review_requests WHERE user_id=? ORDER BY created_at DESC,id LIMIT 100').all(owner)).map(requestFromRow);
  const assignments: PeerReviewAssignment[] = (await db.prepare(`SELECT id,problem_id,track,rubric,level,transcript,claimed_at FROM peer_review_requests
    WHERE reviewer_id=? AND status='claimed' ORDER BY claimed_at,id`).all(owner)).map(row => ({
    id: String(row.id), problemId: String(row.problem_id), track: String(row.track), rubric: String(row.rubric), level: row.level as PeerReviewAssignment['level'],
    transcript: json(row.transcript), claimedAt: iso(row.claimed_at),
    expiresAt: new Date(new Date(iso(row.claimed_at)).getTime() + peerClaimHours * 3_600_000).toISOString(),
  }));
  const queue = (await db.prepare(`SELECT id,problem_id,track,rubric,level,jsonb_array_length(transcript) AS turns,created_at FROM peer_review_requests
    WHERE status='open' AND user_id<>? ORDER BY created_at,id LIMIT 10`).all(owner)).map(row => ({
    id: String(row.id), problemId: String(row.problem_id), track: String(row.track), rubric: String(row.rubric), level: row.level as PeerReviewAssignment['level'],
    turns: Number(row.turns), createdAt: iso(row.created_at),
  }));
  const reviewed = await db.prepare(`SELECT count(*)::integer AS count FROM peer_review_requests WHERE reviewer_id=? AND status='reviewed'`).get(owner);
  return { requests, assignments, queue, reviewed: Number(reviewed?.count ?? 0) };
}

export function peerReviews(request: Request) {
  return memberOperation(request, false, (db, session) => peerView(db, session.userId));
}

export function requestPeerReview(request: Request, input: unknown) {
  assertPeerPractice();
  const value = checked(peerRequestSchema, input, 'Choose a completed mock interview and confirm that another member will read your answers.');
  return memberOperation(request, true, async (db, session) => {
    const state = await new StateRepository(db).read(session.userId);
    const mock = state.mocks.find(candidate => candidate.id === value.mockId);
    if (!mock?.completedAt || !mock.assessment) throw new HttpError(400, 'Only completed, assessed mock interviews can be peer reviewed.');
    const problem = problems.find(candidate => candidate.id === mock.problemId);
    if (!problem) throw new HttpError(409, 'The mock interview exercise is unavailable.');
    const open = await db.prepare(`SELECT count(*)::integer AS count FROM peer_review_requests WHERE user_id=? AND status IN ('open','claimed')`).get(session.userId);
    if (Number(open?.count) >= maximumOpenRequests) throw new HttpError(400, `You can have ${maximumOpenRequests} peer review requests waiting at once.`);
    const transcript: PeerTranscriptTurn[] = mock.turns.map(turn => ({ question: turn.question, answer: turn.answer, ...(turn.board?.nodes.length ? { board: turn.board } : {}) }));
    const existing = await db.prepare('SELECT status FROM peer_review_requests WHERE user_id=? AND mock_id=? FOR UPDATE').get(session.userId, mock.id);
    if (existing && existing.status !== 'withdrawn') throw new HttpError(409, 'This interview already has a peer review request.');
    if (existing) {
      await db.prepare(`UPDATE peer_review_requests SET status='open',label_consent=?,reviewer_id=NULL,claimed_at=NULL,revision=revision+1
        WHERE user_id=? AND mock_id=?`).run(value.labelConsent, session.userId, mock.id);
    } else {
      await db.prepare(`INSERT INTO peer_review_requests (id,user_id,mock_id,problem_id,track,rubric,level,transcript,judge,label_consent,status)
        VALUES (?,?,?,?,?,?,?,?::jsonb,?::jsonb,?,'open')`).run(randomUUID(), session.userId, mock.id, problem.id, problem.track,
        mock.assessment.rubric, mock.level, JSON.stringify(transcript), JSON.stringify(mock.assessment), value.labelConsent);
    }
    return peerView(db, session.userId);
  });
}

export function withdrawPeerReview(request: Request, id: string) {
  const requestId = checked(identifier, id, 'Invalid peer review request.');
  return memberOperation(request, true, async (db, session) => {
    const changed = await db.prepare(`UPDATE peer_review_requests SET status='withdrawn',reviewer_id=NULL,claimed_at=NULL,revision=revision+1
      WHERE id=? AND user_id=? AND status IN ('open','claimed') RETURNING id`).get(requestId, session.userId);
    if (!changed) throw new HttpError(409, 'Only waiting requests can be withdrawn.');
    return peerView(db, session.userId);
  });
}

export function claimPeerReview(request: Request, id: string) {
  assertPeerPractice();
  const requestId = checked(identifier, id, 'Invalid peer review request.');
  return memberOperation(request, true, async (db, session) => {
    await releaseExpiredClaims(db);
    const active = await db.prepare(`SELECT count(*)::integer AS count FROM peer_review_requests WHERE reviewer_id=? AND status='claimed'`).get(session.userId);
    if (Number(active?.count) >= maximumAssignments) throw new HttpError(400, `Finish your ${maximumAssignments} claimed reviews before claiming another.`);
    const claimed = await db.prepare(`UPDATE peer_review_requests SET status='claimed',reviewer_id=?,claimed_at=clock_timestamp(),revision=revision+1
      WHERE id=? AND status='open' AND user_id<>? RETURNING id`).get(session.userId, requestId, session.userId);
    if (!claimed) throw new HttpError(409, 'Someone else claimed this interview, or it is no longer available.');
    return peerView(db, session.userId);
  });
}

export function submitPeerReview(request: Request, id: string, input: unknown) {
  assertPeerPractice();
  const requestId = checked(identifier, id, 'Invalid peer review request.');
  return memberOperation(request, true, async (db, session) => {
    await releaseExpiredClaims(db);
    const row = await db.prepare(`SELECT rubric,transcript FROM peer_review_requests WHERE id=? AND reviewer_id=? AND status='claimed' FOR UPDATE`).get(requestId, session.userId);
    if (!row) throw new HttpError(409, 'This review is no longer assigned to you.');
    const review = checkedPeerReview(input, String(row.rubric), json(row.transcript));
    await db.prepare(`UPDATE peer_review_requests SET status='reviewed',review=?::jsonb,reviewed_at=clock_timestamp(),revision=revision+1 WHERE id=?`)
      .run(JSON.stringify(review), requestId);
    const judge = await db.prepare('SELECT judge FROM peer_review_requests WHERE id=?').get(requestId);
    return { ...await peerView(db, session.userId), submitted: { id: requestId, review, judge: json<Assessment>(judge?.judge) } };
  });
}

export function flagPeerReview(request: Request, id: string) {
  const requestId = checked(identifier, id, 'Invalid peer review request.');
  return memberOperation(request, true, async (db, session) => {
    const changed = await db.prepare(`UPDATE peer_review_requests SET flagged=true,revision=revision+1 WHERE id=? AND user_id=? AND status='reviewed' RETURNING id`)
      .get(requestId, session.userId);
    if (!changed) throw new HttpError(409, 'Only a received review can be reported.');
    return peerView(db, session.userId);
  });
}

/** Agreement between consented, unflagged peer reviews and the judge that rated the same interview. */
export function peerAgreementFrom(rows: { judge: Assessment; review: PeerReview }[]) {
  const pairs = (judge: 'ai' | 'local') => rows.filter(row => (row.judge.judge === 'ai') === (judge === 'ai')).flatMap(row => row.review.dimensions.flatMap(d => {
    const judged = row.judge.dimensions.find(item => item.id === d.id);
    return judged ? [[d.rating, judged.rating] as [BarRating, BarRating]] : [];
  }));
  const minimumReviews = 20;
  const count = (judge: 'ai' | 'local') => rows.filter(row => (row.judge.judge === 'ai') === (judge === 'ai')).length;
  return {
    minimumReviews,
    local: { reviews: count('local'), agreement: count('local') >= minimumReviews ? agreement(pairs('local')) : null },
    ai: { reviews: count('ai'), agreement: count('ai') >= minimumReviews ? agreement(pairs('ai')) : null },
  };
}

export async function peerAgreement() {
  const db = prismaConnection();
  const reviews = await db.prepare(`SELECT judge,review FROM peer_review_requests
    WHERE status='reviewed' AND label_consent AND NOT flagged ORDER BY reviewed_at DESC LIMIT 2000`).all();
  // Completed live peer mocks: the interviewer's rating against the local check of the candidate's own messages.
  const live = await db.prepare(`SELECT judge,rating AS review FROM peer_mock_sessions
    WHERE status='completed' AND label_consent AND judge IS NOT NULL ORDER BY rated_at DESC LIMIT 2000`).all();
  return peerAgreementFrom([...reviews, ...live].map(row => ({ judge: json<Assessment>(row.judge), review: json<PeerReview>(row.review) })));
}

// Product signals for staff (#67): aggregate counts only, never individual records.

const ratingIndex = (rating: BarRating) => ratings.indexOf(rating);
export function productSignals(accounts: { id: string; created: Date }[], mocks: { owner: string; session: MockSession }[]) {
  const completed = mocks.filter(m => m.session.completedAt).sort((a, b) => a.session.completedAt!.localeCompare(b.session.completedAt!));
  const byOwner = new Map<string, MockSession[]>();
  for (const m of completed) byOwner.set(m.owner, [...byOwner.get(m.owner) ?? [], m.session]);
  const eligible = accounts.filter(account => Date.now() - account.created.getTime() >= 7 * 86_400_000);
  const activated = eligible.filter(account => (byOwner.get(account.id) ?? []).some(m => m.exam && Date.parse(m.completedAt!) - account.created.getTime() <= 7 * 86_400_000));
  const assessed = completed.filter(m => m.session.assessment);
  const honest = assessed.filter(m => m.session.assessment!.dimensions.some(d => d.rating === 'below' || d.rating === 'insufficient'));
  const starters = [...byOwner.entries()];
  const habitual = starters.filter(([, sessions]) => sessions.filter(s => Date.parse(s.completedAt!) - Date.parse(sessions[0].completedAt!) <= 14 * 86_400_000).length >= 3);
  const changes = starters.flatMap(([, sessions]) => {
    const series = sessions.filter(s => s.assessment);
    const first = series[0]?.assessment, third = series.find((s, i) => i >= 2 && s.assessment!.rubric === first?.rubric)?.assessment;
    if (!first || !third) return [];
    const weakest = first.dimensions.reduce((low, d) => ratingIndex(d.rating) < ratingIndex(low.rating) ? d : low);
    const later = third.dimensions.find(d => d.id === weakest.id);
    return later ? [ratingIndex(later.rating) - ratingIndex(weakest.rating)] : [];
  }).sort((a, b) => a - b);
  const share = (part: number, whole: number) => whole ? Math.round(part / whole * 1000) / 1000 : null;
  return {
    activation: { eligible: eligible.length, activated: activated.length, share: share(activated.length, eligible.length) },
    honestSignal: { assessed: assessed.length, withFailingDimension: honest.length, share: share(honest.length, assessed.length) },
    habit: { starters: starters.length, habitual: habitual.length, share: share(habitual.length, starters.length) },
    improvement: { measured: changes.length, medianSteps: changes.length ? changes[Math.floor(changes.length / 2)] : null },
  };
}

export async function productMetrics(request: Request) {
  const session = await currentManagedAuthSession(request);
  if (!session || session.status !== 'active') throw new HttpError(401, 'Sign in before opening product signals.');
  const db = prismaConnection();
  if (!(await currentStaffRoles(db, session.userId)).length) throw new HttpError(403, 'Product signals are available to staff only.');
  const accounts = (await db.prepare('SELECT u.id,u.created_at FROM users u JOIN managed_accounts a ON a.user_id=u.id').all())
    .map(row => ({ id: String(row.id), created: new Date(iso(row.created_at)) }));
  const mocks = (await db.prepare('SELECT user_id,value FROM mock_sessions').all()).map(row => ({ owner: String(row.user_id), session: json<MockSession>(row.value) }));
  return { generatedAt: new Date().toISOString(), ...productSignals(accounts, mocks) };
}
