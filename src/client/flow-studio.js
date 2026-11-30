// Menu Klip Flow: salin prompt/path dan centang progres ke SQLite. Tidak memicu generate atau render.
(() => {
  const root = document.querySelector('[data-flow]');
  if (!root) return;
  const episode = root.dataset.episode;
  const status = document.getElementById('fl-status');
  const count = document.getElementById('fl-count');
  const clips = [...root.querySelectorAll('.fl-clip')];

  const store = window.__STUDIO_DEMO__ ? 'browser (demo)' : 'SQLite';
  function message(text, error = false) {
    status.textContent = String(text).replace(/SQLite/g, store);
    status.dataset.error = String(error);
  }
  function refresh() {
    const done = clips.filter(clip => clip.querySelector('input').checked).length;
    count.textContent = `${done} / ${clips.length} klip selesai`;
  }

  async function copy(button) {
    const text = button.dataset.copy;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    button.textContent = 'Tersalin ✓';
    setTimeout(() => { button.textContent = button.dataset.label; }, 1500);
  }
  root.addEventListener('click', event => {
    const button = event.target.closest('.fl-copy');
    if (button) copy(button);
    const filter = event.target.closest('[data-filter]');
    if (filter) {
      for (const item of root.querySelectorAll('[data-filter]')) item.setAttribute('aria-pressed', String(item === filter));
      root.classList.toggle('only-todo', filter.dataset.filter === 'todo');
    }
  });

  async function save(clip, box) {
    const done = box.checked;
    clip.classList.toggle('done', done);
    refresh();
    message('Menyimpan ke SQLite…');
    try {
      const response = await fetch(`/api/flow/${encodeURIComponent(episode)}/progress/${clip.dataset.nn}`, {
        method: 'PUT', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ done, promptHash: clip.dataset.hash }), signal: AbortSignal.timeout(8000)
      });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || `HTTP ${response.status}`);
      message(`Adegan ${clip.dataset.nn} ${done ? 'selesai' : 'dibuka lagi'} · tersimpan di SQLite`);
    } catch (error) {
      box.checked = !done;
      clip.classList.toggle('done', !done);
      refresh();
      message(`Gagal menyimpan adegan ${clip.dataset.nn}: ${error.message}`, true);
    }
  }
  for (const clip of clips) {
    const box = clip.querySelector('input');
    box.addEventListener('change', () => save(clip, box));
  }
  refresh();
})();
