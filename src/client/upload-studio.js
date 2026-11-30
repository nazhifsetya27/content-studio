// Menu Upload YouTube: salin teks/path dan centang langkah ke SQLite. Tidak meng-upload apa pun.
(() => {
  const root = document.querySelector('[data-upload]');
  if (!root) return;
  const episode = root.dataset.episode;
  const status = document.getElementById('fl-status');
  const count = document.getElementById('up-count');
  const steps = [...root.querySelectorAll('.up-step')];

  const store = window.__STUDIO_DEMO__ ? 'browser (demo)' : 'SQLite';
  function message(text, error = false) {
    status.textContent = String(text).replace(/SQLite/g, store);
    status.dataset.error = String(error);
  }
  function refresh() {
    const done = steps.filter(step => step.querySelector('input').checked).length;
    count.textContent = `${done} / ${steps.length} langkah selesai`;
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
  });

  async function save(step, box) {
    const done = box.checked;
    step.classList.toggle('done', done);
    refresh();
    message('Menyimpan ke SQLite…');
    try {
      const response = await fetch(`/api/upload/${encodeURIComponent(episode)}/progress/${step.dataset.step}`, {
        method: 'PUT', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ done }), signal: AbortSignal.timeout(8000)
      });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || `HTTP ${response.status}`);
      message(`Langkah ${step.querySelector('.up-no').textContent} ${done ? 'selesai' : 'dibuka lagi'} · tersimpan di SQLite`);
    } catch (error) {
      box.checked = !done;
      step.classList.toggle('done', !done);
      refresh();
      message(`Gagal menyimpan: ${error.message}`, true);
    }
  }
  for (const step of steps) {
    const box = step.querySelector('input');
    box.addEventListener('change', () => save(step, box));
  }
  refresh();
})();
