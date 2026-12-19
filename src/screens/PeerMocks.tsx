import { ArrowRight, Flag, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ratingLabels, whiteboardText } from '../../shared/assessment';
import { maximumUpcomingSessions, peerMockDurations, type PeerMockRoom, type PeerMockStatus, type PeerMocksView } from '../../shared/network';
import { levels, practiceLabels, practiceTracks, problems } from '../../shared/public-catalog';
import { usesWhiteboard } from '../../shared/premium';
import { rubricById } from '../../shared/rubrics';
import type { BarRating, Whiteboard } from '../../shared/types';
import { AuthPrompt, Badge, Empty, PageHeading } from '../components';
import { RatingBadge } from '../components/MockAssessment';
import { Select } from '../components/Select';
import { ContentStatus, useContent } from '../content';
import { Link, useNavigate } from '../navigation';
import { request, useStudio } from '../store';
import { Diagram } from './Practice';

const statusLabels: Record<PeerMockStatus, string> = {
  open: 'Waiting for an interviewer', booked: 'Booked', live: 'Room open', missed: 'Missed', completed: 'Rated', cancelled: 'Cancelled', reported: 'Reported',
};
const title = (id: string) => problems.find(problem => problem.id === id)?.title ?? id;
const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const localInput = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const scale: BarRating[] = ['insufficient', 'below', 'approaching', 'at', 'above'];

export function PeerMocksPage({ id }: { id?: string }) {
  return id ? <PeerMockRoomPage id={id} /> : <PeerMockLobby />;
}

function PeerMockLobby() {
  const { data, act, pending, notify } = useStudio();
  const resource = useContent<PeerMocksView>(data.user ? '/api/peer-mocks' : null);
  const [view, setView] = useState<PeerMocksView | null>(null);
  const [track, setTrack] = useState('system-design'), [level, setLevel] = useState('Senior'), [duration, setDuration] = useState('45');
  const [startsAt, setStartsAt] = useState(() => localInput(new Date(Date.now() + 60 * 60000)));
  const [acknowledged, setAcknowledged] = useState(false), [labelConsent, setLabelConsent] = useState(false);
  if (!data.user) return <AuthPrompt />;
  const current = view ?? resource.value;
  if (!current) return <ContentStatus {...resource} />;
  const disabled = !data.capabilities.peerPractice;
  return <>
    <PageHeading eyebrow="REAL PRESSURE, REAL PERSON" title="Practice with another member." description="Schedule a live mock interview. Another member takes the interviewer seat with the same rubric, asks follow-ups in real time and rates your answers with quotes." />
    {disabled && <div className="local-notice">Live peer practice is not enabled here yet. It turns on once moderation covers member-to-member messages.</div>}
    {current.restricted && <div className="local-notice" role="alert">You missed {current.absences} booked sessions in the last 30 days, so scheduling and booking are paused until they age out.</div>}
    <div className="two-column">
      <form className="panel premium-form" onSubmit={event => { event.preventDefault(); void act(async () => {
        setView(await request<PeerMocksView>('/api/peer-mocks', { track, level, startsAt: new Date(startsAt).toISOString(), durationMinutes: Number(duration), acknowledged: true, labelConsent }));
        notify('Session scheduled. It appears to other members until someone books the interviewer seat.');
      }); }}>
        <h2>Schedule as the candidate</h2>
        <div className="form-grid">
          <label>Discipline<Select aria-label="Peer mock discipline" value={track} onValueChange={setTrack} options={practiceTracks.map(value => ({ value, label: practiceLabels[value] }))} /></label>
          <label>Level<Select aria-label="Peer mock level" value={level} onValueChange={setLevel} options={levels.map(value => ({ value, label: value }))} /></label>
          <label>Starts<input aria-label="Peer mock start" type="datetime-local" required value={startsAt} onChange={event => setStartsAt(event.target.value)} /></label>
          <label>Length<Select aria-label="Peer mock length" value={duration} onValueChange={setDuration} options={peerMockDurations.map(value => ({ value: String(value), label: `${value} minutes` }))} /></label>
        </div>
        <label className="checkbox-label"><input type="checkbox" required checked={acknowledged} onChange={event => setAcknowledged(event.target.checked)} /> I understand another member will read my answers. Neither of us sees the other’s name, and links or contact details are blocked.</label>
        <label className="checkbox-label"><input type="checkbox" checked={labelConsent} onChange={event => setLabelConsent(event.target.checked)} /> Optional: let the anonymized rating help measure the examiner on the public evaluation page.</label>
        <button className="button" disabled={pending || disabled || current.restricted || !acknowledged}>Schedule session <ArrowRight size={16} /></button>
        <p className="fine-print">Up to {maximumUpcomingSessions} upcoming sessions. Missing two booked sessions in 30 days pauses scheduling and booking.</p>
      </form>
      <section className="panel" aria-labelledby="peer-slots">
        <h2 id="peer-slots">Take the interviewer seat</h2>
        {current.slots.length ? <ul className="report-list">{current.slots.map(slot => <li key={slot.id}>
          <div><strong>{title(slot.problemId)}</strong><p className="fine-print">{practiceLabels[slot.track]} · {slot.level} · {when(slot.startsAt)} · {slot.durationMinutes} min</p></div>
          <button className="button secondary small" disabled={pending || disabled || current.restricted} onClick={() => act(async () => { setView(await request<PeerMocksView>(`/api/peer-mocks/${slot.id}/book`, {})); notify('Booked. Open the room from your sessions when it starts.'); })}>Interview this candidate</button>
        </li>)}</ul> : <Empty title="No open sessions" description="Members schedule sessions here; come back later or schedule your own." />}
        <p className="fine-print">Interviewers see the brief, the rubric’s expectations for the level and suggested probes. Interviewing is good practice too: you learn what the bar looks like from the other side.</p>
      </section>
    </div>
    <section className="panel" aria-labelledby="peer-sessions">
      <h2 id="peer-sessions">Your sessions</h2>
      {current.mine.length ? <ul className="report-list">{current.mine.map(item => <li key={item.id}>
        <div><strong>{title(item.problemId)}</strong><p className="fine-print">{item.role === 'candidate' ? 'You are the candidate' : 'You are the interviewer'} · {item.level} · {when(item.startsAt)} · {item.durationMinutes} min</p></div>
        <Badge tone={item.status === 'live' ? 'pass' : item.status === 'missed' || item.status === 'reported' ? 'fail' : ''}>{statusLabels[item.status]}</Badge>
        {['booked', 'live', 'completed'].includes(item.status) && <Link className="button secondary small" to={`/peer-mocks/${item.id}`}>{item.status === 'completed' ? 'See the rating' : 'Open the room'} <ArrowRight size={14} /></Link>}
        {['open', 'booked'].includes(item.status) && Date.parse(item.startsAt) > Date.now() && <button className="text-button" disabled={pending} onClick={() => act(async () => setView(await request<PeerMocksView>(`/api/peer-mocks/${item.id}/cancel`, {})))}>{item.role === 'candidate' ? 'Cancel' : 'Release the seat'}</button>}
      </li>)}</ul> : <Empty title="No sessions yet" description="Schedule one as a candidate, or take an interviewer seat." />}
    </section>
  </>;
}

function RatingForm({ room, onRated }: { room: PeerMockRoom; onRated: (room: PeerMockRoom) => void }) {
  const { act, pending } = useStudio(), rubric = rubricById(room.rubric)!;
  const [ratings, setRatings] = useState<Record<string, BarRating>>(Object.fromEntries(rubric.dimensions.map(d => [d.id, 'insufficient'])));
  const [quotes, setQuotes] = useState<Record<string, string>>({}), [comment, setComment] = useState('');
  return <form className="panel peer-assignment" aria-label="Rate the candidate" onSubmit={event => { event.preventDefault(); void act(async () => {
    onRated(await request<PeerMockRoom>(`/api/peer-mocks/${room.id}/rating`, {
      dimensions: rubric.dimensions.map(d => ({ id: d.id, rating: ratings[d.id], evidence: (quotes[d.id] ?? '').split('\n').map(line => line.trim()).filter(Boolean).slice(0, 2) })),
      comment,
    }));
  }); }}>
    <h2>Rate the candidate</h2>
    <p className="fine-print">Quote the candidate’s messages word for word; a rating without a quote must be "No evidence". Submitting ends the session.</p>
    {rubric.dimensions.map(d => <fieldset key={d.id} className="peer-dimension"><legend>{d.title}</legend>
      <label>Rating<Select aria-label={`${d.title} rating`} value={ratings[d.id]} onValueChange={value => setRatings(current => ({ ...current, [d.id]: value as BarRating }))} options={scale.map(value => ({ value, label: ratingLabels[value] }))} /></label>
      <label>Quotes, one per line (up to two)<textarea aria-label={`${d.title} quotes`} rows={2} maxLength={620} value={quotes[d.id] ?? ''} onChange={event => setQuotes(current => ({ ...current, [d.id]: event.target.value }))} /></label>
    </fieldset>)}
    <label>Advice for the candidate<textarea aria-label="Peer mock comment" required minLength={20} maxLength={1500} rows={3} value={comment} onChange={event => setComment(event.target.value)} /></label>
    <button className="button" disabled={pending}>Submit rating and end <ArrowRight size={16} /></button>
  </form>;
}

function PeerMockRoomPage({ id }: { id: string }) {
  const { data, act, pending, notify } = useStudio(), navigate = useNavigate();
  const [room, setRoom] = useState<PeerMockRoom | null>(null), [error, setError] = useState('');
  const [text, setText] = useState(''), [board, setBoard] = useState<Whiteboard>({ nodes: [], edges: [] }), [rating, setRating] = useState(false);
  const cursor = useRef(0), boardTouched = useRef(false);
  const merge = (next: PeerMockRoom) => setRoom(current => {
    const messages = [...(current?.messages ?? []), ...next.messages.filter(message => !current?.messages.some(seen => seen.seq === message.seq))].sort((a, b) => a.seq - b.seq);
    cursor.current = messages.at(-1)?.seq ?? 0;
    if (!boardTouched.current && next.board) setBoard(next.board);
    return { ...next, messages };
  });
  useEffect(() => {
    if (!data.user) return;
    let stopped = false;
    const poll = async () => {
      try { const next = await request<PeerMockRoom>(`/api/peer-mocks/${id}/room?after=${cursor.current}`); if (!stopped) { merge(next); setError(''); } }
      catch (reason) { if (!stopped) setError(reason instanceof Error ? reason.message : 'The room could not be loaded.'); }
    };
    void poll();
    const timer = setInterval(poll, 2000);
    return () => { stopped = true; clearInterval(timer); };
  }, [id, data.user?.id]);
  if (!data.user) return <AuthPrompt />;
  if (!room) return <div className="panel" role={error ? 'alert' : 'status'}><p>{error || 'Opening the room…'}</p></div>;
  const ended = Date.now() > Date.parse(room.closesAt);
  const notOpen = Date.now() < Date.parse(room.opensAt);
  return <>
    <Link className="back-link" to="/peer-mocks">Your peer sessions</Link>
    <PageHeading eyebrow={`${room.role === 'interviewer' ? 'YOU ARE THE INTERVIEWER' : 'YOU ARE THE CANDIDATE'} · ${room.level.toUpperCase()}`} title={room.brief.title} description={`${when(room.startsAt)} · ${room.durationMinutes} minutes`} action={<Badge tone={room.status === 'live' ? 'pass' : ''}>{room.status === 'live' && ended ? 'Awaiting rating' : statusLabels[room.status]}</Badge>} />
    {notOpen && <div className="local-notice">The room opens {when(room.opensAt)}.</div>}
    <div className="mock-workspace">
      <aside className="panel">
        <h2>The brief</h2><p>{room.brief.description}</p><ul>{room.brief.requirements.map(item => <li key={item}>{item}</li>)}</ul>
        {room.guide && <section className="peer-guide" aria-labelledby="peer-guide"><h3 id="peer-guide">Interviewer guide</h3><p className="fine-print">Only you see this. Ask one question at a time; probe what the candidate has not shown yet.</p>
          {room.guide.map(item => <details key={item.id}><summary>{item.title}</summary><p className="fine-print">Bar: {item.expectation}</p><p>Probe: “{item.probe}”</p><p className="fine-print">Watch for: {item.failure}</p></details>)}</section>}
        {room.board && room.role === 'interviewer' && <p className="mock-board-summary">{whiteboardText(room.board)}</p>}
      </aside>
      <section className="panel peer-room" aria-labelledby="peer-room">
        <h2 id="peer-room">Conversation</h2>
        <ol className="assistant-log" aria-live="polite">{room.messages.map(message => <li key={message.seq} className={message.role === 'candidate' ? 'candidate' : ''}><strong>{message.role === room.role ? 'You' : message.role === 'interviewer' ? 'Interviewer' : 'Candidate'}</strong><p className="post-body">{message.text}</p></li>)}</ol>
        {!room.messages.length && <Empty title={room.role === 'interviewer' ? 'Open with the question' : 'Waiting for the interviewer'} description={room.role === 'interviewer' ? 'Start by asking the candidate to scope the problem.' : 'The interviewer starts the conversation.'} />}
        {room.canPost && <form className="chat-composer" onSubmit={event => { event.preventDefault(); void act(async () => { merge(await request<PeerMockRoom>(`/api/peer-mocks/${id}/messages`, { text })); setText(''); }); }}>
          <textarea aria-label="Peer mock message" required maxLength={2000} rows={2} value={text} onChange={event => setText(event.target.value)} placeholder={room.role === 'interviewer' ? 'Ask a question or follow up…' : 'Answer out loud in writing…'} />
          <button className="button small" disabled={pending}><Send size={15} /> Send</button>
        </form>}
      </section>
    </div>
    {room.role === 'candidate' && usesWhiteboard(room.track) && room.canPost && <section className="panel mock-board" aria-labelledby="peer-board"><div className="section-heading"><h2 id="peer-board">Shared whiteboard</h2><button className="button secondary small" disabled={pending} onClick={() => act(async () => { merge(await request<PeerMockRoom>(`/api/peer-mocks/${id}/board`, board)); boardTouched.current = false; notify('Whiteboard shared with the interviewer.'); })}>Share the board</button></div>
      <Diagram nodes={board.nodes} edges={board.edges} onNodes={nodes => { boardTouched.current = true; setBoard(current => ({ ...current, nodes })); }} onEdges={edges => { boardTouched.current = true; setBoard(current => ({ ...current, edges })); }} /></section>}
    {room.canRate && (rating ? <RatingForm room={room} onRated={next => { merge(next); setRating(false); notify('Rating submitted. Thank you for interviewing.'); }} />
      : <div className="hero-actions"><button className="button" onClick={() => setRating(true)}>Finish and rate the candidate <ArrowRight size={16} /></button></div>)}
    {room.rating && <section className="panel peer-result" aria-labelledby="peer-rating"><h2 id="peer-rating">The interviewer’s rating</h2>
      <ul>{room.rating.dimensions.map(d => { const judged = room.judge?.dimensions.find(item => item.id === d.id); return <li key={d.id}>
        <div className="assessment-row-heading"><strong>{rubricById(room.rubric)?.dimensions.find(item => item.id === d.id)?.title}</strong><span>Interviewer <RatingBadge rating={d.rating} />{judged && <> Local check <RatingBadge rating={judged.rating} /></>}</span></div>
        {d.evidence.map(quote => <blockquote key={quote}>{quote}</blockquote>)}</li>; })}</ul>
      <p className="peer-comment">“{room.rating.comment}”</p></section>}
    {['live', 'completed', 'booked'].includes(room.status) && <p className="fine-print"><button className="text-button" disabled={pending} onClick={() => { if (confirm('Report this session? It ends now and you will never be matched with this member again.')) void act(async () => { await request(`/api/peer-mocks/${id}/report`, {}); notify('Session reported. You will not be matched again.'); navigate('/peer-mocks'); }); }}><Flag size={14} /> Report and leave</button> Messages are anonymous and visible only to the two participants.</p>}
  </>;
}
