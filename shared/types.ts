import type { ComponentKind } from './whiteboard';
import type { SourceId } from './content/sources';
import type { AccessView } from './access';

export type TrackId = 'system-design' | 'code' | 'low-level-design' | 'behavioral' | 'ai-coding' | 'ml-system-design' | 'salary-negotiation';
export type Difficulty = 'Easy' | 'Medium' | 'Hard';
export type Level = 'Junior' | 'Mid-level' | 'Senior' | 'Staff' | 'Manager';
export type CommunityKind = 'questions' | 'stories' | 'submissions' | 'discussion';
export type StaffRole = 'support-agent' | 'moderator' | 'content-editor' | 'billing-operator' | 'administrator';

export interface SupportReceipt {
  id: string;
  email: string;
  body: string;
  createdAt: string;
  status: 'saved';
  delivery: 'not-connected';
  handlingStatus:'open'|'pending'|'resolved';
  replies:SupportReply[];
}
export interface SupportReply {id:string;body:string;createdAt:string}
export interface SupportHistory {
  tickets: SupportReceipt[];
  nextCursor: string | null;
  delivery: 'not-connected';
}
export interface StaffSupportTicket {
  id:string;maskedEmail:string;body:string;createdAt:string;updatedAt:string;
  status:'open'|'pending'|'resolved';revision:number;assignment:'me'|'other'|null;ownerAccess:boolean;
}
export interface StaffSupportPage {tickets:StaffSupportTicket[];nextCursor:string|null;delivery:'in-app-only'}
export type CommunityReportCategory='spam'|'harassment'|'privacy'|'misinformation'|'other';
export interface CommunityReportReceipt {
  id:string;requestId:string;targetType:'post'|'comment';targetId:string;
  category:CommunityReportCategory;status:'saved';createdAt:string;delivery:'moderation-queue-only';
}
export interface CommunityReportStatus {
  id:string;requestId:string;targetType:'post'|'comment';targetId:string;category:CommunityReportCategory;
  status:'open'|'dismissed'|'actioned';targetState:'visible'|'hidden';targetRevision:number;
  createdAt:string;updatedAt:string;
}
export interface CommunityReportStatusPage {reports:CommunityReportStatus[];nextCursor:string|null}
export interface CommunityAppealReceipt {
  id:string;requestId:string;targetType:'post'|'comment';targetId:string;appealedTargetRevision:number;
  status:'saved';createdAt:string;delivery:'moderation-queue-only';
}
export interface CommunityAppealStatus {
  id:string;requestId:string;targetType:'post'|'comment';targetId:string;appealedTargetRevision:number;
  status:'open'|'denied'|'upheld';revision:number;targetState:'visible'|'hidden';targetRevision:number;
  createdAt:string;updatedAt:string;
}
export interface CommunityAppealStatusPage {appeals:CommunityAppealStatus[];nextCursor:string|null}
export interface CommunityMuteReceipt {
  id:string;requestId:string;targetType:'post'|'comment';targetId:string;muted:boolean;revision:number;createdAt:string;
}
export interface CommunityMute {
  id:string;targetType:'post'|'comment';targetId:string;revision:number;createdAt:string;updatedAt:string;
}
export interface CommunityMutePage {mutes:CommunityMute[];nextCursor:string|null}
export type CommunitySpamTriageClassification='unlikely-spam'|'uncertain'|'likely-spam';
export type CommunitySpamTriageSignal=
  'multiple-links'|'contact-solicitation'|'promotional-language'|'repetitive-content'|'input-truncated';
export interface StaffCommunitySpamTriage {
  algorithmVersion:'community-spam-rules-v1';classification:CommunitySpamTriageClassification;score:number;
  signals:CommunitySpamTriageSignal[];contentRevision:number;state:'pending'|'reviewed';revision:number;
  outcome:'confirmed'|'rejected'|null;createdAt:string;updatedAt:string;
}
export interface StaffCommunityReport {
  id:string;targetType:'post'|'comment';targetId:string;category:CommunityReportCategory;details:string;
  status:'open'|'dismissed'|'actioned';revision:number;assignment:'me'|'other'|null;
  targetState:'visible'|'hidden';targetRevision:number;createdAt:string;updatedAt:string;
  triage:StaffCommunitySpamTriage|null;
  target:{title:string|null;body:string;author:string;resource:string|null;contentRevision:number|null};
}
export interface StaffCommunityReportPage {reports:StaffCommunityReport[];nextCursor:string|null}
export interface StaffCommunityAppeal {
  id:string;targetType:'post'|'comment';targetId:string;statement:string;appealedTargetRevision:number;
  status:'open'|'denied'|'upheld';revision:number;assignment:'me'|'other'|null;
  targetState:'visible'|'hidden';targetRevision:number;createdAt:string;updatedAt:string;
  target:{title:string|null;body:string;author:string;resource:string|null};
}
export interface StaffCommunityAppealPage {appeals:StaffCommunityAppeal[];nextCursor:string|null}

export interface ContentSection {
  title: string;
  body: string;
  bullets?: string[];
  code?: string;
  diagram?: string;
  flow?: LearningFlow;
  visualization?: VisualLabKind;
  check?: UnderstandingCheck;
  lab?: LessonLab;
}
export interface UnderstandingCheck {
  id: string;
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
}
export type AlgorithmExperimentKind = 'pair-oracle' | 'growth' | 'frequency' | 'prefix' | 'intervals' | 'stack' | 'reverse' | 'heap' | 'tree' | 'weighted-graph' | 'topological' | 'union-find' | 'subsets' | 'sequence-dp' | 'greedy' | 'trie' | 'flood-fill' | 'bits' | 'oracle';
export type LessonLab =
  | { kind: 'algorithm'; algorithm: AlgorithmExperimentKind }
  | { kind: 'capacity' | 'queue' | 'cache' | 'token-bucket' | 'versioned-write' | 'retrieval-metrics' | 'feature-time' | 'release-gate' | 'story-budget' | 'offer-vesting' };
export type VisualLabKind = 'attention' | 'sampling' | 'kv-cache' | 'streaming' | 'context-budget';
export interface LearningFlow {
  title: string;
  summary: string;
  steps: { id: string; title: string; detail: string }[];
}
export interface Lesson {
  id: string;
  title: string;
  group: string;
  minutes: number;
  summary: string;
  sections: ContentSection[];
  exercise: string;
  premium?: boolean;
  objectives?: string[];
  sourceIds?: SourceId[];
  relatedProblemIds?: string[];
  quizTopic?: string;
}
export interface WorkedCase {
  problemId: string;
  summary: string;
  assumptions: string[];
  diagram: string;
  calculations: { label: string; factors: number[]; divisor: number; result: number; unit: string; assumption: string }[];
  sections: ContentSection[];
  followUps: { question: string; answer: string }[];
  lessonIds: string[];
  sourceIds: SourceId[];
}
export interface ExampleCase {
  input: unknown;
  expected: unknown;
  label: string;
}
export interface WorkedSolution {
  sections: ContentSection[];
  code: string;
  timeComplexity: string;
  spaceComplexity: string;
  lessonIds: string[];
  sourceIds: SourceId[];
  examples?: ExampleCase[];
}
export interface Track {
  id: TrackId;
  title: string;
  short: string;
  description: string;
  color: string;
  lessons: Lesson[];
}
export interface Problem {
  id: string;
  track: string;
  title: string;
  difficulty: Difficulty;
  description: string;
  requirements: string[];
  keywords: string[][];
  starter?: string;
  testCases?: ExampleCase[];
  premium?: boolean;
  workedCase?: WorkedCase;
  solution?: WorkedSolution;
}
export interface QuizQuestion {
  id: string;
  topic: string;
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
  difficulty?: Difficulty;
  sourceIds?: string[];
  sources?: SourceReference[];
}
export interface SourceReference {
  id:string;
  title:string;
  publisher:string;
  url:string;
  researchDate:string;
}
export type LessonMetadata = Omit<Lesson, 'sections' | 'exercise'> & {
  activities?: { flow: boolean; check: boolean; lab: boolean };
};
export type TrackMetadata = Omit<Track, 'lessons'> & { lessons: LessonMetadata[] };
export interface ProblemMetadata {
  id: string;
  track: string;
  title: string;
  difficulty: Difficulty;
  description: string;
  premium?: boolean;
  hasWorkedCase: boolean;
  hasSolution: boolean;
  exampleCount: number;
  runnable: boolean;
  caseSummary: string;
  calculationCount: number;
}
export type PracticeProblem = Omit<Problem, 'keywords' | 'workedCase' | 'solution'>;
export type QuestionPrompt = Omit<QuizQuestion, 'correct' | 'explanation'>;
export interface QuizSessionView {
  id: string;
  topic: string;
  customId: string | null;
  revision: number;
  total: number;
  answered: number;
  question: QuestionPrompt | null;
  completedAt: string | null;
  contentVersion: string;
}
export interface QuizReport {
  id: string;
  questions: QuizQuestion[];
  answers: Record<string, number>;
  score: number;
  total: number;
  contentVersion: string;
  provenance: 'versioned' | 'legacy-unversioned';
}
export type BarRating = 'insufficient' | 'below' | 'approaching' | 'at' | 'above';
export interface DimensionAssessment {
  id: string;
  rating: BarRating;
  signals: string[];
  evidence: string[];
  /** The examiner's one-sentence reason, when an AI examiner judged this dimension. */
  rationale?: string;
  /** For a dimension below the bar: what an answer at the bar would have added. A suggestion, not evidence. */
  advice?: string;
}
export interface Assessment {
  rubric: string;
  level: Level;
  /** Absent for the local evidence check. */
  judge?: 'ai';
  verdict: Exclude<BarRating, 'insufficient'>;
  dimensions: DimensionAssessment[];
  /** 'session': one judgement over a whole interview transcript. Absent for single answers and earlier per-turn grading. */
  scope?: 'session';
  /** The examiner's overall summary of a graded interview. */
  summary?: string;
}
export interface Feedback {
  score: number;
  strengths: string[];
  improvements: string[];
  summary: string;
  source: 'rubric' | 'ai';
  assessment?: Assessment;
}
export interface User {
  id: string;
  name: string;
  email: string;
  demo: boolean;
  identity?: { status: 'pending-verification' | 'active' | 'suspended' | 'deletion-pending'; verified: boolean };
}
export interface Target {
  id: string;
  company: string;
  level: Level;
  role: string;
  date: string;
}
export interface Story {
  id: string;
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  tags: string[];
  revision?: number;
}
export interface DiagramNode {
  id: string;
  kind: ComponentKind;
  label: string;
  /** Board coordinates of the top-left corner (shared/whiteboard.ts boardSize). */
  x: number;
  y: number;
}
export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
}
export interface Attempt {
  id: string;
  problemId: string;
  level: Level;
  answer: string;
  code: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  feedback?: Feedback;
  completed: boolean;
  updatedAt: string;
  elapsed: number;
  revision?: number;
}
export interface QuizAttempt {
  id: string;
  topic: string;
  answers: Record<string, number>;
  score: number;
  total: number;
  completedAt: string;
  contentVersion?: string;
  questionIds?: string[];
}
/** Browser-recorded counts for the candidate's own report; not proctoring. */
export interface ExamIntegrity {
  pastes: number;
  focusLosses: number;
}
export interface ExamTurnRecord extends ExamIntegrity {
  limitSeconds: number;
  /** Server time from the turn's start to its final saved answer. */
  elapsedSeconds: number;
}
/** A design whiteboard: the practice diagram model, shared across an interview's turns. */
export interface Whiteboard {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}
export interface MockTurn {
  question: string;
  focus: number;
  answer: string;
  feedback: Feedback;
  exam?: ExamTurnRecord;
  /** The whiteboard as it stood when this turn was submitted. */
  board?: Whiteboard;
}
export interface MockSession {
  id: string;
  problemId: string;
  company: string;
  level: Level;
  length: number;
  question: string;
  focus: number;
  draft: string;
  revision: number;
  turns: MockTurn[];
  createdAt: string;
  completedAt?: string;
  /**
   * Who grades the interview, chosen at setup: the AI examiner (with the
   * candidate's consent) grades the whole transcript once it is complete;
   * the local evidence check grades it immediately. Absent on older sessions.
   */
  grader?: 'ai' | 'local';
  /** Whole-session assessment. An AI-graded interview is complete but ungraded until the examiner's result is published. */
  assessment?: Assessment;
  board?: Whiteboard;
  /** Exam conditions: a per-turn countdown that cannot be paused, with paste blocked. */
  exam?: {
    turnLimitSeconds: number;
    turnStartedAt: string;
    draftSavedAt?: string;
    draft: ExamIntegrity;
  };
}
export interface CustomQuiz {
  id: string;
  title: string;
  topics: string[];
  mode: 'all' | 'missed';
  questionIds: string[];
  answers: Record<string, number>;
  revision: number;
  createdAt: string;
  completedAt?: string;
  score?: number;
  contentVersion?: string;
}
export interface PlanTask {
  id: string;
  day: string;
  title: string;
  kind: 'lesson' | 'quiz' | 'practice' | 'mock' | 'reflection';
  resource: string;
  to: string;
  note?: string;
}
export interface StudyPlan {
  id: string;
  company: string;
  level: Level;
  weeks: number;
  sessionsPerWeek: number;
  tasks: PlanTask[];
  createdAt: string;
  revision?: number;
}
export interface ProjectFile {
  path: string;
  original: string | null;
  content: string | null;
}
export interface ProjectWorkspace {
  brief?: PracticeProblem;
  briefVersion?: string;
  id: string;
  title: string;
  problemId: string;
  files: ProjectFile[];
  explanation: string;
  verification: string;
  revision: number;
  createdAt: string;
  feedback?: Feedback;
  completedAt?: string;
  /** The in-session assistant conversation, assessed as evidence of how the candidate works with AI. */
  assistant?: AssistantTurn[];
}
export interface AssistantTurn {
  id: string;
  role: 'candidate' | 'assistant';
  text: string;
  createdAt: string;
  source?: 'rubric' | 'ai';
}
export interface UserState {
  read: string[];
  bookmarks: string[];
  targets: Target[];
  stories: Story[];
  attempts: Attempt[];
  quizzes: QuizAttempt[];
  review: string[];
  activity: string[];
  plan: 'free' | 'month' | 'year' | 'lifetime';
  planExpiresAt: string | null;
  recognition: number;
  enrollments: string[];
  watched: string[];
  certificates: { id: string; courseId: string; issuedAt: string }[];
  chat: { id: string; role: 'user' | 'assistant'; text: string; createdAt: string; source?: 'rubric' | 'ai'; projectId?: string; context?: string }[];
  mocks: MockSession[];
  customQuizzes: CustomQuiz[];
  studyPlans: StudyPlan[];
  projects: ProjectWorkspace[];
}
export interface CourseStep {
  id: string;
  type: 'lesson' | 'quiz' | 'practice' | 'video';
  title: string;
  resource: string;
  to: string;
}
export interface Course {
  id: string;
  title: string;
  description: string;
  track: TrackId;
  premium?: boolean;
  sourceIds?: SourceId[];
  units: { title: string; steps: CourseStep[] }[];
}
export interface CommunityPost {
  id: string;
  kind: CommunityKind;
  title: string;
  body: string;
  company: string;
  track: string;
  level: string;
  region: string;
  author: string;
  isMine: boolean;
  createdAt: string;
  votes: number;
  voted: boolean;
  followed: boolean;
  sample: boolean;
  moderated: boolean;
  moderationRevision: number;
}
export interface OwnedCommunityPost { post: CommunityPost; revision: number }
export interface CommunityFeed {
  posts: CommunityPost[];
  total: number;
  limit: number;
  nextCursor: string | null;
  companies: string[];
  companyOptionsTruncated: boolean;
}
export interface Comment {
  id: string;
  resource: string;
  author: string;
  body: string;
  createdAt: string;
  parentId: string | null;
  isMine: boolean;
  deleted: boolean;
  moderated: boolean;
  moderationRevision: number;
  muted: boolean;
  blocked: boolean;
}
export interface OwnedCommunityComment { comment: Comment; revision: number }
export interface CommunityCommentPage { comments: Comment[]; limit: number; nextCursor: string | null }
export interface CommunityCommentSubmissionInput { requestId: string; resource: string; body: string; parentId: string | null }
export interface CommunityCommentSubmission {
  receipt: { requestId: string; commentId: string; resource: string; createdAt: string; status: 'created' };
  comment: Comment | null;
}
export interface CommunityCommentSubmissionHistory { submissions: CommunityCommentSubmission[]; nextCursor: string | null }
export interface CommunityCommentDeletion {
  receipt: {
    requestId:string;commentId:string;resource:string;deletedAt:string;
    priorRevision:number;resultRevision:number;status:'tombstoned';
  };
  comment:Comment|null;
}
export interface CommunityBlockReceipt {
  id:string;requestId:string;targetType:'post'|'comment';targetId:string;
  blocked:boolean;revision:number;createdAt:string;
}
export interface CommunityBlock {
  id:string;targetType:'post'|'comment';targetId:string;revision:number;createdAt:string;updatedAt:string;
}
export interface CommunityBlockPage {blocks:CommunityBlock[];nextCursor:string|null}
export type CommunityRestrictionScope='participation'|'reporting';
export interface CommunityRestriction {
  id:string;scope:CommunityRestrictionScope;status:'active'|'lifted'|'expired';revision:number;
  startsAt:string;expiresAt:string;updatedAt:string;
}
export interface CommunityRestrictionStatus {restrictions:CommunityRestriction[]}
export interface StaffCommunityRestriction extends CommunityRestriction {
  subject:'author'|'reporter';lastActor:'me'|'other';sourceReportId:string;
  targetType:'post'|'comment';targetId:string;
  target:{title:string|null;body:string;author:string;resource:string|null};
}
export interface StaffCommunityRestrictionPage {
  restrictions:StaffCommunityRestriction[];nextCursor:string|null;
}
export interface CommunityRestrictionAppealReceipt {
  id:string;requestId:string;restrictionId:string;appealedRestrictionRevision:number;
  status:'saved';createdAt:string;delivery:'restriction-review-queue-only';
}
export interface CommunityRestrictionAppealStatus {
  id:string;requestId:string;restrictionId:string;scope:CommunityRestrictionScope;
  appealedRestrictionRevision:number;status:'open'|'denied'|'upheld'|'resolved';revision:number;
  restrictionState:'active'|'lifted'|'expired';restrictionRevision:number;expiresAt:string;
  createdAt:string;updatedAt:string;
}
export interface CommunityRestrictionAppealPage {
  appeals:CommunityRestrictionAppealStatus[];nextCursor:string|null;
}
export interface StaffCommunityRestrictionAppeal {
  id:string;restrictionId:string;scope:CommunityRestrictionScope;statement:string;
  appealedRestrictionRevision:number;status:'open'|'denied'|'upheld'|'resolved';revision:number;
  assignment:'me'|'other'|null;restrictionActor:'me'|'other';
  restrictionState:'active'|'lifted'|'expired';restrictionRevision:number;expiresAt:string;
  targetType:'post'|'comment';targetId:string;createdAt:string;updatedAt:string;
  target:{title:string|null;body:string;author:string;resource:string|null};
}
export interface StaffCommunityRestrictionAppealPage {
  appeals:StaffCommunityRestrictionAppeal[];nextCursor:string|null;
}
export interface StaffAccount {
  id:string;maskedEmail:string;status:'pending-verification'|'active'|'suspended'|'deletion-pending';
  verified:boolean;revision:number;activeSessions:number;
}
export interface StaffAuditEvent {
  id:string;actorRef:string;actorRole:StaffRole|null;targetRef:string;
  action:'staff.role.granted'|'staff.role.revoked'|'account.suspended'|'account.reactivated';
  reason:string;priorRevision:number|null;resultRevision:number|null;createdAt:string;
}
export interface StaffAuditPage {events:StaffAuditEvent[];nextCursor:string|null}
export interface PrivacyExportStatus {
  id:string;status:'requested'|'processing'|'ready'|'failed'|'expired';
  requestedAt:string;readyAt:string|null;expiresAt:string|null;bytes:number|null;sha256:string|null;
}
export interface PrivacyExportHistory {exports:PrivacyExportStatus[]}
export interface PrivacyDeletionStatus {
  id:string;
  status:'cooling-off'|'processing'|'incomplete'|'blocked'|'cancelled';
  requestedAt:string;
  cancelBefore:string;
  cancelledAt:string|null;
  blockedAt:string|null;
  blockers:string[];
  fresh:boolean;
}
export interface PrivacyDeletionView {deletion:PrivacyDeletionStatus|null}
export interface ParticipantPolicy {
  controllerName: string;
  contactUrl: string;
  minimumAge: number;
  retentionNotice: string;
  deletionNotice: string;
  durabilityNotice: string;
}
export interface Bootstrap {
  csrf?: string;
  user: User | null;
  state: UserState;
  capabilities: {
    access?: AccessView;
    billing?: { mode: 'sandbox'; checkout: boolean };
    aiPolicy?: { model: string; notice: string; consent: string; monthlyUnits: number };
    ai: boolean;
    commerce: 'disabled';
    community: 'managed' | 'read-only';
    peerPractice?: boolean;
    aiModel: string | null;
    fieldMetrics: boolean;
    participantPolicy?: ParticipantPolicy;
    auth?: {
      mode: 'managed';
      system?: 'oidc' | 'authjs';
      providers: readonly ('email' | 'google' | 'github' | 'facebook')[];
      legacyLink: boolean;
      securityLifecycle: boolean;
      admissionMode?: 'invitation-only' | 'public';
      emailDelivery?: boolean;
    };
    staff?: {roles:StaffRole[]};
  };
}
export interface IdentitySecurity {
  identities: { id: string; provider: 'email' | 'google' | 'github' | 'facebook'; email: string | null; verified: boolean; available: boolean; createdAt: string; current: boolean }[];
  sessions: { id: string; createdAt: number; lastUsed: number; authenticatedAt: number; mfa:boolean;current: boolean }[];
  events: { id: string; action: string; createdAt: string }[];
  fresh: boolean;
  mfa?: {
    enabled: boolean;
    enrollmentPending: boolean;
    sessionVerified: boolean;
    recoveryCodesRemaining: number;
  };
}
