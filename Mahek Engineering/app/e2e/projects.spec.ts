import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// M8: project briefs with milestones and a rubric; self-assessment, repository link, reflection; capstone stages.

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return errors;
}

async function axe(page: Page) {
  const axePage = page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'];
  const results = await new AxeBuilder({ page: axePage }).analyze();
  return results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.length} node(s)`);
}

const CAPSTONE = './#/projects/project.backend.bookmarks-api';
const CRITERIA = ['API design', 'FastAPI structure', 'Schema, migrations and queries', 'Authentication and authorisation', 'Background work', 'Tests'];

test('the projects page lists one brief per category', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('./#/projects');
  await expect(page.getByRole('heading', { level: 1, name: 'Guided and capstone projects' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(8);
  await expect(page.getByRole('link', { name: 'Capstone: a bookmarks API with FastAPI and PostgreSQL' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a capstone project: milestones, self-assessment, repository link, completion, evidence and the stage', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto(CAPSTONE);
  await expect(page.getByRole('heading', { level: 1, name: /bookmarks API/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Brief' })).toBeVisible();
  // Nothing can be recorded before the project is started.
  await expect(page.getByLabel('Milestone 1 done')).toBeDisabled();
  await page.getByRole('button', { name: 'Start this project' }).click();
  await expect(page.getByRole('status')).toHaveText('Started. Your progress is saved in this browser.');
  await expect(page.getByText('Still needed: 5 milestones not ticked; 6 rubric criteria not self-assessed; a repository link (https).')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark the project complete' })).toBeDisabled();

  for (let i = 1; i <= 5; i++) await page.getByLabel(`Milestone ${i} done`).check();
  await expect(page.getByText('(5 of 5 done)')).toBeVisible();
  for (const c of CRITERIA) {
    await page.getByRole('group', { name: new RegExp(c) }).getByRole('radio', { name: c === 'Background work' ? /^Partly/ : /^Meets/ }).check();
  }

  // Only https links are accepted.
  await page.getByLabel('Repository link').fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'Save link' }).click();
  await expect(page.getByRole('status')).toHaveText('The repository link must be a full https:// address.');
  await page.getByLabel('Repository link').fill('https://github.com/learner/bookmarks-api');
  await page.getByRole('button', { name: 'Save link' }).click();
  await expect(page.getByRole('status')).toHaveText('Repository link saved.');
  await expect(page.getByRole('link', { name: 'https://github.com/learner/bookmarks-api' })).toBeVisible();

  await page.getByLabel(/Reflection/).fill('Background jobs need retries; next time I would add them first.');
  await page.getByLabel(/Reflection/).blur();
  await expect(page.getByRole('status')).toHaveText('Reflection saved.');

  await page.getByRole('button', { name: 'Mark the project complete' }).click();
  await expect(page.getByRole('status')).toHaveText('Project complete.');
  await expect(page.getByText(/Completed on \d{4}-\d{2}-\d{2}/)).toBeVisible();

  // The state survives a reload.
  await page.reload();
  await expect(page.getByText('Complete', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Repository link')).toHaveValue('https://github.com/learner/bookmarks-api');
  await expect(page.getByLabel(/Reflection/)).toHaveValue(/Background jobs need retries/);

  // The self-assessment is skill evidence: "Partly" on background work is 50%, so the skill is weak.
  await page.goto('./#/progress');
  const weak = page.getByRole('list', { name: 'Weak skills' });
  await expect(weak).toContainText('Background jobs');
  await expect(weak).toContainText('50% from 1 piece of evidence');
  await page.getByText(/skills with evidence/).click();
  await expect(page.getByRole('row', { name: /REST APIs/ })).toContainText('Project: Capstone: a bookmarks API with FastAPI and PostgreSQL 80%');

  // The capstone stage of the Python Backend path is complete.
  await page.goto('./#/paths/path.python-backend-engineer');
  const stage = page.getByRole('heading', { name: /Capstone/ }).locator('../..');
  await expect(stage).toContainText('Complete');
  await expect(stage.getByRole('link', { name: /bookmarks API/ })).toBeVisible();
  await expect(page.getByText('1 of 4 available stages complete.', { exact: false })).toBeVisible();

  // Reopening takes it out of the evidence and the stage.
  await page.goto(CAPSTONE);
  await page.getByRole('button', { name: 'Reopen the project' }).click();
  await expect(page.getByRole('status')).toHaveText('Reopened. It no longer counts as evidence until you complete it again.');
  await page.goto('./#/paths/path.python-backend-engineer');
  await expect(page.getByText('0 of 4 available stages complete.', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});

test('without the server, the tutor review explains that it needs the server', async ({ page }) => {
  await page.goto(CAPSTONE);
  await expect(page.getByText('The AI tutor is available when the Lab runs with its server.')).toBeVisible();
});

for (const mode of ['light', 'night'] as const) {
  test(`no serious accessibility violations: projects (${mode})`, async ({ page }) => {
    await page.goto('./#/');
    await page.getByLabel('Reading mode').selectOption(mode);
    await page.goto('./#/projects');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.goto(CAPSTONE);
    await page.getByRole('button', { name: 'Start this project' }).click();
    await expect(page.getByRole('status')).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });
}

test.describe('with motion on', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('cards and progress bars animate in, then the page passes the accessibility check in night mode', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('./#/');
    await page.getByLabel('Reading mode').selectOption('night');
    await page.goto(CAPSTONE);
    await page.getByRole('button', { name: 'Start this project' }).click();
    await page.goto('./#/projects');
    await expect(page.getByRole('heading', { level: 1, name: 'Guided and capstone projects' })).toBeVisible();
    const names = await page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName));
    expect(names).toEqual(expect.arrayContaining(['page-in', 'card-in', 'bar-grow']));
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState === 'finished'));
    expect(await axe(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
