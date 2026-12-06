(() => {
  const games = ['Starting XI', 'Who Am I?', 'Albion Top Ten'];
  const routes = ['index.html', 'index.html#who-am-i', 'topten.html'];
  const weekMs = 7 * 86400000;
  const monday = Date.UTC(1970, 0, 5);
  const currentWeek = Math.floor((Date.now() - monday) / weekMs);
  const kind = week => week % games.length;
  const date = week => new Date(monday + week * weekMs).toISOString().slice(0, 10);

  function link(week) {
    const url = new URL(routes[kind(week)], location.href);
    url.searchParams.set('challenge', date(week));
    return url;
  }

  const request = new URLSearchParams(location.search).get('challenge');
  const requestedWeek = (Date.parse(request) - monday) / weekMs;
  const route = location.pathname.split('/').pop();
  const valid = request && Number.isInteger(requestedWeek) && requestedWeek >= 0
    && requestedWeek <= currentWeek && request === date(requestedWeek)
    && routes[kind(requestedWeek)].split('#')[0] === route;
  const challenge = valid ? { week: requestedWeek, game: kind(requestedWeek) } : null;

  function pick(size, index = 0) {
    const cycle = Math.floor(challenge.week / 3);
    return (cycle + Math.floor(size / 6) * index) % size;
  }

  function pickExpanded(originalSize, size) {
    const firstWeek = (Date.UTC(2026, 11, 7) - monday) / weekMs;
    if (challenge.week < firstWeek) return pick(originalSize);
    // Each game has its own rotation. Start with the newly added questions.
    return (originalSize + Math.floor((challenge.week - firstWeek) / games.length)) % size;
  }

  function banner() {
    const panel = document.createElement('section');
    panel.className = 'challenge-panel';
    const title = document.createElement('strong');
    title.textContent = 'Matchday Challenge';
    const info = document.createElement('p');
    info.textContent = games[challenge.game] + ' · Week of ' +
      new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(monday + challenge.week * weekMs);
    panel.append(title, info);
    document.querySelector('.matchday-hero').after(panel);
    return panel;
  }

  let panel, best, share, output, total;
  function showScore(points, max) {
    const key = 'albion-matchday-best:' + date(challenge.week);
    if (!best) {
      best = document.createElement('p');
      best.setAttribute('role', 'status');
      share = document.createElement('button');
      share.type = 'button';
      share.textContent = 'Share score';
      output = document.createElement('textarea');
      output.readOnly = true;
      output.hidden = true;
      output.setAttribute('aria-label', 'Score to share');
      share.onclick = async () => {
        const text = 'Albion Games · ' + games[challenge.game] + ' Matchday Challenge · ' + total;
        const url = link(challenge.week).href;
        if (navigator.share) {
          try {
            await navigator.share({ title: 'Albion Games', text, url });
            return;
          } catch (error) {
            if (error.name === 'AbortError') return;
          }
        }
        try {
          await navigator.clipboard.writeText(text + '\n' + url);
          best.textContent = 'Score copied · ' + total;
        } catch {
          output.value = text + '\n' + url;
          output.hidden = false;
          output.focus();
          output.select();
        }
      };
      panel.append(best, share, output);
    }

    let record = points;
    try {
      record = Math.max(points, Number(localStorage.getItem(key)) || 0);
      localStorage.setItem(key, record);
    } catch {}
    total = record + '/' + max;
    best.textContent = 'Your best this week · ' + total;
    output.hidden = true;
  }

  if (challenge) panel = banner();
  const tile = document.getElementById('weekly-challenge');
  if (tile) {
    tile.href = link(currentWeek).href;
    tile.querySelector('small').textContent = 'This week · ' + games[kind(currentWeek)];
    tile.hidden = false;
  }
  window.AlbionChallenge = { game: challenge?.game, key: challenge ? date(challenge.week) : null, pick, pickExpanded, showScore };
})();
