import { advanceMock } from '../../../../../server/next/learning';
import { enqueueManagedAi, nextAiCapability } from '../../../../../server/next/ai';
import { readJson, routeError } from '../../../../../server/next/response';

/**
 * With managed AI, queues the interviewer follow-up for a saved answer before
 * the final turn, or the examiner's grade for a completed interview. Without
 * it, saves the answer and continues with the rubric follow-up.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const input = await readJson(request, 4096);
    const managed = nextAiCapability();
    const result = managed
      ? await enqueueManagedAi(request, 'mock', id, input)
      : await advanceMock(request, id, input);
    return Response.json(result, {
      status: managed ? 202 : 200,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    return routeError(error, 'learning.mock-respond.failed');
  }
}
