import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, get, onValue, push, ref, runTransaction, serverTimestamp, set } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCTF7TwSVH3gsOC1DDf6aOQ7PF7YF2BNAE',
  authDomain: 'albion-quiz-multiplayer.firebaseapp.com',
  projectId: 'albion-quiz-multiplayer',
  databaseURL: 'https://albion-quiz-multiplayer-default-rtdb.europe-west1.firebasedatabase.app/',
  appId: '1:92166175608:web:02c73c5b62d842746ce68d',
};
const previousRoomMode = 'albion-top-ten-v2';
const roomMode = 'albion-top-ten-v3';
const codeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function shuffledDeck(size) {
  const deck = Array.from({ length: size }, (_, index) => index);
  for (let index = deck.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [deck[index], deck[other]] = [deck[other], deck[index]];
  }
  return deck;
}

function closeQuestion(room, message) {
  room.phase = room.round === room.deck.length - 1 ? 'finished' : 'revealed';
  room.message = message;
}

function recordGuess(room, answerIndex) {
  if (room.found.includes(answerIndex)) return;

  if (answerIndex === -1) {
    room.lives--;
    room.message = 'Incorrect guess. One life lost.';
    if (room.lives === 0) closeQuestion(room, 'No lives left.');
    return;
  }

  room.found.push(answerIndex);
  room.score++;
  room.message = 'Correct answer found!';
  if (room.found.length === 10) closeQuestion(room, 'Full ten!');
}

function sharedState(savedRoom) {
  const state = {
    mode: savedRoom.mode,
    host: savedRoom.host,
    deck: savedRoom.deck,
    phase: 'play',
    round: 0,
    score: 0,
    lives: 3,
    found: [],
    message: ''
  };
  const events = [];
  for (const [player, profile] of Object.entries(savedRoom.players || {})) {
    for (const [round, guesses] of Object.entries(profile.results || {})) {
      for (const [key, event] of Object.entries(guesses || {})) {
        if (event && Number.isFinite(event.at)) events.push({ ...event, player, key, round: Number(round) });
      }
    }
  }
  events.sort((first, second) => first.at - second.at || (first.key > second.key) - (first.key < second.key));

  for (const event of events) {
    if (event.round !== state.round || state.phase === 'finished') continue;
    if (event.type === 'guess' && state.phase === 'play') {
      if (Number.isInteger(event.answer) && event.answer >= -1 && event.answer < 10) recordGuess(state, event.answer);
      continue;
    }
    if (event.player !== state.host) continue;
    if (event.type === 'reveal' && state.phase === 'play') {
      closeQuestion(state, 'Remaining answers revealed.');
    } else if (event.type === 'next' && state.phase === 'revealed') {
      Object.assign(state, { phase: 'play', round: state.round + 1, lives: 3, found: [], message: '' });
    } else if (event.type === 'end') {
      Object.assign(state, { phase: 'finished', message: 'The host ended the game.' });
    }
  }
  return state;
}

export async function startTogether({ questions, previousBank, normalize, match, renderBoard }) {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const database = getDatabase(app);
  await auth.authStateReady();
  const { uid } = auth.currentUser || (await signInAnonymously(auth)).user;

  const $ = id => document.getElementById('team-' + id);
  const roomAt = code => ref(database, 'topTenRooms/' + code);
  const status = text => { $('status').textContent = text; };
  const banks = new Map([[previousRoomMode, previousBank], [roomMode, questions]]);
  let code, room, stopListening;
  let busy = false;
  let online = false;

  const url = new URL(location.href);
  const requestedCode = url.searchParams.get('room')?.toUpperCase();
  if (requestedCode && /^[A-Z2-9]{6}$/.test(requestedCode)) $('code').value = requestedCode;

  function render() {
    $('create').disabled = $('join-button').disabled = busy || !online;
    $('leave').disabled = busy;
    $('entry').hidden = Boolean(code);
    $('room').hidden = !code;
    if (!room) return;

    const isHost = room.host === uid;
    const isPlaying = room.phase === 'play';
    const isFinished = room.phase === 'finished';
    const [question, names, values] = banks.get(room.mode)[room.deck[room.round]];
    const actionDisabled = busy || !online;
    $('room-title').textContent = 'Room ' + code + (isHost ? ' · Host' : '');
    $('stats').textContent = isFinished
      ? `Final team score: ${room.score}/${(room.round + 1) * 10}`
      : `Lives: ${room.lives} • Team score: ${room.score} • Round ${room.round + 1}/${room.deck.length}`;
    $('question').textContent = question;
    renderBoard($('board'), names.split('|'), values.split('|'), new Set(room.found || []), !isPlaying);
    $('guess-form').hidden = !isPlaying;
    $('guess').disabled = $('submit').disabled = actionDisabled;
    $('host-controls').hidden = !isHost || isFinished;
    $('reveal').hidden = !isPlaying;
    $('next').hidden = room.phase !== 'revealed';
    $('reveal').disabled = $('next').disabled = $('end').disabled = actionDisabled;
    $('feedback').textContent = room.message || '';
  }

  function action(work) {
    return async event => {
      event.preventDefault();
      if (busy || !online) return;
      busy = true;
      status('');
      render();
      try {
        await work();
      } catch (error) {
        status(String(error.code || error.message).toLowerCase().includes('permission_denied')
          ? 'This room could not be accessed. Check the room code and try again.'
          : error.message || 'Something went wrong. Please try again.');
      } finally {
        busy = false;
        render();
      }
    };
  }

  function updateRoomUrl(roomCode) {
    const link = new URL(location.href);
    if (roomCode) link.searchParams.set('room', roomCode);
    else link.searchParams.delete('room');
    history.replaceState(history.state, '', link);
  }

  function showRoom(roomCode, initialRoom) {
    code = roomCode;
    room = sharedState(initialRoom);
    $('guess').value = '';
    $('link').hidden = true;
    window.AlbionEffects?.clearFeedback($('feedback'));
    updateRoomUrl(code);
    render();
    stopListening = onValue(roomAt(code), snapshot => {
      const next = snapshot.val();
      if (next?.mode !== room.mode) {
        leaveRoom();
        status('This room is no longer available.');
        return;
      }
      const updated = sharedState(next);
      const previous = room;
      room = updated;
      if (previous.round !== room.round) $('guess').value = '';
      render();

      // Compare accepted changes so duplicate snapshots and room joins stay quiet.
      let cue;
      if (room.score > previous.score) {
        cue = room.found.length === 10 ? 'finish' : 'correct';
      } else if (room.round !== previous.round) {
        window.AlbionEffects?.clearFeedback($('feedback'));
      } else if (room.lives < previous.lives) {
        cue = 'miss';
      } else if (room.phase !== previous.phase) {
        cue = room.phase === 'finished' ? 'finish' : 'clue';
      }
      if (cue) window.AlbionEffects?.feedback(cue, $('feedback'));
    }, () => {
      leaveRoom();
      status('Could not load this room. Try joining again.');
    });
  }

  function leaveRoom() {
    stopListening?.();
    stopListening = undefined;
    $('code').value = code || '';
    code = room = undefined;
    updateRoomUrl();
    render();
  }

  function addEvent(type, details = {}) {
    const events = ref(database, `topTenRooms/${code}/players/${uid}/results/${room.round}`);
    return set(push(events), { type, at: serverTimestamp(), ...details });
  }

  function hostAction(type, requiredPhase, confirmation) {
    return action(async () => {
      if (room?.host !== uid || room.phase === 'finished') return;
      if (requiredPhase && room.phase !== requiredPhase) return;
      if (confirmation && !window.confirm(confirmation)) return;
      await addEvent(type);
    });
  }

  $('create').onclick = action(async () => {
    const newRoom = {
      mode: roomMode, host: uid, deck: shuffledDeck(questions.length),
      players: { [uid]: { name: 'Host' } }
    };
    for (let attempt = 0; attempt < 3; attempt++) {
      const roomCode = Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => codeAlphabet[byte % codeAlphabet.length]).join('');
      const result = await runTransaction(roomAt(roomCode), current => {
        if (current === null) return newRoom;
      }, { applyLocally: false });
      if (!result.committed) continue;
      showRoom(roomCode, result.snapshot.val());
      return;
    }
    throw Error('Could not reserve a room code. Try creating another room.');
  });

  $('join').onsubmit = action(async () => {
    const roomCode = $('code').value.trim().toUpperCase();
    if (!/^[A-Z2-9]{6}$/.test(roomCode)) throw Error('Enter the six-character Top Ten room code.');
    const existing = (await get(roomAt(roomCode))).val();
    if (!banks.has(existing?.mode)) throw Error('Top Ten room not found. Check the code and try again.');
    if (!existing.players?.[uid]) {
      await set(ref(database, `topTenRooms/${roomCode}/players/${uid}/name`), 'Player');
    }
    showRoom(roomCode, existing);
  });

  $('guess-form').onsubmit = action(async () => {
    const guess = normalize($('guess').value);
    if (!guess || room?.phase !== 'play') return;
    const question = banks.get(room.mode)[room.deck[room.round]];
    const matches = match(guess, question[1].split('|'), question);
    if (matches.length > 1) {
      status('Please enter the full name.');
      return;
    }
    const answer = matches[0] ?? -1;
    $('guess').value = '';
    if (room.found.includes(answer)) {
      status('Already found. No life lost.');
      return;
    }
    await addEvent('guess', { answer });
  });

  $('reveal').onclick = hostAction('reveal', 'play');
  $('next').onclick = hostAction('next', 'revealed');
  $('end').onclick = hostAction('end', null, 'End the game for everyone?');

  $('leave').onclick = () => {
    leaveRoom();
    status(online ? '' : 'Connecting to Play Together…');
  };

  $('share').onclick = async () => {
    const shareUrl = location.href;
    const title = 'Albion Top Ten';
    try {
      if (navigator.share) {
        await navigator.share({ title, text: 'Join Top Ten room ' + code, url: shareUrl });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        status('Room link copied.');
      }
    } catch (error) {
      if (error.name === 'AbortError') return;
      $('link').value = shareUrl;
      $('link').hidden = false;
      $('link').select();
    }
  };

  onValue(ref(database, '.info/connected'), snapshot => {
    online = snapshot.val() === true;
    status(online ? '' : 'Connecting to Play Together…');
    render();
  });
}
