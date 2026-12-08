seagulls32
ALBION-QUIZ
Repository navigation
Code
Issues
Pull requests
Agents
Actions
Projects
Wiki
Security and quality
1
 (1)
Insights
Settings
Files

t
T
.github
tests
check-pages.py
hub-smoke.cjs
matchday-browser.py
penalty-browser.py
release-static.cjs
starting-xi-browser.cjs
whoami-browser.py
whoami-firebase-smoke.py
ALBION_DEVELOPMENT.md
STARTING_XI_SOURCES.md
WHO_AM_I_SOURCES.md
albion-bridge-bank.js
albion-bridge.html
albion-bridge.js
albion-headlines.js
albion-home-icon-192.png
albion-link-icon.png
albion-news.html
amex-photo-credits.md
amex-stadium.webp
downhill-dribble.css
downhill-dribble.html
downhill-dribble.js
downhill-firebase-rules.json
downhill-online.js
downhill-race.mjs
game-effects.js
higher-lower-bank.js
higher-lower.html
higher-lower.js
hub-icon-192.png
hub-icon-512.png
hub.css
hub.html
hub.webmanifest
icon-192.png
icon-512.png
index.html
manifest.webmanifest
matchday-challenge.js
matchday-firebase-fixtures.json
matchday-firebase-rules.json
matchday-fixtures.json
matchday-shared.js
matchday-votes.js
matchday.css
matchday.html
multiplayer.html
palace-wall.css
palace-wall.html
palace-wall.js
penalty-multi.html
penalty.html
question-report.js
starting-xi-matches.js
starting-xi-together.html
starting-xi-together.js
sw.js
topten-animation.js
topten-sources.md
topten-together.js
topten.html
topten.test.cjs
usage-dashboard.html
usage-firebase-rules.json
usage-metrics.mjs
usage-stats.js
ALBION-QUIZ/tests
/

in
main

Edit

Preview
Indent mode

Indent size

Line wrap mode

Editing hub-smoke.cjs file contents
1
2
3
4
5
6
7
8
9
10
11
12
13
14
15
16
17
18
19
20
21
22
23
24
25
26
27
28
29
30
31
32
33
34
35
36
37
38
39
40
41
42
43
44
45
46
47
48
49
50
51
52
53
54
55
56
57
58
59
60
61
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
  Arcade: ['penalty.html', 'palace-wall.html', 'downhill-dribble.html?v=5'],
  'Play with mates': ['starting-xi-together.html?v=5', 'multiplayer.html', 'topten.html?v=6&mode=together', 'penalty-multi.html?v=4', 'downhill-dribble.html?mode=online&v=5'],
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
Use Control + Shift + m to toggle the tab key moving focus. Alternatively, use esc then tab to move to the next interactive element on the page.
