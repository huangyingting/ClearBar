import { courses, problems, tracks } from './public-catalog';
import { courseStepComplete } from './domain';
import type { UserState } from './types';
import { targetReadiness, type ReadinessJudge } from './readiness';
import { awaitingGrade } from './interview';

export function nextPreparationStep(state: UserState) {
  const draft = [...state.attempts].filter(attempt => !attempt.completed)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .find(attempt => problems.some(problem => problem.id === attempt.problemId));
  if (draft) {
    const problem = problems.find(problem => problem.id === draft.problemId)!;
    return { label: 'CONTINUE YOUR DRAFT', title: problem.title,
      description: 'Your saved answer, code, and diagram are ready where you left them.',
      to: `/practice/${problem.track}/${problem.id}?attempt=${encodeURIComponent(draft.id)}`, action: 'Resume practice', kind: 'practice' };
  }
  for (const id of state.enrollments) {
    const course = courses.find(item => item.id === id);
    const step = course?.units.flatMap(unit => unit.steps).find(item => !courseStepComplete(item, state));
    if (course && step) return { label: 'NEXT IN YOUR COURSE', title: step.title, description: course.title,
      to: step.to, action: 'Continue course', kind: 'course' };
  }
  const started = tracks.find(track => track.lessons.some(lesson => state.read.includes(`${track.id}/${lesson.id}`))
    && track.lessons.some(lesson => !state.read.includes(`${track.id}/${lesson.id}`)));
  const track = started ?? tracks.find(item => item.lessons.some(lesson => !state.read.includes(`${item.id}/${lesson.id}`)));
  const lesson = track?.lessons.find(item => !state.read.includes(`${track.id}/${item.id}`));
  const hasReadLessons = tracks.some(item => item.lessons.some(lesson => state.read.includes(`${item.id}/${lesson.id}`)));
  if (track && lesson) return { label: started ? 'CONTINUE LEARNING' : hasReadLessons ? 'EXPLORE ANOTHER TRACK' : 'YOUR FIRST GOOD STEP', title: lesson.title,
    description: `${track.title} / ${lesson.minutes} min read`, to: `/learn/${track.id}/${lesson.id}`,
    action: started ? 'Continue lesson' : 'Start learning', kind: 'lesson' };
  return { label: 'PUT YOUR KNOWLEDGE TO WORK', title: 'Choose your next challenge.',
    description: 'Explore original exercises and put your reasoning into practice.', to: '/practice', action: 'Explore practice', kind: 'practice' };
}

export interface InterviewStep { label: string; title: string; description: string; to: string; action: string }

/**
 * The interview-first next step: finish an open mock, then act on the soonest
 * target's readiness. Returns null when no target exists, so the dashboard can
 * ask for one before falling back to learning.
 */
export function nextInterviewStep(state: UserState, now = new Date(), judge: ReadinessJudge = 'local'): InterviewStep | null {
  const open = state.mocks.filter(mock => !mock.completedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (open) {
    const problem = problems.find(item => item.id === open.problemId);
    return { label: open.exam ? 'YOUR EXAM IS STILL RUNNING' : 'FINISH YOUR MOCK INTERVIEW', title: problem?.title ?? 'Your mock interview',
      description: `${open.turns.length} of ${open.length} turns answered${open.exam ? '. The countdown does not pause.' : '.'}`,
      to: `/premium/mock/${open.id}`, action: 'Resume the interview' };
  }
  const ungraded = state.mocks.filter(awaitingGrade).sort((a, b) => b.completedAt!.localeCompare(a.completedAt!))[0];
  if (ungraded) {
    const problem = problems.find(item => item.id === ungraded.problemId);
    return { label: 'YOUR INTERVIEW IS WAITING FOR ITS GRADE', title: problem?.title ?? 'Your mock interview',
      description: 'The examiner grades the whole interview. Until it is graded, it does not count toward readiness.',
      to: `/premium/mock/${ungraded.id}`, action: 'Grade the interview' };
  }
  const target = soonestTarget(state, now);
  if (!target) return null;
  const { next, daysLeft } = targetReadiness(target, state.mocks, now, judge);
  const when = daysLeft === null || daysLeft < 0 ? '' : daysLeft === 0 ? ' · TODAY' : ` · ${daysLeft} DAY${daysLeft === 1 ? '' : 'S'} LEFT`;
  return { label: `FOR YOUR ${target.company.toUpperCase()} ${target.level.toUpperCase()} INTERVIEW${when}`, title: next.title, description: next.description, to: next.to, action: next.action };
}

/** Upcoming dated targets first (soonest), then undated ones; past dates last. */
export function soonestTarget(state: UserState, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  return [...state.targets].sort((a, b) => {
    const rank = (date: string) => !date ? 1 : date >= today ? 0 : 2;
    return rank(a.date) - rank(b.date) || a.date.localeCompare(b.date);
  })[0];
}
