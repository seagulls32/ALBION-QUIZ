import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, get, onValue, ref, serverTimestamp, set } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

const app = initializeApp({
  apiKey: 'AIzaSyCTF7TwSVH3gsOC1DDf6aOQ7PF7YF2BNAE',
  authDomain: 'albion-quiz-multiplayer.firebaseapp.com',
  projectId: 'albion-quiz-multiplayer',
  databaseURL: 'https://albion-quiz-multiplayer-default-rtdb.europe-west1.firebasedatabase.app/',
  appId: '1:92166175608:web:02c73c5b62d842746ce68d'
});
import { managerLeadPoints, managerNameKey } from './matchday-manager.mjs?v=1';

const auth = getAuth(app);
const database = getDatabase(app);
const byId = id => document.getElementById(id);
const groupStore = 'albion-matchday-group-v1';
const codePattern = /^[a-f0-9]{32}$/;
const at = (...parts) => ref(database, parts.join('/'));

export function matchdayGroup({ matches, scorePoints, scoreText, scorerPoints, actualScorer, onGroupChanged = () => {} }) {
  const status = byId('group-status');
  const nickname = byId('group-nickname');
  const codeField = byId('group-code');
  const groupResults = byId('group-results');
  const createButton = byId('group-create');
  const joinButton = byId('group-join');
  let group;
  let match;
  let uid;
  let members = {};
  let predictions;
  let votes;
  let connecting = false;
  let unfollowMembers;
  let unfollowPredictions;
  let unfollowVotes;
  let stopLeague = [];
  const leaguePicks = new Map();
  const finishedFixtures = matches.filter(item => Array.isArray(item.result));
  let kickOffTimer;
  let managerRounds = {};
  let managerPick;
  let stopRounds;
  let stopManager = [];
  let managerReadError = false;
  let managerTimer;
  const managerPicks = new Map();
  const managerForm = byId('manager-prediction');
  const managerStatus = byId('manager-status');
  const currentManagerRound = () => Object.entries(managerRounds)
    .filter(([, round]) => Number.isFinite(round.opensAt) && Number.isFinite(round.closesAt) &&
      round.opensAt <= Date.now() && Date.now() < round.closesAt && !round.result)
    .sort((a, b) => b[1].opensAt - a[1].opensAt)[0];

  async function identify() {
    await auth.authStateReady();
    if (!auth.currentUser) await signInAnonymously(auth);
    uid = auth.currentUser.uid;
  }

  function inviteURL(code) {
    const url = new URL('./matchday.html', location.href);
    url.searchParams.set('v', '5');
    url.searchParams.set('group', code);
    return url.href;
  }

  function setGroupAddress(code) {
    const url = new URL(location.href);
    if (code) url.searchParams.set('group', code);
    else url.searchParams.delete('group');
    history.replaceState(null, '', url);
    try {
      if (code) localStorage.setItem(groupStore, code);
      else localStorage.removeItem(groupStore);
    } catch {}
  }

  function renderControls() {
    byId('group-setup').hidden = Boolean(group);
    byId('group-controls').hidden = !group;
    groupResults.hidden = !group;
    byId('match-prediction-results').hidden = !group;
    renderLeague();
    renderManager();
    if (group) {
      byId('group-name').textContent = 'Joined as ' + group.nickname + '.';
      byId('group-link').value = inviteURL(group.code);
    }
  }

  function showMessage(container, message) {
    const p = document.createElement('p');
    p.textContent = message;
    container.replaceChildren(p);
  }

  function makeTable(headers, rows) {
    const table = document.createElement('table');
    table.className = 'group-table';
    const head = table.createTHead().insertRow();
    for (const label of headers) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = label;
      head.append(th);
    }
    const body = table.createTBody();
    for (const values of rows) {
      const row = body.insertRow();
      for (const value of values) row.insertCell().textContent = value;
    }
    return table;
  }

  function renderPredictions() {
    const container = byId('group-predictions');
    if (!match || (!match.result && Date.now() < Date.parse(match.kickoff))) {
      showMessage(container, 'Group predictions are revealed at kick-off.');
    } else if (predictions === undefined) {
      showMessage(container, 'Loading group predictions…');
    } else if (!predictions) {
      showMessage(container, 'No predictions were saved for this match.');
    } else {
      const settled = Boolean(match.result);
      const scorerSettled = Boolean(actualScorer(match));
      const rows = Object.entries(predictions).map(([id, data]) => {
        const pick = [data.home, data.away];
        const bonus = scorerPoints(data.scorer, match);
        return [
          members[id]?.nickname || 'Group member', scoreText(pick), data.scorer || '—',
          scorerSettled ? bonus : '—', settled ? scorePoints(pick, match.result) + bonus : '—'
        ];
      });
      rows.sort((a, b) => Number(b[4]) - Number(a[4]) || a[0].localeCompare(b[0], 'en'));
      container.replaceChildren(makeTable(['Player', 'Score pick', 'Scorer pick', 'Bonus', 'Points'], rows));
      if (settled && !scorerSettled) {
        const note = document.createElement('p');
        note.textContent = 'First-scorer points are pending.';
        container.prepend(note);
      }
    }
  }

  function renderLeague() {
    const container = byId('group-league');
    if (!group) {
      showMessage(container, 'Join a Matchday group to see its league table.');
      return;
    }
    if (leaguePicks.size < finishedFixtures.length) {
      showMessage(container, 'Loading mini league…');
      return;
    }
    const totals = new Map(Object.keys(members).map(id => [id, { games: 0, scorers: 0, manager: 0, points: 0 }]));
    const statsFor = id => {
      if (!totals.has(id)) totals.set(id, { games: 0, scorers: 0, manager: 0, points: 0 });
      return totals.get(id);
    };
    for (const item of finishedFixtures) {
      for (const [id, pick] of Object.entries(leaguePicks.get(item.id) || {})) {
        const stats = statsFor(id);
        const bonus = scorerPoints(pick.scorer, item);
        stats.games++;
        stats.scorers += bonus;
        stats.points += scorePoints([pick.home, pick.away], item.result) + bonus;
      }
    }
    for (const [roundId, picks] of managerPicks) {
      const round = managerRounds[roundId];
      for (const [id, pick] of Object.entries(picks || {})) {
        const points = managerLeadPoints(pick, round);
        const stats = statsFor(id);
        stats.manager += points;
        stats.points += points;
      }
    }
    if (!totals.size) {
      showMessage(container, 'Loading group members…');
      return;
    }
    const rows = [...totals].map(([id, stats]) => [
      members[id]?.nickname || 'Group member', stats.games, stats.scorers, stats.manager, stats.points
    ]);
    rows.sort((a, b) => b[4] - a[4] || a[0].localeCompare(b[0], 'en'));
    container.replaceChildren(makeTable(['Player', 'Scored picks', 'Scorer bonus', 'Manager bonus', 'Total'], rows));
    if ([...leaguePicks.values(), ...managerPicks.values()].includes(undefined) ||
        Object.entries(managerRounds).some(([id, round]) => round.result && !managerPicks.has(id))) {
      const note = document.createElement('p');
      note.textContent = 'Some results are still loading or unavailable. Totals may be incomplete.';
      container.prepend(note);
    }
  }

  function renderManager() {
    const active = group && currentManagerRound();
    managerForm.hidden = !active;
    const outcome = Object.values(managerRounds).filter(round => round.result).sort((a, b) => b.result.at - a.result.at)[0];
    const results = byId('manager-results');
    if (outcome && group) {
      showMessage(results, 'Latest confirmed dismissal · ' + outcome.result.manager + '. Points appear in the mini league.');
    } else results.replaceChildren();
    if (!group) managerStatus.textContent = 'Join a Matchday group to make a manager pick.';
    else if (managerReadError) managerStatus.textContent = 'Manager picks are temporarily unavailable.';
    else if (!active) managerStatus.textContent = 'A new manager round will appear here when it opens.';
    else if (!managerPick) managerStatus.textContent = 'Your pick stays private until the round is settled.';
    else managerStatus.textContent = 'Your saved pick · ' + managerPick.manager + '.';
  }

  function watchManagerPicks() {
    for (const stop of stopManager) stop();
    stopManager = [];
    managerPicks.clear();
    managerPick = undefined;
    managerForm.elements.manager.value = '';
    clearTimeout(managerTimer);
    const code = group?.code;
    if (!code) return;
    const active = currentManagerRound();
    if (active) {
      const [id, round] = active;
      managerTimer = setTimeout(watchManagerPicks, Math.min(round.closesAt - Date.now() + 10, 2147483647));
      stopManager.push(onValue(at('matchdayManagerPicks', id, code, uid), snap => {
        managerPick = snap.val();
        managerForm.elements.manager.value = managerPick?.manager || '';
        renderManager();
      }, () => { managerReadError = true; renderManager(); }));
    }
    for (const [id, round] of Object.entries(managerRounds)) {
      if (!round.result) continue;
      stopManager.push(onValue(at('matchdayManagerPicks', id, code), snap => {
        managerPicks.set(id, snap.val());
        renderLeague();
      }, () => { managerPicks.set(id, undefined); renderLeague(); }));
    }
    renderManager();
    renderLeague();
  }

  managerForm.addEventListener('submit', async event => {
    event.preventDefault();
    const active = group && currentManagerRound();
    const manager = managerForm.elements.manager.value.trim().replace(/\s+/g, ' ');
    if (!active || !managerNameKey(manager)) return;
    if (managerNameKey(manager) === managerNameKey(managerPick?.manager)) {
      managerStatus.textContent = 'This pick is already saved. Your original date still counts.';
      return;
    }
    const [id] = active;
    const code = group.code;
    const button = managerForm.querySelector('button');
    button.disabled = true;
    try {
      await set(at('matchdayManagerPicks', id, code, uid), { manager, submittedAt: serverTimestamp() });
    } catch {
      if (group?.code === code) managerStatus.textContent = 'The pick could not be saved. Check whether the round is still open.';
    } finally {
      button.disabled = false;
    }
  });

  function watchLeague() {
    for (const stop of stopLeague) stop();
    stopLeague = [];
    leaguePicks.clear();
    if (!group) return;
    renderLeague();
    const active = group.code;
    for (const item of finishedFixtures) {
      const record = picks => {
        if (group?.code !== active) return;
        leaguePicks.set(item.id, picks);
        renderLeague();
      };
      stopLeague.push(onValue(at('matchdayPredictions', active, item.id), snap => record(snap.val()),
        () => record(undefined)));
    }
  }

  function renderRatings() {
    const container = byId('group-ratings');
    const names = [...(match?.starters || []), ...(match?.substitutes || [])];
    if (!match?.result || !names.length) {
      showMessage(container, 'Group ratings open when the confirmed line-up and result are available.');
      return;
    }
    if (votes === undefined) {
      showMessage(container, 'Loading group ratings…');
      return;
    }
    const ballots = Object.values(votes || {});
    if (!ballots.length) {
      showMessage(container, 'No group ratings or votes yet.');
      return;
    }
    const rows = names.map((name, index) => {
      const key = 'p' + index;
      const scores = ballots.map(ballot => ballot.scores?.[key]).filter(Number.isFinite);
      const average = scores.length ? (scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(1) : '—';
      return [name, average, scores.length, ballots.filter(ballot => ballot.motm === key).length];
    });
    const mostVotes = Math.max(...rows.map(row => row[3]));
    const winners = rows.filter(row => row[3] === mostVotes && mostVotes > 0).map(row => row[0]);
    const summary = document.createElement('p');
    summary.textContent = winners.length > 1 ? 'Man of the Match tie · ' + winners.join(' and ')
      : 'Man of the Match · ' + (winners[0] || 'Awaiting votes');
    container.replaceChildren(summary, makeTable(['Albion player', 'Average', 'Ratings', 'Votes'], rows));
  }

  function watchFixture(item) {
    match = item;
    unfollowPredictions?.();
    unfollowVotes?.();
    clearTimeout(kickOffTimer);
    predictions = votes = undefined;
    if (!group || !item) return;
    const active = group.code;
    const readError = container => {
      if (group?.code === active && match?.id === item.id) showMessage(byId(container), 'Results are temporarily unavailable. Reopen Matchday to retry.');
    };
    const refreshPicks = () => {
      if (group?.code !== active || match?.id !== item.id) return;
      const delay = Date.parse(item.kickoff) - Date.now();
      if (!item.result && delay > 0) {
        kickOffTimer = setTimeout(refreshPicks, Math.min(delay + 1500, 2147483647));
        return;
      }
      unfollowPredictions = onValue(at('matchdayPredictions', active, item.id), snap => {
        predictions = snap.val();
        renderPredictions();
      }, () => readError('group-predictions'));
    };
    renderPredictions();
    renderRatings();
    refreshPicks();
    if (item.result && item.starters?.length) {
      unfollowVotes = onValue(at('matchdayRatings', active, item.id), snap => {
        votes = snap.val();
        renderRatings();
      }, () => readError('group-ratings'));
    }
  }

  async function enter(code, name, create = false) {
    if (connecting) return;
    connecting = true;
    createButton.disabled = joinButton.disabled = true;
    status.textContent = 'Connecting to the group…';
    try {
      await identify();
      if (create) await set(at('matchdayGroups', code, 'owner'), uid);
      const member = at('matchdayGroups', code, 'members', uid);
      if (name) {
        await set(member, { nickname: name });
      }
      const saved = (await get(member)).val();
      if (!saved?.nickname) {
        status.textContent = 'Enter your nickname to join this group.';
        return;
      }
      group = { code, nickname: saved.nickname };
      setGroupAddress(code);
      status.textContent = 'New saves go to this group. Save any earlier picks again to add them.';
      unfollowMembers?.();
      members = {};
      unfollowMembers = onValue(at('matchdayGroups', code, 'members'), snap => {
        members = snap.val() || {};
        renderPredictions();
        renderLeague();
      });
      renderControls();
      watchFixture(match);
      watchLeague();
      onGroupChanged();
      stopRounds?.();
      managerReadError = false;
      stopRounds = onValue(at('matchdayManagerRounds'), snap => {
        managerRounds = snap.val() || {};
        managerReadError = false;
        watchManagerPicks();
      }, () => { managerReadError = true; renderManager(); });
    } catch {
      status.textContent = name ? 'Could not join this group. Check the invite code and try again.'
        : 'Enter your nickname to rejoin this group.';
    } finally {
      connecting = false;
      createButton.disabled = joinButton.disabled = false;
    }
  }

  function extractCode(text) {
    if (codePattern.test(text)) return text;
    try {
      return new URL(text).searchParams.get('group') || '';
    } catch {
      return '';
    }
  }

  function submitGroup(create) {
    const name = nickname.value.trim();
    if (!name || name.length > 24) {
      status.textContent = 'Enter a nickname of up to 24 characters.';
      nickname.focus();
      return;
    }
    const code = create
      ? Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
      : extractCode(codeField.value.trim());
    if (!codePattern.test(code)) {
      status.textContent = 'Paste a complete Matchday invite link or code.';
      return;
    }
    enter(code, name, create);
  }

  createButton.addEventListener('click', () => submitGroup(true));
  joinButton.addEventListener('click', () => submitGroup(false));
  createButton.disabled = joinButton.disabled = false;
  byId('group-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(byId('group-link').value);
      status.textContent = 'Invite link copied.';
    } catch {
      byId('group-link').select();
      status.textContent = 'Copy the selected link to send to your mates.';
    }
  });
  byId('group-leave').addEventListener('click', () => {
    group = undefined;
    stopRounds?.();
    managerRounds = {};
    watchManagerPicks();
    unfollowMembers?.();
    setGroupAddress('');
    codeField.value = '';
    status.textContent = 'You left the group on this device. Saved group results are still available to members.';
    renderControls();
    watchFixture(match);
    watchLeague();
    onGroupChanged();
  });

  let stored;
  try { stored = localStorage.getItem(groupStore); } catch {}
  const requested = new URL(location.href).searchParams.get('group') || stored;
  if (codePattern.test(requested || '')) {
    codeField.value = requested;
    if (requested === stored) enter(requested);
  }

  return {
    watchFixture,
    active: () => Boolean(group),
    predictionIdentity: () => group && uid ? group.code + ':' + uid : '',
    async readOwnPrediction(item) {
      if (!group || !uid) return null;
      const code = group.code;
      const member = uid;
      const snap = await get(at('matchdayPredictions', code, item.id, member));
      return { group: code + ':' + member, pick: snap.val() };
    },
    async savePrediction(item, pick, scorer) {
      if (!group || !uid || item.result || Date.now() >= Date.parse(item.kickoff)) return false;
      const code = group.code;
      const member = uid;
      const data = { home: pick[0], away: pick[1] };
      if (scorer) data.scorer = scorer;
      await set(at('matchdayPredictions', code, item.id, member), data);
      return code + ':' + member;
    },
    async saveRatings(item, entry) {
      if (!group) return false;
      const names = [...(item.starters || []), ...(item.substitutes || [])];
      const scores = Object.fromEntries(names.flatMap((name, index) => (
        Number.isInteger(entry.ratings[name]) ? [['p' + index, entry.ratings[name]]] : []
      )));
      await set(at('matchdayRatings', group.code, item.id, uid), { motm: 'p' + names.indexOf(entry.motm), scores });
      return true;
    }
  };
}
