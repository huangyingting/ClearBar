import { ArrowRight } from 'lucide-react';
import { evaluationReport as report } from '../../shared/evaluation/report';
import type { Agreement } from '../../shared/evaluation/metrics';
import { rubricById } from '../../shared/rubrics';
import { PageHeading } from '../components/primitives';
import { Link } from '../navigation';
import { ContentStatus, useContent } from '../content';

const percent = (value: number) => `${Math.round(value * 100)}%`;
const kappa = (value: number | null) => value === null ? 'n/a' : value.toFixed(2);

function Row({ label, value, verdict }: { label: string; value: Agreement; verdict?: number }) {
  return <tr><th scope="row">{label}</th><td>{value.n}</td><td>{percent(value.exact)}</td><td>{percent(value.adjacent)}</td><td>{kappa(value.kappa)}</td>{verdict !== undefined && <td>{percent(verdict)}</td>}</tr>;
}

interface PeerAgreementView { minimumReviews: number; local: { reviews: number; agreement: Agreement | null }; ai: { reviews: number; agreement: Agreement | null } }

/** Independent labels: consented, unreported peer reviews of real mock interviews. */
function PeerAgreement() {
  const resource = useContent<PeerAgreementView>('/api/evaluation/peer');
  const view = resource.value;
  return <section className="panel evaluation-table" aria-labelledby="evaluation-peer">
    <h2 id="evaluation-peer">Agreement with independent peer reviewers</h2>
    <p className="fine-print">Members who review each other's interviews rate the same rubric with quotes. With the candidate's consent, those ratings are compared with the examiner that rated the interview. Results appear after {view?.minimumReviews ?? 20} reviews per judge.</p>
    {!view ? <ContentStatus {...resource} /> : <div className="table-scroll" tabIndex={0}><table><thead><tr><th scope="col">Judge</th><th scope="col">Reviews</th><th scope="col">Exact</th><th scope="col">Within one step</th><th scope="col">Weighted kappa</th></tr></thead>
      <tbody>{([['Local evidence check', view.local], ['AI examiner', view.ai]] as const).map(([name, item]) => item.agreement ? <Row key={name} label={`${name} (${item.reviews} reviews)`} value={item.agreement} />
        : <tr key={name}><th scope="row">{name}</th><td>{item.reviews}</td><td colSpan={3}>Not enough reviews yet</td></tr>)}</tbody></table></div>}
  </section>;
}

export function EvaluationPage() {
  const ai = report.ai;
  const judges = [{ name: 'Local evidence check', evaluation: report.local }, ...(ai ? [{ name: `AI examiner · ${ai.model.revision}`, evaluation: ai.evaluation }] : [])];
  return <>
    <PageHeading eyebrow="TRANSPARENCY" title="How we check the examiner." description="Every rating in a report comes from a judge. This page shows how often each judge agrees with labeled answers, and where it fails." />
    <div className="local-notice evaluation-provenance"><strong>Read this first.</strong> The labeled set has {report.goldenSet.cases} cases ({report.goldenSet.version}): single answers, {report.goldenSet.sessions} whole interviews graded as reports grade them, and adversarial answers. The ClearBar maintainers wrote and labeled them against the published rubrics. They are not independent human labels, so these numbers are a regression baseline, not proof of accuracy. No judge here predicts any company's decision.</div>
    <section className="panel evaluation-table" aria-labelledby="evaluation-summary">
      <h2 id="evaluation-summary">Agreement with labels</h2>
      <p className="fine-print">Exact: same rating. Within one step: at most one step apart on the insufficient → below → approaching → at → above scale. Weighted kappa: chance-corrected agreement; 1 is perfect, 0 is chance. Verdict: same overall bar verdict for the answer.</p>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th scope="col">Judge</th><th scope="col">Ratings</th><th scope="col">Exact</th><th scope="col">Within one step</th><th scope="col">Weighted kappa</th><th scope="col">Verdict</th></tr></thead>
        <tbody>{judges.map(judge => <Row key={judge.name} label={judge.name} value={judge.evaluation.overall} verdict={judge.evaluation.verdict.exact} />)}</tbody></table></div>
      {ai && <p className="fine-print">AI examiner measured {ai.measuredAt} with prompt {ai.prompt} (hash {ai.promptHash.slice(0, 12)}…) through the same inputs and server-side quote verification used in reports. Any change to the prompt, the rubric or the assessor must be re-measured before release.</p>}
    </section>
    {ai?.consistency && <section className="panel evaluation-table" aria-labelledby="evaluation-consistency">
      <h2 id="evaluation-consistency">Consistency: the same answer, graded again</h2>
      <p className="fine-print">Every case was graded {ai.consistency.runs} times, each time as reports grade it: the median of three independent examiner calls. A judge that changes its mind is noise, and readiness built on noise is not readiness. The local evidence check is deterministic, so it never changes.</p>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th scope="col">Judge</th><th scope="col">Runs</th><th scope="col">Dimension ratings that changed</th><th scope="col">Changed by more than one step</th><th scope="col">Verdicts that changed</th></tr></thead>
        <tbody><tr><th scope="row">AI examiner · {ai.model.revision}</th><td>{ai.consistency.runs}</td><td>{percent(ai.consistency.ratingChanges)}</td><td>{percent(ai.consistency.wideChanges)}</td><td>{percent(ai.consistency.verdictChanges)}</td></tr></tbody></table></div>
    </section>}
    {judges.map(judge => <section className="panel evaluation-table" key={judge.name} aria-label={`${judge.name} by dimension`}>
      <h2>{judge.name} by dimension</h2>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th scope="col">Rubric dimension</th><th scope="col">Ratings</th><th scope="col">Exact</th><th scope="col">Within one step</th><th scope="col">Weighted kappa</th></tr></thead>
        <tbody>{judge.evaluation.dimensions.map(d => <Row key={`${d.rubric}/${d.id}`} label={`${rubricById(d.rubric)?.title ?? d.rubric} · ${rubricById(d.rubric)?.dimensions.find(x => x.id === d.id)?.title ?? d.id}`} value={d} />)}</tbody></table></div>
    </section>)}
    <PeerAgreement />
    <section className="panel evaluation-limits" aria-labelledby="evaluation-limits">
      <h2 id="evaluation-limits">Known limits</h2>
      <ul>
        <li>The labels come from the same people who wrote the rubrics, so agreement is partly circular. Independent labels from consented peer reviews will replace them as they accumulate.</li>
        <li>The local evidence check matches observable signals. It can be fooled by an answer that lists keywords without reasoning, and it misses strong answers written in plain words.</li>
        <li>The AI examiner rates some dimensions more strictly than the labels, and only quotes that appear verbatim in your answer count. A dimension without one earns no credit.</li>
        <li>Only {report.goldenSet.sessions} of the cases are whole interviews. Interviews accumulate evidence across turns, and the set needs more of them.</li>
        <li>Agreement uses the first grading of each case. Consistency shows how much a second or third grading could differ.</li>
        <li>No outcome data links these ratings to real interview results yet. Post-interview reports will make that measurable in aggregate.</li>
      </ul>
      <Link className="text-link" to="/premium/mock">Try a mock interview <ArrowRight size={15} /></Link>
    </section>
  </>;
}
