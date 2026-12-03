import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const ROUTES: Array<[string, RegExp]> = [
  ['/', /Choose your first path/],
  ['/paths', /Career roadmaps/],
  ['/paths/path.python-backend-engineer', /Python Backend Engineer/],
  ['/topics', /Topics by subject/],
  ['/topics/python', /^Python$/],
  ['/videos', /Free video courses/],
  ['/cs', /Networks, operating systems and databases/],
  ['/practice', /Problems, quizzes and revision/],
  ['/projects', /Guided and capstone projects/],
  ['/progress', /Where you stand/],
  ['/notes', /Your notes/],
  ['/saved', /Saved for later/],
  ['/search', /Search the Lab/],
  ['/tutor', /AI tutor/],
  ['/lessons/lesson.python.async.coroutines-and-the-loop', /Coroutines and the event loop/],
  ['/paths/path.ai-engineer-with-python', /AI Engineer with Python/],
  ['/paths/path.dsa-and-interview-preparation/diagnostic', /DSA and Interview Preparation - diagnostic/],
];

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return errors;
}

for (const [route, heading] of ROUTES) {
  test(`renders ${route} without errors`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(`./#${route}`);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

for (const mode of ['light', 'paper', 'night'] as const) {
  for (const route of ['/', '/lessons/lesson.python.async.coroutines-and-the-loop', '/progress',
    '/paths/path.python-backend-engineer/diagnostic', '/paths/path.ai-engineer-with-python']) {
    test(`no serious accessibility violations: ${route} (${mode})`, async ({ page }) => {
      await page.goto('./#/');
      await page.getByLabel('Reading mode').selectOption(mode);
      await page.goto(`./#${route}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      // @axe-core/playwright is typed against a newer playwright-core Page; the runtime API is the same.
      const axePage = page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'];
      const results = await new AxeBuilder({ page: axePage }).analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
    });
  }
}

async function startBackendPath(page: Page) {
  await page.goto('./#/paths');
  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Python Backend Engineer' }) });
  await card.getByRole('button', { name: 'Start without it' }).click();
  await expect(card.getByText('Current')).toBeVisible();
}

test('study flow: continue, quiz, note, mark done, progress moves on', async ({ page }) => {
  const errors = trackErrors(page);
  await startBackendPath(page);
  await page.goto('./#/');
  await page.getByRole('main').getByRole('link', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Coroutines and the event loop' })).toBeVisible();

  // Quiz: answer both questions correctly.
  await page.getByLabel('A coroutine object').check();
  await page.getByLabel('time.sleep(1)', { exact: true }).check();
  await page.getByRole('button', { name: 'Check answers' }).click();
  await expect(page.getByText('Score: 2 of 2')).toBeVisible();

  // Note is saved and survives a reload.
  await page.getByLabel('Your notes for this lesson').fill('await yields to the event loop');
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Your notes for this lesson')).toHaveValue('await yields to the event loop');

  await page.getByRole('button', { name: 'Mark lesson as done' }).click();
  await expect(page.getByRole('button', { name: 'Mark as not done' })).toBeVisible();

  await page.goto('./#/');
  await expect(page.getByRole('main').getByText('Running tasks concurrently')).toBeVisible();
  await expect(page.getByText('1 of 2 available lessons complete')).toBeVisible();

  await page.goto('./#/notes');
  await expect(page.getByText('await yields to the event loop')).toBeVisible();
  expect(errors).toEqual([]);
});

test('search finds a lesson by a word in its body', async ({ page }) => {
  await page.goto('./#/search');
  await page.getByPlaceholder(/TaskGroup/).fill('TaskGroup');
  await expect(page.getByRole('link', { name: 'Running tasks concurrently' })).toBeVisible();
});

test('saving a resource shows it on the Saved page', async ({ page }) => {
  await page.goto('./#/videos');
  await page.getByRole('button', { name: 'Save' }).first().click();
  await page.goto('./#/saved');
  await expect(page.getByRole('link', { name: '100 Days of Machine Learning' })).toBeVisible();
});

test('the built page carries a Content-Security-Policy', async ({ request }) => {
  const html = await (await request.get('./')).text();
  expect(html).toContain("script-src 'self'");
  expect(html).toContain("connect-src 'self'");
});

// Regression: the global link colour once overrode button text, making "Continue" blue on blue.
test('text on accent buttons is readable', async ({ page }) => {
  await startBackendPath(page);
  for (const mode of ['light', 'paper', 'night'] as const) {
    await page.goto('./#/');
    await page.getByLabel('Reading mode').selectOption(mode);
    for (const el of [
      page.getByRole('main').getByRole('link', { name: 'Continue' }),
      page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Dashboard' }),
    ]) {
      const [fg, bg] = await el.evaluate((n) => [getComputedStyle(n).color, getComputedStyle(n).backgroundColor]);
      expect(fg, `${mode}: text and background must differ`).not.toBe(bg);
    }
  }
});

test('diagnostic marks a stage Known; skipping it completes the shared lessons in both paths', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('./#/paths/path.ai-engineer-with-python/diagnostic');
  // Stage "Python for AI apps": answer both of its questions correctly.
  await page.getByLabel('About 2 seconds').check();
  await page.getByLabel(/The event loop is blocked for 3 seconds/).check();
  // Leave the rest unanswered (they count as not known), rate one coding task.
  await page.getByRole('radio', { name: 'Partly' }).first().check();
  await page.getByRole('button', { name: 'See my results' }).click();

  await expect(page.getByRole('heading', { name: 'Your diagnostic results' })).toBeVisible();
  const results = page.getByRole('listitem').filter({ hasText: 'Python for AI apps:' });
  await expect(results).toContainText('Known');
  await expect(page.getByRole('listitem').filter({ hasText: 'LLM fundamentals and model APIs:' })).toContainText('New');

  await page.getByRole('button', { name: 'Skip 2 lessons in stages marked Known' }).click();
  await expect(page.getByText('2 lessons marked as skipped')).toBeVisible();
  await expect(page.getByText('2 of 2 available lessons complete.')).toBeVisible();

  // The same two lessons belong to the Python Backend path: they count there too, once each.
  await page.goto('./#/paths/path.python-backend-engineer');
  await expect(page.getByText('2 of 2 available lessons complete.')).toBeVisible();

  // The skip can be undone from the lesson page.
  await page.goto('./#/lessons/lesson.python.async.coroutines-and-the-loop');
  await expect(page.getByText('Skipped as known')).toBeVisible();
  await page.getByRole('button', { name: 'Undo the skip' }).click();
  await expect(page.getByText('Skipped as known')).toHaveCount(0);

  // The AI path is now current and the dashboard continues with it.
  await page.goto('./#/');
  await expect(page.getByRole('main').getByText('AI Engineer with Python › Python for AI apps')).toBeVisible();
  expect(errors).toEqual([]);
});

test('first visit offers the paths; choosing one starts its diagnostic', async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByRole('heading', { level: 1, name: 'Choose your first path' })).toBeVisible();
  const card = page.getByRole('listitem').filter({ hasText: 'DSA and Interview Preparation' });
  await card.getByRole('link', { name: 'Start with the diagnostic' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'DSA and Interview Preparation - diagnostic' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Dynamic programming' })).toBeVisible();
});
