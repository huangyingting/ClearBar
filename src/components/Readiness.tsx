import { ArrowRight } from 'lucide-react';
import { ratingLabels } from '../../shared/assessment';
import { exclusionLabels, minimumSessions, readinessLabels, readinessWindowDays, targetReadiness, type Exclusion, type ReadinessStatus } from '../../shared/readiness';
import type { MockSession, Target } from '../../shared/types';
import { Link } from '../navigation';
import { Badge } from './primitives';
import { useStudio } from '../store';

const tones: Record<ReadinessStatus, string> = { 'no-evidence': '', gathering: '', 'not-yet': 'fail', inconsistent: 'amber', reliable: 'pass' };

export function TargetReadiness({ target, mocks }: { target: Target; mocks: MockSession[] }) {
  const { data } = useStudio(), judge = data.capabilities.ai ? 'ai' : 'local';
  const { readiness, daysLeft, next } = targetReadiness(target, mocks, new Date(), judge);
  return <section className="readiness" aria-label={`${target.company} readiness`}>
    <div className="readiness-heading"><span className="eyebrow">READINESS · {target.level.toUpperCase()} BAR</span>{daysLeft !== null && <span className="fine-print">{daysLeft < 0 ? 'Interview date has passed' : daysLeft === 0 ? 'Interview today' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`}</span>}</div>
    <ul>{readiness.map(item => <li key={item.rubric.id}>
      <div><strong>{item.rubric.title}</strong><span className="fine-print">{item.sessions ? `${item.atBar} of ${item.sessions} counted interviews at the bar` : `0 of ${minimumSessions} interviews needed`}{Object.keys(item.excluded).length > 0 && ` · not counted: ${(Object.entries(item.excluded) as [Exclusion, number][]).map(([reason, count]) => `${count} ${exclusionLabels[reason]}`).join(', ')}`}</span></div>
      <Badge tone={tones[item.status]}>{readinessLabels[item.status]}</Badge>
      {item.dimensions.length > 0 && <p className="readiness-ranges">{item.dimensions.map(d => <span key={d.id} title={`Latest: ${ratingLabels[d.latest]}`}>{d.title}: {d.low === d.high ? ratingLabels[d.low] : `${ratingLabels[d.low]} to ${ratingLabels[d.high]}`}</span>)}</p>}
    </li>)}</ul>
    <div className="readiness-next"><div><span className="eyebrow">NEXT BEST ACTION</span><h3>{next.title}</h3><p>{next.description}</p></div><Link className="button secondary small" to={next.to}>{next.action} <ArrowRight size={15} /></Link></div>
    <p className="fine-print">Counts your latest {target.level} interviews under exam conditions, graded by {judge === 'ai' ? 'the AI examiner over the whole interview' : 'the local evidence check'}, one per exercise, from the last {readinessWindowDays} days. Measured against the published rubrics, not a prediction of any company's decision.</p>
  </section>;
}
