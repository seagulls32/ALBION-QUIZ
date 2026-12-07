(() => {
  const preferenceKey = 'albion-games-sound-v1';
  const cues = {
    correct: [[659, 0, .10], [880, .09, .16]],
    miss: [[260, 0, .12], [196, .10, .16]],
    clue: [[440, 0, .10], [523, .07, .12]],
    finish: [[523, 0, .12], [659, .10, .12], [784, .20, .14], [1047, .32, .24]]
  };
  let enabled = false;
  let context;
  let output;
  try {
    enabled = localStorage.getItem(preferenceKey) === 'on';
  } catch {}

  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!enabled || !Audio) return;
    try {
      if (!context) {
        context = new Audio();
        output = context.createGain();
        output.gain.value = 1;
        output.connect(context.destination);
      }
      if (context.state !== 'running') context.resume().catch(() => {});
    } catch {}
  }

  function play(cue) {
    if (Object.hasOwn(cues, cue)) playNotes(cues[cue], .10);
  }

  function playStep(rank) {
    const frequency = 370 * 2 ** ((10 - rank) / 12);
    playNotes([[frequency, 0, .085]], .035);
  }

  function playNotes(notes, volume) {
    if (!enabled || context?.state !== 'running') return;
    const now = context.currentTime;
    for (const [frequency, delay, duration] of notes) {
      const start = now + delay;
      const note = context.createOscillator();
      const envelope = context.createGain();
      note.type = 'sine';
      note.frequency.value = frequency;
      envelope.gain.value = .0001;
      envelope.gain.setValueAtTime(.0001, start);
      envelope.gain.exponentialRampToValueAtTime(volume, start + .015);
      envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
      note.connect(envelope);
      envelope.connect(output);
      note.start(start);
      note.stop(start + duration);
    }
  }

  function feedback(cue, element) {
    play(cue);
    if (!element) return;
    element.dataset.feedback = cue;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      element.animate?.(
        [{ opacity: .74, transform: 'translateY(2px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 220, easing: 'ease-out' }
      );
    }
  }

  function clearFeedback(element) {
    if (element) delete element.dataset.feedback;
  }

  function syncButton() {
    const button = document.querySelector('[data-sound-toggle]');
    if (!button) return;
    button.setAttribute('aria-pressed', String(enabled));
    button.querySelector('[data-sound-state]').textContent = enabled ? 'On' : 'Off';
  }

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('[data-sound-toggle]');
    if (!button) return;
    const soundAvailable = window.AudioContext || window.webkitAudioContext;
    button.hidden = !soundAvailable;
    if (!soundAvailable) return;
    syncButton();
    button.addEventListener('click', async () => {
      enabled = !enabled;
      try { localStorage.setItem(preferenceKey, enabled ? 'on' : 'off'); } catch {}
      syncButton();
      if (output) output.gain.value = enabled ? 1 : 0;
      if (!enabled) return;
      unlock();
      // Wait for activation on mobile before playing the demonstration cue.
      if (context) await context.resume().catch(() => {});
      play('correct');
    });
  });
  window.addEventListener('storage', event => {
    if (event.key !== preferenceKey && event.key !== null) return;
    enabled = event.key !== null && event.newValue === 'on';
    if (output) output.gain.value = enabled ? 1 : 0;
    syncButton();
  });
  document.addEventListener('pointerdown', unlock, { passive: true });
  document.addEventListener('keydown', unlock);
  window.AlbionEffects = { play, playStep, feedback, clearFeedback };
})();
