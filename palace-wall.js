(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const pitch = byId('pitch');
  const ctx = pitch.getContext('2d');
  const width = pitch.width;
  const height = pitch.height;
  const centre = width / 2;
  const launch = { x: centre, y: 419 };
  const goal = { left: 103, right: 281, y: 48 };
  const posts = [goal.left, goal.right];
  const goalLine = 373;
  const side = 16;
  const radius = 8;
  const waves = [
    [[98, 163], [192, 131], [286, 163]],
    [[62, 152], [150, 119], [234, 119], [322, 152]],
    [[62, 146], [127, 119], [192, 159], [257, 119], [322, 146]]
  ];
  const clamp = (number, low, high) => Math.min(high, Math.max(low, number));
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let stage = 'ready';
  let wave = 0;
  let score = 0;
  let best = 0;
  let angle = 0;
  let elapsed = 0;
  let countdown = 0;
  let attempts = 0;
  let defenders = [];
  let ball;
  let swipe;
  let frame;
  let previousTime;
  let battery = 0;
  try { best = Number(localStorage.getItem('albion-palace-wall-best')) || 0; } catch {}

  function status(text, cue) {
    const output = byId('status');
    output.textContent = text;
    if (cue) window.AlbionEffects?.feedback(cue, output);
    else window.AlbionEffects?.clearFeedback(output);
  }

  function scoreboard() {
    byId('wave').textContent = (wave + 1) + ' / ' + waves.length;
    byId('score').textContent = score;
    byId('best').textContent = best;
  }

  function award(points) {
    score += points;
    if (score > best) {
      best = score;
      try { localStorage.setItem('albion-palace-wall-best', String(best)); } catch {}
    }
    scoreboard();
  }

  function controls() {
    const aiming = (stage === 'wave' || stage === 'keeper') && !ball;
    for (const id of ['left', 'shoot', 'right']) byId(id).disabled = !aiming;
    byId('end').disabled = stage === 'ready' || stage === 'finished';
  }

  function setWave(index) {
    wave = index;
    elapsed = 0;
    ball = undefined;
    defenders = waves[wave].map(([x, y], index) => ({ x, base: x, y, index, fallen: null }));
    stage = 'wave';
    scoreboard();
    controls();
    status('Wave ' + (wave + 1) + ' · ' + defenders.length + ' defenders.');
  }

  function start() {
    score = 0;
    angle = 0;
    attempts = 3;
    previousTime = undefined;
    battery = 0;
    swipe = undefined;
    byId('overlay').hidden = true;
    setWave(0);
    pitch.focus({ preventScroll: true });
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function finish(won, reason) {
    const returnFocus = document.activeElement === pitch || document.activeElement?.closest('.wall-actions');
    stage = 'finished';
    ball = swipe = undefined;
    controls();
    byId('overlay-title').textContent = won ? 'Albion win!' : 'Full time';
    byId('overlay-note').textContent = reason + ' Score ' + score + '.';
    byId('start').textContent = 'Play again';
    byId('overlay').hidden = false;
    status(reason, won ? 'finish' : 'miss');
    if (returnFocus) byId('start').focus({ preventScroll: true });
  }

  function shoot(direction = angle, curve = 0, power = 650) {
    if (ball || (stage !== 'wave' && stage !== 'keeper')) return;
    ball = {
      ...launch, vx: Math.sin(direction) * power, vy: -Math.cos(direction) * power,
      curve, age: 0, hits: 0, banked: false
    };
    if (stage === 'keeper') attempts--;
    controls();
    window.AlbionEffects?.play('clue');
  }

  function aim(change) {
    if (ball || (stage !== 'wave' && stage !== 'keeper')) return;
    angle = clamp(angle + change, -1.03, 1.03);
  }

  function keeperX() {
    return centre + 66 * Math.sin(elapsed * 2.6);
  }

  function endShot(message) {
    ball = undefined;
    if (stage === 'keeper' && attempts === 0) {
      finish(false, 'The keeper held on.');
      return;
    }
    controls();
    if (message) status(message + (stage === 'keeper' ? ' Shots left ' + attempts + '.' : ''), 'miss');
  }

  function rebound(x, y, size) {
    const dx = ball.x - x;
    const dy = ball.y - y;
    const distance = Math.hypot(dx, dy);
    if (!distance || distance >= size + radius) return false;
    const nx = dx / distance;
    const ny = dy / distance;
    const impact = ball.vx * nx + ball.vy * ny;
    ball.x = x + nx * (size + radius);
    ball.y = y + ny * (size + radius);
    if (impact >= 0) return false;
    ball.vx -= 1.94 * impact * nx;
    ball.vy -= 1.94 * impact * ny;
    return true;
  }

  function bank() {
    if (!ball.banked) window.AlbionEffects?.play('clue');
    ball.banked = true;
  }

  function stepBall(dt) {
    ball.age += dt;
    ball.vx += ball.curve * dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    if (ball.x < side + radius || ball.x > width - side - radius) {
      const boundary = clamp(ball.x, side + radius, width - side - radius);
      ball.x = 2 * boundary - ball.x;
      ball.vx *= -.96;
      ball.curve *= -.65;
      bank();
    }

    for (const post of posts) if (rebound(post, goal.y, 5)) bank();

    for (const defender of defenders) {
      if (defender.fallen !== null || Math.hypot(ball.x - defender.x, ball.y - defender.y) >= 24) continue;
      defender.fallen = elapsed;
      ball.hits++;
      const combo = ball.hits > 1;
      award(100 + (combo ? 75 : 0) + (ball.banked ? 50 : 0));
      status(combo ? 'Combo! ' + ball.hits + ' with one shot.'
        : ball.banked ? 'Ricochet hit! +150' : 'Defender down! +100', 'correct');
    }

    if (stage === 'keeper' && Math.abs(ball.x - keeperX()) < 22 && Math.abs(ball.y - 73) < 14) {
      endShot('Saved!');
      return;
    }

    if (ball.y < goal.y - radius && ball.vy < 0) {
      if (stage === 'keeper' && ball.x > goal.left + radius && ball.x < goal.right - radius) {
        award(ball.banked ? 350 : 300);
        finish(true, ball.banked ? 'The winner goes in off a ricochet!' : 'You buried the winner!');
        return;
      }
      if (ball.y < side + radius) {
        if (stage === 'keeper') {
          endShot('Wide!');
          return;
        }
        ball.y = 2 * (side + radius) - ball.y;
        ball.vy = Math.abs(ball.vy) * .8;
      }
    }
    if (ball.y > height - 21 || ball.age > 1.9) endShot(!ball.hits && stage === 'wave' ? 'No hit. Try another angle.' : '');
  }

  function step(dt) {
    if (stage === 'between') {
      countdown -= dt;
      if (countdown <= 0) setWave(wave + 1);
      return;
    }
    elapsed += dt;
    if (stage === 'wave') {
      for (const defender of defenders) {
        if (defender.fallen !== null) continue;
        defender.y += (16 + wave * 4) * dt;
        defender.x = defender.base + wave * 12 * Math.sin(elapsed * (1.7 + wave / 3) + defender.index);
      }
    }
    if (ball) stepBall(dt);
    if (stage !== 'wave') return;
    if (defenders.some(defender => defender.fallen === null && defender.y >= goalLine)) {
      finish(false, 'The defenders reached your line.');
    } else if (defenders.every(defender => defender.fallen !== null) && !ball) {
      if (wave < waves.length - 1) {
        stage = 'between';
        countdown = .85;
        status('Wall cleared!', 'finish');
      } else {
        stage = 'keeper';
        elapsed = 0;
        status('Beat the keeper! Shots left 3.', 'finish');
      }
      controls();
    }
  }

  function line(x, y, x2, y2, colour, size) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function circle(x, y, size, colour) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawFootball(x, y) {
    circle(x + 2, y + 3, radius + 1, '#092b35aa');
    circle(x, y, radius, '#fff9e3');
    circle(x - 1, y, 3, '#14263d');
    circle(x + 4, y + 4, 2, '#14263d');
    circle(x - 5, y - 4, 2, '#14263d');
  }

  function drawPlayer(player, keeper = false) {
    const fallen = player.fallen !== null;
    const age = fallen ? Math.max(0, elapsed - player.fallen) : 0;
    if (fallen && age > .95) return;
    const tint = keeper ? '#f2bb37' : '#194990';
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.globalAlpha = fallen ? Math.max(.19, 1 - age) : 1;
    circle(3, 5, 15, '#10363091');
    if (fallen && !reducedMotion.matches) ctx.rotate(Math.min(1.5, .5 + age * 4));
    line(-5, 7, -8, 16, '#151d36', 6);
    line(5, 7, 8, 16, '#151d36', 6);
    line(-8, -2, keeper ? -19 : -14, 3, tint, 6);
    line(8, -2, keeper ? 19 : 14, 3, tint, 6);
    ctx.fillStyle = tint;
    ctx.fillRect(-10, -8, 20, 18);
    if (!keeper) {
      ctx.fillStyle = '#ce364d';
      ctx.fillRect(-7, -8, 5, 18);
      ctx.fillRect(3, -8, 5, 18);
    }
    if (keeper) {
      circle(-20, 3, 4, '#fff9e3');
      circle(20, 3, 4, '#fff9e3');
    }
    circle(0, -11, 5.5, '#eab582');
    ctx.restore();
  }

  function draw() {
    ctx.fillStyle = '#124d42';
    ctx.fillRect(0, 0, width, height);
    for (let y = 18; y < height - 18; y += 56) {
      ctx.fillStyle = Math.floor(y / 56) % 2 ? '#24754c' : '#2d8253';
      ctx.fillRect(side, y, width - 2 * side, Math.min(56, height - 18 - y));
    }
    ctx.strokeStyle = '#e9f5d6b8';
    ctx.lineWidth = 2;
    ctx.strokeRect(side, 18, width - 2 * side, height - 36);
    ctx.strokeRect(75, goal.y, width - 150, 87);
    ctx.strokeRect(124, goal.y, width - 248, 42);
    ctx.strokeStyle = '#f5ffe3';
    ctx.strokeRect(goal.left, 22, goal.right - goal.left, goal.y - 22);
    for (let x = goal.left + 9; x < goal.right; x += 10) line(x, 23, x, goal.y - 1, '#d6f2db8a', 1);
    for (let y = 28; y < goal.y; y += 7) line(goal.left + 1, y, goal.right - 1, y, '#d6f2db8a', 1);
    for (const x of posts) circle(x, goal.y, 5, '#ffed9b');
    ctx.setLineDash([7, 7]);
    line(side, goalLine, width - side, goalLine, '#ffe167', 2);
    ctx.setLineDash([]);
    for (const defender of defenders) drawPlayer(defender);
    if (stage === 'keeper') drawPlayer({ x: keeperX(), y: 73, fallen: null }, true);
    if (!ball && (stage === 'wave' || stage === 'keeper')) {
      const direction = swipe?.direction ?? angle;
      for (let i = 1; i <= 6; i++) {
        const distance = i * 12;
        const x = launch.x + Math.sin(direction) * distance;
        const y = launch.y - Math.cos(direction) * distance;
        circle(x, y, 2.6, '#fff6c2');
      }
    }
    drawFootball(ball?.x ?? launch.x, ball?.y ?? launch.y);
  }

  function tick(time) {
    frame = undefined;
    if (previousTime === undefined) previousTime = time;
    battery += Math.min((time - previousTime) / 1000, .05);
    previousTime = time;
    while (battery >= 1 / 120 && stage !== 'finished') {
      step(1 / 120);
      battery -= 1 / 120;
    }
    draw();
    if (stage !== 'finished') frame = requestAnimationFrame(tick);
  }

  function point(event) {
    const rect = pitch.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * width / rect.width, y: (event.clientY - rect.top) * height / rect.height };
  }

  pitch.addEventListener('pointerdown', event => {
    if (!event.isPrimary || ball || (stage !== 'wave' && stage !== 'keeper')) return;
    pitch.setPointerCapture(event.pointerId);
    const first = point(event);
    swipe = { id: event.pointerId, first, trail: [first] };
  });

  pitch.addEventListener('pointermove', event => {
    if (swipe?.id !== event.pointerId) return;
    const next = point(event);
    const last = swipe.trail.at(-1);
    if (Math.hypot(next.x - last.x, next.y - last.y) >= 5) swipe.trail.push(next);
    swipe.direction = clamp(Math.atan2(next.x - swipe.first.x, Math.max(5, swipe.first.y - next.y)), -1.03, 1.03);
  });

  pitch.addEventListener('pointerup', event => {
    if (swipe?.id !== event.pointerId) return;
    const last = point(event);
    const { first, trail } = swipe;
    swipe = undefined;
    const dx = last.x - first.x;
    const dy = first.y - last.y;
    const distance = Math.hypot(dx, dy);
    if (dy < 17 || distance < 24) return;
    const direction = clamp(Math.atan2(dx, dy), -1.03, 1.03);
    const bend = trail.reduce((largest, sample) => {
      const deviation = ((sample.x - first.x) * dy - (first.y - sample.y) * dx) / distance;
      return Math.abs(deviation) > Math.abs(largest) ? deviation : largest;
    }, 0);
    angle = direction;
    shoot(direction, clamp(-bend * 14, -780, 780), clamp(550 + distance * 2, 580, 870));
  });

  pitch.addEventListener('lostpointercapture', () => { swipe = undefined; });
  pitch.addEventListener('pointercancel', () => { swipe = undefined; });
  pitch.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', ' '].includes(event.key)) return;
    event.preventDefault();
    if (event.key === ' ') shoot();
    else aim(event.key === 'ArrowLeft' ? -.087 : .087);
  });
  byId('left').addEventListener('click', () => aim(-.087));
  byId('right').addEventListener('click', () => aim(.087));
  byId('shoot').addEventListener('click', () => shoot());
  byId('start').addEventListener('click', start);
  byId('end').addEventListener('click', () => finish(false, 'Game ended.'));
  document.addEventListener('visibilitychange', () => { previousTime = undefined; });
  scoreboard();
  draw();
})();
