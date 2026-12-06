(() => {
  const feed = 'https://raw.githubusercontent.com/seagulls32/ALBION-QUIZ/refs/heads/albion-news-feed/brighton.xml';
  const refreshMs = 2 * 60 * 1000;
  const list = document.getElementById('headlines');
  const status = document.getElementById('headline-status');
  const formatter = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London'
  });
  let signature;
  let loading = false;
  let timer;

  function readFeed(xml) {
    const channel = new DOMParser().parseFromString(xml, 'text/xml').querySelector('rss > channel');
    if (!channel) throw new Error('No RSS channel');
    const text = (element, tag) => element.querySelector(tag)?.textContent.trim() || '';
    return Array.from(channel.querySelectorAll('item'), item => {
      const title = text(item, 'title');
      const link = new URL(text(item, 'link'));
      if (!title || link.protocol !== 'https:' || !['www.bbc.co.uk', 'www.bbc.com'].includes(link.hostname)) {
        throw new Error('Unexpected headline or publisher');
      }
      return { title, link: link.href, published: text(item, 'pubDate') };
    });
  }

  function headlineItem(story) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    const copy = document.createElement('span');
    const title = document.createElement('strong');
    const arrow = document.createElement('span');
    link.className = 'news-link';
    link.href = story.link;
    link.target = '_blank';
    link.rel = 'noopener';
    title.textContent = story.title;
    copy.append(title);
    const published = new Date(story.published);
    if (Number.isFinite(published.getTime())) {
      const detail = document.createElement('small');
      const time = document.createElement('time');
      time.dateTime = published.toISOString();
      time.textContent = formatter.format(published);
      detail.append(time);
      copy.append(detail);
    }
    arrow.textContent = '↗';
    arrow.setAttribute('aria-hidden', 'true');
    link.append(copy, arrow);
    item.append(link);
    return item;
  }

  async function update() {
    if (document.hidden || loading) return;
    loading = true;
    try {
      const cacheSlot = Math.floor(Date.now() / refreshMs);
      const response = await fetch(`${feed}?slot=${cacheSlot}`, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error('Feed unavailable');
      const stories = readFeed(await response.text());
      if (!stories.length) throw new Error('No headlines');
      const nextSignature = JSON.stringify(stories);
      if (nextSignature !== signature) {
        list.replaceChildren(...stories.map(headlineItem));
        signature = nextSignature;
      }
      status.textContent = '';
    } catch {
      status.textContent = signature
        ? 'Showing the last headlines loaded. Checking again shortly.'
        : 'Headlines are temporarily unavailable. Open BBC Sport for the latest.';
    } finally {
      loading = false;
    }
  }

  function watch() {
    clearInterval(timer);
    if (document.hidden) return;
    update();
    timer = setInterval(update, refreshMs);
  }

  document.addEventListener('visibilitychange', watch);
  watch();
})();
