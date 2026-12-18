import { advanceMock } from '../../../../../server/next/learning';
import { readJson, routeError } from '../../../../../server/next/response';

/** Saves the answer as a turn without AI: the rubric follow-up, or completion after the final answer. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    return Response.json(await advanceMock(request, id, await readJson(request, 4096)), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    return routeError(error, 'learning.mock-advance.failed');
  }
}
