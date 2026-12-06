(() => {
  function add(container, game, currentQuestion) {
    const details = document.createElement('details');
    details.className = 'question-report';
    const label = document.createElement('summary');
    label.textContent = 'Report a question';
    const note = document.createElement('label');
    note.textContent = 'What needs correcting?';
    const input = document.createElement('textarea');
    input.rows = 3;
    input.maxLength = 400;
    note.append(input);
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = 'Copy report';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const fallback = document.createElement('textarea');
    fallback.hidden = true;
    fallback.readOnly = true;
    fallback.rows = 6;
    fallback.setAttribute('aria-label', 'Report to copy');

    let question;
    label.addEventListener('click', () => {
      if (details.open) return;
      question = currentQuestion();
      status.textContent = question || 'Start a round to report a question.';
      copy.disabled = !question;
      input.value = '';
      fallback.hidden = true;
    });
    copy.addEventListener('click', async () => {
      if (!question) return;
      const challenge = window.AlbionChallenge?.key;
      const report = [
        'Albion Games · Question report', game, question,
        challenge ? 'Matchday Challenge · ' + challenge : '',
        input.value.trim()
      ].filter(Boolean).join('\n');
      try {
        await navigator.clipboard.writeText(report);
        status.textContent = 'Report copied. Paste it into a message to the organiser.';
      } catch {
        fallback.value = report;
        fallback.hidden = false;
        fallback.focus();
        fallback.select();
        status.textContent = 'Copy the report below and send it to the organiser.';
      }
    });
    details.append(label, note, copy, status, fallback);
    container.append(details);
  }

  window.AlbionQuestionReport = { add };
})();
