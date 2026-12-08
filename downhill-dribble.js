import { advanceRace, colours, courseForRound, goal, limit, makeCourse, makeRace, quickOpenCourse, width } from './downhill-race.mjs?v=7';

const byId = id => document.getElementById(id);
const canvas = byId('track');
const ctx = canvas.getContext('2d');
const gameScreen = byId('game');
const ballScale = 1.5;
const gutter = 45;
const fieldWidth = width + 2 * gutter;
let screenHeight = canvas.height;
let canvasScale = 1;
const codePattern = /^[A-F0-9]{12}$/;
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const slots = players => Object.keys(players || {}).sort();

let connection, room, race, course, obstaclesById, soloMode;
let settings = quickOpenCourse;
let mySlot = 'p0';
let cpu = new Set();
let aim = width / 2;
let sawControls = false;
let connectedBusy = false;
let pendingState = false;
let pendingInput = false;
let lastInput;
let lastSync = 0;
let lastSnapshotAt = 0;
let sentFinish = false;
let shownResult = false;
let roundStart = 0;
let view = {};
let camera = 0;
let lastFrame = 0;
let clock = 0;
let previousHit = -1;

function screen(name) {
  for (const id of ['entry', 'lobby', 'game', 'results']) byId(id).hidden = id !== name;
  document.body.classList.toggle('racing', name === 'game');
  if (name === 'game') resizePitch();
  else if (document.fullscreenElement === gameScreen) document.exitFullscreen().catch(() => {});
}

function note(text) { byId('notice').textContent = text; }
function setText(id, text) {
  const element = byId(id);
  if (element.textContent !== text) element.textContent = text;
}
function playerName(slot) {
  return room?.seats?.[slot]?.name || (slot === mySlot ? 'You' : 'Computer ' + slot.slice(1));
}
function setAddress(code) {
  const url = new URL(location.href);
  url.searchParams.set('v', '7');
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  history.replaceState(null, '', url);
}

function elimination(player) {
  return obstaclesById.get(player.hit)?.type === 'trap' ? 'Swallowed by a trap' : 'Caught by a keeper';
}

function results() {
  if (shownResult) return;
  shownResult = true;
  const winner = race.winner;
  const won = winner === mySlot;
  screen('results');
  window.AlbionEffects?.play(won ? 'finish' : 'clue');
  const mine = race.players[mySlot];
  setText('result-title', winner ? (won ? 'You scored the winner!' : playerName(winner) + ' scored the winner!')
    : mine?.status === 'caught' && soloMode === 'trial' && !connection ? elimination(mine) + '!' : 'No goal scored');
  setText('trial-time', winner ? 'Winning time · ' + race.time.toFixed(1) + ' seconds' : '');
  const ordered = slots(race.players).sort((a,b) => {
    if (a === winner) return -1;
    if (b === winner) return 1;
    const gain = slot => race.players[slot].status === 'caught' ? 0 : 1;
    return gain(b) - gain(a) || race.players[b].y - race.players[a].y;
  });
  byId('standings').replaceChildren(...ordered.map(slot => {
    const li = document.createElement('li');
    const player = race.players[slot];
    li.textContent = playerName(slot) + ' · ' + (player.status === 'scored' ? 'Goal' : player.status === 'caught'
      ? elimination(player) : Math.floor(100 * player.y / settings.finish) + '% of course');
    return li;
  }));
  byId('rematch').hidden = Boolean(connection && !connection.host);
  if (connection && !connection.host) note('Waiting for the host to start a rematch.');
  byId('exit').focus({ preventScroll:true });
}

function initialise(config, entrants, snapshot) {
  settings = courseForRound(config);
  course = makeCourse(config.seed, settings);
  obstaclesById = new Map(course.map(obstacle => [obstacle.id, obstacle]));
  race = snapshot || makeRace(entrants, config.round);
  view = {};
  camera = race.players[mySlot]?.y || 0;
  aim = race.players[mySlot]?.x ?? width / 2;
  clock = 0;
  lastInput = undefined;
  lastSync = lastSnapshotAt = performance.now();
  previousHit = -1;
  sawControls = false;
  sentFinish = shownResult = false;
  roundStart = performance.now() + (snapshot ? 0 : Math.max(0, config.starts - Date.now()));
  setText('feedback','');
  note('');
  screen('game');
  canvas.focus({ preventScroll:true });
}

function solo(mode) {
  soloMode = mode;
  const entrants = mode === 'trial' ? ['p0'] : ['p0','p1','p2','p3'];
  mySlot = 'p0';
  cpu = new Set(entrants.slice(1));
  initialise({ seed: mode === 'trial' ? 58219 : seed(), round: 1, starts: Date.now() + 1800.875, course: 2 }, entrants);
}

function lobby(update) {
  const entrants = slots(update.seats);
  setText('room-code', connection.code);
  setText('room-count', entrants.length + ' / 8 players');
  byId('roster').replaceChildren(...entrants.map(slot => {
    const li = document.createElement('li');
    li.textContent = playerName(slot) + (slot === mySlot ? ' (you)' : '');
    return li;
  }));
  byId('start').hidden = !connection.host;
  byId('start').disabled = entrants.length < 2;
  screen('lobby');
}

function updateRoom(update) {
  room = update;
  if (!connection || !room) return;
  if (!room.race) {
    lobby(room);
    return;
  }
  if (race?.round !== room.race.round) {
    const snapshot = room.state?.round === room.race.round ? room.state : undefined;
    initialise(room.race, slots(room.seats), snapshot);
  }
  if (!connection.host && room.state?.round === room.race.round && room.state !== undefined) {
    if (room.state.time !== race.time || room.state.done) lastSnapshotAt = performance.now();
    race = room.state;
  }
}

async function join(create) {
  if (connectedBusy) return;
  const name = byId('name').value.trim();
  if (!name) {
    note('Enter your nickname first.');
    byId('name').focus();
    return;
  }
  const entered = byId('code').value.trim();
  let requested = entered.toUpperCase();
  try { requested = (new URL(entered).searchParams.get('room') || '').toUpperCase(); } catch {}
  if (!create && !codePattern.test(requested)) {
    note('Paste an invite or enter the 12-character room code.');
    return;
  }
  connectedBusy = true;
  byId('create').disabled = byId('join').disabled = byId('solo').disabled = byId('trial').disabled = true;
  note('Connecting to the race room…');
  try {
    const { connectRoom } = await import('./downhill-online.js');
    connection = await connectRoom({ requested, name, create, onRoom: updateRoom, onError: () => note('Room connection interrupted. Try rejoining.') });
    mySlot = connection.slot;
    cpu.clear();
    setAddress(connection.code);
    try { localStorage.setItem('albion-downhill-name', name); } catch {}
    note('');
    if (room) updateRoom(room);
  } catch (error) {
    note(error.message || 'Could not connect to the race.');
  } finally {
    connectedBusy = false;
    byId('create').disabled = byId('join').disabled = byId('solo').disabled = byId('trial').disabled = false;
  }
}

async function startOnline() {
  if (!connection?.host || slots(room?.seats).length < 2 || connectedBusy) return;
  connectedBusy = true;
  byId('start').disabled = byId('rematch').disabled = true;
  try {
    await connection.start({ round: (room.race?.round || 0) + 1, seed: seed(), starts: Date.now() + 2300.875, course: 2 });
  } catch {
    note('Could not start the race. Try again.');
  } finally {
    connectedBusy = false;
    byId('start').disabled = byId('rematch').disabled = false;
  }
}

async function leave() {
  const active = connection;
  if (active?.host && race && !race.done) {
    const ended = { ...race, done: true, winner: '' };
    active.state(ended).catch(() => {});
  }
  connection = undefined;
  active?.close(!room?.race).catch(() => {});
  room = race = undefined;
  setAddress('');
  note('');
  screen('entry');
}

function steer(slot, fallback) {
  if (slot === mySlot) return sawControls ? aim : fallback;
  const uid = room?.seats?.[slot]?.uid;
  const intent = room?.inputs?.[uid];
  return intent?.round === race.round ? intent.x : fallback;
}

function synchronise(now) {
  if (!connection || now - lastSync < 95) return;
  const active = connection;
  lastSync = now;
  if (connection.host && !pendingState && !sentFinish) {
    pendingState = true;
    const report = structuredClone(race);
    active.state(report).then(() => {
      if (active === connection && race?.round === report.round && report.done) sentFinish = true;
    }).catch(() => {}).finally(() => { pendingState = false; });
  } else if (!connection.host && !pendingInput && sawControls && !race.done) {
    const input = { round: race.round, x: Math.round(aim) };
    const signature = input.round + ':' + input.x;
    if (signature === lastInput) return;
    pendingInput = true;
    active.steer(input).then(() => { if (connection === active) lastInput = signature; })
      .catch(() => {}).finally(() => { pendingInput = false; });
  }
}

function rectangle(x,y,w,h,colour) { ctx.fillStyle = colour; ctx.fillRect(x,y,w,h); }
function disk(x,y,r,colour) {
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI); ctx.fill();
}
function text(x,y,label,colour,font) {
  ctx.font = font; ctx.fillStyle = colour; ctx.textAlign = 'center'; ctx.fillText(label,x,y);
}

function drawObstacle({ x, type, r }, y, ballRadius, ballReach) {
  // The outer marking shows where the centre of the football triggers the obstacle.
  const triggerRadius = r + ballRadius;
  if (type === 'gate') {
    const halfOpening = ballReach + triggerRadius * .7;
    disk(x, y, triggerRadius, '#f7ca4644');
    rectangle(x - halfOpening, y - 2, halfOpening * 2, 4, '#ffe3849c');
    rectangle(x - triggerRadius, y - 4, triggerRadius * 2, 8, '#ffe384');
    for (const post of [x - halfOpening, x + halfOpening]) {
      rectangle(post - 4.5, y - 23, 9, 23, '#f6ac33');
      disk(post, y - 23, 6, '#ffe384');
      disk(post, y, 6, '#ffc64d');
    }
    text(x, y - 11, 'BOOST', '#fff1bc', 'bold 14px system-ui');
  } else if (type === 'mud') {
    disk(x, y, triggerRadius, '#9e7454');
    disk(x, y, triggerRadius - 4, '#6a493a');
    for (let i = 0; i < 3; i++) disk(x - 17 + i * 17, y + (i % 2) * 12 - 6, 7, '#b07852');
  } else if (type === 'trap') {
    disk(x, y, triggerRadius, '#ffb05c');
    disk(x, y, triggerRadius - 5, '#5c284e');
    disk(x, y + 3, triggerRadius * .68, '#171324');
    text(x, y + 6, 'TRAP', '#fff0d2', 'bold 14px system-ui');
  } else if (type === 'keeper') {
    disk(x, y, triggerRadius, '#f28899');
    disk(x, y, triggerRadius - 4, '#8c2942');
    text(x, y + 5, 'KEEPER', '#fff5de', 'bold 12px system-ui');
  } else {
    disk(x, y, triggerRadius, '#ffc186');
    disk(x, y, triggerRadius - 4, '#473831');
    ctx.fillStyle = '#ff9e41';
    ctx.beginPath();
    ctx.moveTo(x, y - 20);
    ctx.lineTo(x + 17, y + 16);
    ctx.lineTo(x - 17, y + 16);
    ctx.fill();
    rectangle(x - 8, y + 2, 16, 5, '#fff5e1');
  }
}

function resizePitch() {
  const { clientWidth, clientHeight } = canvas;
  if (!clientWidth || !clientHeight) return;
  const resolution = Math.min(2, window.devicePixelRatio || 1);
  const pixelWidth = Math.round(clientWidth * resolution);
  const pixelHeight = Math.round(clientHeight * resolution);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  canvasScale = pixelWidth / fieldWidth;
  screenHeight = pixelHeight / canvasScale;
}

new ResizeObserver(resizePitch).observe(canvas);

function drawBall(slot, x, y, radius, crowded, boosting) {
  const isYou = slot === mySlot;
  const outer = (radius + 3) * ballScale;
  const inner = (radius - 2) * ballScale;
  ctx.save();
  ctx.globalAlpha = crowded && !isYou ? .65 : 1;
  if (boosting) {
    rectangle(x - outer * .6, y + outer * .5, outer * 1.2, outer * 1.6, '#ffcc5366');
    disk(x, y + 2, outer + 4, '#ffd76b');
  }
  disk(x, y + 2, outer + 1, '#083e38');
  disk(x, y, outer, colours[Number(slot.slice(1))]);
  disk(x, y, inner, '#fff8ed');
  disk(x - inner / 6, y - inner / 7, inner * .2, '#17283c');
  disk(x + inner * .51, y + inner * .5, inner * .13, '#17283c');
  disk(x - inner * .66, y + inner * .45, inner * .13, '#17283c');
  disk(x + inner * .4, y - inner * .62, inner * .13, '#17283c');
  ctx.restore();
  if (isYou) {
    ctx.strokeStyle = '#15263f';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function draw(delta) {
  const local = race.players[mySlot];
  const leader = Math.max(...Object.values(race.players).map(p => p.y));
  const targetCamera = local?.status === 'caught' ? leader : local?.y || 0;
  camera += (targetCamera - camera) * Math.min(1, delta * 14);
  const { finish, radius: ballRadius } = settings;
  const reach = (ballRadius + 3) * ballScale;
  ctx.setTransform(canvasScale, 0, 0, canvasScale, gutter * canvasScale, 0);
  const anchor = screenHeight * settings.camera;
  const horizon = Math.max(0, anchor - 390 * settings.camera);
  const project = y => anchor + camera - y;
  rectangle(-gutter,0,fieldWidth,screenHeight,'#125341');
  for (let row = Math.floor((camera - screenHeight) / 48); row < Math.ceil((camera + screenHeight) / 48); row++) {
    rectangle(0,project(row * 48),width,48,row % 2 ? '#17714f' : '#126449');
  }
  rectangle(0,0,2,screenHeight,'#a3d8ac'); rectangle(width-2,0,2,screenHeight,'#a3d8ac');
  const goalY = project(finish);
  if (goalY > horizon - 60 && goalY < screenHeight + 80) {
    const [left,right] = settings.goalPosts || goal;
    const depth = reach + 12;
    rectangle(left,goalY-depth,right-left,depth,'#175149');
    for(let x=left;x<=right;x+=16) rectangle(x,goalY-depth,1,depth,'#8db8ae');
    for(let y=goalY-depth;y<=goalY;y+=10) rectangle(left,y,right-left,1,'#8db8ae');
    rectangle(left,goalY-4,right-left,4,'#fff4bd');
    disk(left,goalY,6,'white'); disk(right,goalY,6,'white');
    text(width/2,goalY-18,'GOAL','#fff5ca','bold 16px system-ui');
  }
  for (const obstacle of course) {
    const y = project(obstacle.y);
    const triggerRadius = obstacle.r + ballRadius;
    if (y > horizon - triggerRadius && y < screenHeight + triggerRadius) {
      drawObstacle(obstacle, y, ballRadius, reach);
    }
  }
  if (horizon > 0) rectangle(-gutter, 0, fieldWidth, horizon, '#125341');
  const visible = [];
  for (const slot of slots(race.players)) {
    const player = race.players[slot];
    if (player.status === 'caught') continue;
    const v = view[slot] ||= { x:player.x, y:player.y };
    v.x += (player.x - v.x) * Math.min(1, delta * 20);
    v.y += (player.y - v.y) * Math.min(1, delta * 20);
    const y = project(v.y);
    if (y >= horizon && y <= screenHeight + reach) visible.push({ slot, x: v.x, y });
  }
  visible.sort((a, b) => Number(a.slot === mySlot) - Number(b.slot === mySlot));
  const me = visible.find(ball => ball.slot === mySlot);
  for (const ball of visible) {
    const crowded = me && Math.hypot(ball.x - me.x, ball.y - me.y) < reach * 2;
    const player = race.players[ball.slot];
    drawBall(ball.slot, ball.x, ball.y, ballRadius, crowded, player.boost > 0 && player.slow === 0);
  }
  const labels = [];
  for (const {slot, x, y} of visible.slice().reverse()) {
    const isYou = slot === mySlot;
    const label = isYou ? 'YOU' : playerName(slot).slice(0, 10);
    const lift = isYou ? reach + 14 : -reach - 8;
    const labelWidth = 10 + label.length * 7;
    const labelY = y + lift;
    if (labels.some(label => Math.abs(label.y - labelY) < 20 &&
        Math.abs(label.x - x) < (label.width + labelWidth) / 2 + 4)) continue;
    labels.push({ x, y: labelY, width: labelWidth });
    rectangle(x - labelWidth/2, labelY - 12, labelWidth, 16, '#07192cea');
    text(x, labelY, label, '#fff6d9', 'bold 12px system-ui');
  }
}

function tick(now) {
  requestAnimationFrame(tick);
  const dt = lastFrame ? limit((now - lastFrame) / 1000, 0, .05) : 0;
  lastFrame = now;
  if (!race) return;
  if (now < roundStart) {
    setText('position','Kick-off in ' + Math.ceil((roundStart - now) / 1000));
    draw(dt);
    return;
  }
  if (!connection || connection.host) {
    clock += dt;
    while (clock >= 1/60) {
      advanceRace(race, course, steer, cpu, 1 / 60, settings);
      clock -= 1/60;
    }
  }
  synchronise(now);
  if (race.done) {
    results();
    return;
  }
  const mine = race.players[mySlot];
  const ahead = Object.values(race.players).filter(p => p.status === 'racing' && p.y > mine?.y).length;
  setText('position', mine?.status === 'caught' ? 'Out · spectating' : 'Position ' + (ahead + 1) + ' / ' + slots(race.players).length);
  setText('remaining', Math.max(0, Math.ceil((settings.finish - camera) / 10)) + ' m to goal');
  if (connection && !connection.host && now - lastSnapshotAt > 4500) setText('feedback','Waiting for the host to reconnect…');
  else if (mine?.status === 'caught') setText('feedback', elimination(mine) + '. You’re out for this race.');
  else if (mine && mine.hit !== previousHit) {
    previousHit = mine.hit;
    const type = obstaclesById.get(mine.hit)?.type;
    setText('feedback', type === 'gate' ? 'Boost!' : type === 'mud' ? 'Stuck in the mud!' : 'Clipped a cone!');
  } else if (mine?.boost > 0 && mine.slow === 0) {
    const percent = Math.round(((settings.boostMultiplier || 1.24) - 1) * 100);
    setText('feedback', 'Boost · ' + percent + '% faster');
  } else if (mine?.y > settings.finish - 190) setText('feedback','Line up your shot between the posts!');
  else if (mine && mine.slow === 0 && mine.boost === 0) setText('feedback','');
  draw(dt);
}

function point(event) {
  const rect = canvas.getBoundingClientRect();
  const ballRadius = settings.radius;
  aim = limit((event.clientX - rect.left) * fieldWidth / rect.width - gutter, ballRadius, width - ballRadius);
  sawControls = true;
}
canvas.addEventListener('pointerdown', event => {
  if (!event.isPrimary) return;
  canvas.setPointerCapture(event.pointerId);
  point(event);
});
canvas.addEventListener('pointermove', event => {
  if (canvas.hasPointerCapture(event.pointerId)) point(event);
});
canvas.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  const ballRadius = settings.radius;
  aim = limit(aim + (event.key === 'ArrowLeft' ? -28 : 28), ballRadius, width - ballRadius);
  sawControls = true;
});

const fullscreen = byId('fullscreen');
fullscreen.hidden = !document.fullscreenEnabled || !gameScreen.requestFullscreen;
fullscreen.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await gameScreen.requestFullscreen();
  } catch {
    fullscreen.hidden = true;
  }
  canvas.focus({ preventScroll: true });
};
document.addEventListener('fullscreenchange', () => {
  fullscreen.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  resizePitch();
});

byId('solo').onclick = () => solo('race');
byId('trial').onclick = () => solo('trial');
byId('create').onclick = () => join(true);
byId('join').onclick = () => join(false);
byId('start').onclick = startOnline;
byId('rematch').onclick = () => connection ? startOnline() : solo(soloMode);
for (const id of ['leave','quit','exit']) byId(id).onclick = leave;
byId('invite').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    note('Invite copied.');
  } catch { note('Share room code ' + connection.code + '.'); }
};
const params = new URLSearchParams(location.search);
byId('code').value = params.get('room') || '';
if (params.has('room') || params.get('mode') === 'online') byId('name').focus({ preventScroll: true });
try { byId('name').value = localStorage.getItem('albion-downhill-name') || ''; } catch {}
requestAnimationFrame(tick);
