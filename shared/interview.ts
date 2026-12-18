import { assessEvidence, mockEvidenceText, rankDimensions, whiteboardText } from './assessment';
import { assessAnswer } from './domain';
import { examTurnFields, mockTurnProblem } from './premium';
import { rubricBrief, rubricFor } from './rubrics';
import type { Attempt, Feedback, MockSession, MockTurn, PracticeProblem, Problem } from './types';

/**
 * The two managed AI calls of a mock interview. Between turns, an interviewer
 * call asks one follow-up grounded in the latest answer; after the final
 * answer, one examiner call grades the whole transcript. The evaluation script
 * builds its inputs with the same functions, so it measures what production runs.
 */
export type MockPhase = 'follow-up' | 'grade';

/** The exercise as a candidate sees it: no answer keys, worked cases or keyword lists. */
export function exerciseBrief(problem: Problem): PracticeProblem {
  const { keywords: _keywords, workedCase: _case, solution: _solution, ...value } = problem;
  return value;
}

/** The parts of an interview the examiner sees: no grades, timings or integrity counts. */
export type InterviewTranscript = Pick<MockSession, 'level' | 'company' | 'board'> & { turns: Pick<MockTurn, 'question' | 'answer' | 'board'>[] };

function transcript(session: Pick<InterviewTranscript, 'turns'>) {
  return session.turns.map(turn => ({ question: turn.question, answer: turn.answer }));
}

/** The weakest rubric dimension the candidate has not yet shown, from the local evidence check over everything said so far. */
export function weakestDimension(problem: Problem, session: Pick<MockSession, 'level' | 'turns' | 'board' | 'draft'>) {
  const text = mockEvidenceText([...session.turns.map(turn => turn.answer), session.draft].join('\n'), session.board);
  const weak = rankDimensions(assessEvidence(problem, session.level, text)).find(d => d.rating !== 'at' && d.rating !== 'above');
  return weak?.id ?? null;
}

export function followUpInput(problem: Problem, session: Pick<MockSession, 'level' | 'company' | 'turns' | 'board' | 'draft' | 'question' | 'length'>) {
  const focus = weakestDimension(problem, session);
  return {
    phase: 'follow-up' as const, exercise: exerciseBrief(problem), level: session.level, company: session.company,
    transcript: transcript(session), question: session.question, answer: session.draft,
    ...(session.board?.nodes.length ? { whiteboard: whiteboardText(session.board) } : {}),
    rubric: rubricBrief(rubricFor(problem.track), session.level), ...(focus ? { focus } : {}),
    turn: session.turns.length + 1, turns: session.length,
  };
}

export function gradeInput(problem: Problem, session: InterviewTranscript) {
  const board = session.turns.at(-1)?.board ?? session.board;
  return {
    phase: 'grade' as const, exercise: exerciseBrief(problem), level: session.level, company: session.company,
    transcript: transcript(session), ...(board?.nodes.length ? { whiteboard: whiteboardText(board) } : {}),
    rubric: rubricBrief(rubricFor(problem.track), session.level),
  };
}

/** A single practice answer for the examiner, as practice feedback sends it. */
export function practiceInput(problem: Problem, attempt: Pick<Attempt, 'level' | 'answer' | 'code' | 'nodes' | 'edges'>) {
  return { exercise: exerciseBrief(problem), level: attempt.level, answer: attempt.answer, code: attempt.code,
    nodes: attempt.nodes.map(node => ({ id: node.id, label: node.label })), edges: attempt.edges,
    ...(attempt.nodes.length ? { whiteboard: whiteboardText(attempt) } : {}),
    rubric: rubricBrief(rubricFor(problem.track), attempt.level) };
}

/** The local evidence check of one answer, saved with the turn whoever grades the interview. */
export function localTurnFeedback(problem: Problem, session: MockSession): Feedback {
  return { ...assessAnswer(mockTurnProblem(problem, session), session.draft),
    assessment: assessEvidence(problem, session.level, mockEvidenceText(session.draft, session.board)) };
}

/** Saves the current answer as a turn, timed by the server under exam conditions. */
export function recordMockTurn(problem: Problem, session: MockSession) {
  session.turns.push({
    question: session.question,
    focus: session.focus,
    answer: session.draft,
    feedback: localTurnFeedback(problem, session),
    ...examTurnFields(session),
    ...(session.board ? { board: structuredClone(session.board) } : {}),
  });
  session.draft = '';
  session.revision += 1;
}

/** An AI-graded interview that is complete but whose examiner result has not been published. */
export function awaitingGrade(session: Pick<MockSession, 'completedAt' | 'assessment' | 'grader'>) {
  return !!session.completedAt && !session.assessment && session.grader === 'ai';
}
