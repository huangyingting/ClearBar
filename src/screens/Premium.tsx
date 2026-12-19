import { ArrowLeft, ArrowRight, CalendarDays, Check, ClipboardCheck, Code2, Download, MessageSquare, Target, Trash2, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { awaitingGrade } from '../../shared/interview';
import { Link, useNavigate, useSearchParams } from '../navigation';
import { companies, levels, practiceLabels, problems } from "../../shared/public-catalog";
import { companyProblems, examGraceSeconds, examTurnSeconds, mockReport, planTaskComplete, usesWhiteboard } from '../../shared/premium';
import { soonestTarget } from '../../shared/preparation';
import { whiteboardText } from '../../shared/assessment';
import { Diagram } from './Practice';
import type { MockSession, PlanTask, StudyPlan, UserState, Whiteboard } from '../../shared/types';
import { AuthPrompt, Badge, CardLink, Empty, NotFound, PageHeading, PremiumAccess, Progress } from '../components';
import { request, useStudio, waitForManagedAi, type ManagedAiReceipt } from '../store';
import { ContentStatus, useContent } from '../content';
import type { PracticeProblem } from '../../shared/types';
import { download } from '../download';
import { Select } from '../components/Select';
import { AssessmentReport, NextStepBar, previousAssessed, RatingBadge } from '../components/MockAssessment';
import { Dictation, ExamClock, ExamRecord } from '../components/ExamConditions';
import { PeerReviewPanel } from '../components/PeerReviewPanel';
export function PremiumStudio() {
  const { can, data } = useStudio(), [company, setCompany] = useState('Meta'), [difficulty, setDifficulty] = useState('All');
  const list = companyProblems(company).filter(p => difficulty === 'All' || p.difficulty === difficulty);
  return <>
    <PageHeading eyebrow="ORIGINAL PREMIUM WORKFLOWS" title="Make the practice more deliberate." description="A focused conversation, a tailored quiz, a plan you can follow, and a project you can inspect." action={<Badge tone={can('mock.create') ? 'green' : 'amber'}>{can('mock.create') ? 'Pro access active' : 'Check access on Account'}</Badge>} />
    <div className="premium-cards">
      <CardLink to="/premium/mock" title="Mock interviews" description="Exam conditions, follow-ups on what you leave out, and a report that quotes exactly what would keep you below your level's bar." icon={MessageSquare} />
      <CardLink to="/quiz/custom" title="Custom quiz builder" description="Combine topics, choose a session length, or focus exclusively on missed questions." icon={ClipboardCheck} />
      <CardLink to="/premium/plans" title="Company-focused study plans" description="Two- or four-week plans connect your actual progress to clear next steps." icon={CalendarDays} />
      <CardLink to="/premium/projects" title="Project workbench" description="Bring source snapshots, edit files, run JavaScript examples, and export a patch." icon={Code2} />
    </div>
    {!can('mock.create') && <PremiumAccess><span /></PremiumAccess>}
    <section className="panel premium-library">
      <div className="section-heading"><div><span className="eyebrow">CURATED PRACTICE PACKS</span><h2>A focus for your next company.</h2></div></div>
      <p>These are original study suggestions, not insider interview questions or claims about a company’s current hiring process.</p>
      <div className="filter-bar"><label>Company focus<Select aria-label="Practice pack company" value={company} onValueChange={selectedValue => setCompany(selectedValue)} options={companies.map(c => ({ value: c, label: c }))}/></label><label>Difficulty<Select aria-label="Practice pack difficulty" value={difficulty} onValueChange={selectedValue => setDifficulty(selectedValue)} options={['All', 'Easy', 'Medium', 'Hard'].map(d => ({ value: d, label: d }))}/></label><Link className="button secondary small" to={`/premium/plans?company=${company}`}>Build a plan <ArrowRight size={15} /></Link></div>
      <div className="premium-pack-list">{list.map(p => <div key={p.id}><div><strong>{p.title}</strong><p>{practiceLabels[p.track]} · {p.difficulty}</p></div><Link className="text-link" to={`/premium/mock?problem=${p.id}&company=${company}`}>Practice a conversation <ArrowRight size={14} /></Link></div>)}</div>
      {!list.length && <Empty title="No exercises match" description="Choose another difficulty for this original preparation pack." />}
    </section>
    <div className="local-notice">Reports rate each rubric dimension from quoted evidence against your target level{data.capabilities.ai ? `, judged by the AI examiner (${data.capabilities.aiModel}) with every quote verified by the server` : ' with a local evidence check'}. No hiring prediction is made. <Link to="/evaluation">How we check the examiner</Link></div>
  </>;
}
export function MockPage({ id }: { id?: string }) {
  return id ? <MockSessionPage id={id} /> : <MockSetup />;
}
function MockSetup() {
  const { can, data, act, setState, pending } = useStudio(), navigate = useNavigate(), [params] = useSearchParams();
  const target = soonestTarget(data.state), targetCompany = companies.find(item => item.toLowerCase() === target?.company.trim().toLowerCase());
  const initialCompany = params.get('company') || targetCompany || 'Meta';
  const recent = new Set(data.state.mocks.slice(0, 10).map(m => m.problemId));
  const fresh = companyProblems(initialCompany).find(p => !recent.has(p.id)) ?? companyProblems(initialCompany)[0] ?? problems[0];
  const [problemId, setProblemId] = useState(params.get('problem') || fresh.id), [company, setCompany] = useState(initialCompany);
  const [level, setLevel] = useState(params.get('level') || target?.level || 'Senior'), [length, setLength] = useState('3'), [track, setTrack] = useState('all'), [mode, setMode] = useState(params.get('mode') === 'practice' ? 'practice' : 'exam');
  const [grader, setGrader] = useState(data.capabilities.ai ? 'ai' : 'local'), [aiConsent, setAiConsent] = useState(false);
  const list = problems.filter(p => track === 'all' || p.track === track);
  const invalid = !problems.some(p => p.id === problemId) || !companies.includes(company) || !levels.some(l => l === level);
  if (invalid) return <NotFound />;
  return <>
    <PageHeading eyebrow="MOCK INTERVIEW" title="Rehearse the real interview." description="Answer under exam conditions. The interviewer follows up on what you leave out, and the report shows whether you would pass at your level and exactly what would not." />
    <PremiumAccess><div className="two-column"><form className="panel premium-form" onSubmit={e => { e.preventDefault(); void act(async () => {
      const result = await request<{ state: UserState; session: MockSession }>('/api/mocks', { problemId, company, level, length: Number(length), mode, grader: data.capabilities.ai ? grader : 'local' });
      setState(result.state); navigate(`/premium/mock/${result.session.id}`);
    }); }}>
      <h2>Set the context</h2>
      {target && !params.get('company') && <p className="fine-print">Prefilled from your {target.company} {target.level} target.</p>}
      <label>Interview discipline<Select aria-label="Mock discipline" value={track} onValueChange={selectedValue => { setTrack(selectedValue); setProblemId(problems.find(p => selectedValue === 'all' || p.track === selectedValue)!.id); }} options={[{ value: "all", label: "All disciplines" }, ...Object.entries(practiceLabels).map(([id, title]) => ({ value: id, label: title }))]}/></label>
      <label>Exercise<Select aria-label="Mock exercise" value={problemId} onValueChange={selectedValue => setProblemId(selectedValue)} options={list.map(p => ({ value: p.id, label: p.title + " \u00B7 " + p.difficulty }))}/></label>
      <div className="form-grid"><label>Company context<Select aria-label="Mock company" value={company} onValueChange={selectedValue => setCompany(selectedValue)} options={companies.map(c => ({ value: c, label: c }))}/></label><label>Target level<Select aria-label="Mock level" value={level} onValueChange={selectedValue => setLevel(selectedValue)} options={levels.map(l => ({ value: l, label: l }))}/></label></div>
      <label>Conversation length<Select aria-label="Mock length" value={length} onValueChange={selectedValue => setLength(selectedValue)} options={[{ value: "3", label: "3 turns \u00B7 focused practice" }, { value: "5", label: "5 turns \u00B7 deeper conversation" }, { value: "8", label: "8 turns \u00B7 a full-length interview" }]}/></label>
      <label>Conditions<Select aria-label="Mock conditions" value={mode} onValueChange={selectedValue => setMode(selectedValue)} options={[{ value: 'practice', label: 'Practice \u00B7 untimed, paste allowed' }, { value: 'exam', label: `Exam conditions \u00B7 ${examTurnSeconds(Number(length)) / 60} min per turn, no pause, no paste` }]}/></label>
      {data.capabilities.ai && <label>Examiner<Select aria-label="Mock examiner" value={grader} onValueChange={setGrader} options={[{ value: 'ai', label: `AI interviewer and examiner \u00B7 ${data.capabilities.aiModel}` }, { value: 'local', label: 'Local evidence check \u00B7 not AI' }]} /></label>}
      {data.capabilities.ai && grader === 'ai' && <label className="checkbox-label"><input type="checkbox" checked={aiConsent} onChange={e => setAiConsent(e.target.checked)} /> Send this interview's saved answers to {data.capabilities.aiModel} for follow-up questions and one grade of the whole interview. {data.capabilities.aiPolicy?.notice}</label>}
      <p className="fine-print">{data.capabilities.ai && grader === 'ai' ? 'The AI interviewer follows up on what you actually said, and the examiner grades the whole interview once you finish. If the AI is unavailable, the interview continues with rubric follow-ups and you can grade it later.' : data.capabilities.ai ? 'A local evidence check grades the interview against the level rubric. It is not AI, and readiness counts only AI-graded interviews here.' : 'A local evidence check grades the interview against the level rubric. It is not AI.'} Company context shapes the exercise choice; it is not an official interview loop.</p>
      <button className="button" disabled={pending || data.capabilities.ai && grader === 'ai' && !aiConsent}>Start mock interview <ArrowRight size={16} /></button>
    </form><section className="panel"><h2>Return to your conversations</h2><MockArchive /></section></div></PremiumAccess>
    {!can('mock.create') && data.state.mocks.length > 0 && <section className="panel premium-library"><h2>Your saved archive</h2><MockArchive /></section>}
  </>;
}
function MockArchive() {
  const { data } = useStudio();
  return data.state.mocks.length ? <div className="premium-archive">{data.state.mocks.map(m => <Link key={m.id} to={`/premium/mock/${m.id}`}><div><strong>{problems.find(p => p.id === m.problemId)?.title}</strong><p>{m.company} · {m.level} · {m.turns.length}/{m.length} turns{m.exam ? ' · exam conditions' : ''}</p></div>{m.assessment ? <RatingBadge rating={m.assessment.verdict} /> : <Badge>{awaitingGrade(m) ? 'Awaiting grade' : m.completedAt ? `${mockReport(m).score}/100` : 'Resume draft'}</Badge>}<ArrowRight size={16} /></Link>)}</div> : <Empty title="Your next conversation starts here" description="Saved drafts and completed reports appear in this archive." />;
}
function MockSessionPage({ id }: { id: string }) {
  const { can, data, act, pending, setState, notify, refresh } = useStudio(), navigate = useNavigate();
  const session = data.state.mocks.find(m => m.id === id);
  const resource = useContent<PracticeProblem>(session && !session.completedAt && can('mock.create') ? `/api/content/problems/${encodeURIComponent(session.problemId)}` : null);
  // An edit belongs to the saved revision it started from, so a new turn never shows (or submits) the previous answer.
  const [edit, setEdit] = useState<{ revision: number; text: string } | null>(null);
  const answer = edit && edit.revision === session?.revision ? edit.text : session?.draft || '';
  const setAnswer = (update: (current: string) => string) => setEdit({ revision: session?.revision ?? 0, text: update(answer) });
  const [aiConsent,setAiConsent]=useState(false);
  const [board, setBoard] = useState<Whiteboard>(session?.board ?? { nodes: [], edges: [] });
  useEffect(() => setBoard(session?.board ?? { nodes: [], edges: [] }), [session?.revision, id]);
  const [integrity, setIntegrity] = useState(session?.exam?.draft ?? { pastes: 0, focusLosses: 0 });
  const exam = session && !session.completedAt ? session.exam : undefined;
  useEffect(() => setIntegrity(session?.exam?.draft ?? { pastes: 0, focusLosses: 0 }), [session?.exam?.turnStartedAt, id]);
  useEffect(() => {
    // Focus mode: an exam room shows only the interview until it ends or you leave.
    if (!exam) return;
    document.documentElement.classList.add('exam-focus');
    return () => document.documentElement.classList.remove('exam-focus');
  }, [exam?.turnStartedAt]);
  useEffect(() => {
    if (!exam) return;
    const left = () => { if (document.visibilityState === 'hidden') setIntegrity(value => ({ ...value, focusLosses: value.focusLosses + 1 })); };
    document.addEventListener('visibilitychange', left);
    return () => document.removeEventListener('visibilitychange', left);
  }, [exam?.turnStartedAt]);
  if (!data.user) return <AuthPrompt />;
  if (!session) return <NotFound />;
  const problem = problems.find(p => p.id === session.problemId)!;
  // Sessions set up with the AI examiner carry their consent; older ones ask for it on each turn.
  const usesAi = data.capabilities.ai && session.grader !== 'local', consented = session.grader === 'ai' || aiConsent;
  const final = session.turns.length + 1 >= session.length;
  const save = async () => {
    const state = await request<UserState>(`/api/mocks/${id}/draft`, { revision: session.revision, answer, ...(session.exam ? { integrity } : {}), ...(usesWhiteboard(problem.track) ? { board } : {}) });
    setState(state); return state.mocks.find(m => m.id === id)!;
  };
  /** Under exam conditions the interviewer moves on: after the grace period, the answer so far is submitted. */
  const timeUp = () => {
    if (pending) return;
    if (answer.trim().length < 30 || usesAi && !consented) { notify('Time is up. Write at least a sentence, then submit.', true); return; }
    notify('Time is up, so your answer was submitted.');
    void act(submit);
  };
  /** Never blocks on AI: if the interviewer cannot follow up within about a minute, the rubric asks instead. */
  const submit = async () => {
    const saved = await save();
    if (usesAi && !final) {
      let operationId: string | undefined;
      try {
        operationId = (await request<ManagedAiReceipt>(`/api/mocks/${id}/respond`, { requestId: crypto.randomUUID(), revision: saved.revision, consent: data.capabilities.aiPolicy?.consent, acknowledged: true })).operationId;
        await waitForManagedAi(operationId, undefined, 30);
        await refresh(true);
        return;
      } catch {
        if (operationId) await request(`/api/ai/operations/${encodeURIComponent(operationId)}`, undefined, 'DELETE').catch(() => undefined);
      }
      const current = await request<{ state: UserState }>('/api/bootstrap').then(value => value.state.mocks.find(m => m.id === id)).catch(() => undefined);
      if (current && current.revision !== saved.revision) { await refresh(true); return; }
      setState(await request<UserState>(`/api/mocks/${id}/advance`, { revision: saved.revision }));
      notify('The AI interviewer did not answer in time, so this follow-up comes from the rubric.');
      return;
    }
    setState(await request<UserState>(`/api/mocks/${id}/advance`, { revision: saved.revision }));
  };
  if (session.completedAt) {
    const report = mockReport(session);
    return <>
      <Link className="back-link" to="/premium/mock"><ArrowLeft size={15} /> Mock interview archive</Link>
      <PageHeading eyebrow={`${session.company} · ${session.level} · ${session.turns.length} TURNS`} title={session.assessment ? problem.title : 'Your interview report.'} description={session.assessment ? 'Would this pass at your level, and what exactly would not? Every rating cites your own words.' : 'A record of this practice conversation, not an assessment of hiring readiness.'} action={<div className="hero-actions"><button className="button secondary small" onClick={() => download('mock-interview-report.json', JSON.stringify({ session, report }, null, 2))}><Download size={15} /> Export report</button><button className="button secondary small" disabled={pending} onClick={() => { if (!window.confirm('Delete this interview and its report? This cannot be undone.')) return; void act(async () => { const state = await request<UserState>(`/api/mocks/${id}`, undefined, 'DELETE'); navigate('/premium/mock'); setState(state); notify('Interview deleted.'); }); }}><Trash2 size={15} /> Delete</button></div>} />
      {awaitingGrade(session) ? <InterviewGrading session={session} />
        : session.assessment ? <div className="premium-report"><NextStepBar session={session} mocks={data.state.mocks} track={problem.track} /><AssessmentReport assessment={session.assessment} track={problem.track} previous={previousAssessed(session, data.state.mocks)?.assessment} /></div>
        : <div className="mock-score panel"><strong>{report.score}<small>/100</small></strong><div><h2>{problem.title}</h2><p>{report.sources.includes('ai') ? 'Includes configured AI feedback' : 'Local topic rubric · not AI'} · original local follow-up selection</p></div></div>}
      {!session.assessment && !awaitingGrade(session) && <div className="two-column premium-report"><section className="panel"><h2>What your answers covered</h2><ul>{report.strengths.map(s => <li key={s}>{s}</li>)}</ul>{!report.strengths.length && <p>No topic coverage was identified by this rubric.</p>}</section><section className="panel"><h2>Your next practice</h2><ul>{report.improvements.map(s => <li key={s}>{s}</li>)}</ul><Link className="text-link" to={`/learn/${problem.track === 'code-review' ? 'ai-coding' : problem.track}`}>Review the foundations <ArrowRight size={15} /></Link></section></div>}
      {session.exam && <ExamRecord session={session} />}
      <PeerReviewPanel session={session} />
      <MockTranscript session={session} />
    </>;
  }
  if (can('mock.create') && !resource.value) return <ContentStatus {...resource}/>;
  return <>
    <Link className="back-link" to="/premium/mock"><ArrowLeft size={15} /> {exam ? 'Leave the exam room (the clock keeps running)' : 'Return to the archive'}</Link>
    <div className="mock-page-heading"><PageHeading eyebrow={`${session.company} · ${session.level}${exam ? ' · EXAM CONDITIONS' : ''}`} title={problem.title} action={<div className="mock-progress"><Badge>{session.turns.length + 1} of {session.length} turns</Badge><Progress value={session.turns.length / session.length * 100} /></div>} /></div>
    <PremiumAccess>
      <div className="mock-workspace"><aside className="panel"><h2>The brief</h2><p>{resource.value?.description}</p><ul>{resource.value?.requirements.map(r => <li key={r}>{r}</li>)}</ul><p className="fine-print">{usesAi ? 'The interviewer follows up on what you said and steers toward what you have not shown yet.' : 'Follow-ups return to the rubric signals you have not shown yet. Grading uses a local evidence check, not AI.'}</p></aside>
        <form className="panel mock-response" onSubmit={e => { e.preventDefault(); void act(submit); }}>
          {exam && <div className="exam-clock-sticky"><ExamClock startedAt={exam.turnStartedAt} limitSeconds={exam.turnLimitSeconds} graceSeconds={examGraceSeconds} onExpire={timeUp} /></div>}
          <div className="section-heading"><span className="eyebrow">INTERVIEWER · TURN {session.turns.length + 1}</span><button type="button" className="icon-button" aria-label="Read mock question aloud" onClick={() => { if (!('speechSynthesis' in window)) { notify('Speech synthesis is unavailable in this browser.', true); return; } speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(session.question)); }}><Volume2 size={18} /></button></div>
          <h2>{session.question}</h2>
          <label>Your response<textarea aria-label="Mock answer" value={answer} disabled={pending} onChange={e => { const text = e.target.value; setAnswer(() => text); }} onPaste={exam ? e => { e.preventDefault(); setIntegrity(value => ({ ...value, pastes: value.pastes + 1 })); notify('Paste is disabled under exam conditions. Type or speak your answer.', true); } : undefined} onDrop={exam ? e => { e.preventDefault(); setIntegrity(value => ({ ...value, pastes: value.pastes + 1 })); } : undefined} minLength={30} maxLength={8000} required rows={9} placeholder="Make your assumptions and reasoning visible." /></label>
          <Dictation disabled={pending} onText={text => { setAnswer(current => `${current}${current && !/\s$/.test(current) ? ' ' : ''}${text}`); }} />
          {usesWhiteboard(problem.track) && <section className="mock-board inline" aria-labelledby="mock-board"><div className="section-heading"><div><span className="eyebrow">WHITEBOARD</span><h2 id="mock-board">Draw while you explain</h2></div><span className="fine-print">Saved with your draft and kept for every turn</span></div><p className="fine-print">Components and connections you draw count as evidence for solution design, quoted as "Whiteboard components" in your report.</p><Diagram nodes={board.nodes} edges={board.edges} onNodes={nodes => setBoard(current => ({ ...current, nodes }))} onEdges={edges => setBoard(current => ({ ...current, edges }))} /></section>}
          {exam && <p className="fine-print">Exam conditions: the countdown keeps running if you save, reload or leave. When it reaches zero you have {examGraceSeconds} seconds to finish your sentence, then your answer is submitted. Paste is blocked. Blocked pastes and times you leave this tab are recorded in this browser for your own report only.</p>}
          {usesAi && session.grader !== 'ai' && <label className="checkbox-label"><input type="checkbox" checked={aiConsent} onChange={e=>setAiConsent(e.target.checked)}/> Send this interview's saved answers to {data.capabilities.aiModel} for follow-up questions and grading. {data.capabilities.aiPolicy?.notice}</label>}
          {/* Submit stays in reach while the candidate scrolls through a long answer or the whiteboard. */}
          <div className="mock-actions"><p className="fine-print" role={pending ? 'status' : undefined}>{pending && usesAi && !final ? 'The interviewer is reading your answer, usually for a few seconds. Your answer is already saved.' : usesAi ? 'Saved first. The examiner grades the whole interview once you finish.' : 'Your answer is saved first, so nothing is lost if anything is interrupted.'}</p><div className="hero-actions"><button type="button" className="button secondary" disabled={pending} onClick={() => act(async () => { await save(); notify('Interview draft saved.'); })}>Save interview draft</button><button className="button" disabled={pending||(usesAi&&!consented)}>{pending ? final ? 'Finishing…' : 'The interviewer is thinking…' : final ? 'Finish interview' : 'Submit and continue'} <ArrowRight size={16} /></button></div></div>
        </form></div>
    </PremiumAccess>{!can('mock.create') && <section className="panel"><h2>{answer === session.draft ? 'Your saved interview draft' : 'Your unsaved interview draft'}</h2><p>{session.question}</p><pre>{answer || 'No answer was saved for this turn.'}</pre>{answer !== session.draft && <p>These editor changes have not been saved to the server. Export them before leaving this page.</p>}<button className="button secondary small" onClick={() => download('mock-interview-draft.json', JSON.stringify({ ...session, draft: answer }, null, 2))}><Download size={15}/> {answer === session.draft ? 'Export saved draft' : 'Export current draft'}</button></section>}<MockTranscript session={session} />
  </>;
}
/**
 * The examiner grades a finished interview once, over the whole transcript.
 * Grading starts by itself, survives a reload through the saved operation, and
 * can be retried later if the AI is unavailable: the interview is never lost.
 */
function InterviewGrading({ session }: { session: MockSession }) {
  const { data, refresh, notify } = useStudio(), key = `mock-grade:${session.id}`;
  const [state, setGradeState] = useState<'grading' | 'failed'>('grading'), [reason, setReason] = useState('');
  const started = useRef(false);
  const grade = async (fresh: boolean) => {
    setGradeState('grading');
    try {
      let operationId = fresh ? null : sessionStorage.getItem(key);
      if (!operationId) {
        operationId = (await request<ManagedAiReceipt>(`/api/mocks/${session.id}/respond`, { requestId: crypto.randomUUID(), revision: session.revision, consent: data.capabilities.aiPolicy?.consent, acknowledged: true })).operationId;
        sessionStorage.setItem(key, operationId);
      }
      await waitForManagedAi(operationId);
      sessionStorage.removeItem(key);
      await refresh(true);
    } catch (error) {
      sessionStorage.removeItem(key);
      setReason(error instanceof Error ? error.message : 'The examiner is unavailable.');
      setGradeState('failed');
    }
  };
  useEffect(() => {
    if (started.current || !data.capabilities.ai) return;
    started.current = true;
    void grade(false);
  }, [session.id]);
  return <section className="panel assessment-verdict" aria-labelledby="interview-grading" aria-busy={state === 'grading'}>
    <span className="eyebrow">{session.level.toUpperCase()} BAR</span>
    <h2 id="interview-grading">{state === 'grading' ? 'The examiner is grading your whole interview.' : 'Your interview is saved but not graded yet.'}</h2>
    <p role="status">{state === 'grading' ? 'It reads every answer together, so evidence from any turn counts and later corrections replace earlier claims. This usually takes under a minute.' : `${reason} Until it is graded, this interview does not count toward readiness.`}</p>
    {state === 'failed' && data.capabilities.ai && <button className="button" onClick={() => { notify('Grading again.'); void grade(true); }}>Grade the interview <ArrowRight size={16} /></button>}
  </section>;
}
function MockTranscript({ session }: { session: MockSession }) {
  if (!session.turns.length) return null;
  return <section className="mock-transcript"><div className="section-heading"><h2>Your conversation</h2><span>{session.turns.length} saved responses</span></div>{session.turns.map((turn, i) => <details className="panel" key={i} open={i === session.turns.length - 1}><summary><span>Turn {i + 1} · {turn.question}</span>{!session.assessment && <Badge>{turn.feedback.score}/100</Badge>}</summary><p className="post-body">{turn.answer}</p>{turn.board && turn.board.nodes.length > 0 && <p className="mock-board-summary">{whiteboardText(turn.board)}</p>}{!session.assessment && <><div className="local-notice">{turn.feedback.source === 'ai' ? 'Configured AI feedback' : 'Local rubric · not AI'}</div><p>{turn.feedback.summary}</p><ul>{turn.feedback.improvements.map(s => <li key={s}>{s}</li>)}</ul></>}{session.assessment && turn.feedback.source === 'ai' && turn.feedback.summary && <p className="fine-print">Examiner note: {turn.feedback.summary}</p>}</details>)}</section>;
}
export function StudyPlansPage({ id }: { id?: string }) {
  const { can, data, act, setState, pending } = useStudio(), navigate = useNavigate(), [params] = useSearchParams();
  const [company, setCompany] = useState(params.get('company') || 'Meta'), [level, setLevel] = useState(params.get('level') || 'Senior');
  const [weeks, setWeeks] = useState('2'), [pace, setPace] = useState('3'), [startOn, setStartOn] = useState(new Date().toISOString().slice(0, 10));
  const plan = data.state.studyPlans.find(p => p.id === id);
  if (id) {
    if (!data.user) return <AuthPrompt />;
    if (!plan) return <NotFound />;
    const complete = plan.tasks.filter(t => planTaskComplete(t, plan, data.state)).length;
    return <>
      <Link className="back-link" to="/premium/plans"><ArrowLeft size={15} /> Your study plans</Link>
      <PageHeading eyebrow={`${plan.weeks} WEEKS · ${plan.sessionsPerWeek} SESSIONS PER WEEK`} title={`${plan.company} · ${plan.level} prep plan`} description="Progress follows saved lesson, quiz, practice, and mock-interview actions. Reflections are yours to write." action={<button className="button secondary small" onClick={() => download('study-plan.json', JSON.stringify(plan, null, 2))}><Download size={15} /> Export plan</button>} />
      <section className="panel plan-progress"><h2>{complete} of {plan.tasks.length} steps complete</h2><Progress value={complete / plan.tasks.length * 100} label="Plan progress" /></section>
      {!can('plan.create') && <div className="local-notice">Your plan remains readable and exportable. Current premium permission is required to save new reflections or begin premium sessions.</div>}
      {Array.from({ length: plan.weeks }, (_, week) => <section className="plan-week" key={week}><h2>Week {week + 1}</h2>{plan.tasks.slice(week * plan.sessionsPerWeek, (week + 1) * plan.sessionsPerWeek).map(task => {
        const done = planTaskComplete(task, plan, data.state);
        return <article className="panel plan-task" key={task.id}><span className={`plan-task-status ${done ? 'done' : ''}`} aria-label={done ? 'Task complete' : 'Task incomplete'}>{done ? <Check size={18} /> : <Target size={18} />}</span><div><span className="eyebrow">{task.day} · {task.kind}</span><h3>{task.title}</h3>{task.kind === 'reflection' ? <PlanReflection task={task} planId={plan.id} revision={plan.revision??0} /> : <Link className="text-link" to={task.to}>{done ? 'Review this step' : 'Open this step'} <ArrowRight size={14} /></Link>}</div></article>;
      })}</section>)}
    </>;
  }
  return <>
    <PageHeading eyebrow="A PLAN THAT CONNECTS TO PROGRESS" title="Make the next weeks count." description="Create an original company-focused schedule. Missed quiz topics influence the suggested checks; completed work remains recognized." />
    <PremiumAccess feature="plan.create"><div className="two-column"><form className="panel premium-form" onSubmit={e => { e.preventDefault(); void act(async () => {
      const result = await request<{ state: UserState; plan: StudyPlan }>('/api/study-plans', { company, level, weeks: Number(weeks), sessionsPerWeek: Number(pace), startOn });
      setState(result.state); navigate(`/premium/plans/${result.plan.id}`);
    }); }}><h2>Choose a sustainable pace</h2><div className="form-grid"><label>Company<Select aria-label="Plan company" value={company} onValueChange={selectedValue => setCompany(selectedValue)} options={companies.map(c => ({ value: c, label: c }))}/></label><label>Level<Select aria-label="Plan level" value={level} onValueChange={selectedValue => setLevel(selectedValue)} options={levels.map(l => ({ value: l, label: l }))}/></label><label>Duration<Select aria-label="Plan weeks" value={weeks} onValueChange={selectedValue => setWeeks(selectedValue)} options={[{ value: "2", label: "Two weeks" }, { value: "4", label: "Four weeks" }]}/></label><label>Sessions per week<Select aria-label="Plan sessions" value={pace} onValueChange={selectedValue => setPace(selectedValue)} options={[{ value: "3", label: "Three focused sessions" }, { value: "5", label: "Five shorter sessions" }]}/></label></div><label>Start date<input aria-label="Plan start date" type="date" required value={startOn} onChange={e => setStartOn(e.target.value)} /></label><p className="fine-print">This is original study curation, not a verified company interview loop. Confirm your actual format with the recruiter.</p><button className="button" disabled={pending}>Create study plan <CalendarDays size={16} /></button></form><section className="panel"><h2>Your saved plans</h2><PlanArchive /></section></div></PremiumAccess>
    {!can('plan.create') && data.state.studyPlans.length > 0 && <section className="panel premium-library"><PlanArchive /></section>}
  </>;
}
function PlanArchive() {
  const { data } = useStudio();
  return data.state.studyPlans.length ? <div className="premium-archive">{data.state.studyPlans.map(plan => <Link key={plan.id} to={`/premium/plans/${plan.id}`}><div><strong>{plan.company} · {plan.level}</strong><p>{plan.weeks} weeks · {plan.tasks.filter(t => planTaskComplete(t, plan, data.state)).length}/{plan.tasks.length} complete</p></div><ArrowRight size={16} /></Link>)}</div> : <Empty title="Room for a realistic schedule" description="A plan connects your preparation actions rather than adding a separate checkbox list." />;
}
function PlanReflection({ task, planId, revision }: { task: PlanTask; planId: string; revision: number }) {
  const { can, act, setState, pending, notify } = useStudio(), [note, setNote] = useState(task.note || '');
  const [editingRevision, setEditingRevision] = useState(revision), [dirty, setDirty] = useState(false);
  useEffect(() => { if (!dirty) { setEditingRevision(revision); setNote(task.note || ''); } }, [dirty, revision, task.note]);
  return <form className="plan-reflection" onSubmit={e => { e.preventDefault(); void act(async () => { setState(await request<UserState>(`/api/study-plans/${planId}/reflection`, { taskId: task.id, note, revision: editingRevision })); setDirty(false); notify('Reflection saved to your plan.'); }); }}><label>What would you change next time?<textarea aria-label={`Reflection ${task.id}`} disabled={pending || !can('plan.create')} required minLength={20} maxLength={3000} value={note} onChange={e => { setDirty(true); setNote(e.target.value); }} rows={2} /></label><button className="button secondary small" disabled={pending || !can('plan.create')}>Save reflection</button></form>;
}
