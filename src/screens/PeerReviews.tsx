import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { ratingLabels, whiteboardText } from '../../shared/assessment';
import { maximumAssignments, type PeerReviewAssignment, type PeerReviewsView } from '../../shared/network';
import { problems } from '../../shared/public-catalog';
import { rubricById } from '../../shared/rubrics';
import type { Assessment, BarRating } from '../../shared/types';
import { AuthPrompt, Badge, Empty, PageHeading } from '../components';
import { RatingBadge } from '../components/MockAssessment';
import { Select } from '../components/Select';
import { ContentStatus, useContent } from '../content';
import { request, useStudio } from '../store';

const scale: BarRating[] = ['insufficient', 'below', 'approaching', 'at', 'above'];
const title = (id: string) => problems.find(problem => problem.id === id)?.title ?? id;

function ReviewForm({ assignment, onDone }: { assignment: PeerReviewAssignment; onDone: (view: PeerReviewsView & { submitted?: { review: { dimensions: { id: string; rating: BarRating }[] }; judge: Assessment } }) => void }) {
  const { act, pending } = useStudio();
  const rubric = rubricById(assignment.rubric)!;
  const [ratings, setRatings] = useState<Record<string, BarRating>>(Object.fromEntries(rubric.dimensions.map(d => [d.id, 'insufficient'])));
  const [quotes, setQuotes] = useState<Record<string, string>>({}), [comment, setComment] = useState('');
  return <article className="panel peer-assignment" aria-label={`Review ${title(assignment.problemId)}`}>
    <span className="eyebrow">{assignment.level.toUpperCase()} BAR · {rubric.title.toUpperCase()} · DUE {new Date(assignment.expiresAt).toLocaleString()}</span>
    <h2>{title(assignment.problemId)}</h2>
    <p className="fine-print">Rate what the candidate showed against the {assignment.level} expectation. Paste quotes copied word for word from the answers; a rating without a quote must be "No evidence". You will see how ClearBar's examiner rated it after you submit.</p>
    <ol className="peer-transcript">{assignment.transcript.map((turn, index) => <li key={index}><strong>{turn.question}</strong><p className="post-body">{turn.answer}</p>{turn.board && <p className="mock-board-summary">{whiteboardText(turn.board)}</p>}</li>)}</ol>
    <form onSubmit={event => { event.preventDefault(); void act(async () => {
      onDone(await request(`/api/peer-reviews/${assignment.id}/review`, {
        dimensions: rubric.dimensions.map(d => ({ id: d.id, rating: ratings[d.id], evidence: (quotes[d.id] ?? '').split('\n').map(line => line.trim()).filter(Boolean).slice(0, 2) })),
        comment,
      }));
    }); }}>
      {rubric.dimensions.map(d => <fieldset key={d.id} className="peer-dimension"><legend>{d.title}</legend>
        <p className="fine-print">{d.expectations[assignment.level]}</p>
        <label>Rating<Select aria-label={`${d.title} rating`} value={ratings[d.id]} onValueChange={value => setRatings(current => ({ ...current, [d.id]: value as BarRating }))} options={scale.map(value => ({ value, label: ratingLabels[value] }))} /></label>
        <label>Quotes, one per line (up to two)<textarea aria-label={`${d.title} quotes`} rows={2} maxLength={620} value={quotes[d.id] ?? ''} onChange={event => setQuotes(current => ({ ...current, [d.id]: event.target.value }))} /></label>
      </fieldset>)}
      <label>Advice for the candidate<textarea aria-label="Peer review comment" required minLength={20} maxLength={1500} rows={3} value={comment} onChange={event => setComment(event.target.value)} placeholder="The one change that would most raise this answer." /></label>
      <p className="fine-print">Keep it anonymous: links, email addresses and phone numbers are rejected.</p>
      <button className="button" disabled={pending}>Submit review <ArrowRight size={16} /></button>
    </form>
  </article>;
}

export function PeerReviewsPage() {
  const { data, act, pending, notify } = useStudio();
  const resource = useContent<PeerReviewsView>(data.user ? '/api/peer-reviews' : null);
  const [view, setView] = useState<PeerReviewsView | null>(null);
  const [comparison, setComparison] = useState<{ review: { dimensions: { id: string; rating: BarRating }[] }; judge: Assessment } | null>(null);
  if (!data.user) return <AuthPrompt />;
  const current = view ?? resource.value;
  if (!current) return <ContentStatus {...resource} />;
  return <>
    <PageHeading eyebrow="A HUMAN EXAMINER" title="Review a peer’s interview." description="Read another member’s anonymous mock interview and rate it on the same rubric. Real judgement, in both directions." action={<Badge>{current.reviewed} reviews written</Badge>} />
    {!data.capabilities.peerPractice && <div className="local-notice">Peer review is not enabled here yet. Reviews you already received stay readable.</div>}
    {comparison && <section className="panel peer-comparison" aria-labelledby="peer-comparison">
      <h2 id="peer-comparison">How the examiner rated the same interview</h2>
      <ul>{comparison.review.dimensions.map(d => { const judged = comparison.judge.dimensions.find(item => item.id === d.id); const rubric = rubricById(comparison.judge.rubric); return <li key={d.id}><strong>{rubric?.dimensions.find(item => item.id === d.id)?.title}</strong> You: <RatingBadge rating={d.rating} /> Examiner{comparison.judge.judge === 'ai' ? ' (AI)' : ' (local check)'}: {judged ? <RatingBadge rating={judged.rating} /> : '—'}</li>; })}</ul>
      <p className="fine-print">Disagreement is useful: consented reviews measure the examiner on the public evaluation page.</p>
    </section>}
    {current.assignments.map(assignment => <ReviewForm key={assignment.id} assignment={assignment} onDone={result => { setView(result); if (result.submitted) setComparison(result.submitted); notify('Review submitted. Thank you.'); }} />)}
    <section className="panel" aria-labelledby="peer-queue">
      <h2 id="peer-queue">Interviews waiting for a reviewer</h2>
      {current.queue.length ? <ul className="report-list">{current.queue.map(item => <li key={item.id}><div><strong>{title(item.problemId)}</strong><p className="fine-print">{item.level} · {rubricById(item.rubric)?.title} · {item.turns} turns</p></div>
        <button className="button secondary small" disabled={pending || !data.capabilities.peerPractice || current.assignments.length >= maximumAssignments} onClick={() => act(async () => { setView(await request<PeerReviewsView>(`/api/peer-reviews/${item.id}/claim`, {})); setComparison(null); })}>Review this interview <ArrowRight size={14} /></button></li>)}</ul>
        : <Empty title="Nothing waiting right now" description="Members ask for reviews from their completed mock interview reports." />}
      <p className="fine-print">A claim lasts 48 hours, and you can hold {maximumAssignments} at a time. Reviewers never see who wrote the interview, and candidates never see who reviewed it.</p>
    </section>
  </>;
}
