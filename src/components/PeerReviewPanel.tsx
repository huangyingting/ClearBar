import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import type { PeerReviewsView } from '../../shared/network';
import { rubricById } from '../../shared/rubrics';
import type { MockSession } from '../../shared/types';
import { ContentStatus, useContent } from '../content';
import { Link } from '../navigation';
import { request, useStudio } from '../store';
import { RatingBadge } from './MockAssessment';

/** Asks another member to review a completed interview, and shows their ratings next to the examiner's. */
export function PeerReviewPanel({ session }: { session: MockSession }) {
  const { data, act, pending, notify } = useStudio();
  const resource = useContent<PeerReviewsView>(session.assessment ? '/api/peer-reviews' : null);
  const [view, setView] = useState<PeerReviewsView | null>(null);
  const [acknowledged, setAcknowledged] = useState(false), [labelConsent, setLabelConsent] = useState(false);
  if (!session.assessment) return null;
  const current = view ?? resource.value;
  if (!current) return <ContentStatus {...resource} />;
  const mine = current.requests.find(item => item.mockId === session.id && item.status !== 'withdrawn');
  const rubric = rubricById(session.assessment.rubric);
  return <section className="panel peer-panel" aria-labelledby="peer-panel">
    <span className="eyebrow">A SECOND OPINION</span>
    <h2 id="peer-panel">Peer review</h2>
    {!mine && !data.capabilities.peerPractice && <p className="fine-print">Peer review is not enabled here yet. It turns on once moderation covers member-to-member feedback.</p>}
    {!mine && data.capabilities.peerPractice && <form onSubmit={event => { event.preventDefault(); void act(async () => { setView(await request<PeerReviewsView>('/api/peer-reviews', { mockId: session.id, acknowledged: true, labelConsent })); notify('Peer review requested.'); }); }}>
      <p>Another member reads this interview's questions, answers and whiteboard, never your name, and rates it on the same rubric with quotes.</p>
      <label className="checkbox-label"><input type="checkbox" required checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} /> I understand another member will read my answers. I have removed anything confidential or identifying.</label>
      <label className="checkbox-label"><input type="checkbox" checked={labelConsent} onChange={event => setLabelConsent(event.target.checked)} /> Optional: let the anonymized ratings help measure the examiner on the public evaluation page.</label>
      <button className="button secondary" disabled={pending || !acknowledged}>Ask for a peer review <ArrowRight size={15} /></button>
    </form>}
    {mine && mine.status !== 'reviewed' && <div><p>{mine.status === 'claimed' ? 'A reviewer is reading your interview now.' : 'Waiting for a reviewer.'} Reviews usually need another member to be online; claims expire after 48 hours and return to the queue.</p>
      <button className="text-button" disabled={pending} onClick={() => act(async () => setView(await request<PeerReviewsView>(`/api/peer-reviews/${mine.id}/withdraw`, {})))}>Withdraw the request</button></div>}
    {mine?.review && <div className="peer-result">
      <ul>{mine.review.dimensions.map(d => { const judged = session.assessment!.dimensions.find(item => item.id === d.id); return <li key={d.id}>
        <div className="assessment-row-heading"><strong>{rubric?.dimensions.find(item => item.id === d.id)?.title}</strong><span>Peer <RatingBadge rating={d.rating} /> Examiner {judged ? <RatingBadge rating={judged.rating} /> : '—'}</span></div>
        {d.evidence.map(quote => <blockquote key={quote}>{quote}</blockquote>)}
      </li>; })}</ul>
      <p className="peer-comment">“{mine.review.comment}”</p>
      {mine.flagged ? <p className="fine-print">You reported this review. It is excluded from examiner measurement.</p>
        : <button className="text-button" disabled={pending} onClick={() => act(async () => { setView(await request<PeerReviewsView>(`/api/peer-reviews/${mine.id}/flag`, {})); notify('Review reported. It will not be used to measure the examiner.'); })}>Report this review</button>}
    </div>}
    <p className="fine-print">You can also <Link to="/peer-reviews">review someone else’s interview</Link>.</p>
  </section>;
}
