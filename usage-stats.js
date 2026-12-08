(() => {
  const preference = 'albion-usage-enabled';
  const sampleKey = 'albion-usage-sample-v1';
  const hubSampleKey = 'albion-usage-hub-sample-v1';
  const databaseURL = 'https://albion-quiz-multiplayer-default-rtdb.europe-west1.firebasedatabase.app';
  let metricsModule;
  let participationWeek;
  let queue = Promise.resolve();

  function enabled() {
    try { return localStorage.getItem(preference) !== 'off'; } catch { return false; }
  }

  async function write(path, value) {
    return fetch(databaseURL + '/albionUsageV1/' + path + '.json?print=silent', {
      method: 'PUT',
      body: JSON.stringify(value),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(6000)
    });
  }

  function queueMetric(game, countRound) {
    if (!enabled()) return;
    queue = queue.then(async () => {
      if (!enabled()) return;
      metricsModule ||= import('./usage-metrics.mjs');
      const metrics = await metricsModule;
      const hubVisit = game === null;
      if (!enabled() || (!hubVisit && !Object.hasOwn(metrics.games, game))) return;
      const key = hubVisit ? hubSampleKey : sampleKey;
      const audiencePath = hubVisit ? 'hubAudience' : 'audience';
      const week = metrics.weekNumber(Date.now());
      const sample = JSON.parse(localStorage.getItem(key) || '{}');
      sample.all ||= metrics.contribution();
      if (sample.week !== week) {
        sample.week = week;
        sample.current = metrics.contribution();
        sample.weekSent = false;
      }
      localStorage.setItem(key, JSON.stringify(sample));
      const writes = [];
      // Rejected register updates usually mean this bucket already has a larger rank.
      if (!sample.allSent) writes.push(write(audiencePath + '/b' + sample.all.bucket, sample.all.rank));
      if (!sample.weekSent) writes.push(write('weeks/' + week + '/' + audiencePath + '/b' + sample.current.bucket, sample.current.rank));
      if (!writes.length && !countRound) return;
      if (countRound) writes.push(write('weeks/' + week + '/rounds/' + game, {'.sv': {increment: 1}}));
      const results = await Promise.allSettled(writes);
      const accepted = result => result.status === 'fulfilled' && (result.value.ok || result.value.status === 401);
      if (!enabled()) return;
      let index = 0;
      if (!sample.allSent) sample.allSent = accepted(results[index++]);
      if (!sample.weekSent) sample.weekSent = accepted(results[index]);
      localStorage.setItem(key, JSON.stringify(sample));
    }).catch(() => {});
  }

  function showControls() {
    const main = document.querySelector('main');
    if (!main) return;
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    const info = document.createElement('p');
    const toggle = document.createElement('button');
    summary.textContent = 'Usage stats';
    info.textContent = 'We use aggregate counts to see how many browsers visit the Hub and which games are played. This browser stores a random sample to estimate repeat use. Firebase receives only count contributions, without names, room codes or guesses.';
    toggle.type = 'button';
    details.className = 'usage-settings';
    details.append(summary, info, toggle);
    main.append(details);
    const render = () => {
      toggle.textContent = enabled() ? 'Turn off usage stats' : 'Turn on usage stats';
    };
    toggle.addEventListener('click', () => {
      try {
        const next = !enabled();
        localStorage.setItem(preference, next ? 'on' : 'off');
        if (!next) {
          localStorage.removeItem(sampleKey);
          localStorage.removeItem(hubSampleKey);
        } else {
          recordHubVisit();
        }
        participationWeek = undefined;
        render();
      } catch {}
    });
    render();
  }

  window.AlbionUsage = {
    round: game => queueMetric(game, true),
    participate(game) {
      if (!enabled()) return;
      // Check the timestamp here so repeated multiplayer renders do not queue more writes.
      const week = Math.floor((Date.now() + 259200000) / 604800000);
      if (participationWeek === week) return;
      participationWeek = week;
      queueMetric(game, false);
    }
  };
  function recordHubVisit() {
    if (!document.hidden && document.body.classList.contains('hub')) queueMetric(null, false);
  }

  document.addEventListener('DOMContentLoaded', () => {
    showControls();
    recordHubVisit();
  });
  document.addEventListener('visibilitychange', recordHubVisit);
})();
