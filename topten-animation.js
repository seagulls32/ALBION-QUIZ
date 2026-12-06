/* Draw the current score immediately, then briefly highlight a newly found answer. */
(() => {
  'use strict';
  const original = window.renderBoard;
  if (typeof original !== 'function') return;
  const previous = new WeakMap();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  window.renderBoard = function renderWithFeedback(board, names, values, found, ended) {
    const key = names.join('|');
    const before = previous.get(board);
    previous.set(board, { key, found: new Set(found) });
    original(board, names, values, found, ended);
    if (!before || before.key !== key || reducedMotion.matches) return;
    for (const index of found) {
      if (before.found.has(index)) continue;
      board.children[index]?.animate?.(
        [
          { boxShadow: 'inset 0 0 0 3px #ddf675', transform: 'translateX(2px)' },
          { boxShadow: 'inset 0 0 0 0 transparent', transform: 'translateX(0)' }
        ],
        { duration: 300, easing: 'ease-out' }
      );
    }
  };

  // The initial solo board may already have been drawn before the script loaded.
  if (typeof names !== 'undefined' && typeof found !== 'undefined') {
    window.renderBoard(document.getElementById('board'), names, values, found, ended);
  }
})();
