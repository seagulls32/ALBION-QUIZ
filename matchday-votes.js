(() => {
  const byId = id => document.getElementById(id);
  const fixtures = byId('fixture');
  const prediction = byId('prediction');
  const ratings = byId('ratings');
  const recent = byId('recent');
  const share = byId('share');
  const storagePrefix = 'albion-matchday-v1:';
  const timeFormat = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short',
    year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short'
  });
  let matches = [];
  let match;
  let entry;
  let lockTimer;
  let storageAvailable = true;
  let group;
  const sessionEntries = new Map();
  const predictionAttempts = new Map();

  function readEntry(id) {
    if (sessionEntries.has(id)) return sessionEntries.get(id);
    try {
      const stored = JSON.parse(localStorage.getItem(storagePrefix + id));
      if (stored && typeof stored === 'object') return stored;
    } catch {}
    return {};
  }

  function storeEntry(id, saved) {
    sessionEntries.set(id, saved);
    if (match?.id === id) entry = saved;
    try {
      localStorage.setItem(storagePrefix + id, JSON.stringify(saved));
    } catch {
      storageAvailable = false;
    }
  }

  function saveEntry() {
    storeEntry(match.id, entry);
    share.hidden = false;
  }

  const within = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const validScore = score => Array.isArray(score) && score.length === 2 && score.every(value => within(value, 0, 99));
  const pickLocked = () => Boolean(match.result) || Date.now() >= Date.parse(match.kickoff);
  const playerNames = () => [...(match.starters || []), ...(match.substitutes || [])];
  const scoreText = score => score.join('–');
  const kickoffText = item => timeFormat.format(new Date(item.kickoff));
  const savedMessage = message => storageAvailable ? message : message + ' Your browser can only keep this until you leave the page.';

  function scorePoints(pick, actual) {
    if (!validScore(pick) || !validScore(actual)) return 0;
    if (pick.every((goals, side) => goals === actual[side])) return 3;
    return Math.sign(pick[0] - pick[1]) === Math.sign(actual[0] - actual[1]) ? 1 : 0;
  }

  const noScorer = 'No Albion scorer';
  const scorerKey = name => typeof name === 'string'
    ? name.toLowerCase().replace(/ß/g, 'ss').replace(/ı/g, 'i').normalize('NFD')
      .replace(/\p{M}/gu, '').replace(/[^a-z0-9]/g, '')
    : '';

  function actualScorer(item) {
    if (!validScore(item.result)) return '';
    const albionSide = item.home === 'Albion' ? 0 : 1;
    return item.result[albionSide] === 0 ? noScorer : item.firstAlbionScorer || '';
  }

  function scorerPoints(pick, item) {
    const correct = scorerKey(actualScorer(item));
    const key = scorerKey(pick);
    const aliases = Array.isArray(item.firstAlbionScorerAliases) ? item.firstAlbionScorerAliases : [];
    return correct && key && (key === correct || aliases.some(alias => scorerKey(alias) === key)) ? 3 : 0;
  }

  function renderPersonalPoints() {
    const settled = matches.filter(item => validScore(item.result));
    const scored = settled.flatMap(item => {
      const saved = readEntry(item.id);
      return validScore(saved.pick) ? [{ item, points: scorePoints(saved.pick, item.result) + scorerPoints(saved.scorer, item) }] : [];
    });
    const selected = scored.find(({ item }) => item.id === match.id);
    const total = scored.reduce((sum, row) => sum + row.points, 0);
    const summary = scored.length ? `Your match points on this device: ${total} from ${scored.length} scored ${scored.length === 1 ? 'pick' : 'picks'}.`
      : 'Your match points appear here once a saved pick has a confirmed result.';
    byId('my-prediction-points').textContent = selected ? `${selected.points} points for this match. ${summary}` : summary;
  }

  const groupIdentity = () => group?.predictionIdentity() || '';
  const samePrediction = (saved, pick, scorer) => validScore(saved?.pick) &&
    saved.pick.every((value, index) => value === pick[index]) && (saved.scorer || '') === scorer;

  function groupReceiptMatches(saved, identity) {
    return Boolean(identity && saved.predictionReceipt?.group === identity &&
      samePrediction(saved.predictionReceipt, saved.pick, saved.scorer || ''));
  }

  function predictionSyncStatus(locked) {
    if (!validScore(entry.pick)) return '';
    const identity = groupIdentity();
    if (groupReceiptMatches(entry, identity)) return locked
      ? 'Saved to your group.'
      : 'Saved to your group. Your pick stays hidden from them until kick-off.';
    if (!identity) return 'Saved on this device. Join or reopen your group to confirm the shared pick.';
    if (predictionAttempts.get(match.id)?.sending === identity && !locked) return 'Saved on this device. Sending to your group…';
    return locked
      ? 'Saved on this device. Group save not confirmed.'
      : 'Saved on this device. Group save not confirmed. Tap Save prediction again before kick-off.';
  }

  async function verifyGroupPrediction() {
    if (!match || !validScore(entry?.pick)) return;
    const identity = groupIdentity();
    if (!identity || predictionAttempts.get(match.id)?.sending === identity) return;
    const item = match;
    const pick = [...entry.pick];
    const scorer = entry.scorer || '';
    const attempt = {};
    predictionAttempts.set(item.id, attempt);
    try {
      const record = await group.readOwnPrediction(item);
      if (predictionAttempts.get(item.id) !== attempt || record?.group !== identity || groupIdentity() !== identity) return;
      const saved = readEntry(item.id);
      if (!samePrediction(saved, pick, scorer)) return;
      const remote = record.pick;
      if (remote && remote.home === pick[0] && remote.away === pick[1] && (remote.scorer || '') === scorer) {
        storeEntry(item.id, { ...saved, predictionReceipt: { group: identity, pick, scorer } });
      } else if (saved.predictionReceipt?.group === identity) {
        const { predictionReceipt, ...localOnly } = saved;
        storeEntry(item.id, localOnly);
      }
    } catch {
      // Some rules deliberately hide predictions until kick-off. Keep any acknowledged receipt.
    } finally {
      if (predictionAttempts.get(item.id) === attempt) predictionAttempts.delete(item.id);
      if (match?.id === item.id) updatePrediction();
    }
  }

  function groupChanged() {
    if (!match) return;
    updatePrediction();
    verifyGroupPrediction();
  }

  function updatePrediction() {
    renderPersonalPoints();
    const locked = pickLocked();
    for (const control of prediction.elements) control.disabled = locked;
    prediction.hidden = locked && !validScore(entry.pick);
    const scorer = entry.scorer ? ' · ' + entry.scorer : '';
    const pick = validScore(entry.pick) ? 'Your pick ' + scoreText(entry.pick) + scorer + '.' : '';
    let status = locked ? 'Predictions closed at kick-off.' : pick ? savedMessage(predictionSyncStatus(locked) + ' You can change your pick until kick-off.') : '';
    if (locked && pick) {
      status = pick + ' ' + status;
      if (validScore(match.result)) {
        const bonus = scorerPoints(entry.scorer, match);
        const total = scorePoints(entry.pick, match.result) + bonus;
        status += ` You earned ${total} ${total === 1 ? 'point' : 'points'}${bonus ? ' including 3 for the scorer' : ''}.`;
        if (entry.scorer && !actualScorer(match)) status += ' Scorer points pending.';
      }
      status += ' ' + predictionSyncStatus(locked);
    }
    byId('prediction-status').textContent = status;
  }

  function renderPlayers() {
    const names = playerNames();
    const canRate = validScore(match.result) && names.length > 0;
    ratings.hidden = !canRate;
    byId('players').replaceChildren();
    byId('motm').replaceChildren(new Option('Choose a player', ''));
    byId('ratings-status').textContent = '';
    if (!canRate) {
      byId('ratings-note').textContent = 'Ratings open once the final score and the players who took part have been added.';
      return;
    }
    byId('ratings-note').textContent = 'Rate Albion players out of 10. You can leave a player unrated.';
    for (const [heading, group] of [['Starting XI', match.starters || []], ['Substitutes used', match.substitutes || []]]) {
      if (!group.length) continue;
      const title = document.createElement('h3');
      title.textContent = heading;
      byId('players').append(title);
      for (const name of group) {
        const index = names.indexOf(name);
        const row = document.createElement('div');
        const label = document.createElement('label');
        const input = document.createElement('select');
        row.className = 'rating-row';
        input.id = 'rating-' + index;
        input.name = input.id;
        label.htmlFor = input.id;
        label.textContent = name;
        input.add(new Option('Unrated', ''));
        for (let value = 1; value <= 10; value++) input.add(new Option(String(value), String(value)));
        const saved = entry.ratings?.[name];
        if (within(saved, 1, 10)) input.value = String(saved);
        row.append(label, input);
        byId('players').append(row);
        byId('motm').add(new Option(name, name));
      }
    }
    if (names.includes(entry.motm)) {
      byId('motm').value = entry.motm;
      byId('ratings-status').textContent = 'Your Man of the Match is ' + entry.motm + '.';
    }
  }

  function choose(id) {
    match = matches.find(item => item.id === id);
    if (!match) return;
    entry = readEntry(id);
    fixtures.value = id;
    const url = new URL(location.href);
    url.searchParams.set('fixture', id);
    history.replaceState(null, '', url);
    clearTimeout(lockTimer);
    byId('match-name').textContent = `${match.home} v ${match.away}`;
    byId('match-info').textContent = `${match.competition} · ${kickoffText(match)}`;
    byId('match-score').hidden = !validScore(match.result);
    byId('match-score').textContent = validScore(match.result) ? `Full time · ${scoreText(match.result)}` : '';
    const scorer = actualScorer(match);
    if (scorer) byId('match-score').textContent += scorer === noScorer
      ? ' · No Albion scorer' : ' · First Albion scorer: ' + scorer;
    byId('source').href = match.source;
    byId('home-name').textContent = match.home;
    byId('away-name').textContent = match.away;
    const pick = validScore(entry.pick) ? entry.pick : ['', ''];
    prediction.elements.home.value = pick[0];
    prediction.elements.away.value = pick[1];
    prediction.elements.scorer.value = entry.scorer || '';
    const previous = matches.findLast(item => item.starters?.length);
    const suggestions = match.scorerOptions || [...(previous?.starters || []), ...(previous?.substitutes || [])];
    byId('scorer-suggestions').replaceChildren(...[noScorer, ...new Set(suggestions)].map(name => new Option(name, name)));
    byId('share-status').textContent = '';
    byId('share-text').hidden = true;
    share.hidden = !validScore(entry.pick) && !entry.motm;
    updatePrediction();
    renderPlayers();
    group?.watchFixture(match);
    verifyGroupPrediction();
    if (!pickLocked()) {
      const checkLock = () => {
        if (pickLocked()) updatePrediction();
        else lockTimer = setTimeout(checkLock, Math.min(Date.parse(match.kickoff) - Date.now(), 2147483647));
      };
      checkLock();
    }
  }

  prediction.addEventListener('submit', async event => {
    event.preventDefault();
    if (!match || pickLocked()) {
      updatePrediction();
      return;
    }
    const pick = [prediction.elements.home.valueAsNumber, prediction.elements.away.valueAsNumber];
    if (!validScore(pick)) return;
    const value = prediction.elements.scorer.value.trim().replace(/\s+/g, ' ');
    const scorer = scorerKey(value) === scorerKey(noScorer) ? noScorer : value;
    const item = match;
    const identity = groupIdentity();
    const { predictionReceipt, ...localEntry } = entry;
    entry = { ...localEntry, pick, scorer };
    // Retain a prior acknowledgement only if this exact prediction was already accepted.
    if (samePrediction(predictionReceipt, pick, scorer)) entry.predictionReceipt = predictionReceipt;
    const attempt = { sending: identity };
    predictionAttempts.set(item.id, attempt);
    saveEntry();
    updatePrediction();
    if (!identity) {
      predictionAttempts.delete(item.id);
      return;
    }
    try {
      const accepted = await group.savePrediction(item, pick, scorer);
      if (accepted === identity && predictionAttempts.get(item.id) === attempt) {
        const saved = readEntry(item.id);
        if (samePrediction(saved, pick, scorer)) {
          storeEntry(item.id, { ...saved, predictionReceipt: { group: identity, pick: [...pick], scorer } });
        }
      }
    } catch {
      // A local save is not a group acknowledgement; a retry is possible before kick-off.
    } finally {
      if (predictionAttempts.get(item.id) === attempt) predictionAttempts.delete(item.id);
      if (match?.id === item.id) updatePrediction();
    }
  });

  ratings.addEventListener('submit', async event => {
    event.preventDefault();
    if (!match || !validScore(match.result) || ratings.hidden) return;
    const names = playerNames();
    const motm = byId('motm').value;
    if (!names.includes(motm)) return;
    const values = names.flatMap((name, index) => {
      const value = Number(ratings.elements.namedItem('rating-' + index).value);
      return within(value, 1, 10) ? [[name, value]] : [];
    });
    entry = { ...entry, motm, ratings: Object.fromEntries(values) };
    saveEntry();
    byId('ratings-status').textContent = savedMessage(`Saved ${values.length} of ${names.length} ratings. Your Man of the Match is ${motm}.`);
    if (group?.active()) {
      const item = match;
      const message = byId('ratings-status');
      message.textContent = 'Saved on this device. Sending to your group…';
      try {
        if (await group.saveRatings(item, entry) && match === item) {
          message.textContent = `Saved ${values.length} ratings to your group. Your Man of the Match is ${motm}.`;
        }
      } catch {
        if (match === item) message.textContent = 'Saved on this device only. The group did not accept the ratings.';
      }
    }
  });

  share.addEventListener('click', async () => {
    const lines = [`${match.home} v ${match.away}`];
    if (validScore(entry.pick)) lines.push('My prediction ' + scoreText(entry.pick));
    if (entry.scorer) lines.push('My first Albion scorer · ' + entry.scorer);
    if (entry.motm) {
      lines.push('My Man of the Match · ' + entry.motm);
      for (const name of playerNames()) {
        const value = entry.ratings?.[name];
        if (within(value, 1, 10)) lines.push(`${name} ${value}/10`);
      }
    }
    const text = [...lines, location.href].join('\n');
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Albion Matchday', text });
        return;
      }
      await navigator.clipboard.writeText(text);
      byId('share-status').textContent = 'Copied your picks and match link.';
    } catch (error) {
      if (error.name === 'AbortError') return;
      const field = byId('share-text');
      field.value = text;
      field.hidden = false;
      field.select();
    }
  });

  fixtures.addEventListener('change', () => choose(fixtures.value));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && match && pickLocked()) updatePrediction();
  });

  async function load() {
    try {
      const response = await fetch('matchday-fixtures.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('Fixtures unavailable');
      matches = await response.json();
      const now = Date.now();
      const latest = matches.findLast(item => validScore(item.result));
      const next = matches.find(item => !item.result && Date.parse(item.kickoff) > now);
      const requested = new URL(location.href).searchParams.get('fixture');
      const first = matches.find(item => item.id === requested) || next || latest || matches[0];
      for (const item of matches) fixtures.add(new Option(`${item.home} v ${item.away} · ${kickoffText(item)}`, item.id));
      if (latest) {
        recent.hidden = false;
        recent.addEventListener('click', () => choose(latest.id));
      }
      choose(first.id);
      byId('load-status').hidden = true;
      byId('matchday').hidden = false;
      import('./matchday-shared.js?v=6').then(({ matchdayGroup }) => {
        group = matchdayGroup({ matches, scorePoints, scoreText, scorerPoints, actualScorer, onGroupChanged: groupChanged });
        group.watchFixture(match);
        groupChanged();
      }).catch(() => {
        byId('group-setup').hidden = true;
        byId('group-status').textContent = 'Group results are temporarily unavailable. You can still save your own picks.';
      });
    } catch {
      byId('load-status').textContent = 'Fixtures are temporarily unavailable. Please reopen Matchday in a moment.';
    }
  }

  load();
})();
