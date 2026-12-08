import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getDatabase, get, onValue, ref, runTransaction, set } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js';

const app = initializeApp({
  apiKey: 'AIzaSyCTF7TwSVH3gsOC1DDf6aOQ7PF7YF2BNAE',
  authDomain: 'albion-quiz-multiplayer.firebaseapp.com',
  projectId: 'albion-quiz-multiplayer',
  databaseURL: 'https://albion-quiz-multiplayer-default-rtdb.europe-west1.firebasedatabase.app/',
  appId: '1:92166175608:web:02c73c5b62d842746ce68d'
});
const db = getDatabase(app);
const auth = getAuth(app);
const path = (code, ...parts) => ref(db, ['downhillRooms', code, ...parts].join('/'));
export const roomPattern = /^[A-F0-9]{12}$/;

export async function connectRoom({ requested, name, create, onRoom, onError }) {
  await auth.authStateReady();
  if (!auth.currentUser) await signInAnonymously(auth);
  const uid = auth.currentUser.uid;
  const code = create ? [...crypto.getRandomValues(new Uint8Array(6))]
    .map(n => n.toString(16).padStart(2, '0')).join('').toUpperCase() : requested;
  if (!roomPattern.test(code)) throw new Error('Enter the 12-character room code.');
  if (create) await set(path(code, 'host'), uid);
  const room = (await get(path(code))).val();
  if (!room?.host) throw new Error('Room not found. Check the invite.');
  let slot = Object.entries(room.seats || {}).find(([, seat]) => seat.uid === uid)?.[0];
  if (!slot) {
    if (room.race) throw new Error('That race has started. Ask for a new room.');
    for (let i = 0; i < 8; i++) {
      const candidate = 'p' + i;
      if (room.seats?.[candidate]) continue;
      const result = await runTransaction(path(code, 'seats', candidate), previous => (
        previous ? undefined : { uid, name }
      ), { applyLocally: false });
      if (result.committed) {
        slot = candidate;
        break;
      }
    }
    if (!slot) throw new Error('That room is full.');
  }
  const stop = onValue(path(code), snap => onRoom(snap.val()), onError);
  return {
    code, slot, host: room.host === uid,
    start: race => set(path(code, 'race'), race),
    state: state => set(path(code, 'state'), state),
    steer: input => set(path(code, 'inputs', uid), input),
    close: async (lobby) => {
      stop();
      if (lobby) await set(path(code, 'seats', slot), null);
    }
  };
}
