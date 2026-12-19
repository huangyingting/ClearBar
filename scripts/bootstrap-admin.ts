import { pathToFileURL } from 'node:url';
import { bootstrapAdminAccount } from '../server/account-admission/bootstrap';
import { prismaConnection } from '../server/db/prisma';

export { bootstrapAdminAccount };

interface BootstrapAdminArgs {
  email: string;
  name?: string;
  password?: string;
  passwordStdin: boolean;
}

function parseCliArgs(argv: string[]): BootstrapAdminArgs {
  let email = process.env.BOOTSTRAP_ADMIN_EMAIL || '';
  let name = process.env.BOOTSTRAP_ADMIN_NAME || '';
  let password = process.env.BOOTSTRAP_ADMIN_PASSWORD || '';
  let passwordStdin = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--email' && argv[i + 1]) {
      email = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--email=')) {
      email = arg.slice('--email='.length);
    } else if (arg === '--name' && argv[i + 1]) {
      name = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--name=')) {
      name = arg.slice('--name='.length);
    } else if (arg === '--password' || arg.startsWith('--password=')) {
      // A password in argv lands in shell history and process listings.
      throw new Error('Pass the password on standard input with --password-stdin, or use npm run setup:link to choose it in the browser.');
    } else if (arg === '--password-stdin') {
      passwordStdin = true;
    }
  }

  return {
    email,
    name: name || undefined,
    password: password || undefined,
    passwordStdin,
  };
}

async function readStdinPassword(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (!args.email) {
    console.error(
      'Usage: npm run bootstrap:admin -- --email <admin@example.com> [--name "Admin"] [--password-stdin]\n'
      + 'For a first administrator, prefer npm run setup:link: the owner then chooses the password in the browser.',
    );
    process.exit(1);
  }
  const password = args.passwordStdin ? await readStdinPassword() : args.password;
  const result = await bootstrapAdminAccount({
    email: args.email,
    name: args.name,
    password,
  });
  console.log(JSON.stringify({ event: 'admin.bootstrapped', ...result }, null, 2));
  await prismaConnection().close();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
