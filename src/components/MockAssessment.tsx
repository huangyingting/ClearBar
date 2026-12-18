import { ArrowDown, ArrowRight, ArrowUp, Minus, RotateCcw } from 'lucide-react';
import { failingDimensions, ratingDelta, ratingLabels } from '../../shared/assessment';
import { remediationFor, rubricById } from '../../shared/rubrics';
import { problems } from '../../shared/public-catalog';
import type { Assessment, BarRating, MockSession } from '../../shared/types';
import { Link } from '../navigation';
import { Badge } from './primitives';

const tones: Record<BarRating, string> = { insufficient: 'fail', below: 'fail', approaching: 'amber', at: 'pass', above: 'pass' };

export function RatingBadge({ rating }: { rating: BarRating }) {
  return <Badge tone={tones[rating]}>{ratingLabels[rating]}</Badge>;
}

/** The latest earlier completed session assessed against the same rubric and level. */
export function previousAssessed(session: MockSession, mocks: MockSession[]) {
  return mocks
    .filter(m => m.id !== session.id && m.assessment?.rubric === session.assessment?.rubric && m.level === session.level && m.completedAt && session.completedAt && m.completedAt < session.completedAt)
    .sort((a, b) => b.completedAt!.localeCompare(a.completedAt!))[0];
}

function Delta({ value }: { value: number }) {
  if (value > 0) return <span className="assessment-delta up"><ArrowUp size={14} aria-hidden="true" />Improved</span>;
  if (value < 0) return <span className="assessment-delta down"><ArrowDown size={14} aria-hidden="true" />Dropped</span>;
  return <span className="assessment-delta"><Minus size={14} aria-hidden="true" />Unchanged</span>;
}

/** The examiner's suggestion is not a quote, so it is labelled apart from the evidence. */
function Advice({ text }: { text: string }) {
  return <p className="assessment-advice"><span className="eyebrow">WHAT WOULD MEET THE BAR · EXAMINER SUGGESTION</span>{text}</p>;
}

export function AssessmentReport({ assessment, track, previous }: { assessment: Assessment; track: string; previous?: Assessment }) {
  const rubric = rubricById(assessment.rubric);
  if (!rubric) return null;
  const dimension = (id: string) => rubric.dimensions.find(d => d.id === id)!;
  const failing = failingDimensions(assessment);
  return <>
    <section className="panel assessment-verdict" aria-labelledby="assessment-verdict">
      <span className="eyebrow">{assessment.level.toUpperCase()} BAR · {rubric.title.toUpperCase()}</span>
      <h2 id="assessment-verdict">{ratingLabels[assessment.verdict]}</h2>
      <p>Measured against the published <strong>{assessment.rubric}</strong> rubric for {assessment.level} answers. A signal counts only when it can be quoted from your answers; anything not said earns no credit.</p>
      {assessment.summary && <p className="assessment-summary">{assessment.summary}</p>}
      <p className="fine-print">{assessment.judge === 'ai'
        ? `AI examiner judged ${assessment.scope === 'session' ? 'the whole interview' : 'each answer'} against this rubric. The server kept only quotes it found verbatim in your answers; a rating without one earns no credit, and the verdict is computed from the ratings, not taken from the model. Not a prediction of any company's decision.`
        : "Local evidence check, not AI. This compares your words with the rubric. It is not a prediction of any company's decision."} <Link to="/evaluation">How we check the examiner</Link></p>
    </section>
    {failing.length > 0 && <section className="panel assessment-failing" aria-labelledby="assessment-failing">
      <h2 id="assessment-failing">What would keep you below the bar</h2>
      <ol>{failing.map(item => {
        const d = dimension(item.id), fix = remediationFor(d, track);
        return <li key={item.id}>
          <div className="assessment-row-heading"><strong>{d.title}</strong><RatingBadge rating={item.rating} /></div>
          <p>{d.failure}</p>
          <p><span className="eyebrow">THE {assessment.level.toUpperCase()} BAR</span> {d.expectations[assessment.level]}</p>
          {item.evidence.length ? <blockquote>{item.evidence[0]}</blockquote> : <p className="fine-print">Nothing in your answers showed this signal.</p>}
          {item.rationale && <p className="assessment-rationale">{item.rationale}</p>}
          {item.advice && <Advice text={item.advice} />}
          <div className="assessment-links"><Link className="text-link" to={`/learn/${fix.lesson}`}>Study the lesson <ArrowRight size={14} /></Link><Link className="text-link" to={`/quiz/${fix.quiz}`}>Check with a quiz <ArrowRight size={14} /></Link></div>
        </li>;
      })}</ol>
    </section>}
    <section className="panel assessment-dimensions" aria-labelledby="assessment-dimensions">
      <h2 id="assessment-dimensions">Evidence by dimension</h2>
      {assessment.dimensions.map(item => {
        const d = dimension(item.id), before = previous?.dimensions.find(p => p.id === item.id);
        return <article key={item.id}>
          <div className="assessment-row-heading"><strong>{d.title}</strong><span>{before && <Delta value={ratingDelta(before.rating, item.rating)} />}<RatingBadge rating={item.rating} /></span></div>
          <p className="fine-print">{d.expectations[assessment.level]}</p>
          {item.evidence.map(quote => <blockquote key={quote}>{quote}</blockquote>)}
          {item.rationale && <p className="assessment-rationale">{item.rationale}</p>}
          {item.advice && item.rating === 'approaching' && <Advice text={item.advice} />}
          {assessment.judge !== 'ai' && <p className="assessment-signals">{d.signals.map(signal => <span key={signal.id} className={item.signals.includes(signal.id) ? 'seen' : ''}>{item.signals.includes(signal.id) ? '✓' : '○'} {signal.label}</span>)}</p>}
        </article>;
      })}
      {previous && <p className="fine-print">Compared with your previous {rubric.title} session at this level.</p>}
    </section>
  </>;
}

/** The one obvious next move after a report: retry under exam conditions, and study the weakest dimension. */
export function NextStepBar({ session, mocks, track }: { session: MockSession; mocks: MockSession[]; track: string }) {
  const assessment = session.assessment;
  const rubric = assessment ? rubricById(assessment.rubric) : undefined;
  if (!assessment || !rubric) return null;
  const weakest = failingDimensions(assessment)[0];
  const dimension = weakest ? rubric.dimensions.find(d => d.id === weakest.id) : undefined;
  const fix = dimension ? remediationFor(dimension, track) : undefined;
  const recent = new Set(mocks.slice(0, 10).map(m => m.problemId));
  const pool = problems.filter(p => p.track === track);
  const nextProblem = pool.find(p => !recent.has(p.id)) ?? pool.find(p => p.id !== session.problemId) ?? pool[0];
  const retry = `/premium/mock?problem=${encodeURIComponent(nextProblem.id)}&company=${encodeURIComponent(session.company)}&level=${encodeURIComponent(session.level)}&mode=exam`;
  return <section className="panel next-step-bar" aria-labelledby="next-step">
    <div><span className="eyebrow">YOUR NEXT STEP</span>
      <h2 id="next-step">{dimension ? `Fix ${dimension.title.toLowerCase()}, then try again` : 'Keep it consistent'}</h2>
      <p>{dimension ? dimension.probe : 'Every dimension met the bar. Readiness needs the same result across several interviews, so try a new exercise under exam conditions.'}</p></div>
    <div className="next-step-actions">
      {fix && <Link className="button secondary" to={`/learn/${fix.lesson}`}>Study the lesson <ArrowRight size={15} /></Link>}
      <Link className="button" to={retry}><RotateCcw size={15} /> New exercise, exam conditions</Link>
    </div>
  </section>;
}
