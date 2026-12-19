import { ArrowRight, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { companies, levels, quizTopics } from '../../shared/public-catalog';
import {
  aiPolicies, interviewFormats, interviewRounds, minimumCalibration, minimumReporters, outcomeLabels, outcomes, roundLabels,
  roundTracks, type InterviewReportsView, type InterviewRound,
} from '../../shared/network';
import { readinessLabels } from '../../shared/readiness';
import { ratingLabels } from '../../shared/assessment';
import { AuthPrompt, Badge, Empty, PageHeading } from '../components';
import { Select } from '../components/Select';
import { ContentStatus, useContent } from '../content';
import { Link } from '../navigation';
import { request, useStudio } from '../store';

const topicTitle = (id: string) => quizTopics.find(topic => topic.id === id)?.title ?? id;
const thisMonth = () => new Date().toISOString().slice(0, 7);
/** The last 24 months, newest first; the server accepts the same window. */
const recentMonths = () => Array.from({ length: 24 }, (_, back) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 7); });

export function InterviewReportsPage() {
  const { data, act, pending, notify } = useStudio();
  const resource = useContent<InterviewReportsView>(data.user ? '/api/interview-reports' : null);
  const [view, setView] = useState<InterviewReportsView | null>(null);
  const [company, setCompany] = useState('Meta'), [level, setLevel] = useState('Senior'), [round, setRound] = useState('system-design');
  const [month, setMonth] = useState(thisMonth()), [format, setFormat] = useState('virtual'), [aiPolicy, setAiPolicy] = useState('unknown');
  const [topics, setTopics] = useState<string[]>([]), [selfRating, setSelfRating] = useState('approaching'), [outcome, setOutcome] = useState('pending');
  const [linkReadiness, setLinkReadiness] = useState(true), [allTopics, setAllTopics] = useState(false);
  if (!data.user) return <AuthPrompt />;
  const current = view ?? resource.value;
  if (!current) return <ContentStatus {...resource} />;
  const toggle = (id: string) => setTopics(value => value.includes(id) ? value.filter(item => item !== id) : value.length < 6 ? [...value, id] : value);
  return <>
    <PageHeading eyebrow="AFTER THE REAL INTERVIEW" title="Report what was asked." description="Structured, anonymous reports keep practice current and, over time, show whether readiness here predicts real outcomes." />
    <div className="two-column reports-layout">
      <form className="panel premium-form" onSubmit={event => { event.preventDefault(); void act(async () => {
        setView(await request<InterviewReportsView>('/api/interview-reports', { company, level, round, month, format, aiPolicy, topics, selfRating, outcome, linkReadiness }));
        setTopics([]); notify('Interview report saved. Thank you.');
      }); }}>
        <h2>Your interview</h2>
        <p className="fine-print">Only these fields are stored: no free text, no exact dates and no question wording, so nothing here can carry confidential interview content or identify you.</p>
        <div className="form-grid">
          <label>Company<Select aria-label="Report company" value={company} onValueChange={setCompany} options={[...companies, 'Other'].map(value => ({ value, label: value }))} /></label>
          <label>Level<Select aria-label="Report level" value={level} onValueChange={setLevel} options={levels.map(value => ({ value, label: value }))} /></label>
          <label>Round<Select aria-label="Report round" value={round} onValueChange={setRound} options={interviewRounds.map(value => ({ value, label: roundLabels[value] }))} /></label>
          <label>Month<Select aria-label="Report month" value={month} onValueChange={setMonth} options={recentMonths().map(value => ({ value, label: new Date(`${value}-15T00:00:00Z`).toLocaleDateString([], { month: 'long', year: 'numeric', timeZone: 'UTC' }) }))} /></label>
          <label>Format<Select aria-label="Report format" value={format} onValueChange={setFormat} options={interviewFormats.map(value => ({ value, label: value === 'take-home' ? 'Take-home' : value[0].toUpperCase() + value.slice(1) }))} /></label>
          <label>AI tools<Select aria-label="Report AI policy" value={aiPolicy} onValueChange={setAiPolicy} options={aiPolicies.map(value => ({ value, label: value === 'allowed' ? 'Allowed' : value === 'not-allowed' ? 'Not allowed' : 'Not stated' }))} /></label>
          <label>How it went<Select aria-label="Report self rating" value={selfRating} onValueChange={setSelfRating} options={(['below', 'approaching', 'at', 'above'] as const).map(value => ({ value, label: ratingLabels[value] }))} /></label>
          <label>Outcome<Select aria-label="Report outcome" value={outcome} onValueChange={setOutcome} options={outcomes.map(value => ({ value, label: outcomeLabels[value] }))} /></label>
        </div>
        <fieldset className="topic-picker"><legend>Topics it covered (up to 6)</legend>{quizTopics.filter(topic => topic.track !== 'salary-negotiation' && (allTopics || topics.includes(topic.id) || !roundTracks[round as InterviewRound] || topic.track === (roundTracks[round as InterviewRound] === 'code-review' || roundTracks[round as InterviewRound] === 'ai-coding' ? 'ai-coding' : roundTracks[round as InterviewRound]))).map(topic => <label key={topic.id} className={`topic-chip ${topics.includes(topic.id) ? 'selected' : ''}`}><input type="checkbox" checked={topics.includes(topic.id)} onChange={() => toggle(topic.id)} />{topic.title}</label>)}<button type="button" className="text-button" onClick={() => setAllTopics(!allTopics)}>{allTopics ? 'Show topics for this round' : 'Show all topics'}</button></fieldset>
        <label className="checkbox-label"><input type="checkbox" checked={linkReadiness} onChange={event => setLinkReadiness(event.target.checked)} /> Attach my current readiness for this round, so ClearBar can learn in aggregate whether readiness predicts outcomes.</label>
        <button className="button" disabled={pending || !topics.length}>Save report <ArrowRight size={16} /></button>
      </form>
      <section className="panel"><h2>Your reports</h2>
        {current.mine.length ? <ul className="report-list">{current.mine.map(report => <li key={report.id}>
          <div><strong>{report.company} · {roundLabels[report.round]}</strong><p className="fine-print">{report.level} · {report.month} · {report.topics.map(topicTitle).join(', ')}{report.readiness ? ` · readiness: ${readinessLabels[report.readiness.status]}` : ''}</p></div>
          <Select aria-label={`Outcome for ${report.company} ${roundLabels[report.round]}`} value={report.outcome} onValueChange={value => act(async () => setView(await request<InterviewReportsView>(`/api/interview-reports/${report.id}`, { revision: report.revision, outcome: value }, 'PATCH')))} options={outcomes.map(value => ({ value, label: outcomeLabels[value] }))} />
          <button className="icon-button" aria-label={`Delete ${report.company} report`} disabled={pending} onClick={() => act(async () => setView(await request<InterviewReportsView>(`/api/interview-reports/${report.id}`, undefined, 'DELETE')))}><Trash2 size={15} /></button>
        </li>)}</ul> : <Empty title="No reports yet" description="After a real interview, a two-minute report helps the next candidate and keeps your own record." />}
        <p className="fine-print">Update the outcome when you hear back. Deleting a report removes it from every aggregate.</p>
      </section>
    </div>
    <section className="panel reports-aggregate" aria-labelledby="reports-aggregate">
      <h2 id="reports-aggregate">What candidates report</h2>
      <p className="fine-print">Reports from {current.window.from} to {current.window.to}. A company and round appears only after {minimumReporters} different people report it, and a topic only when at least two of them mention it. These are candidate reports, not verified company interview loops.</p>
      {current.cells.length ? <div className="report-cells">{current.cells.map(cell => <article key={`${cell.company}/${cell.round}`}>
        <div className="assessment-row-heading"><strong>{cell.company} · {roundLabels[cell.round]}</strong><Badge>{cell.reporters} reporters</Badge></div>
        <p className="fine-print">{Object.entries(cell.formats).map(([name, count]) => `${count} ${name}`).join(' · ')}{cell.aiAllowed ? ` · AI tools allowed in ${cell.aiAllowed}` : ''}</p>
        {cell.topics.length ? <ul>{cell.topics.map(topic => <li key={topic.id}><Link className="text-link" to={`/quiz/${topic.id}`}>{topicTitle(topic.id)}</Link> <span className="fine-print">{topic.count} reporters</span></li>)}</ul> : <p className="fine-print">No topic was mentioned by more than one reporter yet.</p>}
      </article>)}</div> : <Empty title="Not enough reports yet" description={`Aggregates appear once ${minimumReporters} people report the same company and round.`} />}
    </section>
    <section className="panel reports-aggregate" aria-labelledby="reports-calibration">
      <h2 id="reports-calibration">Does readiness predict outcomes?</h2>
      <p className="fine-print">Among reports with readiness attached, the share that advanced or got an offer. Shown only after {minimumCalibration} decided outcomes per readiness level.</p>
      <div className="table-scroll" tabIndex={0}><table className="calibration-table"><thead><tr><th scope="col">Readiness before the interview</th><th scope="col">Decided outcomes</th><th scope="col">Advanced or offer</th></tr></thead>
        <tbody>{current.calibration.map(bucket => <tr key={bucket.status}><th scope="row">{readinessLabels[bucket.status]}</th><td>{bucket.decided}</td><td>{bucket.advanced === null ? `Needs ${minimumCalibration}` : `${Math.round(bucket.advanced / bucket.decided * 100)}%`}</td></tr>)}</tbody></table></div>
    </section>
  </>;
}
