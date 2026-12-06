import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';

// Runs only with LAB_E2E_DATABASE_URL set (see playwright.config.ts): the Lab server with a scripted test model.
const SERVER = 'http://localhost:4174';
test.skip(!process.env.LAB_E2E_DATABASE_URL, 'set LAB_E2E_DATABASE_URL to run the server tests');
test.describe.configure({ mode: 'serial' }); // one database, one local account
test.use({ baseURL: SERVER });

async function freshAccount(page: Page) {
  await page.goto('./#/tutor');
  // Delete whatever an earlier test left on the server, then sign in again with an empty account.
  await page.evaluate(async () => {
    const h = { 'X-Lab-CSRF': '1', 'Content-Type': 'application/json' };
    await fetch('api/auth/dev-login', { method: 'POST', headers: h });
    await fetch('api/me', { method: 'DELETE', headers: h, body: JSON.stringify({ confirm: 'delete my data' }) });
  });
  await page.reload();
  await page.getByRole('button', { name: 'Sign in (local development)' }).click();
  await expect(page.getByText('Signed in as local-dev.')).toBeVisible();
}

async function signedInPage(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('./#/tutor');
  await page.getByRole('button', { name: 'Sign in (local development)' }).click();
  await expect(page.getByText('Signed in as local-dev.')).toBeVisible();
  return page;
}

test('the server sends the app its CSP as a header, and Python and the editor still work under it', async ({ page }) => {
  const res = await page.goto('./#/');
  const h = res!.headers();
  expect(h['content-security-policy']).toContain("script-src 'self' 'wasm-unsafe-eval'");
  expect(h['content-security-policy']).toContain("connect-src 'self'");
  expect(h['content-security-policy']).toMatch(/frame-ancestors 'none'$/);
  expect(h['x-frame-options']).toBe('DENY');
  expect(h['server']).toBeUndefined();
  const api = await page.request.get('api/health');
  expect(api.headers()['content-security-policy']).toContain("default-src 'none'");
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('./#/practice/problem.two-sum');
  await expect(page.getByText('Python is ready.')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Run examples' }).click();
  await expect(page.getByText('two_sum([2,7,11,15], 9) → null')).toBeVisible();   // the starter code ran
  expect(errors.filter((e) => /Content.Security.Policy|CSP/i.test(e))).toEqual([]);
});

test('a static copy of the app explains that the tutor and sync need the server', async ({ page }) => {
  await page.goto('http://localhost:4173/#/tutor');
  await expect(page.getByText('The tutor needs the Lab server')).toBeVisible();
  await page.goto('http://localhost:4173/#/progress');
  await expect(page.getByText('Sync between browsers needs the Lab server')).toBeVisible();
  await page.goto('http://localhost:4173/#/practice/problem.two-sum');
  await expect(page.getByText('The AI tutor is available when the Lab runs with its server.')).toBeVisible();
});

test('the tutor answers a lesson question with links to what it cites', async ({ page }) => {
  await freshAccount(page);
  await page.goto('./#/lessons/lesson.cs.dbms.acid');
  await page.getByRole('link', { name: 'Ask the AI tutor about this lesson' }).click();
  await expect(page.getByText('Asking about the lesson')).toBeVisible();
  await page.getByLabel('Your question').fill('What does atomicity mean?');
  await page.getByRole('button', { name: 'Ask' }).click();
  const answer = page.getByTestId('tutor-answer');
  await expect(answer).toContainText('Test tutor answer (chat)');
  await expect(answer.locator('pre')).toHaveText("print('example')"); // code shown as code, not run or parsed as HTML
  await expect(answer.getByText('AI-generated. Check it against the cited lessons.')).toBeVisible();
  await expect(page.getByText(/this month \$0\.\d\d of \$10\.00 used/)).toBeVisible();
  await answer.getByRole('link', { name: 'ACID' }).click();
  await expect(page).toHaveURL(/#\/lessons\/lesson\.cs\.dbms\.acid$/);
});

test('problem page: hints go up a level at a time, and a solution needs confirming', async ({ page }) => {
  await freshAccount(page);
  await page.goto('./#/practice/problem.two-sum');
  await expect(page.getByText('Python is ready.')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Get hint 1 of 3' }).click();
  await expect(page.getByText('Tutor · hint 1 of 3')).toBeVisible();
  await page.getByRole('button', { name: 'Get hint 2 of 3' }).click();
  await expect(page.getByText('Tutor · hint 2 of 3')).toBeVisible();
  await expect(page.getByTestId('tutor-answer').last()).toContainText('(hint, hint level 2)');
  await expect(page.getByRole('button', { name: 'Explain my result' })).toBeDisabled();
  await page.getByRole('button', { name: 'Run examples' }).click();
  await page.getByRole('button', { name: 'Explain my result' }).click();
  await expect(page.getByTestId('tutor-answer')).toHaveCount(3);
  await page.getByRole('button', { name: 'Show a full solution…' }).click();
  await expect(page.getByText('Seeing the solution is recorded. Sure?')).toBeVisible();
  await page.getByRole('button', { name: 'Yes, show it' }).click();
  await expect(page.getByText('Tutor · full solution')).toBeVisible();
});

test('a project review: the tutor reviews pasted notes against the rubric, and project attempts sync', async ({ page }) => {
  await freshAccount(page);
  await page.goto('./#/projects/project.backend.bookmarks-api');
  await page.getByRole('button', { name: 'Start this project' }).click();
  await expect(page.getByRole('button', { name: 'Ask for a review' })).toBeDisabled();
  await page.getByLabel('Text for the tutor to review').fill('# Bookmarks API\nFastAPI, PostgreSQL with Alembic, JWT sign-in.');
  await page.getByRole('button', { name: 'Ask for a review' }).click();
  const answer = page.getByTestId('tutor-answer');
  await expect(answer).toContainText('Test tutor answer (review)');
  await expect(answer.getByText('Tutor · project review')).toBeVisible();
  await expect(answer.getByRole('link', { name: 'Capstone: a bookmarks API with FastAPI and PostgreSQL' })).toBeVisible();
  const axePage = page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'];
  const results = await new AxeBuilder({ page: axePage }).analyze();
  expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);

  // The attempt syncs like any other record.
  await page.goto('./#/progress');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.getByText(/Synced: \d+ sent, 0 received\./)).toBeVisible();
  const kinds = await page.evaluate(async () => {
    const r = await fetch('api/sync', { headers: { 'X-Lab-CSRF': '1' } });
    return ((await r.json()).records as Array<{ kind: string; key: string }>).map((x) => `${x.kind}:${x.key}`);
  });
  expect(kinds).toContain('projectAttempts:project.backend.bookmarks-api');
});

test('sync carries progress and notes to another browser, and lists conflicts for the learner to choose', async ({ page, browser }) => {
  await freshAccount(page);
  await page.goto('./#/lessons/lesson.cs.dbms.acid');
  await page.getByLabel('Your notes for this lesson').fill('laptop note');
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  await page.getByRole('button', { name: 'Mark lesson as done' }).click();
  await page.goto('./#/progress');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.getByText(/Synced: \d+ sent, 0 received\./)).toBeVisible();

  // A second browser (empty IndexedDB) signs in to the same account and receives both.
  const other = await signedInPage(browser);
  await other.goto('./#/progress');
  await other.getByRole('button', { name: 'Sync now' }).click();
  await expect(other.getByText(/Synced: 0 sent, \d+ received\./)).toBeVisible();
  await other.goto('./#/lessons/lesson.cs.dbms.acid');
  await expect(other.getByRole('button', { name: 'Mark as not done' })).toBeVisible();
  await expect(other.getByLabel('Your notes for this lesson')).toHaveValue('laptop note');

  // Both edit the same note. The first to sync wins on the server; the second gets a choice, not an overwrite.
  await other.getByLabel('Your notes for this lesson').fill('phone edit');
  await expect(other.getByText('Saved in this browser')).toBeVisible();
  await page.goto('./#/lessons/lesson.cs.dbms.acid');
  await page.getByLabel('Your notes for this lesson').fill('laptop edit');
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  await other.goto('./#/progress');
  await other.getByRole('button', { name: 'Sync now' }).click();
  await expect(other.getByText(/Synced: 1 sent/)).toBeVisible();
  await page.goto('./#/progress');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.getByText('1 to choose below')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Changed in two places' })).toBeVisible();
  await page.getByRole('button', { name: "Keep this browser's" }).click();
  await expect(page.getByText('Kept your choice for 1 item.')).toBeVisible();

  await other.getByRole('button', { name: 'Sync now' }).click();
  await expect(other.getByText(/0 sent, 1 received/)).toBeVisible();
  await other.goto('./#/lessons/lesson.cs.dbms.acid');
  await expect(other.getByLabel('Your notes for this lesson')).toHaveValue('laptop edit');
  await other.context().close();
});

test('the learner can download and then delete everything the server holds', async ({ page }) => {
  await freshAccount(page);
  await page.goto('./#/progress');
  await page.getByRole('button', { name: 'Sync now' }).click();
  await page.getByText('Your data on the server').click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download what the server holds' }).click();
  expect((await download).suggestedFilename()).toMatch(/^mahek-lab-server-export-\d{4}-\d\d-\d\d\.json$/);
  const del = page.getByRole('button', { name: 'Delete from the server' });
  await expect(del).toBeDisabled();
  await page.getByLabel(/Type delete my data/).fill('delete my data');
  await del.click();
  await expect(page.getByText('Your account and all its data were deleted from the server.')).toBeVisible();
  await expect(page.getByText(/Sign in to sync your progress/)).toBeVisible();
});

test('the API refuses cross-site requests and requests without the CSRF header', async ({ page }) => {
  await freshAccount(page);
  const statuses = await page.evaluate(async () => {
    const noHeader = await fetch('api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"changes":[]}' });
    const withHeader = await fetch('api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Lab-CSRF': '1' }, body: '{"changes":[]}' });
    return [noHeader.status, withHeader.status];
  });
  expect(statuses).toEqual([403, 200]);
});

test('the tutor page with an answer has no serious accessibility violations', async ({ page }) => {
  await freshAccount(page);
  for (const mode of ['light', 'night'] as const) {
    await page.getByLabel('Reading mode').selectOption(mode);
    await page.goto('./#/tutor?lesson=lesson.cs.dbms.acid');
    await page.getByLabel('Your question').fill('Explain ACID');
    await page.getByRole('button', { name: 'Ask' }).click();
    await expect(page.getByTestId('tutor-answer')).toBeVisible();
    const axePage = page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'];
    const results = await new AxeBuilder({ page: axePage }).analyze();
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${mode} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  }
});
