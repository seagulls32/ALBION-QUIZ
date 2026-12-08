export const width = 720;
export const goal = [264, 456];
export const maxPlayers = 8;
export const originalCourse = Object.freeze({ finish: 3600, radius: 12, speed: 141, cpuSpeed: 129, steer: 270, camera: .58 });
export const fasterCourse = Object.freeze({ finish: 4400, radius: 16, speed: 165, cpuSpeed: 151, steer: 295, camera: .54 });
export const limit = (v, min, max) => Math.max(min, Math.min(max, v));
export const colours = ['#70b6ff', '#fa737e', '#ffcf63', '#8ae6a8', '#d39bff', '#ff9c60', '#68dfda', '#f5a8df'];

export function makeCourse(seed, { finish } = fasterCourse) {
  let value = seed >>> 0;
  function random() {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  }
  const features = [];
  for (let y = 260; y < finish - 160; y += 184) {
    const lanes = [0, 1, 2, 3, 4, 5];
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }
    const types = y < 650 ? ['mud', 'cone', 'gate'] : ['mud', 'cone', y > 1300 && random() < .55 ? 'keeper' : 'gate', 'gate'];
    types.forEach((type, i) => {
      const x = 70 + lanes[i] * 116 + Math.round((random() - .5) * 35);
      features.push({ type, x, y: y + Math.round(random() * 28), r: { mud: 36, cone: 22, keeper: 25, gate: 28 }[type] });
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

function cpuTarget(player, course, slot, finish) {
  if (player.y > finish - 250) return (goal[0] + goal[1]) / 2;
  const close = course.filter(o => o.y >= player.y - 10 && o.y < player.y + 170);
  const candidate = [0, 1, 2, 3, 4, 5].map(i => 48 + i * 124);
  const merit = x => Math.abs(x - player.x) * .43 + close.reduce((total, o) => {
    const distance = Math.abs(x - o.x);
    return total + (o.type === 'gate' ? (distance < 46 ? -80 : 0)
      : distance < o.r + 26 ? (o.type === 'keeper' ? 650 : 130) : 0);
  }, 0);
  return candidate.reduce((best, x) => merit(x) < merit(best) ? x : best) + Math.sin(player.y / 63 + Number(slot.slice(1))) * 24;
}

export function advanceRace(race, course, getTarget, cpu = new Set(), dt = 1 / 60, settings = fasterCourse) {
  const { finish, radius: ballRadius } = settings;
  if (race.done) return;
  race.time += dt;
  const active = Object.entries(race.players).filter(([, player]) => player.status === 'racing');
  for (const [slot, player] of active) {
    const target = cpu.has(slot) ? cpuTarget(player, course, slot, finish) : getTarget(slot, player.x);
    player.x = limit(player.x + limit((target - player.x) * 9, -settings.steer, settings.steer) * dt, ballRadius, width - ballRadius);
    player.slow = Math.max(0, player.slow - dt);
    player.boost = Math.max(0, player.boost - dt);
    const base = cpu.has(slot) ? settings.cpuSpeed + Number(slot.slice(1)) % 4 * 3 : settings.speed;
    const speed = player.slow > 0 ? base * .47 : (player.boost > 0 ? base * 1.24 : base);
    player.y = Math.min(finish, player.y + speed * dt);
    for (let i = 0; i < course.length; i++) {
      const obstacle = course[i];
      if (i === player.hit || Math.abs(player.y - obstacle.y) >= obstacle.r + ballRadius ||
          Math.hypot(player.x - obstacle.x, player.y - obstacle.y) > obstacle.r + ballRadius) continue;
      player.hit = i;
      if (obstacle.type === 'keeper') player.status = 'caught';
      else if (obstacle.type === 'gate') { player.boost = 1.35; player.slow = 0; }
      else player.slow = obstacle.type === 'mud' ? 1.3 : .8;
      break;
    }
    if (player.status === 'caught') continue;
    if (player.y === finish && player.x > goal[0] + ballRadius && player.x < goal[1] - ballRadius) {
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
