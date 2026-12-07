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
  const rowHeading = byId('row-heading');
  const returnToStart = byId('return-to-start');
  let grid, current, lives, moves, finished, showSolution;

  function shuffle(items) {
    const order = [...items];
    for (let end = order.length - 1; end > 0; end--) {
      const pick = Math.floor(Math.random() * (end + 1));
      [order[end], order[pick]] = [order[pick], order[end]];
    }
    return order;
  }

  function buildBridge(cards) {
    const safePath = new Set();
    const blocked = new Set();
    const positions = Array.from({ length: columns }, (_, column) => column);
    if (Math.random() < 0.35) {
      const bend = 2 + Math.floor(Math.random() * (rows - 4));
      const eastbound = Math.random() < 0.5;
      const entry = eastbound ? 0 : columns - 1;
      const exit = columns - 1 - entry;
      for (let row = 0; row < rows; row++) {
        // The row before and after the bend are on opposite sides of the bridge.
        const safeColumns = row === bend ? [1, 2] : [row < bend ? entry : exit];
        for (const column of positions) {
          const index = row * columns + column;
          if (safeColumns.includes(column)) safePath.add(index);
          else if (Math.abs(row - bend) <= 1) blocked.add(index);
        }
      }
    } else {
      let column = Math.floor(Math.random() * columns);
      for (let row = 0; row < rows; row++) {
        safePath.add(row * columns + column);
        const next = positions.filter(value => Math.abs(column - value) <= 1);
        column = next[Math.floor(Math.random() * next.length)];
      }
    }
    const indices = Array.from({ length: rows * columns }, (_, index) => index);
    const optional = indices.filter(index => !safePath.has(index) && !blocked.has(index));
    for (const index of shuffle(optional).slice(0, wrongStones - blocked.size)) blocked.add(index);
    const truths = shuffle(cards.filter(card => card.safe));
    const misses = shuffle(cards.filter(card => !card.safe));
    return indices.map(index => ({
      ...(blocked.has(index) ? misses.pop() : truths.pop()),
      revealed: false,
      tried: false,
      row: Math.floor(index / columns),
      column: index % columns
    }));
  }

  function inReach(cell) {
    return current
      ? cell !== current && Math.abs(current.row - cell.row) <= 1 && Math.abs(current.column - cell.column) <= 1
      : cell.row === 0;
  }

  function canStep(cell) {
    return !finished && inReach(cell) && (!cell.tried || cell.safe);
  }

  const stones = Array.from({ length: rows }, (_, row) => {
    const line = document.createElement('div');
    line.className = 'bridge-row';
    line.setAttribute('role', 'group');
    line.setAttribute('aria-label', row === 0 ? 'Goldstone, start'
      : row === rows - 1 ? 'Amex, finish' : `Row ${row + 1}`);
    board.prepend(line);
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
    score.textContent = `Lives ${lives}/${maxLives} · Steps ${moves} · Position ${rowNumber}/${rows}`;
    returnToStart.hidden = finished || current?.row !== 0;
    rowHeading.textContent = showSolution ? 'Bridge solution' : '↑ Goldstone to the Amex';
    grid.forEach((cell, index) => {
      const { button, label, state } = stones[index];
      const here = cell === current;
      const available = canStep(cell);
      if (available) cell.revealed = true;
      const visibleClue = showSolution || cell.revealed;
      const known = showSolution || cell.tried;
      button.disabled = !available;
      label.textContent = visibleClue ? cell.label : '';
      state.hidden = !known;
      state.textContent = known ? (here ? 'You are here' : cell.safe ? 'Safe' : 'Wrong') : '';
      if (!visibleClue) button.setAttribute('aria-hidden', 'true');
      else button.removeAttribute('aria-hidden');
      if (known) button.dataset.result = cell.safe ? 'safe' : 'lie';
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
    showSolution = false;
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
    if (moves === 0) window.AlbionUsage?.round('bridge');
    moves++;
    cell.tried = true;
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
      if (finished) reveal.focus();
      else {
        const forward = grid.findIndex(candidate => candidate.row === (current?.row ?? -1) + 1 && canStep(candidate));
        const option = forward >= 0 ? forward : grid.findIndex(canStep);
        if (option === -1) returnToStart.focus();
        else stones[option].button.focus();
      }
    }
  }

  returnToStart.addEventListener('click', () => {
    if (finished || current?.row !== 0) return;
    current = null;
    moves++;
    feedback.textContent = 'Back at the Goldstone. Pick a starting stone.';
    window.AlbionEffects?.clearFeedback(feedback);
    render();
    stones[grid.findIndex(canStep)].button.focus();
  });

  albionBridgeTopics.forEach((topic, index) => topicField.add(new Option(topic.title, index)));
  topicField.addEventListener('change', start);
  byId('restart').addEventListener('click', start);
  reveal.addEventListener('click', () => {
    showSolution = true;
    render();
    feedback.textContent = 'All safe and wrong stones are marked.';
    window.AlbionEffects?.clearFeedback(feedback);
    reveal.hidden = true;
    byId('restart').focus();
  });
  start();
})();
