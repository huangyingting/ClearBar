import { HttpError } from '../http-error';

export function communityParticipationEnabled(env: Readonly<Record<string, string | undefined>> = process.env) {
  const value = env.COMMUNITY_WRITES_ENABLED;
  if (value !== undefined && value !== 'true' && value !== 'false') {
    throw new Error('COMMUNITY_WRITES_ENABLED must be true or false.');
  }
  return value === 'true';
}

export function assertCommunityParticipation() {
  if (!communityParticipationEnabled()) {
    throw new HttpError(403, 'Community publishing is currently read-only. Your saved contributions are unchanged.');
  }
}

/**
 * Peer practice (peer reviews and live peer mock interviews) carries
 * member-to-member text, so operators enable it explicitly once moderation
 * covers it; structured interview reports are unaffected.
 */
export function peerPracticeEnabled(env: Readonly<Record<string, string | undefined>> = process.env) {
  const value = env.PEER_PRACTICE_ENABLED;
  if (value !== undefined && value !== 'true' && value !== 'false') {
    throw new Error('PEER_PRACTICE_ENABLED must be true or false.');
  }
  return value === 'true';
}

export function assertPeerPractice() {
  if (!peerPracticeEnabled()) {
    throw new HttpError(403, 'Peer practice is not enabled here yet. Your saved interviews are unchanged.');
  }
}
