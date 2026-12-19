import { z } from 'zod';

const text = z.string().trim().min(1).max(4000);
/** Extra keys a model adds inside the judgement are stripped; the server recomputes the verdict. */
export const aiJudgementSchema = z.object({
  dimensions: z.array(z.object({
    id: z.string().trim().min(1).max(80),
    rating: z.enum(['insufficient', 'below', 'approaching', 'at', 'above']),
    evidence: z.array(z.string().trim().max(600)).max(3),
    // Models may send null for an optional sentence they leave out; it means the same as omitting it.
    rationale: z.string().trim().max(600).nullish(),
    advice: z.string().trim().max(600).nullish(),
  })).max(12),
});
/** What the model itself may return. */
export const aiFeedbackOutputSchema = z.strictObject({
  score: z.number().int().min(0).max(100),
  strengths: z.array(z.string().trim().min(1).max(1500)).max(12),
  improvements: z.array(z.string().trim().min(1).max(1500)).max(12),
  summary: text,
  assessment: aiJudgementSchema.optional(),
});
/** The published result: the first grading, plus every independent grading's judgement, added by the provider and never by the model. */
export const aiFeedbackSchema = aiFeedbackOutputSchema.extend({
  samples: z.array(aiJudgementSchema).min(1).max(5).optional(),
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
/** A single model response: model-supplied samples are rejected. */
export const modelResultSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('tutor'), output: aiTutorSchema }),
  z.strictObject({ kind: z.literal('feedback'), output: aiFeedbackOutputSchema }),
  z.strictObject({ kind: z.literal('mock'), output: z.union([aiFeedbackOutputSchema, aiInterviewerSchema]) }),
  z.strictObject({ kind: z.literal('project'), output: aiFeedbackOutputSchema }),
]);
