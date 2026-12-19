import { Clock3, Mic, MicOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MockSession } from '../../shared/types';
import { serverNow } from '../store';

function plural(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}
function clock(seconds: number) {
  const value = Math.abs(Math.round(seconds));
  return `${Math.floor(value / 60).toString().padStart(2, '0')}:${(value % 60).toString().padStart(2, '0')}`;
}

/**
 * Counts down from the server-recorded turn start, so saving, reloading or
 * leaving never pauses it. Like an interviewer moving on, the clock calls
 * onExpire once when the grace period after the limit ends.
 */
export function ExamClock({ startedAt, limitSeconds, graceSeconds = 0, onExpire }: { startedAt: string; limitSeconds: number; graceSeconds?: number; onExpire?: () => void }) {
  const [, tick] = useState(0);
  const expire = useRef(onExpire), fired = useRef<string | null>(null);
  expire.current = onExpire;
  useEffect(() => {
    const timer = setInterval(() => tick(count => count + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  // Read on every render, so a new turn never starts from the previous turn's last tick.
  // The server clock is known to the second, so a fresh turn can read slightly early; never show more than the limit.
  const remaining = Math.min(limitSeconds, limitSeconds - (serverNow() - Date.parse(startedAt)) / 1000);
  useEffect(() => {
    if (remaining <= -graceSeconds && fired.current !== startedAt && expire.current) {
      fired.current = startedAt;
      expire.current();
    }
  }, [remaining <= -graceSeconds, startedAt]);
  const grace = remaining < 0 && remaining > -graceSeconds && onExpire;
  return <div className={`exam-clock ${remaining < 0 ? 'over' : remaining < 60 ? 'low' : ''}`} role="timer" aria-label={remaining < 0 ? `Over time by ${clock(remaining)}` : `${clock(remaining)} left in this turn`}>
    <Clock3 size={18} aria-hidden="true" /><strong>{remaining < 0 ? `+${clock(remaining)}` : clock(remaining)}</strong><span>{grace ? `Time is up · finish your sentence, submitting in ${Math.ceil(graceSeconds + remaining)} s` : remaining < 0 ? 'Over time · submit when ready' : 'left in this turn'}</span>
  </div>;
}

type Recognition = {
  continuous: boolean; interimResults: boolean; lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null; onerror: (() => void) | null;
  start(): void; stop(): void;
};
function recognitionConstructor() {
  if (typeof window === 'undefined') return undefined;
  const scope = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

/** Spoken answers through the browser's own speech recognition, when it exists. */
export function Dictation({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const [supported, setSupported] = useState(false), [listening, setListening] = useState(false);
  const recognition = useRef<Recognition | null>(null), latest = useRef(onText);
  latest.current = onText;
  useEffect(() => {
    setSupported(!!recognitionConstructor());
    return () => recognition.current?.stop();
  }, []);
  if (!supported) return <p className="fine-print">Speak your answers in a browser that supports speech recognition, or type them here.</p>;
  const toggle = () => {
    if (listening) { recognition.current?.stop(); return; }
    const Constructor = recognitionConstructor()!, value = new Constructor();
    value.continuous = true; value.interimResults = false; value.lang = document.documentElement.lang || 'en-US';
    value.onresult = event => {
      for (let i = event.resultIndex; i < event.results.length; i++) if (event.results[i].isFinal) latest.current(event.results[i][0].transcript.trim());
    };
    value.onend = () => setListening(false);
    value.onerror = () => setListening(false);
    recognition.current = value;
    value.start();
    setListening(true);
  };
  return <div className="dictation">
    <button type="button" className="button secondary small" disabled={disabled} aria-pressed={listening} onClick={toggle}>{listening ? <><MicOff size={15} aria-hidden="true" /> Stop speaking</> : <><Mic size={15} aria-hidden="true" /> Speak your answer</>}</button>
    <span className="fine-print">{listening ? 'Listening. Your words are added to the answer as you finish each phrase.' : "Uses your browser's speech service, which may process audio outside ClearBar."}</span>
  </div>;
}

export function ExamRecord({ session }: { session: MockSession }) {
  const timed = session.turns.filter(turn => turn.exam);
  if (!timed.length) return null;
  const over = timed.filter(turn => turn.exam!.elapsedSeconds > turn.exam!.limitSeconds).length;
  const pastes = timed.reduce((sum, turn) => sum + turn.exam!.pastes, 0), left = timed.reduce((sum, turn) => sum + turn.exam!.focusLosses, 0);
  return <section className="panel exam-record" aria-labelledby="exam-record">
    <h2 id="exam-record">Exam conditions</h2>
    <p>{over ? `${over} of ${timed.length} turns ran over time.` : 'Every turn finished within its time limit.'} {pastes ? `${plural(pastes, 'paste attempt')} blocked.` : 'No paste attempts.'} {left ? `You left the tab ${plural(left, 'time')}.` : 'You stayed on the interview tab.'}</p>
    <ol>{timed.map((turn, index) => <li key={index}><span>Turn {index + 1}</span><span className={turn.exam!.elapsedSeconds > turn.exam!.limitSeconds ? 'over' : ''}>{clock(turn.exam!.elapsedSeconds)} of {clock(turn.exam!.limitSeconds)}</span></li>)}</ol>
    <p className="fine-print">Time runs from each turn's start to its final saved answer, measured by the server. Paste and tab counts were recorded in your browser and are visible only to you. This is rehearsal, not proctoring.</p>
  </section>;
}
