// Persistensi review. Audio/storyboard tetap dikendalikan oleh halaman hasil generator.
(() => {
  const rows = [...document.querySelectorAll('.sc')];
  const status = document.getElementById('st');
  const copy = document.getElementById('cp');
  const retry = document.createElement('button');
  retry.textContent = 'Coba lagi';
  retry.hidden = true;
  document.querySelector('.bar').append(retry);
  const store = window.__STUDIO_DEMO__ ? 'browser (demo)' : 'SQLite';
  const setStatus = text => { status.textContent = String(text).replace(/SQLite/g, store); };
  status.setAttribute('role', 'status');
  // Tema Content Studio (hitam + ungu) menimpa variabel warna halaman generator; HP: input >=16px supaya iOS tidak
  // auto-zoom, tombol cukup besar untuk jari. Halaman generator sendiri tidak diubah.
  const mobile = document.createElement('style');
  mobile.textContent = ':root:root{color-scheme:dark;--bg:#0b0b0c;--fg:#ededef;--mut:#7d7d86;--line:#222226;--acc:#8585ff;--hi:rgba(133,133,255,.12);--card:#141416}'
    + '*{scrollbar-width:thin;scrollbar-color:#2f2f35 transparent}'
    + '@media(max-width:760px){textarea{font-size:16px!important;min-height:44px}button{min-height:40px;padding-left:12px;padding-right:12px}}';
  document.head?.append(mobile);
  const fields = new Map(rows.map(row => [row.dataset.id, row.querySelector('textarea')]));
  for (const [id, field] of fields) {
    field.disabled = true;
    field.maxLength = 10000;
    field.setAttribute?.('aria-label', `Catatan untuk adegan ${id}`);
  }
  copy.disabled = true;
  if (location.protocol === 'file:') {
    status.textContent = 'Buka lewat http://127.0.0.1:4173 agar catatan tersimpan di SQLite.';
    return;
  }
  const match = K.match(/^(?:studio|povu)-(.+)-review-suara-r(\d+)$/);
  if (!match) { status.textContent = 'Identitas review tidak valid.'; return; }
  const endpoint = `/api/reviews/${encodeURIComponent(match[1])}/${match[2]}/notes`;
  const pending = new Map();
  let timer, saving = false, loaded = false;
  async function request(path, options = {}) {
    const response = await fetch(path, { ...options, signal: AbortSignal.timeout(8000) });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || `HTTP ${response.status}`);
    return value;
  }
  async function save() {
    clearTimeout(timer);
    if (saving || !loaded || !pending.size) return;
    saving = true;
    retry.hidden = true;
    setStatus('Menyimpan ke SQLite…');
    try {
      while (pending.size) {
        const [id, note] = pending.entries().next().value;
        await request(`${endpoint}/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note }), keepalive: true });
        // Ketikan yang datang selama request berlangsung jangan tertimpa respons lama.
        if (pending.get(id) === note) pending.delete(id);
      }
      setStatus('Tersimpan di SQLite · Klik waktu untuk lompat.');
    } catch (error) {
      setStatus(`Gagal menyimpan: ${error.message}. Catatan belum tersimpan; jangan tutup halaman.`);
      retry.hidden = false;
    } finally { saving = false; }
  }
  async function load() {
    retry.hidden = true;
    setStatus('Memuat catatan dari SQLite…');
    try {
      const value = await request(endpoint);
      for (const [id, field] of fields) {
        field.value = value.notes[id] || '';
        field.disabled = false;
        field.oninput = () => {
          pending.set(id, field.value);
          setStatus('Belum tersimpan…');
          clearTimeout(timer);
          timer = setTimeout(save, 350);
        };
        field.onblur = save;
      }
      loaded = true;
      copy.disabled = false;
      setStatus('Catatan tersimpan otomatis di SQLite · Klik waktu untuk lompat.');
    } catch (error) {
      status.textContent = `Gagal memuat catatan: ${error.message}. Klik Coba lagi.`;
      retry.hidden = false;
    }
  }
  retry.onclick = () => loaded ? save() : load();
  addEventListener('online', () => loaded ? save() : load());
  addEventListener('beforeunload', event => {
    if (pending.size) { event.preventDefault(); event.returnValue = ''; }
  });
  addEventListener('pagehide', save);
  copy.onclick = async () => {
    const notes = [...fields].filter(([, field]) => field.value.trim());
    const text = notes.map(([id, field]) => `Adegan ${id}: ${field.value.trim()}`).join('\n');
    try {
      await navigator.clipboard.writeText(text || '(belum ada catatan)');
      status.textContent = `Tersalin: ${notes.length} catatan${pending.size ? ' · Masih ada catatan belum tersimpan.' : ''}`;
    } catch { status.textContent = 'Gagal menyalin. Catatan tetap ada di halaman.'; }
  };
  load();
})();
