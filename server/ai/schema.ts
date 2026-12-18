import { z } from 'zod';

const text = z.string().trim().min(1).max(4000);
/** Extra keys a model adds inside the judgement are stripped; the server recomputes the verdict. */
export const aiJudgementSchema = z.object({
  dimensions: z.array(z.object({
    id: z.string().trim().min(1).max(80),
    rating: z.enum(['insufficient', 'below', 'approaching', 'at', 'above']),
    evidence: z.array(z.string().trim().max(600)).max(3),
    rationale: z.string().trim().max(600).optional(),
    advice: z.string().trim().max(600).optional(),
  })).max(12),
});
export const aiFeedbackSchema = z.strictObject({
  score: z.number().int().min(0).max(100),
  strengths: z.array(z.string().trim().min(1).max(1500)).max(12),
  improvements: z.array(z.string().trim().min(1).max(1500)).max(12),
  summary: text,
  assessment: aiJudgementSchema.optional(),
});
export const aiTutorSchema = z.strictObject({ text });
/** One interviewer follow-up; the probed dimension is advisory and stripped of anything else. */
export const aiInterviewerSchema = z.object({
  question: z.string().trim().min(10).max(600),
  dimension: z.string().trim().max(80).optional(),
});
export const managedAiResultSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('tutor'), output: aiTutorSchema }),
  z.strictObject({ kind: z.literal('feedback'), output: aiFeedbackSchema }),
  z.strictObject({ kind: z.literal('mock'), output: z.union([aiFeedbackSchema, aiInterviewerSchema]) }),
  z.strictObject({ kind: z.literal('project'), output: aiFeedbackSchema }),
]);
export type ManagedAiResult = z.infer<typeof managedAiResultSchema>;
