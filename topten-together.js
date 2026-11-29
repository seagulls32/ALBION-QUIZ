import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, get, onValue, ref, runTransaction } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCTF7TwSVH3gsOC1DDf6aOQ7PF7YF2BNAE',
  authDomain: 'albion-quiz-multiplayer.firebaseapp.com',
  projectId: 'albion-quiz-multiplayer',
  databaseURL: 'https://albion-quiz-multiplayer-default-rtdb.europe-west1.firebasedatabase.app/',
  appId: '1:92166175608:web:02c73c5b62d842746ce68d',
};
const roomMode = 'albion-top-ten-v1';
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
  return room;
}

function recordGuess(room, answerIndex) {
  const found = room.found || [];
  if (found.includes(answerIndex)) return;
  if (answerIndex === undefined) {
    room.lives--;
    room.message = 'Incorrect guess. One life lost.';
    return room.lives === 0 ? closeQuestion(room, 'No lives left.') : room;
  }
  room.found = [...found, answerIndex];
  room.score++;
  room.message = 'Correct answer found!';
  return room.found.length === 10 ? closeQuestion(room, 'Full ten!') : room;
}

export async function startTogether({ questions, normalize, match, renderBoard }) {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const database = getDatabase(app);
  await auth.authStateReady();
  const { uid } = auth.currentUser || (await signInAnonymously(auth)).user;

  const $ = id => document.getElementById('team-' + id);
  const roomAt = code => ref(database, 'rooms/' + code);
  const status = text => { $('status').textContent = text; };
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
    const [question, names, values] = questions[room.deck[room.round]];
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
        status(error.code?.toLowerCase().includes('permission_denied')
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
    room = initialRoom;
    $('guess').value = '';
    $('link').hidden = true;
    updateRoomUrl(code);
    render();
    stopListening = onValue(roomAt(code), snapshot => {
      const next = snapshot.val();
      if (next?.mode !== roomMode) {
        leaveRoom();
        status('This room is no longer available.');
        return;
      }
      if (room.round !== next.round) $('guess').value = '';
      room = next;
      render();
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

  async function changeRoundState(update) {
    const { round, phase } = room;
    return runTransaction(roomAt(code), current => {
      if (current?.mode !== roomMode || current.round !== round || current.phase !== phase) return;
      return update(current);
    }, { applyLocally: false });
  }

  function hostAction(update, confirmation) {
    return action(async () => {
      if (room?.host !== uid || room.phase === 'finished') return;
      if (confirmation && !window.confirm(confirmation)) return;
      await changeRoundState(current => {
        if (current.host === uid) return update(current);
      });
    });
  }

  $('create').onclick = action(async () => {
    const newRoom = {
      mode: roomMode, host: uid, deck: shuffledDeck(questions.length),
      phase: 'play', round: 0, score: 0, lives: 3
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
    if (existing?.mode !== roomMode) throw Error('Top Ten room not found. Check the code and try again.');
    showRoom(roomCode, existing);
  });

  $('guess-form').onsubmit = action(async () => {
    const guess = normalize($('guess').value);
    if (!guess || room?.phase !== 'play') return;
    const question = questions[room.deck[room.round]];
    const matches = match(guess, question[1].split('|'), question);
    if (matches.length > 1) {
      status('Please enter the full name.');
      return;
    }
    const submittedRound = room.round;
    const result = await changeRoundState(current => recordGuess(current, matches[0]));
    $('guess').value = '';
    if (!result.committed) {
      const current = result.snapshot.val();
      const alreadyFound = current?.round === submittedRound && current.found?.includes(matches[0]);
      status(alreadyFound ? 'Already found. No life lost.' : 'That question has closed or changed.');
    }
  });

  $('reveal').onclick = hostAction(current => {
    if (current.phase === 'play') return closeQuestion(current, 'Remaining answers revealed.');
  });
  $('next').onclick = hostAction(current => {
    if (current.phase !== 'revealed') return;
    return { ...current, phase: 'play', round: current.round + 1, lives: 3, found: null, message: '' };
  });
  $('end').onclick = hostAction(
    current => ({ ...current, phase: 'finished', message: 'The host ended the game.' }),
    'End the game for everyone?'
  );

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
