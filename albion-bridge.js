(() => {
  const rows = 8;
  const columns = 4;
  const maxLives = 3;
  const wrongStones = 10;
  const byId = id => document.getElementById(id);
  const topicField = byId('topic');
  const score = byId('score');
  const feedback = byId('feedback');
  const reveal = byId('reveal');
  const board = byId('board');
  let grid, current, lives, moves, finished;

  function shuffle(items) {
    const order = [...items];
    for (let end = order.length - 1; end > 0; end--) {
      const pick = Math.floor(Math.random() * (end + 1));
      [order[end], order[pick]] = [order[pick], order[end]];
    }
    return order;
  }

  function buildBridge(cards) {
    // Protect one continuous route before placing any wrong stones.
    let column = Math.floor(Math.random() * columns);
    const path = new Set();
    for (let row = 0; row < rows; row++) {
      path.add(row * columns + column);
      const exits = [column - 1, column, column + 1].filter(value => value >= 0 && value < columns);
      column = exits[Math.floor(Math.random() * exits.length)];
    }
    const cells = Array.from({ length: rows * columns }, (_, index) => index);
    const blocked = new Set(shuffle(cells.filter(index => !path.has(index))).slice(0, wrongStones));
    const truths = shuffle(cards.filter(card => card.safe));
    const misses = shuffle(cards.filter(card => !card.safe));
    return cells.map((index) => {
      const card = blocked.has(index) ? misses.pop() : truths.pop();
      return { ...card, seen: false, row: Math.floor(index / columns), column: index % columns };
    });
  }

  function canStep(cell) {
    if (finished || (cell.seen && !cell.safe) || current === cell) return false;
    if (!current) return cell.row === 0;
    return Math.abs(current.row - cell.row) <= 1 && Math.abs(current.column - cell.column) <= 1;
  }

  const stones = Array.from({ length: rows }, (_, row) => {
    const line = document.createElement('div');
    line.className = 'bridge-row';
    line.setAttribute('role', 'group');
    line.setAttribute('aria-label', `Row ${row + 1}`);
    board.append(line);
    return Array.from({ length: columns }, (_, column) => {
      const button = document.createElement('button');
      const label = document.createElement('span');
      const state = document.createElement('span');
      button.type = 'button';
      button.className = 'stone';
      state.className = 'stone-state';
      state.hidden = true;
      button.append(label, state);
      button.addEventListener('click', () => step(row * columns + column));
      line.append(button);
      return { button, label, state };
    });
  }).flat();

  function render() {
    const rowNumber = current ? current.row + 1 : 0;
    score.textContent = `Lives ${lives}/${maxLives} · Steps ${moves} · Row ${rowNumber}/${rows}`;
    grid.forEach((cell, index) => {
      const { button, label, state } = stones[index];
      const here = cell === current;
      button.disabled = !canStep(cell);
      label.textContent = cell.label;
      state.hidden = !cell.seen;
      state.textContent = here ? 'You are here' : cell.safe ? 'Safe' : 'Wrong';
      if (cell.seen) button.dataset.result = cell.safe ? 'safe' : 'lie';
      else delete button.dataset.result;
      if (here) button.setAttribute('aria-current', 'location');
      else button.removeAttribute('aria-current');
    });
  }

  function start() {
    const topic = albionBridgeTopics[Number(topicField.value)];
    grid = buildBridge(topic.cards);
    current = null;
    lives = maxLives;
    moves = 0;
    finished = false;
    reveal.hidden = true;
    byId('prompt').textContent = topic.prompt;
    const sources = topic.sources.map(([label, href]) => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = href;
      link.textContent = label;
      item.append(link);
      return item;
    });
    byId('sources').replaceChildren(...sources);
    window.AlbionEffects?.clearFeedback(feedback);
    feedback.textContent = 'Choose a stone in the Goldstone row.';
    render();
  }

  function step(index) {
    const cell = grid[index];
    if (!canStep(cell)) return;
    const keyboard = document.activeElement === stones[index].button && stones[index].button.matches(':focus-visible');
    moves++;
    cell.seen = true;
    if (cell.safe) current = cell;
    else lives--;
    const won = current?.row === rows - 1;
    finished = won || lives === 0;
    reveal.hidden = !finished;
    const result = won ? 'You reached the Amex!' : finished ? 'Out of lives.' : cell.safe ? 'Safe step.' : 'Wrong stone. One life lost.';
    feedback.textContent = `${result} ${cell.label} · ${cell.note}`;
    window.AlbionEffects?.feedback(won ? 'finish' : cell.safe ? 'correct' : 'miss', feedback);
    render();
    if (keyboard) {
      const row = current ? current.row + 1 : 0;
      const next = grid.findIndex(candidate => candidate.row === row && canStep(candidate));
      const fallback = grid.findIndex(canStep);
      if (finished) reveal.focus();
      else stones[next >= 0 ? next : fallback].button.focus();
    }
  }

  albionBridgeTopics.forEach((topic, index) => topicField.add(new Option(topic.title, index)));
  topicField.addEventListener('change', start);
  byId('restart').addEventListener('click', start);
  reveal.addEventListener('click', () => {
    grid.forEach(cell => { cell.seen = true; });
    render();
    feedback.textContent = 'All safe and wrong stones are marked.';
    window.AlbionEffects?.clearFeedback(feedback);
    reveal.hidden = true;
    byId('restart').focus();
  });
  start();
})();
