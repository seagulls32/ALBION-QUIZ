/*
 * Run with a local static server, Chromium, and Playwright installed:
 * ALBION_BASE=http://127.0.0.1:8765 node tests/hub-smoke.cjs
 * Point ALBION_BASE to the Pages directory for a read-only release smoke test.
 */
const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');
const base = (process.env.ALBION_BASE || 'http://127.0.0.1:8765').replace(/\/$/, '') + '/';
const url = path => new URL(path, base).toString();
const sections = {
  Quizzes: ['index.html', 'index.html#who-am-i', 'topten.html?v=6', 'higher-lower.html', 'albion-bridge.html?v=5'],
  Arcade: ['penalty.html', 'palace-wall.html', 'downhill-dribble.html?v=3'],
  'Play with mates': ['starting-xi-together.html?v=5', 'multiplayer.html', 'topten.html?v=6&mode=together', 'penalty-multi.html?v=4', 'downhill-dribble.html?mode=online&v=3'],
  Matchday: ['matchday.html?v=4', 'albion-news.html?v=3']
};
const expected = Object.values(sections).flat();

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, proxy: base.startsWith('http://127.0.0.1:') || !process.env.HTTPS_PROXY ? undefined : { server: process.env.HTTPS_PROXY }, args: ['--no-sandbox'] });
  try {
    for (const [label, profile] of [
      ['compact Android viewport', { ...devices['Pixel 7'], viewport: { width: 320, height: 568 } }],
      ['iPhone viewport in Chromium', devices['iPhone 13']],
      ['desktop', { viewport: { width: 1152, height: 900 } }]
    ]) {
      const context = await browser.newContext({ ...profile, ignoreHTTPSErrors: process.env.ALBION_TEST_PROXY_TLS === '1' });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        const hub = await page.goto(url('hub.html'), { waitUntil: 'domcontentloaded' });
        assert.ok(hub.ok(), label + ': Hub responds');
        assert.equal(await page.title(), 'Albion Games');
        const hrefs = await page.locator('.game-card').evaluateAll(cards => cards.map(c => c.getAttribute('href')));
        assert.deepEqual(hrefs, expected);
        assert.equal(await page.locator('.game-card:visible').count(), 0);
        assert.ok(await page.locator('#weekly-challenge').isVisible());
        for (const [name, links] of Object.entries(sections)) {
          const button = page.getByRole('button', { name, exact: true });
          const bounds = await button.boundingBox();
          assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= await page.evaluate(() => innerHeight), name + ' is visible without scrolling');
          await button.click();
          assert.equal(await button.getAttribute('aria-expanded'), 'true');
          assert.equal(await page.locator('.hub-category[aria-expanded=true]').count(), 1);
          assert.deepEqual(await page.locator('.game-card:visible').evaluateAll(cards => cards.map(card => card.getAttribute('href'))), links);
          await page.evaluate(() => scrollTo(0, 0));
        }
        await page.getByRole('button', { name: 'Matchday', exact: true }).click();
        assert.equal(await page.locator('.game-card:visible').count(), 0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + ': no horizontal overflow');
        const amex = await context.request.get(url('amex-stadium.webp'));
        assert.ok(amex.ok());
        assert.match(amex.headers()['content-type'], /image\/webp/);
        const manifest = await context.request.get(url('hub.webmanifest'));
        const { id, start_url, scope, icons } = await manifest.json();
        assert.deepEqual([id, start_url, scope], ['./hub.html', './hub.html', './']);
        for (const icon of icons) assert.ok((await context.request.get(url(icon.src))).ok());
        const sound = page.getByRole('button', { name: 'Game sound' });
        assert.equal(await sound.getAttribute('aria-pressed'), 'false');
        await sound.click();
        assert.equal(await sound.getAttribute('aria-pressed'), 'true');
        await page.reload({ waitUntil: 'domcontentloaded' });
        assert.equal(await sound.getAttribute('aria-pressed'), 'true');
        await sound.click();
        assert.equal(await sound.getAttribute('aria-pressed'), 'false');
        for (const href of hrefs) {
          const endpoint = await context.request.get(url(href));
          assert.ok(endpoint.ok(), href + ' responds');
        }
        const quizzes = page.getByRole('button', { name: 'Quizzes' });
        await quizzes.focus();
        await page.keyboard.press('Space');
        await page.reload({ waitUntil: 'domcontentloaded' });
        assert.equal(await quizzes.getAttribute('aria-expanded'), 'true');
        await page.getByRole('link', { name: /Albion Bridge/ }).focus();
        await page.keyboard.press('Enter');
        await page.locator('#board .stone').first().waitFor({ state: 'visible' });
        assert.equal(await page.locator('#board .stone').count(), 32);
        assert.equal(await page.locator('#board .stone:enabled').count(), 4);
        const rows = page.locator('#board .bridge-row');
        assert.equal(await rows.first().getAttribute('aria-label'), 'Amex, finish');
        assert.equal(await rows.last().getAttribute('aria-label'), 'Goldstone, start');
        assert.equal(await rows.last().locator('.stone:enabled').count(), 4);
        assert.ok(await page.locator('#board').evaluate(board => {
          const bounds = board.getBoundingClientRect();
          return bounds.top >= 0 && bounds.bottom <= innerHeight;
        }), label + ': all Bridge rows fit in the opening viewport');
        assert.deepEqual(errors, [], label + ': no uncaught Hub or Bridge errors');
        console.log('PASS:', label, 'four Hub sections, every destination, manifest, sound preference, and full Bridge board');
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
