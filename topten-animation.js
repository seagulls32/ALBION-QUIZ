/* Keep unrevealed answers covered while the Top Ten board counts up from #10. */
(() => {
  'use strict';
  const draw = window.renderBoard;
  if (typeof draw !== 'function') return;
  const boards = new WeakMap();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function paint(board, snapshot, found = snapshot.found, revealAll = snapshot.ended) {
    draw(board, snapshot.names, snapshot.values, found, revealAll);
  }

  function showResult(next, cue) {
    if (next.feedback) next.feedback.textContent = next.message;
    if (cue) window.AlbionEffects?.feedback(cue, next.feedback);
  }

  function cancel(board, state) {
    clearTimeout(state.timer);
    state.timer = undefined;
    state.pending = undefined;
    board.removeAttribute('aria-busy');
  }

  function apply(board, state, next) {
    const previous = state.current;
    state.current = next;
    if (!previous || previous.ended || board.closest('[hidden]')) {
      paint(board, next);
      showResult(next);
      next.onComplete?.();
      return;
    }

    const added = new Set([...next.found].filter(index => !previous.found.has(index)));
    const missed = next.lives < previous.lives;
    const scanTo = missed ? 0 : Math.min(...added);
    const displayed = new Set(previous.found);
    const scan = [];
    for (let index = next.names.length - 1; index >= scanTo; index--) {
      scan.push(index);
    }
    const remaining = next.ended
      ? next.names.map((_, index) => index).reverse().filter(index => !next.found.has(index))
      : [];

    if (!scan.length && !remaining.length) {
      paint(board, next);
      showResult(next);
      next.onComplete?.();
      return;
    }

    const showMissBeforeReveal = missed && remaining.length > 0;
    if (next.feedback) next.feedback.textContent = '';
    window.AlbionEffects?.clearFeedback(next.feedback);
    board.setAttribute('aria-busy', 'true');
    let highlighted;
    let scanIndex = 0;
    let revealIndex = 0;
    let scanFinished = false;
    function step() {
      highlighted?.classList.remove('tt-scan');
      if (scanIndex < scan.length) {
        const index = scan[scanIndex++];
        if (!reducedMotion.matches) {
          highlighted = board.children[index];
          highlighted?.classList.add('tt-scan');
        }
        if (!board.closest('[hidden]')) window.AlbionEffects?.playStep?.(index + 1);
        state.timer = setTimeout(() => {
          if (added.has(index)) {
            displayed.add(index);
            paint(board, next, displayed, false);
          }
          step();
        }, reducedMotion.matches ? 75 : 250);
        return;
      }
      if (scan.length && !scanFinished) {
        scanFinished = true;
        highlighted = undefined;
        if (showMissBeforeReveal) {
          showResult(next, board.closest('[hidden]') ? undefined : 'miss');
          state.timer = setTimeout(step, 500);
          return;
        }
        state.timer = setTimeout(step, reducedMotion.matches ? 150 : 400);
        return;
      }
      if (revealIndex < remaining.length) {
        const index = remaining[revealIndex++];
        displayed.add(index);
        paint(board, next, displayed, false);
        for (const shown of displayed) {
          if (!next.found.has(shown)) {
            board.children[shown].classList.remove('correct');
            board.children[shown].classList.add('revealed');
          }
        }
        state.timer = setTimeout(step, 190);
        return;
      }
      paint(board, next);
      const pending = state.pending;
      cancel(board, state);
      const cue = scan.length && !board.closest('[hidden]')
        ? missed ? 'miss' : next.found.size === next.names.length ? 'finish' : 'correct'
        : undefined;
      if (!showMissBeforeReveal) showResult(next, cue);
      next.onComplete?.();
      if (pending) apply(board, state, pending);
    }
    step();
  }

  window.renderBoard = function renderWithCountdown(board, names, values, found, ended, lives, roundKey = '', feedback, message = '', onComplete) {
    const next = {
      names, values, found: new Set(found), ended, lives, feedback, message, onComplete,
      key: JSON.stringify([roundKey, names, values])
    };
    let state = boards.get(board);
    if (!state) {
      state = {};
      boards.set(board, state);
    }
    const previous = state.pending || state.current;
    if (!previous || previous.key !== next.key || (previous.ended && !ended) ||
        [...previous.found].some(index => !next.found.has(index))) {
      cancel(board, state);
      state.current = undefined;
    } else if (previous.ended === ended && previous.lives === lives && previous.found.size === next.found.size && previous.message === message) {
      return;
    }
    if (state.timer === undefined) apply(board, state, next);
    else state.pending = next;
  };

  // The initial solo board is drawn before this script loads.
  if (typeof names !== 'undefined' && typeof found !== 'undefined') {
    window.renderBoard(document.getElementById('board'), names, values, found, ended, lives, count);
  }
})();

