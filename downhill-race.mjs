export const width = 720;
export const goal = [264, 456];
export const maxPlayers = 8;
export const originalCourse = Object.freeze({ finish: 3600, radius: 12, speed: 141, cpuSpeed: 129, steer: 270, camera: .58 });
export const fasterCourse = Object.freeze({ finish: 4400, radius: 16, speed: 165, cpuSpeed: 151, steer: 295, camera: .54 });
export const boostTrapCourse = Object.freeze({ ...fasterCourse, boostMultiplier: 1.65, boostDuration: 2 });
export const openCourse = Object.freeze({ ...boostTrapCourse, openLayout: true });
export const quickOpenCourse = Object.freeze({
  ...openCourse, pace: 1.2, steer: openCourse.steer * 1.2,
  obstacleScale: .75, goalPosts: Object.freeze([285, 435])
});
export const limit = (v, min, max) => Math.max(min, Math.min(max, v));
export const colours = ['#70b6ff', '#fa737e', '#ffcf63', '#8ae6a8', '#d39bff', '#ff9c60', '#68dfda', '#f5a8df'];

// Fractional start times identify the layout using the existing room schema.
// Whole milliseconds are the original format, and .5 identifies the boost/trap release.
export function courseForRound({ course, starts }) {
  if (course !== 2) return originalCourse;
  const layout = starts % 1;
  if (layout === .875) return quickOpenCourse;
  if (layout === .75) return openCourse;
  return layout === .5 ? boostTrapCourse : fasterCourse;
}

const boostRows = new Set([1, 5, 10, 15, 19]);
const trapRows = new Set([4, 9, 14, 18]);
const keeperRows = new Set([7, 12, 17]);
const obstacleRadii = { mud: 36, cone: 22, keeper: 25, gate: 28, trap: 32 };
const endsRun = type => type === 'keeper' || type === 'trap';

const openLayout = [
  'gate', 'mud', 'trap', 'cone', 'gate',
  'mud', 'trap', 'gate', 'keeper', 'trap',
  'gate', 'cone', 'trap', 'mud', 'gate'
];

export function makeCourse(seed, settings = quickOpenCourse) {
  const { finish, obstacleScale = 1 } = settings;
  const modern = settings === boostTrapCourse;
  let value = seed >>> 0;
  function random() {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  }
  if (settings.openLayout) {
    return openLayout.map((type, id) => ({
      id, type, r: Math.round(obstacleRadii[type] * obstacleScale),
      x: 95 + Math.round(random() * 530),
      y: 440 + id * 255
    }));
  }
  const features = [];
  let id = 0;
  for (let y = 260, row = 0; y < finish - 160; y += 184, row++) {
    const lanes = [0, 1, 2, 3, 4, 5];
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }
    const types = y < 650 ? ['mud', 'cone', 'gate'] : ['mud', 'cone', y > 1300 && random() < .55 ? 'keeper' : 'gate', 'gate'];
    types.forEach((legacyType, i) => {
      const x = 70 + lanes[i] * 116 + Math.round((random() - .5) * 35);
      const featureY = y + Math.round(random() * 28);
      const featureId = id++;
      let type = legacyType;
      if (modern && i >= 2) {
        if (i === 3) return;
        if (boostRows.has(row)) type = 'gate';
        else if (trapRows.has(row)) type = 'trap';
        else if (keeperRows.has(row)) type = 'keeper';
        else return;
      }
      features.push({ id: featureId, type, x, y: featureY, r: obstacleRadii[type] });
    });
  }
  return features;
}

export function makeRace(slots, round) {
  const players = {};
  slots.forEach((slot, i) => {
    players[slot] = { x: Math.round(28 + (width - 56) * (i + .5) / slots.length), y: 0, status: 'racing', slow: 0, boost: 0, hit: -1 };
  });
  return { round, players, time: 0, winner: '', done: false };
}

function cpuTarget(player, course, slot, finish, goalPosts) {
  if (player.y > finish - 250) return (goalPosts[0] + goalPosts[1]) / 2;
  const close = course.filter(o => o.y >= player.y - 10 && o.y < player.y + 170);
  const candidate = [0, 1, 2, 3, 4, 5].map(i => 48 + i * 124);
  const merit = x => Math.abs(x - player.x) * .43 + close.reduce((total, o) => {
    const distance = Math.abs(x - o.x);
    return total + (o.type === 'gate' ? (distance < 46 ? -80 : 0)
      : distance < o.r + 26 ? (endsRun(o.type) ? 650 : 130) : 0);
  }, 0);
  return candidate.reduce((best, x) => merit(x) < merit(best) ? x : best) + Math.sin(player.y / 63 + Number(slot.slice(1))) * 24;
}

export function advanceRace(race, course, getTarget, cpu = new Set(), dt = 1 / 60, settings = quickOpenCourse) {
  const { finish, radius: ballRadius, boostMultiplier = 1.24, boostDuration = 1.35, pace = 1, goalPosts = goal } = settings;
  if (race.done) return;
  race.time += dt;
  const active = Object.entries(race.players).filter(([, player]) => player.status === 'racing');
  for (const [slot, player] of active) {
    const target = cpu.has(slot) ? cpuTarget(player, course, slot, finish, goalPosts) : getTarget(slot, player.x);
    player.x = limit(player.x + limit((target - player.x) * 9, -settings.steer, settings.steer) * dt, ballRadius, width - ballRadius);
    player.slow = Math.max(0, player.slow - dt);
    player.boost = Math.max(0, player.boost - dt);
    const base = cpu.has(slot) ? settings.cpuSpeed + Number(slot.slice(1)) % 4 * 3 : settings.speed;
    const modifier = player.slow > 0 ? .47 : (player.boost > 0 ? boostMultiplier : 1);
    const speed = base * pace * modifier;
    player.y = Math.min(finish, player.y + speed * dt);
    for (const obstacle of course) {
      if (obstacle.id === player.hit || Math.abs(player.y - obstacle.y) >= obstacle.r + ballRadius ||
          Math.hypot(player.x - obstacle.x, player.y - obstacle.y) > obstacle.r + ballRadius) continue;
      player.hit = obstacle.id;
      if (endsRun(obstacle.type)) {
        player.status = 'caught';
        player.boost = 0;
      } else if (obstacle.type === 'gate') {
        player.boost = boostDuration;
        player.slow = 0;
      }
      else player.slow = obstacle.type === 'mud' ? 1.3 : .8;
      break;
    }
    if (player.status === 'caught') continue;
    if (player.y === finish && player.x > goalPosts[0] + ballRadius && player.x < goalPosts[1] - ballRadius) {
      player.status = 'scored';
      race.winner = slot;
      race.done = true;
      return;
    }
  }

  for (let a = 0; a < active.length; a++) {
    for (let b = a + 1; b < active.length; b++) {
      const first = active[a][1], second = active[b][1];
      if (first.status !== 'racing' || second.status !== 'racing') continue;
      const dx = second.x - first.x;
      const dy = second.y - first.y;
      const xOverlap = 2 * ballRadius - Math.abs(dx);
      if (xOverlap <= 0 || Math.abs(dy) >= ballRadius * 1.5) continue;
      const direction = dx < 0 ? -1 : 1;
      const move = xOverlap * .45;
      first.x = limit(first.x - direction * move, ballRadius, width - ballRadius);
      second.x = limit(second.x + direction * move, ballRadius, width - ballRadius);
    }
  }

  if (race.time >= 55 || active.every(([, player]) => player.status !== 'racing')) race.done = true;
}
