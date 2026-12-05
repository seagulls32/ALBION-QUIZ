import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, get, onValue, ref, runTransaction, serverTimestamp, set } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';
import { matches } from './starting-xi-matches.js';

const roomCodePattern = /^[A-HJ-NP-Z2-9]{10}$/;
const codeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const durationMs = 180_000;
const $ = id => document.getElementById(id);
const status = text => { $('feedback').textContent = text; };
const normalize = name => name.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
const aliases = {
  joaopedro: ['pedro'], igorjulio: ['igor', 'julio'], bruno: ['saltor', 'brunosaltor'],
  gross: ['grob', 'pascalgross', 'pascalgrob'], propper: ['proper', 'proepper'],
  vanhecke: ['hecke']
};

const invitedCode = new URL(location.href).searchParams.get('room')?.toUpperCase();
if (roomCodePattern.test(invitedCode || '')) $('code').value = invitedCode;
matches.forEach((match, index) => {
  $('match').add(new Option(match.date + ' · ' + match.opponent, index));
});

const app = initializeApp({apiKey:'AIzaSyCTF7TwSVH3gsOC1DDf6aOQ7PF7YF2BNAE',authDomain:'albion-quiz-multiplayer.firebaseapp.com',projectId:'albion-quiz-multiplayer',databaseURL:'https://albion-quiz-multiplayer-default-rtdb.europe-west1.firebasedatabase.app/',appId:'1:92166175608:web:02c73c5b62d842746ce68d'});
const auth = getAuth(app);
const database = getDatabase(app);
const roomRef = (code, child = '') => ref(database, 'startingXiRooms/' + code + child);
let uid, code, room, unsubscribe;
let connected = false;
let busy = false;
let offset = 0;
let slots = [];

function foundCount() {
  return Object.values(room?.found || {}).filter(Boolean).length;
}

function remaining() {
  return room?.startedAt ? Math.max(0, room.startedAt + durationMs - (Date.now() + offset)) : durationMs;
}

function render() {
  const disabled = !uid || !connected || busy;
  $('create').disabled = $('join').disabled = disabled;
  $('entry').hidden = Boolean(room);
  $('room').hidden = !room;
  if (!room) return;

  const count = foundCount();
  const time = remaining();
  const finished = Boolean(room.ended) || count === 11 || time === 0;
  const playing = Boolean(room.startedAt) && !finished;
  $('score').textContent = (finished ? 'Final team score: ' : 'Team score: ') + count + '/11';
  const isHost = room.host === uid;
  const guestCount = Object.keys(room.joined || {}).length;
  const joinedMessage = guestCount === 1 ? '1 player has joined.' : guestCount + ' players have joined.';
  const joinNotice = isHost && guestCount ? joinedMessage : '';
  if ($('joined').textContent !== joinNotice) $('joined').textContent = joinNotice;
  const hostMessage = guestCount ? 'Start the 3-minute game when you’re ready.' : 'Share the invite, then start the 3-minute game.';
  const waitingMessage = isHost ? hostMessage : 'Waiting for the host to start';
  $('clock').textContent = room.startedAt ? Math.ceil(time / 1000) + ' seconds left' : waitingMessage;
  $('clock').hidden = finished;
  $('guess-form').hidden = !playing;
  $('submit').disabled = disabled;
  $('start').hidden = !isHost || Boolean(room.startedAt);
  $('end').hidden = !isHost || !playing;
  $('start').disabled = $('end').disabled = disabled;

  const players = matches[room.match].rows.flat();
  slots.forEach((slot, index) => {
    const found = Boolean(room.found?.[index]);
    slot.textContent = found || finished ? players[index] : '—';
    slot.classList.toggle('found', found);
  });
}

function watchRoom(roomCode, initialRoom) {
  unsubscribe?.();
  code = roomCode;
  room = initialRoom;
  $('code').value = code;
  const match = matches[room.match];
  $('room-title').textContent = 'Room ' + code;
  $('fixture').textContent = match.date + ' · ' + match.opponent;
  $('invite-link').hidden = true;
  slots = [];
  const rows = match.rows.map(row => {
    const line = document.createElement('div');
    line.className = 'line';
    for (let i = 0; i < row.length; i++) {
      const slot = document.createElement('span');
      slot.className = 'position';
      slots.push(slot);
      line.append(slot);
    }
    return line;
  });
  $('pitch').replaceChildren(...rows);
  render();

  unsubscribe = onValue(roomRef(code), snapshot => {
    const next = snapshot.val();
    if (!next) {
      leaveRoom();
      status('Room closed. Ask the host for a fresh invite.');
      return;
    }
    room = next;
    render();
  }, () => {
    leaveRoom();
    status('Could not load the room. Try again.');
  });
}

function leaveRoom() {
  unsubscribe?.();
  unsubscribe = code = room = undefined;
  $('guess').value = '';
  render();
}

function action(work) {
  return async event => {
    event.preventDefault();
    if (!uid || !connected || busy) return;
    busy = true;
    status('');
    render();
    try {
      await work();
    } catch (error) {
      status(error.message || 'Something went wrong. Try again.');
    } finally {
      busy = false;
      render();
    }
  };
}

$('create-form').onsubmit = action(async () => {
  for (let attempt = 0; attempt < 3; attempt++) {
    const roomCode = Array.from(crypto.getRandomValues(new Uint8Array(10)), n => codeAlphabet[n % codeAlphabet.length]).join('');
    const result = await runTransaction(roomRef(roomCode), current =>
      current === null ? {host: uid, match: Number($('match').value)} : undefined, {applyLocally: false});
    if (result.committed) {
      watchRoom(roomCode, result.snapshot.val());
      return;
    }
  }
  throw Error('Could not reserve a room code. Please try again.');
});
$('join-form').onsubmit = action(async () => {
  const roomCode = $('code').value.trim().toUpperCase();
  if (!roomCodePattern.test(roomCode)) throw Error('Enter the ten-character room code from the invite.');
  const existing = (await get(roomRef(roomCode))).val();
  if (!existing || !matches[existing.match]) throw Error('Room not found. Check the code or ask for a fresh invite.');
  if (existing.host !== uid && !existing.joined?.[uid]) {
    await set(roomRef(roomCode, '/joined/' + uid), true);
  }
  watchRoom(roomCode, existing);
});

$('start').onclick = action(async () => {
  if (room?.host === uid && !room.startedAt) await set(roomRef(code, '/startedAt'), serverTimestamp());
});

$('end').onclick = action(async () => {
  if (room?.host === uid && confirm('End the game and show the final team score?')) await set(roomRef(code, '/ended'), true);
});

$('guess-form').onsubmit = action(async () => {
  if (!room?.startedAt || room.ended || remaining() === 0 || foundCount() === 11) return;
  const guess = normalize($('guess').value);
  if (!guess) return;
  const players = matches[room.match].rows.flat();
  const index = players.findIndex(player => {
    const key = normalize(player);
    return key === guess || (aliases[key] || []).includes(guess);
  });
  if (index < 0) {
    status('That player was not in this starting XI.');
    $('guess').select();
    return;
  }
  const result = await runTransaction(roomRef(code, '/found/' + index), current =>
    current === null ? true : undefined, {applyLocally: false});
  $('guess').value = '';
  status(result.committed ? players[index] + ' is on the pitch.' : 'Already on the pitch.');
  $('guess').focus();
});

function shareLink() {
  const link = new URL(location.pathname, location.href);
  link.searchParams.set('v', '3');
  link.searchParams.set('room', code);
  return link.href;
}
async function copyInvite() {
  try {
    await navigator.clipboard.writeText(shareLink());
    status('Invite link copied.');
  } catch {
    $('invite-link').value = shareLink();
    $('invite-link').hidden = false;
    $('invite-link').focus();
    $('invite-link').select();
    status('Copy this link and send it to your mates.');
  }
}
$('copy').onclick = copyInvite;
$('invite').onclick = async () => {
  if (navigator.share) {
    try {
      await navigator.share({title: 'Starting XI Play Together', text: 'Join my Albion XI. Room ' + code, url: shareLink()});
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  await copyInvite();
};
$('leave').onclick = () => {
  leaveRoom();
  status('');
};

onValue(ref(database, '.info/serverTimeOffset'), snapshot => { offset = snapshot.val() || 0; });
onValue(ref(database, '.info/connected'), snapshot => {
  connected = snapshot.val() === true;
  status(connected && uid ? '' : 'Connecting to multiplayer…');
  render();
});
try {
  await auth.authStateReady();
  uid = (auth.currentUser || (await signInAnonymously(auth)).user).uid;
  if (connected) status('');
  render();
} catch {
  status('Could not connect to multiplayer. Refresh to try again.');
}
setInterval(() => { if (room?.startedAt) render(); }, 250);
