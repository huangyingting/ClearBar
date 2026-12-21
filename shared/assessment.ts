import { rubricById, rubricFor, type Rubric, type RubricDimension, type RubricSignal } from './rubrics';
import { componentText } from './whiteboard';
import type { Assessment, Attempt, BarRating, DimensionAssessment, Level, MockSession, Problem, ProjectWorkspace, Whiteboard } from './types';

const quoteLimit = 240;
const ratingOrder: BarRating[] = ['insufficient', 'below', 'approaching', 'at', 'above'];

export const ratingLabels: Record<BarRating, string> = {
  insufficient: 'No evidence', below: 'Below the bar', approaching: 'Approaching the bar', at: 'At the bar', above: 'Above the bar',
};

function escape(term: string) {
  return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function termPattern(term: string) {
  return new RegExp(`${/^\w/.test(term) ? '\\b' : ''}${escape(term)}`, 'i');
}
function mentions(text: string, terms: string[]) {
  return terms.some(term => termPattern(term).test(text));
}

export function answerSentences(answer: string) {
  return answer.split(/(?<=[.!?])\s+|\n+/).map(sentence => sentence.trim()).filter(sentence => sentence.length > 0);
}

function quote(sentence: string) {
  if (sentence.length <= quoteLimit) return sentence;
  const cut = sentence.slice(0, quoteLimit);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), quoteLimit / 2)).trimEnd();
}

function topicsCovered(problem: Problem, answer: string) {
  if (!problem.keywords.length) return false;
  const covered = problem.keywords.filter(group => mentions(answer, group)).length;
  return covered >= Math.ceil(problem.keywords.length / 2);
}

function signalInSentence(signal: RubricSignal, sentence: string, problem: Problem) {
  if (signal.problemTopics) return problem.keywords.some(group => mentions(sentence, group));
  return !!signal.pattern?.test(sentence) || !!signal.terms && mentions(sentence, signal.terms);
}

/** Maps distinct observed signals to a rating for the level's bar. No signal means no credit. */
export function rateSignals(observed: number, bar: number, available: number): BarRating {
  if (observed === 0) return 'insufficient';
  if (observed >= bar + 2 || observed > bar && observed === available) return 'above';
  if (observed >= bar) return 'at';
  if (observed === bar - 1) return 'approaching';
  return 'below';
}

export function verdictFor(dimensions: Pick<DimensionAssessment, 'rating'>[]): Assessment['verdict'] {
  const failing = dimensions.filter(d => d.rating === 'below' || d.rating === 'insufficient').length;
  if (failing >= 2) return 'below';
  if (failing === 1 || dimensions.some(d => d.rating === 'approaching')) return 'approaching';
  return dimensions.filter(d => d.rating === 'above').length * 2 >= dimensions.length ? 'above' : 'at';
}

function assessDimension(dimension: RubricDimension, problem: Problem, level: Level, answer: string, sentences: string[]): DimensionAssessment {
  const observed = dimension.signals.filter(signal => signal.problemTopics
    ? topicsCovered(problem, answer)
    : sentences.some(sentence => signalInSentence(signal, sentence, problem)));
  const evidence = sentences
    .map((sentence, index) => ({ sentence, index, hits: observed.filter(signal => signalInSentence(signal, sentence, problem)).length }))
    .filter(candidate => candidate.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.index - b.index)
    .map(candidate => quote(candidate.sentence))
    // A sentence repeated across turns is one piece of evidence, not two.
    .filter((sentence, index, all) => all.indexOf(sentence) === index)
    .slice(0, 2);
  return {
    id: dimension.id,
    rating: rateSignals(observed.length, dimension.bar[level], dimension.signals.length),
    signals: observed.map(signal => signal.id),
    evidence,
  };
}

/**
 * Deterministic local evidence check. It only credits signals it can quote
 * from the answer; it is not semantic understanding or a hiring prediction.
 */
export function assessEvidence(problem: Problem, level: Level, answer: string, rubric: Rubric = rubricFor(problem.track)): Assessment {
  const sentences = answerSentences(answer);
  const dimensions = rubric.dimensions.map(dimension => assessDimension(dimension, problem, level, answer, sentences));
  return { rubric: rubric.id, level, verdict: verdictFor(dimensions), dimensions };
}

/** The whiteboard as quotable sentences, so drawn components count as the candidate's own evidence. */
export function whiteboardText(board?: Whiteboard) {
  if (!board?.nodes.length) return '';
  const names = new Map(board.nodes.map(node => [node.id, node.label]));
  const connections = board.edges.flatMap(edge => {
    const from = names.get(edge.from), to = names.get(edge.to);
    return from && to ? [`${from} → ${to}${edge.label ? ` (${edge.label})` : ''}`] : [];
  });
  return [`Whiteboard components: ${board.nodes.map(componentText).join(', ')}.`, connections.length ? `Whiteboard connections: ${connections.join('; ')}.` : ''].filter(Boolean).join('\n');
}
export function attemptEvidenceText(attempt: Pick<Attempt, 'answer' | 'code' | 'nodes' | 'edges'>) {
  return [attempt.answer, attempt.code, whiteboardText(attempt)].filter(Boolean).join('\n');
}
/** The candidate's own words and change in a project: explanation, verification, assistant requests and the patch. */
export function projectEvidenceText(project: Pick<ProjectWorkspace, 'explanation' | 'verification' | 'assistant'>, patch: string) {
  const requests = (project.assistant ?? []).filter(turn => turn.role === 'candidate').map(turn => turn.text);
  return [project.explanation, project.verification, ...requests, patch].filter(Boolean).join('\n');
}
export function mockEvidenceText(answer: string, board?: Whiteboard) {
  const drawn = whiteboardText(board);
  return drawn ? `${answer}\n${drawn}` : answer;
}

export interface JudgedDimension { id: string; rating: BarRating; evidence: string[]; rationale?: string | null; advice?: string | null }
const minimumQuote = 8;
function normalized(text: string) {
  return text.toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
}

/**
 * Turns an AI examiner's judgement into an assessment the server can stand
 * behind: every quote must appear verbatim in the candidate's own text,
 * unverifiable quotes are dropped, a rating left without evidence earns no
 * credit, and the verdict is recomputed rather than taken from the model.
 */
/** Whether a quote appears verbatim (whitespace and typographic quotes normalized) in the candidate's text. */
export function quoteFound(text: string, quote: string) {
  const candidate = quote.trim();
  return candidate.length >= minimumQuote && normalized(text).includes(normalized(candidate));
}

export function verifyJudgedAssessment(rubric: Rubric, level: Level, judged: JudgedDimension[], evidenceText: string): Assessment {
  const dimensions = rubric.dimensions.map(dimension => {
    const judgement = judged.find(candidate => candidate.id === dimension.id);
    const evidence = [...new Set((judgement?.evidence ?? []).map(item => item.trim())
      .filter(item => quoteFound(evidenceText, item)).map(quote))].slice(0, 2);
    const rating: BarRating = !judgement || !evidence.length || judgement.rating === 'insufficient' ? 'insufficient' : judgement.rating;
    const advice = ratingOrder.indexOf(rating) < ratingOrder.indexOf('at') ? judgement?.advice?.trim().slice(0, 400) : undefined;
    return { id: dimension.id, rating, signals: [], evidence: rating === 'insufficient' ? [] : evidence,
      ...(judgement?.rationale?.trim() ? { rationale: judgement.rationale.trim().slice(0, 400) } : {}),
      ...(advice ? { advice } : {}) };
  });
  return { rubric: rubric.id, level, judge: 'ai', verdict: verdictFor(dimensions), dimensions };
}

/**
 * The examiner grades the same answer several times independently. Each
 * grading is verified on its own, then every dimension takes the median
 * verified rating (the lower middle for an even count), with the evidence and
 * reasons of a grading that gave it. A single grading of the same answer
 * changes often enough to flip verdicts; the median is far steadier.
 */
export function verifyJudgedSamples(rubric: Rubric, level: Level, samples: JudgedDimension[][], evidenceText: string): Assessment {
  const verified = samples.map(sample => verifyJudgedAssessment(rubric, level, sample, evidenceText));
  if (verified.length === 1) return verified[0];
  const dimensions = rubric.dimensions.map(dimension => {
    const options = verified.map(assessment => assessment.dimensions.find(d => d.id === dimension.id)!)
      .sort((a, b) => ratingOrder.indexOf(a.rating) - ratingOrder.indexOf(b.rating));
    return options[Math.floor((options.length - 1) / 2)];
  });
  return { rubric: rubric.id, level, judge: 'ai', verdict: verdictFor(dimensions), dimensions };
}

/** Earlier per-turn AI grading credited each dimension with its best rating from any turn; kept only to read those sessions. */
function mergeJudged(rubric: Rubric, level: Level, assessments: Assessment[]): Assessment {
  const dimensions = rubric.dimensions.map(dimension => assessments
    .map(assessment => assessment.dimensions.find(d => d.id === dimension.id))
    .filter((d): d is DimensionAssessment => !!d)
    .sort((a, b) => ratingOrder.indexOf(b.rating) - ratingOrder.indexOf(a.rating))[0]
    ?? { id: dimension.id, rating: 'insufficient' as const, signals: [], evidence: [] });
  return { rubric: rubric.id, level, judge: 'ai', verdict: verdictFor(dimensions), dimensions };
}

/**
 * Everything the candidate said and drew in an interview: every answer plus
 * the final whiteboard. The examiner's quotes are verified against this text.
 */
export function transcriptEvidenceText(session: { turns: Pick<MockSession['turns'][number], 'answer' | 'board'>[]; board?: Whiteboard }) {
  return mockEvidenceText(session.turns.map(turn => turn.answer).join('\n'), session.turns.at(-1)?.board ?? session.board);
}

/** The local evidence check over a whole interview, from the turn-level checks saved with each answer. */
export function sessionAssessment(problem: Problem, session: Pick<MockSession, 'level' | 'turns' | 'board'>): Assessment | null {
  if (!session.turns.length || session.turns.some(turn => !turn.feedback.assessment)) return null;
  const rubric = rubricById(session.turns[0].feedback.assessment!.rubric);
  if (!rubric) return null;
  const assessments = session.turns.map(turn => turn.feedback.assessment!);
  if (assessments.every(assessment => assessment.judge === 'ai' && assessment.rubric === rubric.id)) return mergeJudged(rubric, session.level, assessments);
  return assessEvidence(problem, session.level, transcriptEvidenceText(session), rubric);
}

export function rankDimensions(assessment: Assessment) {
  return assessment.dimensions
    .map((dimension, index) => ({ dimension, index }))
    .sort((a, b) => ratingOrder.indexOf(a.dimension.rating) - ratingOrder.indexOf(b.dimension.rating) || a.index - b.index)
    .map(entry => entry.dimension);
}

/** Up to three dimensions that would keep this answer below the bar, most serious first. */
export function failingDimensions(assessment: Assessment) {
  return rankDimensions(assessment).filter(d => d.rating === 'insufficient' || d.rating === 'below').slice(0, 3);
}

export function ratingDelta(previous: BarRating, current: BarRating) {
  return ratingOrder.indexOf(current) - ratingOrder.indexOf(previous);
}
