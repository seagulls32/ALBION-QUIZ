const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const baseline = process.env.ALBION_BASELINE || 'de4f24238f64b2b66c817763ceaa319c8280cfd8';
const baselineFile = file => execFileSync('git', ['show', baseline + ':' + file]);
const fromDisk = file => fs.readFileSync(file, 'utf8');
for (const file of ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'hub-icon-192.png', 'hub-icon-512.png', 'sw.js']) {
  assert.deepEqual(fs.readFileSync(file), baselineFile(file), file + ': shortcut/PWA file unchanged');
}
const hubManifest = JSON.parse(fromDisk('hub.webmanifest'));
const originalHubManifest = JSON.parse(baselineFile('hub.webmanifest'));
const { icons, ...hubIdentity } = hubManifest;
const { icons: originalIcons, ...originalHubIdentity } = originalHubManifest;
assert.deepEqual(hubIdentity, originalHubIdentity, 'Home-screen app identity and launch URL are preserved');
assert.deepEqual(icons.map(icon => icon.sizes), originalIcons.map(icon => icon.sizes));
for (const icon of icons) {
  const png = fs.readFileSync(icon.src);
  assert.equal(png.subarray(12, 16).toString(), 'IHDR');
  assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), icon.sizes);
}
assert.ok(fromDisk('hub.html').includes('rel="apple-touch-icon" href="' + icons[0].src + '"'));
const keys = ['apiKey', 'authDomain', 'projectId', 'databaseURL', 'appId'];
const configMatch = key => new RegExp('\\b' + key + '\\s*:\\s*[\'"]([^\'"]+)[\'"]');
for (const file of ['starting-xi-together.js', 'topten-together.js', 'multiplayer.html', 'penalty-multi.html']) {
  for (const key of keys) {
    const original = baselineFile(file).toString().match(configMatch(key));
    assert.ok(original, file + ': original contains ' + key);
    assert.equal(fromDisk(file).match(configMatch(key))?.[1], original[1], file + ': unchanged ' + key);
  }
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'albion-static-'));
try {
  for (const file of fs.readdirSync('.').filter(f => /\.(html|js)$/.test(f))) {
    const body = fromDisk(file);
    const scripts = file.endsWith('.html') ? [...body.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
      .filter(([, attrs, src]) => !/\bsrc\s*=/.test(attrs) && src.trim())
      .map(([, attrs, src]) => [src, /type\s*=\s*["']module["']/.test(attrs)]) : [[body, /^\s*(import|export)\b/m.test(body)]];
    scripts.forEach(([source, isModule], i) => {
      const probe = path.join(temp, file + '-' + i + (isModule ? '.mjs' : '.cjs'));
      fs.writeFileSync(probe, source);
      execFileSync(process.execPath, ['--check', probe], { stdio: 'inherit' });
    });
  }
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
console.log('PASS: unchanged shortcut, service worker and Firebase client settings; all scripts parse.');
