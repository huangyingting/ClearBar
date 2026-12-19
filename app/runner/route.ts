import { runnerDocument, runnerPolicy } from '../../shared/runner-document';

/** The isolated JavaScript runner document; see shared/runner-document.ts. */
export function GET() {
  return new Response(runnerDocument(), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': runnerPolicy,
      'X-Frame-Options': 'SAMEORIGIN',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
