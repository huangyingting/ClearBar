import { test, expect, type Page } from './browser-fixtures';
import { browserProAccount } from './browser-account';
import { rubricFor } from '../shared/rubrics';

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email address', { exact: true }).fill(browserProAccount.email);
  await page.getByLabel('Password', { exact: true }).fill(browserProAccount.password);
  await page.getByRole('button', { name: 'Sign in with password', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

const navigationProbe = rubricFor('system-design').dimensions.find(d => d.id === 'navigation')!.probe;
const opening = 'The API is POST /links and a table in the database stores each code. A redirect service sits behind a load balancer with a cache in front of storage. Codes come from a hash and stay unique.';

test('a mock interview probes the missing signal and reports quoted evidence against the level bar', async ({ page }, testInfo) => {
  const failures: string[] = [];
  page.on('pageerror', error => failures.push(error.message));
  page.on('response', response => { if (response.status() >= 500 && response.url().includes('/api/')) failures.push(`HTTP ${response.status()} ${new URL(response.url()).pathname}`); });
  await signIn(page);
  await page.goto('/premium/mock?problem=short-links&company=Meta&level=Senior');
  await page.getByRole('button', { name: 'Start mock interview' }).click();
  await expect(page).toHaveURL(/\/premium\/mock\/[0-9a-f-]+$/);
  await page.getByLabel('Mock answer').fill(opening);
  await page.getByRole('button', { name: 'Submit and continue' }).click();
  await expect(page.getByRole('heading', { level: 2, name: new RegExp(navigationProbe.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })).toBeVisible();
  await page.getByLabel('Mock answer').fill('I would add more servers and a bigger cache so that everything keeps working for everyone.');
  await page.getByRole('button', { name: 'Submit and continue' }).click();
  await expect(page.getByRole('heading', { level: 2, name: /Let’s go deeper/ })).toBeVisible();
  await page.getByLabel('Mock answer').fill('First, I assume 10k reads per second. To summarize, the cache absorbs reads and the database keeps the mapping.');
  await page.getByRole('button', { name: 'Finish interview' }).click();

  const verdict = page.getByRole('region', { name: /the bar|No evidence/ }).first();
  await expect(verdict).toContainText('SENIOR BAR');
  await expect(verdict).toContainText('not a prediction of any company');
  const failing = page.getByRole('region', { name: 'What would keep you below the bar' });
  await expect(failing).toBeVisible();
  await expect(failing.getByRole('link', { name: 'Study the lesson' }).first()).toHaveAttribute('href', /^\/learn\/system-design\//);
  const evidence = page.getByRole('region', { name: 'Evidence by dimension' });
  await expect(evidence.locator('article')).toHaveCount(4);
  await expect(evidence.locator('blockquote').filter({ hasText: 'The API is POST /links' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('mock-assessment-report.png'), fullPage: true });
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    const ratios = await page.evaluate(() => {
      const channels = (color: string) => {
        const values = color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
        return color.startsWith('color(') ? values : values.map(value => value / 255);
      };
      const luminance = (color: string) => {
        const [r, g, b] = channels(color).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
        return .2126 * r + .7152 * g + .0722 * b;
      };
      return ['.badge.pass', '.badge.fail', '.badge.amber'].flatMap(selector => {
        const element = document.querySelector(selector);
        if (!element) return [];
        const style = getComputedStyle(element), a = luminance(style.color), b = luminance(style.backgroundColor);
        return [{ selector, ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) }];
      });
    });
    expect(ratios.map(r => r.selector)).toEqual(expect.arrayContaining(['.badge.pass', '.badge.fail']));
    for (const result of ratios) expect(result.ratio, `${theme} ${result.selector}`).toBeGreaterThanOrEqual(4.5);
  }
  await page.getByRole('button', { name: 'Switch to light theme' }).click();

  const reportUrl = page.url();
  await expect(page.getByRole('link', { name: 'New exercise, exam conditions' })).toHaveAttribute('href', /mode=exam/);
  await expect(page.locator('.mock-transcript summary .badge')).toHaveCount(0);
  await page.goto('/history');
  await expect(page.locator('.history-row').first()).toContainText('Mock interview');
  await page.goto('/premium/mock');
  await expect(page.locator('.premium-archive').first()).toContainText(/the bar|No evidence/);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(reportUrl);
  await expect(page.getByRole('region', { name: 'Evidence by dimension' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
  expect(failures).toEqual([]);
});

test('exam conditions keep a server countdown, block paste and report the record to the candidate only', async ({ page }, testInfo) => {
  const failures: string[] = [];
  page.on('pageerror', error => failures.push(error.message));
  await signIn(page);
  await page.goto('/premium/mock?problem=short-links&company=Meta&level=Senior&mode=exam');
  await expect(page.getByLabel('Mock conditions')).toContainText('Exam conditions');
  await page.getByRole('button', { name: 'Start mock interview' }).click();
  const timer = page.getByRole('timer');
  await expect(timer).toContainText(/(09:5\d|10:00)/);
  await expect(page.locator('#studio-navigation')).toBeHidden();
  const field = page.getByLabel('Mock answer');
  await field.fill(opening);
  await field.dispatchEvent('paste');
  await expect(field).toHaveValue(opening);
  await expect(page.getByText('Paste is disabled under exam conditions.')).toBeVisible();
  await page.getByRole('button', { name: 'Save interview draft' }).click();
  await page.reload();
  await expect(page.getByRole('timer')).toContainText(/09:\d\d/);
  await page.getByRole('button', { name: 'Submit and continue' }).click();
  await expect(page.getByRole('heading', { level: 2, name: /Let’s go deeper/ })).toBeVisible();
  await expect(page.getByRole('timer')).toContainText(/(09:5\d|10:00)/);
  for (const turn of [2, 3]) {
    await expect(page.getByText(`${turn} of 3 turns`)).toBeVisible();
    await page.getByLabel('Mock answer').fill('First, I assume 10k reads per second, and the cache absorbs reads while the database keeps the mapping.');
    await page.getByRole('button', { name: turn === 3 ? 'Finish interview' : 'Submit and continue' }).click();
  }
  const record = page.getByRole('region', { name: 'Exam conditions' });
  await expect(page.locator('#studio-navigation')).toBeVisible();
  await expect(record).toContainText('Every turn finished within its time limit.');
  await expect(record).toContainText('1 paste attempt blocked.');
  await expect(record.locator('li')).toHaveCount(3);
  await expect(record).toContainText('not proctoring');
  await page.screenshot({ path: testInfo.outputPath('mock-exam-record.png'), fullPage: true });
  await page.goto('/premium/mock');
  await expect(page.locator('.premium-archive').first()).toContainText('exam conditions');
  expect(failures).toEqual([]);
});

test('a full-length exam has shorter turns, and the answer so far is submitted when time and its grace period run out', async ({ page }) => {
  const failures: string[] = [];
  page.on('pageerror', error => failures.push(error.message));
  await page.clock.install();
  await signIn(page);
  await page.goto('/premium/mock?problem=short-links&company=Meta&level=Senior&mode=exam');
  await page.getByRole('combobox', { name: 'Mock length' }).click();
  await page.getByRole('option', { name: /8 turns/ }).click();
  await expect(page.getByLabel('Mock conditions')).toContainText('5 min per turn');
  await page.getByRole('combobox', { name: 'Mock length' }).click();
  await page.getByRole('option', { name: /3 turns/ }).click();
  await page.getByRole('button', { name: 'Start mock interview' }).click();
  await expect(page.getByText('1 of 3 turns')).toBeVisible();
  await page.getByLabel('Mock answer').fill(opening);
  // The countdown follows the server's clock, so only the browser's timers run ahead here.
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.clock.runFor('10:05');
  await expect(page.getByRole('timer')).toContainText('Time is up');
  await page.clock.runFor('00:12');
  await expect(page.getByText('2 of 3 turns')).toBeVisible();
  await expect(page.getByText('Time is up, so your answer was submitted.')).toBeVisible();
  await expect(page.getByLabel('Mock answer')).toHaveValue('');
  await expect(page.getByRole('timer')).toContainText(/(09:5\d|10:00)/);
  await page.clock.resume();
  for (const turn of [2, 3]) {
    await expect(page.getByText(`${turn} of 3 turns`)).toBeVisible();
    await page.getByLabel('Mock answer').fill('First, I assume 10k reads per second, and the cache absorbs reads while the database keeps the mapping.');
    await page.getByRole('button', { name: turn === 3 ? 'Finish interview' : 'Submit and continue' }).click();
  }
  const record = page.getByRole('region', { name: 'Exam conditions' });
  await expect(record.locator('li')).toHaveCount(3);
  expect(failures).toEqual([]);
});

test('a target interview shows readiness from assessed mocks and one next best action', async ({ page }, testInfo) => {
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'When is your next interview?' })).toBeVisible();
  await page.getByLabel('Company', { exact: true }).fill('Meta');
  await page.getByRole('button', { name: 'Set my target' }).click();
  await expect(page.getByRole('region', { name: 'Your next step' })).toContainText('FOR YOUR META SENIOR INTERVIEW');
  const readiness = page.getByRole('region', { name: 'Meta readiness' });
  await expect(readiness).toContainText('SENIOR BAR');
  await expect(readiness.locator('li')).toHaveCount(3);
  await expect(readiness.locator('li').first()).toContainText('System and AI design');
  await expect(readiness).toContainText(/Gathering evidence|No evidence yet/);
  await expect(readiness).toContainText('NEXT BEST ACTION');
  await expect(readiness.getByRole('link', { name: 'Start an exam-conditions mock' })).toHaveAttribute('href', /mode=exam/);
  await page.screenshot({ path: testInfo.outputPath('target-readiness.png'), fullPage: true });
  await readiness.getByRole('link', { name: 'Start an exam-conditions mock' }).click();
  await expect(page.getByLabel('Mock conditions')).toContainText('Exam conditions');
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Remove Meta target', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Meta readiness' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'When is your next interview?' })).toBeVisible();
});

test('a design mock keeps one whiteboard across turns and quotes it as evidence', async ({ page }) => {
  await signIn(page);
  await page.goto('/premium/mock?problem=short-links&company=Meta&level=Senior');
  await page.getByRole('button', { name: 'Start mock interview' }).click();
  const board = page.getByRole('region', { name: 'Draw while you explain' });
  await expect(board).toBeVisible();
  await expect(board.locator('.diagram-node')).toHaveCount(0);
  await board.getByRole('button', { name: 'Add component' }).click();
  await expect(board.getByRole('button', { name: 'Move Cache component', exact: true })).toBeVisible();
  await expect(page.getByText('1 of 3 turns')).toBeVisible();
  await page.getByLabel('Mock answer').fill('I would keep the mapping somewhere and return a redirect quickly for every visitor.');
  await page.getByRole('button', { name: 'Save interview draft' }).click();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Draw while you explain' }).getByRole('button', { name: 'Move Cache component', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Submit and continue' }).click();
  for (const turn of [2, 3]) {
    await expect(page.getByText(`${turn} of 3 turns`)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Draw while you explain' }).getByRole('button', { name: 'Move Cache component', exact: true })).toBeVisible();
    await page.getByLabel('Mock answer').fill('I would keep the mapping somewhere and return a redirect quickly for every visitor.');
    await page.getByRole('button', { name: turn === 3 ? 'Finish interview' : 'Submit and continue' }).click();
  }
  await expect(page.getByRole('region', { name: 'Evidence by dimension' }).locator('blockquote').filter({ hasText: 'Whiteboard components: Cache.' })).toBeVisible();
  await expect(page.locator('.mock-board-summary').first()).toHaveText('Whiteboard components: Cache.');
});

test('the public evaluation page states its provenance and both judges’ agreement', async ({ page }) => {
  await page.goto('/evaluation');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('How we check the examiner.');
  await expect(page.locator('.evaluation-provenance')).toContainText('not independent human labels');
  const summary = page.getByRole('region', { name: 'Agreement with labels' });
  await expect(summary.locator('tbody tr')).toHaveCount(2);
  await expect(summary.locator('tbody tr').first()).toContainText('Local evidence check');
  await expect(summary.locator('tbody tr').nth(1)).toContainText('AI examiner');
  await expect(page.getByRole('region', { name: 'Known limits' })).toContainText('No outcome data');
  await page.setViewportSize({ width: 320, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
});

test('a member can delete one of their interviews from its report', async ({ page }) => {
  await signIn(page);
  await page.goto('/premium/mock?problem=short-links&company=Meta&level=Senior&mode=practice');
  await page.getByRole('button', { name: 'Start mock interview' }).click();
  for (const turn of [1, 2, 3]) {
    await expect(page.getByText(`${turn} of 3 turns`)).toBeVisible();
    await page.getByLabel('Mock answer').fill('First, I assume 10k reads per second, and the cache absorbs reads while the database keeps the mapping.');
    await page.getByRole('button', { name: turn === 3 ? 'Finish interview' : 'Submit and continue' }).click();
  }
  const report = page.url();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/\/premium\/mock$/);
  await page.goto(report);
  await expect(page.getByRole('heading', { name: 'This page isn’t in ClearBar.' })).toBeVisible();
});
