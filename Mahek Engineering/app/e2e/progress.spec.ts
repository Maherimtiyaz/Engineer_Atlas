import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// M7: stage checks (gates with pass rules), skill evidence, weak skills and due revision.

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return errors;
}

const ASYNC_CHECK = './#/paths/path.python-backend-engineer/stages/stage.pbe.advanced-python/check';

async function answerAsyncCheckCorrectly(page: Page) {
  await page.getByLabel('About 2 seconds').check();
  await page.getByLabel('x, y = await asyncio.gather(a(), b())').check();
  await page.getByLabel('await asyncio.to_thread(func, *args)').check();
  await page.getByLabel('The work inside the block is cancelled and TimeoutError is raised').check();
  await page.getByLabel('Lets at most 5 coroutines be inside the block at once; the rest wait').check();
  await page.getByLabel('It runs on a single thread').check();
  await page.getByLabel('A coroutine gives up control only where it awaits').check();
  await page.getByLabel('A long CPU-bound loop with no await delays every other coroutine').check();
  await page.getByLabel('The ValueError instance').check();
  await page.getByLabel('When every task created in the group has finished').check();
}

async function axe(page: Page) {
  const axePage = page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'];
  const results = await new AxeBuilder({ page: axePage }).analyze();
  return results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.length} node(s)`);
}

test('a stage check shows what to review when it fails, and a pass counts on every path that shares it', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto(ASYNC_CHECK);
  await expect(page.getByRole('heading', { level: 1, name: 'Advanced Python' })).toBeVisible();
  await expect(page.getByText('Score at least 75% on the 8 questions below.')).toBeVisible();
  await expect(page.getByText('Not taken yet.')).toBeVisible();

  await page.getByLabel('About 2 seconds').check();
  await page.getByRole('button', { name: 'Check my answers' }).click();
  await expect(page.getByRole('status')).toHaveText('Not yet: 1 of 8 (13%). You need 75%.');
  await expect(page.getByRole('heading', { name: 'To review' })).toBeVisible();
  await expect(page.getByText('Your latest: 1 of 8 (13%).')).toBeVisible();

  await page.getByRole('button', { name: 'Take it again' }).click();
  await answerAsyncCheckCorrectly(page);
  await page.getByRole('button', { name: 'Check my answers' }).click();
  await expect(page.getByRole('status')).toHaveText('Passed: 8 of 8 (100%).');
  await expect(page.getByText('Passed', { exact: true })).toBeVisible();

  // Passing the check does not complete the stage on its own: its lessons are not done yet.
  await page.goto('./#/paths/path.python-backend-engineer');
  const stage = page.getByRole('heading', { name: 'Advanced Python' }).locator('../..');
  await expect(stage).toContainText('Stage check: passed');
  await expect(stage).toContainText('In progress');
  await expect(page.getByText('0 of 7 available stages complete.', { exact: false })).toBeVisible();

  // The AI path's "Python for AI apps" stage uses the same check.
  await page.goto('./#/paths/path.ai-engineer-with-python');
  await expect(page.getByRole('heading', { name: 'Python for AI apps' }).locator('../..')).toContainText('Stage check: passed');

  // Finishing the lessons completes the stage.
  for (const id of ['lesson.python.async.coroutines-and-the-loop', 'lesson.python.async.running-tasks-concurrently']) {
    await page.goto(`./#/lessons/${id}`);
    await page.getByRole('button', { name: 'Mark lesson as done' }).click();
    await expect(page.getByRole('button', { name: 'Mark as not done' })).toBeVisible();
  }
  await page.goto('./#/paths/path.ai-engineer-with-python');
  await expect(page.getByRole('heading', { name: 'Python for AI apps' }).locator('../..')).toContainText('Complete');
  await expect(page.getByText('1 of 8 available stages complete.', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a problem stage check passes once enough of the stage problems are solved', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('./#/paths/path.dsa-and-interview-preparation/stages/stage.dsa.binary-search/check');
  await expect(page.getByText("Solve 2 of this stage's 3 problems.")).toBeVisible();
  await expect(page.getByText('Solved so far: 0.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check my answers' })).toHaveCount(0);   // no questions in this check
  // Debug challenges do not count; only solve problems of the stage's topics are listed.
  await expect(page.getByRole('link', { name: /Debug: binary search/ })).toHaveCount(0);

  for (const id of ['problem.binary-search', 'problem.search-rotated']) {
    await page.goto(`./#/practice/${id}`);
    await page.getByText('Prefer your own editor? Run the tests locally').click();
    await page.getByLabel('Your solution').fill('def f(): ...  # solved in my editor');
    await page.getByLabel('All tests passed').check();
    await page.getByRole('button', { name: 'Save submission' }).click();
    await expect(page.getByText('Solved', { exact: true })).toBeVisible();
  }
  await page.goto('./#/paths/path.dsa-and-interview-preparation/stages/stage.dsa.binary-search/check');
  await expect(page.getByText('Solved so far: 2.')).toBeVisible();
  await expect(page.getByText('Passed', { exact: true })).toBeVisible();

  // A passed check alone does not complete the stage: its pattern lesson is not done yet.
  await page.goto('./#/paths/path.dsa-and-interview-preparation');
  await expect(page.getByRole('heading', { name: 'Binary search' }).locator('../..')).toContainText('In progress');
  await expect(page.getByText('0 of 10 available stages complete.', { exact: false })).toBeVisible();

  await page.goto('./#/lessons/lesson.dsa.binary-search');
  await page.getByRole('button', { name: 'Mark lesson as done' }).click();
  await expect(page.getByRole('button', { name: 'Mark as not done' })).toBeVisible();
  await page.goto('./#/paths/path.dsa-and-interview-preparation');
  await expect(page.getByRole('heading', { name: 'Binary search' }).locator('../..')).toContainText('Complete');
  await expect(page.getByText('1 of 10 available stages complete.', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});

test('My Progress lists a weak skill with next steps, and revision that is not yet due', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('./#/progress');
  await expect(page.getByText('No evidence yet: take a lesson quiz, solve a problem or take a diagnostic.')).toBeVisible();
  await expect(page.getByText('Nothing due today.')).toBeVisible();

  // A quiz with every answer wrong is evidence that "Async programming" is weak.
  await page.goto('./#/lessons/lesson.python.async.coroutines-and-the-loop');
  await page.getByLabel('None', { exact: true }).check();
  await page.getByLabel('await asyncio.sleep(1)', { exact: true }).check();
  await page.getByLabel('await asyncio.sleep(2)', { exact: true }).check();
  await page.getByRole('button', { name: 'Check answers' }).click();
  await expect(page.getByText('Score: 0 of 3')).toBeVisible();

  await page.goto('./#/progress');
  const weak = page.getByRole('list', { name: 'Weak skills' });
  await expect(weak).toContainText('Async programming');
  await expect(weak).toContainText('0% from 1 piece of evidence');
  await expect(weak.getByRole('link', { name: 'Coroutines and the event loop' })).toBeVisible();
  await page.getByText('All 1 skills with evidence').click();
  await expect(page.getByRole('row', { name: /Async programming/ })).toContainText('Lesson quiz: Coroutines and the event loop 0%');
  // The failed quiz is on the revision list in 3 days, so nothing is due today.
  await expect(page.getByText('Nothing due today.')).toBeVisible();
  await expect(page.getByText('1 more item later.')).toBeVisible();

  for (const mode of ['light', 'night'] as const) {
    await page.getByLabel('Reading mode').selectOption(mode);
    expect(await axe(page), `progress (${mode})`).toEqual([]);
  }
  expect(errors).toEqual([]);
});

for (const mode of ['light', 'night'] as const) {
  test(`no serious accessibility violations: stage check (${mode})`, async ({ page }) => {
    await page.goto('./#/');
    await page.getByLabel('Reading mode').selectOption(mode);
    await page.goto(ASYNC_CHECK);
    await expect(page.getByRole('heading', { level: 1, name: 'Advanced Python' })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.getByRole('button', { name: 'Check my answers' }).click();
    await expect(page.getByRole('status')).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });
}
