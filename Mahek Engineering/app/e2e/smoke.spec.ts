import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const ROUTES: Array<[string, RegExp]> = [
  ['/', /Learn backend and AI by building/],
  ['/paths', /Career roadmaps/],
  ['/paths/path.python-backend-engineer', /Python Backend Engineer/],
  ['/topics', /Topics by subject/],
  ['/topics/python', /^Python$/],
  ['/videos', /Free video courses/],
  ['/cs', /Networks, operating systems and databases/],
  ['/practice', /Problems, sheets and revision/],
  ['/practice/problem.two-sum', /Two sum/],
  ['/practice/sheets/sheet.core-patterns', /Core patterns: one of each/],
  ['/projects', /Guided and capstone projects/],
  ['/projects/project.rag.ask-my-notes', /ask my notes, a RAG system/],
  ['/progress', /Where you stand/],
  ['/notes', /Your notes/],
  ['/saved', /Saved for later/],
  ['/search', /Search the Lab/],
  ['/tutor', /AI tutor/],
  ['/lessons/lesson.python.async.coroutines-and-the-loop', /Coroutines and the event loop/],
  ['/paths/path.ai-engineer-with-python', /AI Engineer with Python/],
  ['/paths/path.dsa-and-interview-preparation/diagnostic', /DSA and Interview Preparation - diagnostic/],
  ['/videos/yt-campusx-100-days-ml', /100 Days of Machine Learning/],
  ['/lessons/lesson.cs.networks.subnetting', /Subnetting and CIDR/],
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
    '/paths/path.python-backend-engineer/diagnostic', '/paths/path.ai-engineer-with-python', '/cs', '/videos',
    '/lessons/lesson.cs.dbms.isolation-levels', '/practice', '/practice/problem.reverse-linked-list']) {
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
  // Multi-select: the three blocking calls.
  await page.getByLabel('time.sleep(2)', { exact: true }).check();
  await page.getByLabel(/requests.get\(url\)/).check();
  await page.getByLabel(/A pure-Python loop/).check();
  await page.getByRole('button', { name: 'Check answers' }).click();
  await expect(page.getByText('Score: 3 of 3')).toBeVisible();

  // Note is saved and survives a reload.
  await page.getByLabel('Your notes for this lesson').fill('await yields to the event loop');
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Your notes for this lesson')).toHaveValue('await yields to the event loop');

  await page.getByRole('button', { name: 'Mark lesson as done' }).click();
  await expect(page.getByRole('button', { name: 'Mark as not done' })).toBeVisible();

  await page.goto('./#/');
  await expect(page.getByRole('main').getByText('Running tasks concurrently')).toBeVisible();
  await expect(page.getByText('1 of 20 available lessons complete')).toBeVisible();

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
  const row = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: '100 Days of Machine Learning', exact: true }) });
  await row.getByRole('button', { name: 'Save' }).click();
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
  // Skipping lessons does not pass the stage check (M7): the stage waits for it.
  await expect(page.getByText('2 of 20 available lessons complete; 0 of 8 available stages complete.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Python for AI apps' }).locator('..')).toContainText('Stage check due');

  // The same two lessons belong to the Python Backend path: they count there too, once each.
  // That path also has its other stages' lessons, so 2 of its 17 lessons are done.
  await page.goto('./#/paths/path.python-backend-engineer');
  await expect(page.getByText('2 of 20 available lessons complete; 0 of 7 available stages complete.')).toBeVisible();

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
  await expect(page.getByRole('heading', { level: 1, name: 'Learn backend and AI by building' })).toBeVisible();
  await page.getByRole('button', { name: 'Choose a path' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Choose your first path' })).toBeInViewport();
  const card = page.getByRole('listitem').filter({ hasText: 'DSA and Interview Preparation' });
  await card.getByRole('link', { name: 'Start with the diagnostic' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'DSA and Interview Preparation - diagnostic' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Dynamic programming' })).toBeVisible();
});

test('a CS note shows the 12-part template in order and hides not-applicable parts', async ({ page }) => {
  await page.goto('./#/lessons/lesson.cs.networks.subnetting');
  await expect(page.getByRole('heading', { level: 2, name: '12. Finish' })).toBeVisible();
  const headings = await page.getByRole('heading', { level: 2 }).allTextContents();
  const numbered = headings.filter((h) => /^\d+\./.test(h));
  // This note has a walkthrough and an independent exercise, but no guided exercise or assignment.
  expect(numbered).toEqual([
    '1. You will be able to', '2. Before you start', '3. Explanation', '4. Where this matters', '5. Picture it',
    '6. Watch or read', '7. Code walkthrough', '9. Independent exercise', '10. Quiz', '12. Finish',
  ]);
  await expect(page.getByRole('img', { name: /24 network bits and 8 host bits/ })).toBeVisible();
});

test('CS Fundamentals lists all 28 notes by subject and tracks completion', async ({ page }) => {
  await page.goto('./#/cs');
  await expect(page.getByText('0 of 10 notes complete')).toHaveCount(2);   // networks and DBMS
  await expect(page.getByText('0 of 8 notes complete')).toBeVisible();     // operating systems
  await page.getByRole('link', { name: 'DNS', exact: true }).click();
  await page.getByRole('button', { name: 'Mark lesson as done' }).click();
  await page.goto('./#/cs');
  await expect(page.getByText('1 of 10 notes complete')).toBeVisible();
});

test('a playlist that is not imported yet explains why and links to YouTube', async ({ page }) => {
  await page.goto('./#/videos/yt-campusx-mcp');
  await expect(page.getByText('The video list has not been imported yet.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the playlist on YouTube' })).toHaveAttribute(
    'href', 'https://www.youtube.com/playlist?list=PLKnIA16_Rmva_oZ9F4ayUu9qcWgF7Fyc0');
});

test('an imported playlist lists videos in order and remembers what was watched', async ({ page }) => {
  // Sample response standing in for a playlist fetched with the official API (the shape the tool writes).
  await page.route('**/data/playlists/yt-campusx-mcp.json', (route) => route.fulfill({ json: {
    resource: 'yt-campusx-mcp', playlist_id: 'PLKnIA16_Rmva_oZ9F4ayUu9qcWgF7Fyc0', fetched: '2026-12-03', item_count: 3,
    items: [
      { position: 1, video_id: 'aaa', title: 'Sample video one', available: true },
      { position: 2, video_id: 'bbb', title: 'Private video', available: false },
      { position: 3, video_id: 'ccc', title: 'Sample video three', available: true },
    ] } }));
  await page.goto('./#/videos/yt-campusx-mcp');
  await expect(page.getByText('0 of 3 watched')).toBeVisible();
  await expect(page.getByText('Private video (unavailable)')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sample video three' })).toHaveAttribute(
    'href', 'https://www.youtube.com/watch?v=ccc&list=PLKnIA16_Rmva_oZ9F4ayUu9qcWgF7Fyc0');
  await page.getByLabel('Watched: Sample video one').check();
  await expect(page.getByText('1 of 3 watched')).toBeVisible();
  // Wait until the tick is stored in IndexedDB (reloading earlier could abort the write), then reload.
  await expect.poll(() => page.evaluate(() => new Promise<number>((resolve) => {
    const req = indexedDB.open('mahek-lab');
    req.onsuccess = () => {
      const tx = req.result.transaction('videoProgress', 'readonly');
      const count = tx.objectStore('videoProgress').count();
      count.onsuccess = () => { resolve(count.result); req.result.close(); };
    };
  })), { timeout: 10_000 }).toBe(1);
  await page.reload();
  await expect(page.getByLabel('Watched: Sample video one')).toBeChecked();
});

test('resources show quality notes and unconfirmed free status', async ({ page }) => {
  await page.goto('./#/topics/ai-engineering');
  const row = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'LangChain Academy' }) });
  await expect(row).toContainText('Free status taken from the research report');
  await expect(row).toContainText('(to confirm)');
});

test('multi-select is all-or-nothing, and a failed quiz goes on the revision list', async ({ page }) => {
  await page.goto('./#/lessons/lesson.python.async.coroutines-and-the-loop');
  await page.getByLabel('A coroutine object').check();
  await page.getByLabel('time.sleep(1)', { exact: true }).check();
  await page.getByLabel('time.sleep(2)', { exact: true }).check();   // only one of the three right options
  await page.getByRole('button', { name: 'Check answers' }).click();
  await expect(page.getByText('Score: 2 of 3')).toBeVisible();
  await expect(page.getByText(/Not quite \(the answer is 3 options\)/)).toBeVisible();
  await page.goto('./#/practice');
  await expect(page.getByText(/Coming up: Quiz: Coroutines and the event loop/)).toBeVisible();
});

test('problem flow: hints, test file download, submissions, revision and progress', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('./#/practice/problem.two-sum');
  await expect(page.getByText('two_sum([2,7,11,15], 9) → [0,1]')).toBeVisible();
  await expect(page.getByText('Plus 3 hidden tests, run by Check.')).toBeVisible();

  // Hints appear one at a time.
  await page.getByRole('button', { name: 'Show hint 1 of 2' }).click();
  await expect(page.getByText('For each number, the partner you need is target − number.')).toBeVisible();
  await expect(page.getByText(/Store each value/)).toHaveCount(0);

  // The downloaded file is a pytest file with every case, ready to run against solution.py.
  await page.getByText('Prefer your own editor? Run the tests locally').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download test_two_sum.py' }).click()]);
  expect(download.suggestedFilename()).toBe('test_two_sum.py');
  const fs = await import('node:fs/promises');
  const text = await fs.readFile((await download.path())!, 'utf8');
  expect(text).toContain('from solution import two_sum');
  expect(text).toContain('[1, 5, 9, 14], 23');   // a hidden case is included

  // A partial result puts the problem on the revision list in 3 days (recorded by hand after a local run).
  await page.getByLabel('Your solution').fill('def two_sum(nums, target):\n    return [0, 1]');
  await page.getByLabel('Some tests passed').check();
  await page.getByRole('button', { name: 'Save submission' }).click();
  await expect(page.getByText(/This problem is on your revision list for/)).toBeVisible();

  // Solving it later moves the review out to 7 days and marks it solved.
  await page.getByLabel('Your solution').fill('def two_sum(nums, target): ...  # hash map version');
  await page.getByLabel('All tests passed').check();
  await page.getByRole('button', { name: 'Save submission' }).click();
  await expect(page.getByText(/Saved. Next review on/)).toBeVisible();
  await expect(page.getByText('Solved', { exact: true })).toBeVisible();
  await expect(page.getByText(/^All tests passed · .* · self-reported/)).toBeVisible();
  await expect(page.getByText(/^Some tests passed · .* · self-reported/)).toBeVisible();

  await page.goto('./#/practice');
  const hashing = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Hashing', exact: true }) });
  await expect(hashing).toContainText('1/4');
  await page.goto('./#/progress');
  await expect(page.getByText('1 / 42')).toBeVisible();
  expect(errors).toEqual([]);
});

test('practice hub lists every pattern and the debugging challenges', async ({ page }) => {
  await page.goto('./#/practice');
  for (const pattern of ['Arrays', 'Hashing', 'Two pointers', 'Sliding window', 'Binary search', 'Stack and queues',
    'Linked lists', 'Trees', 'Graphs', 'Heaps', 'Backtracking', 'Greedy algorithms', 'Dynamic programming']) {
    await expect(page.getByRole('heading', { level: 3, name: pattern, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: 'Debug: binary search that never ends' })).toBeVisible();
  await page.getByRole('link', { name: 'Core patterns: one of each' }).click();
  await expect(page.getByText('0 of 13 solved.')).toBeVisible();
});

test('Ctrl+K opens search from any page', async ({ page }) => {
  await page.goto('./#/paths');
  await expect(page.getByRole('heading', { level: 1, name: 'Career roadmaps' })).toBeVisible();
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('heading', { level: 1, name: 'Search the Lab' })).toBeVisible();
  await expect(page.getByRole('textbox')).toBeFocused();
});
