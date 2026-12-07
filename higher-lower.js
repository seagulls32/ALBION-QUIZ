(() => {
  const byId = id => document.getElementById(id);
  const category = byId('category');
  const mode = byId('mode');
  const feedback = byId('feedback');
  const bankButton = byId('bank');
  const endButton = byId('end');
  const metric = { appearances: 'PL appearances', goals: 'PL goals', fees: 'Transfer fee' };
  const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

  let deck, known, challenger, streak, banked, best, finished;

  function shuffle(cards) {
    const shuffled = [...cards];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
    }
    return shuffled;
  }

  function nextChallenger() {
    const index = deck.findIndex(card => card[1] !== known[1]);
    return index === -1 ? null : deck.splice(index, 1)[0];
  }

  function scoreKey() {
    return 'albion-higher-lower:' + category.value + ':' + mode.value;
  }

  function saveBest(score) {
    if (score <= best) return;
    best = score;
    try { localStorage.setItem(scoreKey(), String(score)); } catch {}
  }

  function formattedValue(card) {
    const value = number.format(card[1]);
    return category.value === 'fees' ? '€' + value + 'm' : value;
  }

  function renderCard(prefix, card, reveal) {
    byId(prefix + '-name').textContent = card[0];
    byId(prefix + '-detail').textContent = card[2] || metric[category.value];
    byId(prefix + '-value').textContent = reveal ? formattedValue(card) : '?';
  }

  function render() {
    const bankMode = mode.value === 'bank';
    renderCard('known', known, true);
    renderCard('challenger', challenger, finished);
    byId('score').textContent = bankMode
      ? `Banked ${banked} · Unbanked ${streak} · Best ${best}`
      : `Streak ${streak} · Best ${best}`;
    byId('higher').disabled = byId('lower').disabled = finished;
    bankButton.hidden = !bankMode;
    bankButton.disabled = finished || streak === 0;
    endButton.textContent = finished ? 'Play again' : 'End game';
  }

  function showFeedback(message, cue) {
    feedback.textContent = message;
    if (cue) window.AlbionEffects?.feedback(cue, feedback);
    else window.AlbionEffects?.clearFeedback(feedback);
  }

  let recorded;
  function start() {
    recorded = false;
    deck = shuffle(higherLowerBank[category.value]);
    known = deck.pop();
    challenger = nextChallenger();
    streak = banked = best = 0;
    finished = false;
    try { best = Math.max(0, Number(localStorage.getItem(scoreKey())) || 0); } catch {}
    byId('rules').textContent = mode.value === 'bank'
      ? 'Bank your points before a wrong answer or ending the game.'
      : 'One wrong answer ends the streak. Equal figures are skipped.';
    render();
    showFeedback('Is the challenger’s figure higher or lower?');
  }

  function bankPoints() {
    banked += streak;
    streak = 0;
    saveBest(banked);
  }

  function finish(message, cue) {
    finished = true;
    if (mode.value === 'bank') streak = 0;
    render();
    showFeedback(message, cue);
  }

  function guess(direction) {
    if (finished) return;
    if (!recorded) {
      recorded = true;
      window.AlbionUsage?.round('higherlower');
    }
    const answer = challenger[0] + ' · ' + formattedValue(challenger);
    if (direction !== Math.sign(challenger[1] - known[1])) {
      finish('Streak over. ' + answer + '.', 'miss');
      return;
    }

    streak++;
    if (mode.value === 'streak') saveBest(streak);
    const previous = known;
    known = challenger;
    const next = nextChallenger();
    if (!next) {
      known = previous;
      if (mode.value === 'bank') bankPoints();
      finish('Full time! You’ve played all available comparisons.', 'finish');
      return;
    }
    challenger = next;
    render();
    showFeedback('Correct! ' + answer + '.', 'correct');
  }

  category.addEventListener('change', start);
  mode.addEventListener('change', start);
  byId('higher').addEventListener('click', () => guess(1));
  byId('lower').addEventListener('click', () => guess(-1));
  bankButton.addEventListener('click', () => {
    if (finished || streak === 0) return;
    bankPoints();
    render();
    showFeedback(`${banked} points banked.`, 'clue');
  });
  endButton.addEventListener('click', () => {
    if (finished) {
      start();
      byId('higher').focus();
    } else {
      window.location.assign('hub.html');
    }
  });
  start();
})();
