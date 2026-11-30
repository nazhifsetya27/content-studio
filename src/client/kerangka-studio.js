// Menu Kerangka: catatan reviewer per bagian (autosave 0,8 dtk sesudah berhenti mengetik), hook pilihan, dan ACC.
// Semua ke SQLite lewat /api/kerangka/<episode>/...; kerangka.json tidak pernah diubah dari halaman ini.
(() => {
  const root = document.querySelector('[data-kerangka]');
  if (!root) return;
  const base = `/api/kerangka/${encodeURIComponent(root.dataset.episode)}`;
  const status = document.getElementById('fl-status');
  const store = window.__STUDIO_DEMO__ ? 'browser (demo)' : 'SQLite';
  const say = (text, error = false) => { status.textContent = String(text).replace(/SQLite/g, store); status.dataset.error = String(error); };
  async function send(path, body) {
    const response = await fetch(base + path, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000)
    });
    const value = await response.json();
    if (!response.ok) throw Object.assign(new Error(value.error || `HTTP ${response.status}`), { status: response.status });
    return value;
  }

  // Catatan per bagian. Teks yang gagal tersimpan tetap ada di kotaknya; blur atau ketikan berikutnya mencoba lagi.
  const timers = new Map();
  for (const area of root.querySelectorAll('textarea[data-item]')) {
    const box = area.closest('[data-note]');
    const state = box.querySelector('.kr-note-st');
    let saved = area.value;
    const show = (text, error = false) => { state.textContent = String(text).replace(/SQLite/g, store); state.dataset.error = String(error); };
    async function save() {
      clearTimeout(timers.get(area));
      timers.delete(area);
      const value = area.value;
      if (value === saved) return;
      show('Menyimpan…');
      try {
        await send(`/notes/${encodeURIComponent(area.dataset.item)}`, { note: value, itemHash: area.dataset.hash });
        saved = value;
        box.classList.toggle('has-note', Boolean(value.trim()));
        box.classList.remove('stale');
        box.querySelector('.kr-warn')?.remove();
        show(value.trim() ? 'Tersimpan di SQLite' : 'Catatan dihapus');
      } catch (error) {
        show(error.status === 409 ? 'Kerangka sudah berubah. Salin catatanmu, lalu muat ulang halaman.' : `Gagal menyimpan: ${error.message}`, true);
      }
    }
    area.addEventListener('input', () => {
      clearTimeout(timers.get(area));
      timers.set(area, setTimeout(save, 800));
      show('Belum tersimpan…');
    });
    area.addEventListener('blur', () => { if (timers.has(area) || area.value !== saved) save(); });
  }
  addEventListener('beforeunload', event => { if (timers.size) { event.preventDefault(); event.returnValue = ''; } });

  // ACC kerangka.
  const acc = document.getElementById('kr-acc');
  const accText = document.getElementById('kr-acc-text');
  acc?.addEventListener('change', async () => {
    const want = acc.checked;
    say('Menyimpan ACC…');
    try {
      await send('/status', { acc: want });
      acc.closest('.kr-acc').classList.toggle('on', want);
      accText.textContent = want ? 'Kerangka di-ACC: boleh lanjut ke naskah' : 'Belum di-ACC: naskah belum boleh ditulis';
      document.getElementById('kr-acc-stale')?.remove();
      say(want ? 'ACC tersimpan di SQLite' : 'ACC dibatalkan · tersimpan di SQLite');
    } catch (error) {
      acc.checked = !want;
      say(`Gagal menyimpan ACC: ${error.message}`, true);
    }
  });

  // Hook pilihan (satu).
  for (const radio of root.querySelectorAll('input[name="kr-hook"]')) {
    radio.addEventListener('change', async () => {
      const previous = root.dataset.hook || '';
      const mark = id => {
        for (const card of root.querySelectorAll('.kr-hook')) card.classList.toggle('picked', card.dataset.id === id);
        for (const other of root.querySelectorAll('input[name="kr-hook"]')) other.checked = other.value === id;
      };
      mark(radio.value);
      say('Menyimpan hook pilihan…');
      try {
        await send('/status', { hook: radio.value });
        root.dataset.hook = radio.value;
        say(`Hook ${radio.value} dipilih · tersimpan di SQLite`);
      } catch (error) {
        mark(previous);
        say(`Gagal menyimpan: ${error.message}`, true);
      }
    });
  }
})();
