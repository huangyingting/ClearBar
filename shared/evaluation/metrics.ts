import { verdictFor } from '../assessment';
import type { Assessment, BarRating } from '../types';
import type { GoldenCase } from './golden-set';

const scale: BarRating[] = ['insufficient', 'below', 'approaching', 'at', 'above'];
const verdicts: Assessment['verdict'][] = ['below', 'approaching', 'at', 'above'];
const round = (value: number) => Math.round(value * 1000) / 1000;

export interface Agreement { n: number; exact: number; adjacent: number; kappa: number | null }

/** Exact and within-one-step agreement plus quadratic-weighted Cohen's kappa on the ordinal rating scale. */
export function agreement(pairs: [BarRating, BarRating][]): Agreement {
  const n = pairs.length;
  if (!n) return { n, exact: 0, adjacent: 0, kappa: null };
  const index = pairs.map(([a, b]) => [scale.indexOf(a), scale.indexOf(b)] as const);
  const exact = index.filter(([a, b]) => a === b).length / n;
  const adjacent = index.filter(([a, b]) => Math.abs(a - b) <= 1).length / n;
  const k = scale.length, rows = Array(k).fill(0), columns = Array(k).fill(0);
  for (const [a, b] of index) { rows[a]++; columns[b]++; }
  let observed = 0, expected = 0;
  for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    const weight = (i - j) ** 2 / (k - 1) ** 2;
    observed += weight * index.filter(([a, b]) => a === i && b === j).length;
    expected += weight * rows[i] * columns[j] / n;
  }
  return { n, exact: round(exact), adjacent: round(adjacent), kappa: expected === 0 ? null : round(1 - observed / expected) };
}

export interface JudgeEvaluation {
  cases: number;
  overall: Agreement;
  dimensions: ({ rubric: string; id: string } & Agreement)[];
  verdict: { exact: number; confusion: Record<string, Record<string, number>> };
  mismatches: { id: string; dimension: string; expected: BarRating; actual: BarRating }[];
}

export function evaluateJudge(cases: GoldenCase[], judged: Record<string, Assessment>): JudgeEvaluation {
  const pairs: { rubric: string; id: string; pair: [BarRating, BarRating]; caseId: string }[] = [];
  const confusion = Object.fromEntries(verdicts.map(v => [v, Object.fromEntries(verdicts.map(w => [w, 0]))])) as Record<string, Record<string, number>>;
  let verdictMatches = 0;
  for (const item of cases) {
    const assessment = judged[item.id];
    if (!assessment) throw new Error(`The judge produced no assessment for ${item.id}.`);
    for (const dimension of assessment.dimensions) {
      const expected = item.labels[dimension.id];
      if (!expected) throw new Error(`${item.id} has no label for ${dimension.id}.`);
      pairs.push({ rubric: assessment.rubric, id: dimension.id, pair: [expected, dimension.rating], caseId: item.id });
    }
    const expectedVerdict = verdictFor(Object.values(item.labels).map(rating => ({ rating })));
    confusion[expectedVerdict][assessment.verdict]++;
    if (expectedVerdict === assessment.verdict) verdictMatches++;
  }
  const keys = [...new Set(pairs.map(p => `${p.rubric}/${p.id}`))];
  return {
    cases: cases.length,
    overall: agreement(pairs.map(p => p.pair)),
    dimensions: keys.map(key => {
      const [rubric, id] = key.split('/');
      return { rubric, id, ...agreement(pairs.filter(p => p.rubric === rubric && p.id === id).map(p => p.pair)) };
    }),
    verdict: { exact: round(verdictMatches / cases.length), confusion },
    mismatches: pairs.filter(p => p.pair[0] !== p.pair[1]).map(p => ({ id: p.caseId, dimension: p.id, expected: p.pair[0], actual: p.pair[1] })),
  };
}

export interface Consistency {
  runs: number;
  /** Share of case dimensions whose rating differed between runs of the same answer. */
  ratingChanges: number;
  /** Share of cases whose overall verdict differed between runs. */
  verdictChanges: number;
  /** Share of case dimensions whose ratings spread more than one step apart. */
  wideChanges: number;
}

/** How stable a judge is when it grades the same answers again. */
export function consistency(runs: Record<string, Assessment>[]): Consistency {
  const ids = Object.keys(runs[0] ?? {});
  let dimensions = 0, changed = 0, wide = 0, verdictChanged = 0;
  for (const id of ids) {
    const graded = runs.map(run => run[id]);
    if (new Set(graded.map(assessment => assessment.verdict)).size > 1) verdictChanged++;
    for (const dimension of graded[0].dimensions) {
      const ratings = graded.map(assessment => scale.indexOf(assessment.dimensions.find(d => d.id === dimension.id)!.rating));
      dimensions++;
      if (new Set(ratings).size > 1) changed++;
      if (Math.max(...ratings) - Math.min(...ratings) > 1) wide++;
    }
  }
  return { runs: runs.length, ratingChanges: round(dimensions ? changed / dimensions : 0), verdictChanges: round(ids.length ? verdictChanged / ids.length : 0),
    wideChanges: round(dimensions ? wide / dimensions : 0) };
}
