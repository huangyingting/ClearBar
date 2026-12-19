import { pathToFileURL } from 'node:url';
import { assertDatabaseVersion } from '../db/migrations';
import { prismaConnection } from '../db/prisma';
import { mintSetupLink, setupLinkMinutes, setupStatus } from './setup';

/**
 * Operator-only: prints a one-time link for creating the first administrator.
 * Run it on the host or inside the app container. The link is shown only on
 * this terminal; nothing secret is logged or written to disk.
 */
export async function runSetupCommand(command: string) {
  const db = prismaConnection();
  try {
    await assertDatabaseVersion(db);
    if (command === 'status') {
      console.log(JSON.stringify({ event: 'setup.status', ...await setupStatus(db) }));
      return;
    }
    if (command !== 'link') throw new Error('Choose setup link or status.');
    const { url, expiresAt } = await mintSetupLink(db, setupLinkMinutes);
    console.log(`Open this link in your browser to create the first administrator:\n\n  ${url}\n`);
    console.log(`It works once and expires at ${expiresAt.toISOString()}. Running this command again replaces it.`);
    console.log('Treat it like a password: anyone who opens it before you can claim this instance.');
  } finally {
    await db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runSetupCommand(process.argv[2] ?? 'link').catch(error => {
    console.error(error instanceof Error ? error.message : 'Setup link could not be created.');
    process.exitCode = 1;
  });
}
