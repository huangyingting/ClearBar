import { ratingLabels } from './assessment';
import { companyProblems, companyTracks } from './premium';
import { companies, problems } from './public-catalog';
import { remediationFor, rubricFor, rubrics, type Rubric, type RubricDimension } from './rubrics';
import type { Assessment, BarRating, MockSession, Target } from './types';

/** One session is noise; readiness is never claimed from fewer assessed sessions than this. */
export const minimumSessions = 3;
const recentSessions = 5;
/** Older interviews say little about readiness for the next one. */
export const readinessWindowDays = 60;
const order: BarRating[] = ['insufficient', 'below', 'approaching', 'at', 'above'];
const rank = (rating: BarRating) => order.indexOf(rating);

/**
 * The judge readiness trusts: the session-level AI examiner where managed AI
 * runs, otherwise the local evidence check. Grades from the other judge are
 * not mixed in, because the local check can be fooled by listing keywords.
 */
export type ReadinessJudge = 'ai' | 'local';
/** Why a completed interview at the target level did not count. */
export type Exclusion = 'practice' | 'judge' | 'repeat' | 'old';
export const exclusionLabels: Record<Exclusion, string> = {
  practice: 'practice mode', judge: 'graded by another examiner', repeat: 'repeated exercise', old: `older than ${readinessWindowDays} days`,
};

export type ReadinessStatus = 'no-evidence' | 'gathering' | 'not-yet' | 'inconsistent' | 'reliable';
export const readinessLabels: Record<ReadinessStatus, string> = {
  'no-evidence': 'No evidence yet', gathering: 'Gathering evidence', 'not-yet': 'Not at the bar yet',
  inconsistent: 'Inconsistent', reliable: 'Reliably at the bar',
};
export interface DimensionRange { id: string; title: string; latest: BarRating; low: BarRating; high: BarRating }
export interface DisciplineReadiness {
  rubric: Rubric;
  sessions: number;
  atBar: number;
  status: ReadinessStatus;
  dimensions: DimensionRange[];
  /** The interviews that counted, newest first. */
  counted: string[];
  excluded: Partial<Record<Exclusion, number>>;
}
export interface NextAction { title: string; description: string; to: string; action: string }

function targetCompany(target: Target) {
  return companies.find(company => company.toLowerCase() === target.company.trim().toLowerCase());
}

function disciplines(target: Target, assessed: MockSession[]) {
  const company = targetCompany(target);
  const tracks = company ? companyTracks[company] : [...new Set(assessed.map(m => problems.find(p => p.id === m.problemId)?.track).filter((t): t is string => !!t))];
  const chosen = tracks.length ? tracks.map(rubricFor) : ['design-v1', 'coding-v1', 'behavioral-v1'].map(id => rubrics.find(r => r.id === id)!);
  return [...new Map(chosen.map(rubric => [rubric.id, rubric])).values()];
}

/** Whether an interview's grade comes from the judge readiness trusts: AI grades must cover the whole interview. */
function trustedJudge(assessment: Assessment, judge: ReadinessJudge) {
  return judge === 'ai' ? assessment.judge === 'ai' && assessment.scope === 'session' : assessment.judge !== 'ai';
}

/**
 * Readiness counts only evidence that is hard to fake: interviews under exam
 * conditions, graded by the trusted judge, the latest attempt at each
 * exercise (a memorized repeat is not new evidence), from the last 60 days.
 */
export function disciplineReadiness(rubric: Rubric, level: Target['level'], mocks: MockSession[], judge: ReadinessJudge = 'local', now = new Date()): DisciplineReadiness {
  const since = new Date(now.getTime() - readinessWindowDays * 86_400_000).toISOString();
  const excluded: Partial<Record<Exclusion, number>> = {}, exclude = (reason: Exclusion) => { excluded[reason] = (excluded[reason] ?? 0) + 1; };
  const seen = new Set<string>(), eligible: MockSession[] = [];
  for (const m of mocks.filter(m => m.completedAt && m.assessment?.rubric === rubric.id && m.assessment.level === level)
    .sort((a, b) => b.completedAt!.localeCompare(a.completedAt!))) {
    if (!m.exam) exclude('practice');
    else if (!trustedJudge(m.assessment!, judge)) exclude('judge');
    else if (m.completedAt! < since) exclude('old');
    else if (seen.has(m.problemId)) exclude('repeat');
    else { seen.add(m.problemId); eligible.push(m); }
  }
  const sessions = eligible.slice(0, recentSessions);
  const atBar = sessions.filter(m => m.assessment!.verdict === 'at' || m.assessment!.verdict === 'above').length;
  const status: ReadinessStatus = !sessions.length ? 'no-evidence' : sessions.length < minimumSessions ? 'gathering'
    : atBar / sessions.length >= 0.8 ? 'reliable' : atBar / sessions.length >= 1 / 3 ? 'inconsistent' : 'not-yet';
  const dimensions = sessions.length ? rubric.dimensions.map(dimension => {
    const ratings = sessions.map(m => m.assessment!.dimensions.find(d => d.id === dimension.id)?.rating ?? 'insufficient');
    const sorted = [...ratings].sort((a, b) => rank(a) - rank(b));
    return { id: dimension.id, title: dimension.title, latest: ratings[0], low: sorted[0], high: sorted[sorted.length - 1] };
  }) : [];
  return { rubric, sessions: sessions.length, atBar, status, dimensions, counted: sessions.map(m => m.id), excluded };
}

export function daysUntil(date: string, now: Date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((Date.parse(`${date}T00:00:00Z`) - today) / 86_400_000);
}

function mockLink(rubric: Rubric, target: Target, mocks: MockSession[]) {
  const company = targetCompany(target);
  const pool = (company ? companyProblems(company) : problems).filter(p => rubric.tracks.includes(p.track));
  const candidates = pool.length ? pool : problems.filter(p => rubric.tracks.includes(p.track));
  // A repeated exercise does not count again, so suggest one not attempted recently.
  const recent = new Set(mocks.slice(0, 20).map(m => m.problemId));
  const problem = candidates.find(p => !recent.has(p.id)) ?? candidates[0];
  return `/premium/mock?problem=${encodeURIComponent(problem.id)}&company=${encodeURIComponent(company ?? 'Meta')}&level=${encodeURIComponent(target.level)}&mode=exam`;
}

function weakest(readiness: DisciplineReadiness[]) {
  let found: { discipline: DisciplineReadiness; range: DimensionRange; dimension: RubricDimension } | undefined;
  for (const discipline of readiness) for (const range of discipline.dimensions) {
    if (!found || rank(range.latest) < rank(found.range.latest) || rank(range.latest) === rank(found.range.latest) && rank(range.low) < rank(found.range.low)) {
      found = { discipline, range, dimension: discipline.rubric.dimensions.find(d => d.id === range.id)! };
    }
  }
  return found;
}

export function targetReadiness(target: Target, mocks: MockSession[], now = new Date(), judge: ReadinessJudge = 'local') {
  const assessed = mocks.filter(m => m.completedAt && m.assessment?.level === target.level);
  const readiness = disciplines(target, assessed).map(rubric => disciplineReadiness(rubric, target.level, mocks, judge, now));
  const daysLeft = target.date ? daysUntil(target.date, now) : null;
  const gathering = readiness.find(d => d.sessions < minimumSessions);
  let next: NextAction;
  if (gathering) {
    next = { title: `Gather evidence: ${gathering.rubric.title}`, action: 'Start an exam-conditions mock',
      description: `${gathering.sessions} of ${minimumSessions} counted ${target.level} interviews. A single interview is noise, so readiness needs at least ${minimumSessions} different exercises under exam conditions.`,
      to: mockLink(gathering.rubric, target, mocks) };
  } else {
    const weak = weakest(readiness)!;
    if (rank(weak.range.latest) >= rank('at')) {
      next = { title: 'Keep it warm', action: 'Start an exam-conditions mock', description: 'Every dimension met the bar in your latest sessions. Rehearse under exam conditions every few days to stay consistent.', to: mockLink(weak.discipline.rubric, target, mocks) };
    } else if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 2) {
      next = { title: `Rehearse ${weak.dimension.title.toLowerCase()}`, action: 'Start an exam-conditions mock', description: `Your interview is ${daysLeft === 0 ? 'today' : daysLeft === 1 ? 'tomorrow' : 'in 2 days'}: too close for new material. Practice showing this signal out loud: ${weak.dimension.expectations[target.level]}`, to: mockLink(weak.discipline.rubric, target, mocks) };
    } else {
      const fix = remediationFor(weak.dimension, weak.discipline.rubric.tracks[0]);
      next = { title: `Strengthen ${weak.dimension.title.toLowerCase()}`, action: 'Study the lesson', description: `${ratingLabels[weak.range.latest]} in your latest ${weak.discipline.rubric.title} session. ${weak.dimension.failure} Then show it in your next mock.`, to: `/learn/${fix.lesson}` };
    }
  }
  return { readiness, daysLeft, next };
}
