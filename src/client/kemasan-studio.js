// Menu Kemasan: pilih satu opsi thumbnail, simpan ke SQLite (PUT /api/kemasan/<ep>/pick). Tidak mengubah scenes.json;
// agen yang menyalin pilihan ke thumbnail.pick.
(() => {
  const root = document.querySelector('[data-kemasan]');
  if (!root) return;
  const episode = root.dataset.episode;
  const status = document.getElementById('fl-status');
  const label = document.getElementById('km-pick-text');
  const cards = [...root.querySelectorAll('.km-card')];
  let saved = cards.find(card => card.classList.contains('picked'))?.dataset.key || null;

  const store = window.__STUDIO_DEMO__ ? 'browser (demo)' : 'SQLite';
  function message(text, error = false) {
    status.textContent = String(text).replace(/SQLite/g, store);
    status.dataset.error = String(error);
  }
  function show(key) {
    for (const card of cards) {
      card.classList.toggle('picked', card.dataset.key === key);
      card.querySelector('input').checked = card.dataset.key === key;
    }
    label.textContent = key ? `Pilihan: ${key}` : 'Belum dipilih';
  }

  root.addEventListener('change', async event => {
    const input = event.target.closest('input[name="km-pick"]');
    if (!input) return;
    const key = input.value;
    show(key);
    message('Menyimpan ke SQLite…');
    try {
      const response = await fetch(`/api/kemasan/${encodeURIComponent(episode)}/pick`, {
        method: 'PUT', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ thumb: key }), signal: AbortSignal.timeout(8000)
      });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || `HTTP ${response.status}`);
      saved = key;
      message(`Thumbnail ${key} dipilih · tersimpan di SQLite`);
    } catch (error) {
      show(saved);
      message(`Gagal menyimpan: ${error.message}`, true);
    }
  });
})();
