import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { assessEvidence, mockEvidenceText } from '../../shared/assessment';
import { levels, problems } from '../../shared/catalog';
import {
  absenceLimit, contactPattern, maximumUpcomingSessions, peerMockDurations, ratingWindowHours, roomEarlyMinutes, roomGraceMinutes,
  type PeerMockMessage, type PeerMockRole, type PeerMockRoom, type PeerMockStatus, type PeerMockSummary, type PeerMocksView, type PeerReview,
} from '../../shared/network';
import { practiceTracks } from '../../shared/catalog';
import { usesWhiteboard } from '../../shared/premium';
import { rubricById, rubricFor } from '../../shared/rubrics';
import type { Assessment, Whiteboard } from '../../shared/types';
import type { Database } from '../db/connection';
import { HttpError } from '../http-error';
import { whiteboardSchema } from '../whiteboard-schema';
import { assertPeerPractice } from './capabilities';
import { checked, checkedPeerReview, iso, json, memberOperation } from './network';

const identifier = z.string().min(1).max(200);
const minute = 60_000;
const slotSchema = z.strictObject({
  track: z.enum(practiceTracks as [string, ...string[]]),
  level: z.enum(levels),
  startsAt: z.iso.datetime(),
  durationMinutes: z.union(peerMockDurations.map(value => z.literal(value)) as [z.ZodLiteral<30>, z.ZodLiteral<45>, z.ZodLiteral<60>]),
  acknowledged: z.literal(true),
  labelConsent: z.boolean(),
});
const messageSchema = z.strictObject({ text: z.string().trim().min(1).max(2000) });
const afterSchema = z.coerce.number().int().min(0).max(1_000_000);

type Row = Record<string, unknown>;
function times(row: Row) {
  const start = new Date(iso(row.starts_at)).getTime(), end = start + Number(row.duration_minutes) * minute;
  return { start, end, opens: start - roomEarlyMinutes * minute, closes: end + roomGraceMinutes * minute, rateUntil: end + ratingWindowHours * 3_600_000 };
}

/** The displayed state: booked sessions become live in their window and missed when a participant never joined. */
export function sessionStatus(row: Row, now = Date.now()): PeerMockStatus {
  const status = String(row.status) as PeerMockStatus;
  if (status !== 'booked') return status;
  const window = times(row);
  if (now < window.opens) return 'booked';
  if (now <= window.closes) return 'live';
  return row.host_joined_at && row.guest_joined_at ? 'live' : 'missed';
}

/** Absences: booked sessions in the last 30 days that ended without this member joining. */
export function countAbsences(owner: string, rows: Row[], now = Date.now()) {
  return rows.filter(row => {
    const window = times(row);
    if (window.end < now - 30 * 86_400_000 || now <= window.closes || !['booked', 'completed'].includes(String(row.status))) return false;
    return row.host_id === owner ? !row.host_joined_at : row.guest_id === owner ? !row.guest_joined_at : false;
  }).length;
}

function summary(row: Row, owner: string): PeerMockSummary {
  return {
    id: String(row.id), role: row.host_id === owner ? 'candidate' : row.guest_id === owner ? 'interviewer' : null,
    problemId: String(row.problem_id), track: String(row.track), rubric: String(row.rubric), level: row.level as PeerMockSummary['level'],
    startsAt: iso(row.starts_at), durationMinutes: Number(row.duration_minutes), status: sessionStatus(row),
  };
}

async function absences(db: Database, owner: string) {
  const rows = await db.prepare(`SELECT * FROM peer_mock_sessions WHERE (host_id=? OR guest_id=?) AND starts_at > clock_timestamp() - interval '31 days'`).all(owner, owner);
  return countAbsences(owner, rows);
}

async function view(db: Database, owner: string): Promise<PeerMocksView> {
  const mine = (await db.prepare(`SELECT * FROM peer_mock_sessions WHERE (host_id=? OR guest_id=?) AND status<>'cancelled'
    ORDER BY starts_at DESC,id LIMIT 50`).all(owner, owner)).map(row => summary(row, owner));
  const slots = (await db.prepare(`SELECT s.* FROM peer_mock_sessions s WHERE s.status='open' AND s.host_id<>? AND s.starts_at > clock_timestamp() - interval '${roomEarlyMinutes} minutes'
    AND NOT EXISTS (SELECT 1 FROM peer_blocks b WHERE (b.blocker_id=? AND b.blocked_id=s.host_id) OR (b.blocker_id=s.host_id AND b.blocked_id=?))
    ORDER BY s.starts_at,s.id LIMIT 20`).all(owner, owner, owner)).map(row => summary(row, owner));
  const absent = await absences(db, owner);
  return { mine, slots, absences: absent, restricted: absent >= absenceLimit };
}

export function peerMocks(request: Request) {
  return memberOperation(request, false, (db, session) => view(db, session.userId));
}

async function assertAvailable(db: Database, owner: string) {
  if (await absences(db, owner) >= absenceLimit) {
    throw new HttpError(403, `You missed ${absenceLimit} booked sessions in the last 30 days. You can schedule or book again once they age out.`);
  }
  const upcoming = await db.prepare(`SELECT count(*)::integer AS count FROM peer_mock_sessions WHERE (host_id=? OR guest_id=?)
    AND status IN ('open','booked') AND starts_at > clock_timestamp() - interval '2 hours'`).get(owner, owner);
  if (Number(upcoming?.count) >= maximumUpcomingSessions) throw new HttpError(400, `You can have ${maximumUpcomingSessions} upcoming sessions at once.`);
}

export function schedulePeerMock(request: Request, input: unknown) {
  assertPeerPractice();
  const value = checked(slotSchema, input, 'Choose a discipline, level, start time and duration, and confirm that another member will see your answers.');
  const start = Date.parse(value.startsAt);
  if (start < Date.now() - minute || start > Date.now() + 14 * 86_400_000) throw new HttpError(400, 'Schedule a start time within the next 14 days.');
  return memberOperation(request, true, async (db, session) => {
    await assertAvailable(db, session.userId);
    const recent = new Set((await db.prepare('SELECT problem_id FROM peer_mock_sessions WHERE host_id=? ORDER BY created_at DESC LIMIT 10').all(session.userId)).map(row => String(row.problem_id)));
    const pool = problems.filter(problem => problem.track === value.track && !problem.premium);
    const problem = pool.find(candidate => !recent.has(candidate.id)) ?? pool[0];
    if (!problem) throw new HttpError(400, 'No open exercise is available for this discipline.');
    await db.prepare(`INSERT INTO peer_mock_sessions (id,host_id,problem_id,track,rubric,level,starts_at,duration_minutes,status,label_consent)
      VALUES (?,?,?,?,?,?,?::timestamptz,?,'open',?)`).run(randomUUID(), session.userId, problem.id, problem.track, rubricFor(problem.track).id, value.level,
      new Date(start).toISOString(), value.durationMinutes, value.labelConsent);
    return view(db, session.userId);
  });
}

export function bookPeerMock(request: Request, id: string) {
  assertPeerPractice();
  const sessionId = checked(identifier, id, 'Invalid peer mock.');
  return memberOperation(request, true, async (db, session) => {
    await assertAvailable(db, session.userId);
    const booked = await db.prepare(`UPDATE peer_mock_sessions s SET status='booked',guest_id=?,revision=revision+1
      WHERE s.id=? AND s.status='open' AND s.host_id<>? AND s.starts_at > clock_timestamp() - interval '${roomEarlyMinutes} minutes'
      AND NOT EXISTS (SELECT 1 FROM peer_blocks b WHERE (b.blocker_id=? AND b.blocked_id=s.host_id) OR (b.blocker_id=s.host_id AND b.blocked_id=?))
      RETURNING id`).get(session.userId, sessionId, session.userId, session.userId, session.userId);
    if (!booked) throw new HttpError(409, 'This slot was booked by someone else or is no longer available.');
    return view(db, session.userId);
  });
}

export function cancelPeerMock(request: Request, id: string) {
  const sessionId = checked(identifier, id, 'Invalid peer mock.');
  return memberOperation(request, true, async (db, session) => {
    const row = await db.prepare('SELECT * FROM peer_mock_sessions WHERE id=? AND (host_id=? OR guest_id=?) FOR UPDATE').get(sessionId, session.userId, session.userId);
    if (!row || !['open', 'booked'].includes(String(row.status)) || Date.now() >= times(row).start) {
      throw new HttpError(409, 'Only sessions that have not started can be cancelled.');
    }
    if (row.host_id === session.userId) await db.prepare(`UPDATE peer_mock_sessions SET status='cancelled',revision=revision+1 WHERE id=?`).run(sessionId);
    else await db.prepare(`UPDATE peer_mock_sessions SET status='open',guest_id=NULL,revision=revision+1 WHERE id=?`).run(sessionId);
    return view(db, session.userId);
  });
}

async function participant(db: Database, owner: string, id: string, lock = false) {
  const row = await db.prepare(`SELECT * FROM peer_mock_sessions WHERE id=? AND (host_id=? OR guest_id=?)${lock ? ' FOR UPDATE' : ''}`).get(id, owner, owner);
  if (!row) throw new HttpError(404, 'Peer mock not found.');
  return { row, role: (row.host_id === owner ? 'candidate' : 'interviewer') as PeerMockRole };
}

async function candidateText(db: Database, id: string, board: Whiteboard | null) {
  const messages = await db.prepare(`SELECT text FROM peer_mock_messages WHERE session_id=? AND author_role='candidate' ORDER BY seq`).all(id);
  return mockEvidenceText(messages.map(message => String(message.text)).join('\n'), board ?? undefined);
}

async function room(db: Database, owner: string, id: string, after: number): Promise<PeerMockRoom> {
  const { row, role } = await participant(db, owner, id);
  const status = sessionStatus(row), window = times(row), now = Date.now();
  if (status === 'live' && now >= window.opens) {
    const column = role === 'candidate' ? 'host_joined_at' : 'guest_joined_at';
    if (!row[column]) await db.prepare(`UPDATE peer_mock_sessions SET ${column}=clock_timestamp() WHERE id=? AND ${column} IS NULL`).run(id);
  }
  const problem = problems.find(candidate => candidate.id === row.problem_id);
  const rubric = rubricById(String(row.rubric));
  const messages: PeerMockMessage[] = (await db.prepare('SELECT seq,author_role,text,created_at FROM peer_mock_messages WHERE session_id=? AND seq>? ORDER BY seq LIMIT 200')
    .all(id, after)).map(message => ({ seq: Number(message.seq), role: message.author_role as PeerMockRole, text: String(message.text), createdAt: iso(message.created_at) }));
  const level = row.level as PeerMockRoom['level'];
  return {
    ...summary(row, owner), role, status,
    brief: { title: problem?.title ?? String(row.problem_id), description: problem?.description ?? '', requirements: problem?.requirements ?? [] },
    guide: role === 'interviewer' && rubric ? rubric.dimensions.map(d => ({ id: d.id, title: d.title, expectation: d.expectations[level], probe: d.probe, failure: d.failure })) : null,
    messages, board: row.board === null ? null : json<Whiteboard>(row.board),
    opensAt: new Date(window.opens).toISOString(), closesAt: new Date(window.closes).toISOString(),
    canPost: status === 'live' && now >= window.opens && now <= window.closes,
    canRate: role === 'interviewer' && String(row.status) === 'booked' && now >= window.start && now <= window.rateUntil,
    rating: row.rating === null ? null : json<PeerReview>(row.rating),
    judge: role === 'candidate' && row.judge !== null ? json<Assessment>(row.judge) : null,
  };
}

export function peerMockRoom(request: Request, id: string, after: unknown) {
  const sessionId = checked(identifier, id, 'Invalid peer mock.');
  const since = checked(afterSchema, after ?? 0, 'Invalid message cursor.');
  return memberOperation(request, false, (db, session) => room(db, session.userId, sessionId, since));
}

export function postPeerMockMessage(request: Request, id: string, input: unknown) {
  assertPeerPractice();
  const sessionId = checked(identifier, id, 'Invalid peer mock.');
  const value = checked(messageSchema, input, 'Write 1 to 2,000 characters.');
  if (contactPattern.test(value.text)) throw new HttpError(400, 'Remove links, email addresses and phone numbers; peer mocks stay anonymous.');
  return memberOperation(request, true, async (db, session) => {
    const { row, role } = await participant(db, session.userId, sessionId, true);
    const window = times(row), now = Date.now();
    if (sessionStatus(row) !== 'live' || now < window.opens || now > window.closes) throw new HttpError(409, 'This room is not open for messages.');
    const last = await db.prepare('SELECT COALESCE(MAX(seq),0)::integer AS seq FROM peer_mock_messages WHERE session_id=?').get(sessionId);
    const count = Number(last?.seq ?? 0);
    if (count >= 400) throw new HttpError(400, 'This session reached its message limit.');
    await db.prepare('INSERT INTO peer_mock_messages (id,session_id,seq,author_role,text) VALUES (?,?,?,?,?)').run(randomUUID(), sessionId, count + 1, role, value.text);
    return room(db, session.userId, sessionId, count);
  });
}

export function sharePeerMockBoard(request: Request, id: string, input: unknown) {
  assertPeerPractice();
  const sessionId = checked(identifier, id, 'Invalid peer mock.');
  const board = checked(whiteboardSchema, input, 'Provide bounded whiteboard components whose connections join two distinct existing components once.');
  return memberOperation(request, true, async (db, session) => {
    const { row, role } = await participant(db, session.userId, sessionId, true);
    if (role !== 'candidate' || !usesWhiteboard(String(row.track))) throw new HttpError(403, 'Only the candidate in a design interview shares a whiteboard.');
    if (sessionStatus(row) !== 'live' || Date.now() > times(row).closes) throw new HttpError(409, 'This room is not open.');
    await db.prepare('UPDATE peer_mock_sessions SET board=?::jsonb,revision=revision+1 WHERE id=?').run(JSON.stringify(board), sessionId);
    return room(db, session.userId, sessionId, 0);
  });
}

export function ratePeerMock(request: Request, id: string, input: unknown) {
  assertPeerPractice();
  const sessionId = checked(identifier, id, 'Invalid peer mock.');
  return memberOperation(request, true, async (db, session) => {
    const { row, role } = await participant(db, session.userId, sessionId, true);
    const window = times(row), now = Date.now();
    if (role !== 'interviewer' || row.status !== 'booked' || now < window.start || now > window.rateUntil) {
      throw new HttpError(409, 'Only the interviewer can rate, after the start and within 24 hours of the end.');
    }
    const board = row.board === null ? null : json<Whiteboard>(row.board);
    const text = await candidateText(db, sessionId, board);
    const rating = checkedPeerReview(input, String(row.rubric), [{ question: '', answer: text }]);
    const problem = problems.find(candidate => candidate.id === row.problem_id);
    const judge = problem ? assessEvidence(problem, row.level as Assessment['level'], text, rubricById(String(row.rubric))) : null;
    await db.prepare(`UPDATE peer_mock_sessions SET status='completed',rating=?::jsonb,judge=?::jsonb,rated_at=clock_timestamp(),revision=revision+1 WHERE id=?`)
      .run(JSON.stringify(rating), judge === null ? null : JSON.stringify(judge), sessionId);
    return room(db, session.userId, sessionId, 0);
  });
}

/** Either participant can report a session: it ends, is excluded from measurement, and the pair can never be matched again. */
export function reportPeerMock(request: Request, id: string) {
  const sessionId = checked(identifier, id, 'Invalid peer mock.');
  return memberOperation(request, true, async (db, session) => {
    const { row } = await participant(db, session.userId, sessionId, true);
    if (!['booked', 'completed'].includes(String(row.status))) throw new HttpError(409, 'Only booked or completed sessions can be reported.');
    const other = row.host_id === session.userId ? row.guest_id : row.host_id;
    await db.prepare(`UPDATE peer_mock_sessions SET status='reported',reported_by=?,revision=revision+1 WHERE id=?`).run(session.userId, sessionId);
    if (typeof other === 'string') await db.prepare('INSERT INTO peer_blocks (blocker_id,blocked_id) VALUES (?,?) ON CONFLICT DO NOTHING').run(session.userId, other);
    return view(db, session.userId);
  });
}
