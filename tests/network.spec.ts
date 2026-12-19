import { test, expect, type Page } from './browser-fixtures';
import { browserAccount, browserProAccount } from './browser-account';

const admin = { email: 'browser-admin@example.test', password: browserAccount.password };
async function signIn(page: Page, account: { email: string; password: string }) {
  await page.goto('/login');
  await page.getByLabel('Email address', { exact: true }).fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in with password', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}
async function choose(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('structured interview reports aggregate only across three reporters and track outcomes', async ({ browser }) => {
  for (const account of [browserProAccount, browserAccount, admin]) {
    const context = await browser.newContext(), page = await context.newPage();
    await signIn(page, account);
    await page.goto('/interview-reports');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Report what was asked.');
    const aggregate = page.getByRole('region', { name: 'What candidates report' });
    if (account === browserProAccount) await expect(aggregate).toContainText('Not enough reports yet');
    await page.locator('.topic-chip', { hasText: /^Caching without surprises$/ }).click();
    await page.locator('.topic-chip', { hasText: /^Partitioning a growing dataset$/ }).click();
    await page.getByRole('button', { name: 'Save report' }).click();
    await expect(page.locator('.report-list').first()).toContainText('Meta · System design');
    if (account === admin) {
      const cell = aggregate.locator('article').filter({ hasText: 'Meta · System design' });
      await expect(cell).toContainText('3 reporters');
      await expect(cell.getByRole('link', { name: 'Caching without surprises' })).toHaveAttribute('href', '/quiz/caching');
      await choose(page, 'Outcome for Meta System design', 'Offer');
      await expect(page.getByRole('combobox', { name: 'Outcome for Meta System design', exact: true })).toHaveText('Offer');
      await expect(page.getByRole('region', { name: 'Does readiness predict outcomes?' })).toContainText('Needs 10');
      const metrics = await page.request.get('/api/staff/product-metrics');
      // Aggregates are covered against PostgreSQL in database.test.ts; here the
      // staff gate refuses an administrator without a fresh authenticator code.
      expect(metrics.status()).toBe(403);
      expect((await metrics.json()).error).toMatch(/two-step verification/);
    }
    await context.close();
  }
});

test('a peer reviews an anonymous interview with verbatim quotes, and the candidate sees it beside the examiner', async ({ browser }) => {
  const candidate = await (await browser.newContext()).newPage();
  await signIn(candidate, browserProAccount);
  await candidate.goto('/premium/mock?problem=job-scheduler&company=Google&level=Senior');
  await candidate.getByRole('button', { name: 'Start mock interview' }).click();
  const answer = 'Workers take a lease with a fencing token, and handlers are idempotent so retries with backoff are safe.';
  await candidate.getByLabel('Mock answer').fill(answer);
  await candidate.getByRole('button', { name: 'Submit and continue' }).click();
  for (const turn of [2, 3]) {
    await expect(candidate.getByText(`${turn} of 3 turns`)).toBeVisible();
    await candidate.getByLabel('Mock answer').fill('Jobs are partitioned across queue partitions and we alert on lag per partition.');
    await candidate.getByRole('button', { name: turn === 3 ? 'Finish interview' : 'Submit and continue' }).click();
  }
  const panel = candidate.getByRole('region', { name: 'Peer review' });
  await expect(panel.getByRole('button', { name: 'Ask for a peer review' })).toBeDisabled();
  await panel.getByLabel(/I understand another member will read my answers/).check();
  await panel.getByLabel(/Optional: let the anonymized ratings/).check();
  await panel.getByRole('button', { name: 'Ask for a peer review' }).click();
  await expect(panel).toContainText('Waiting for a reviewer.');
  const reportUrl = candidate.url();

  const reviewer = await (await browser.newContext()).newPage();
  await signIn(reviewer, browserAccount);
  await reviewer.goto('/peer-reviews');
  const queue = reviewer.getByRole('region', { name: 'Interviews waiting for a reviewer' });
  await queue.locator('li', { hasText: 'A distributed job scheduler' }).getByRole('button', { name: 'Review this interview' }).click();
  const form = reviewer.getByRole('article', { name: 'Review A distributed job scheduler' });
  await expect(form).toContainText(answer);
  await choose(reviewer, 'Technical depth and trade-offs rating', 'At the bar');
  await form.getByLabel('Technical depth and trade-offs quotes').fill('a quote the candidate never wrote');
  await form.getByLabel('Peer review comment').fill('Strong failure handling; now quantify the load you design for.');
  await form.getByRole('button', { name: 'Submit review' }).click();
  await expect(reviewer.getByText(/must be copied word for word/)).toBeVisible();
  await form.getByLabel('Technical depth and trade-offs quotes').fill('handlers are idempotent so retries with backoff are safe');
  await form.getByRole('button', { name: 'Submit review' }).click();
  const comparison = reviewer.getByRole('region', { name: 'How the examiner rated the same interview' });
  await expect(comparison).toContainText('Technical depth and trade-offs');
  await expect(comparison).toContainText('Examiner (local check)');

  await candidate.goto(reportUrl);
  const result = candidate.getByRole('region', { name: 'Peer review' });
  await expect(result).toContainText('Strong failure handling; now quantify the load you design for.');
  await expect(result.locator('blockquote', { hasText: 'handlers are idempotent so retries with backoff are safe' })).toBeVisible();
  await result.getByRole('button', { name: 'Report this review' }).click();
  await expect(result).toContainText('excluded from examiner measurement');

  const agreement = await candidate.request.get('/api/evaluation/peer');
  expect((await agreement.json()).local.reviews).toBe(0);
});

test('the AI-assisted coding simulator records assistant requests as assessed evidence', async ({ page }) => {
  await signIn(page, browserProAccount);
  await page.goto('/premium/projects');
  await page.getByLabel('Project title').fill('Simulator rehearsal');
  await page.getByRole('button', { name: /Use starter files/ }).click();
  await page.getByRole('button', { name: 'Create project workspace' }).click();
  await expect(page).toHaveURL(/\/premium\/projects\/[0-9a-f-]+$/);
  await page.getByRole('tab', { name: 'AI assistant' }).click();
  const assistant = page.getByRole('region', { name: 'Work with the assistant' });
  await expect(assistant).toContainText('No AI provider is configured');
  await assistant.getByLabel('Assistant request').fill('First the plan: filter incomplete tasks, then sort titles. Given the current solve.js, do not mutate the input; expected output is a sorted array.');
  await assistant.getByRole('button', { name: 'Ask the assistant' }).click();
  await expect(assistant.locator('.assistant-log li')).toHaveCount(2);
  await expect(assistant.locator('.assistant-log li').nth(1)).toContainText('ClearBar (not AI)');
  await expect(assistant).toContainText('1 of 12 requests used');
  await page.getByRole('tab', { name: 'Source editor' }).click();
  await page.getByLabel('Project source contents').fill('function solve(input) { return input.filter(t => !t.completed).map(t => t.title).sort(); }\n');
  await page.getByRole('tab', { name: 'Review and verification' }).click();
  await page.getByLabel('Project explanation').fill('I changed solve to filter incomplete tasks and sort titles, because the assistant step plan required it.');
  await page.getByLabel('Project verification notes').fill('I tested an empty list and checked the input was not mutated.');
  await page.getByRole('button', { name: 'Review saved changes' }).click();
  const evidence = page.getByRole('region', { name: 'Evidence by dimension' });
  await expect(evidence.locator('article')).toHaveCount(4);
  await expect(evidence).toContainText('Task decomposition');
  await expect(evidence.locator('blockquote').filter({ hasText: 'First the plan' }).first()).toBeVisible();
});

test('a live peer mock pairs a candidate and an interviewer in an anonymous room that ends with a quoted rating', async ({ browser }, testInfo) => {
  const candidate = await (await browser.newContext()).newPage();
  await signIn(candidate, browserProAccount);
  await candidate.goto('/peer-mocks');
  await choose(candidate, 'Peer mock discipline', 'Behavioral');
  await candidate.getByLabel('Peer mock start').fill(await candidate.evaluate(() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }));
  await candidate.getByLabel(/I understand another member will read my answers/).check();
  await candidate.getByRole('button', { name: 'Schedule session' }).click();
  const sessions = candidate.getByRole('region', { name: 'Your sessions' });
  await expect(sessions).toContainText('Waiting for an interviewer');

  const interviewer = await (await browser.newContext()).newPage();
  await signIn(interviewer, browserAccount);
  await interviewer.goto('/peer-mocks');
  await interviewer.getByRole('region', { name: 'Take the interviewer seat' }).getByRole('button', { name: 'Interview this candidate' }).first().click();
  await interviewer.getByRole('region', { name: 'Your sessions' }).getByRole('link', { name: /Open the room/ }).first().click();
  await expect(interviewer.getByRole('heading', { name: 'Interviewer guide' })).toBeVisible();
  await interviewer.getByLabel('Peer mock message').fill('Tell me about a time you disagreed with a technical decision.');
  await interviewer.getByRole('button', { name: 'Send' }).click();

  await candidate.reload();
  await sessions.getByRole('link', { name: /Open the room/ }).first().click();
  await expect(candidate.getByRole('heading', { name: 'Interviewer guide' })).toHaveCount(0);
  await expect(candidate.locator('.assistant-log')).toContainText('Tell me about a time you disagreed');
  await candidate.getByLabel('Peer mock message').fill('Email me at someone@example.com');
  await candidate.getByRole('button', { name: 'Send' }).click();
  await expect(candidate.getByText(/peer mocks stay anonymous/)).toBeVisible();
  const answer = 'My role was tech lead and I decided to benchmark both options before choosing.';
  await candidate.getByLabel('Peer mock message').fill(answer);
  await candidate.getByRole('button', { name: 'Send' }).click();

  await expect(interviewer.locator('.assistant-log')).toContainText(answer, { timeout: 10000 });
  await interviewer.screenshot({ path: testInfo.outputPath('peer-mock-interviewer-room.png'), fullPage: true });
  await interviewer.getByRole('button', { name: 'Finish and rate the candidate' }).click();
  const form = interviewer.getByRole('form', { name: 'Rate the candidate' });
  await choose(interviewer, 'Ownership rating', 'At the bar');
  await form.getByLabel('Ownership quotes').fill('I decided to benchmark both options');
  await form.getByLabel('Peer mock comment').fill('Clear ownership; add the measurable result next time.');
  await form.getByRole('button', { name: 'Submit rating and end' }).click();
  await expect(interviewer.getByRole('region', { name: 'The interviewer’s rating' })).toContainText('Clear ownership');

  await expect(candidate.getByRole('region', { name: 'The interviewer’s rating' })).toContainText('Local check', { timeout: 10000 });
  await expect(candidate.locator('blockquote', { hasText: 'I decided to benchmark both options' })).toBeVisible();
  candidate.once('dialog', dialog => dialog.accept());
  await candidate.getByRole('button', { name: 'Report and leave' }).click();
  await expect(candidate).toHaveURL(/\/peer-mocks$/);
  await expect(candidate.getByRole('region', { name: 'Your sessions' })).toContainText('Reported');
});
