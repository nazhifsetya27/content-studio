// Catatan naskah per paragraf (menu Naskah, tab draf). Autosave ke SQLite lewat /api/script-notes/<episode>/<NN.n>.
// Paragraf ada di dokumen tengah; catatan tampil sebagai kartu di panel kanan (gaya Linear/Frame.io).
(() => {
  const root = document.querySelector('[data-script]');
  if (!root) return;
  const $ = id => document.getElementById(id);
  const episode = root.dataset.episode;
  const endpoint = `/api/script-notes/${encodeURIComponent(episode)}`;
  const scroller = $('sx-scroll');
  const listEl = $('sx-list');
  const status = $('sc-notes-st');
  const retry = $('sc-notes-retry');
  const copy = $('sc-notes-copy');
  const toggle = $('sx-panel-toggle');
  // Teks paragraf untuk kutipan di kartu & salinan: tanpa label lokasi, kode sumber, arahan visual, kepala kutipan.
  const plain = node => {
    const clone = node.cloneNode(true);
    for (const extra of clone.querySelectorAll('.sx-loc, .sx-refs, .sx-visual, .sx-qhead, details')) extra.remove();
    return clone.textContent.replace(/\s+/g, ' ').trim();
  };
  const paras = [...root.querySelectorAll('.sx-para[data-para]')].map(el => ({
    id: el.dataset.para, hash: el.dataset.hash, loc: el.dataset.loc || null, el, text: plain(el.querySelector('.sx-text'))
  }));
  const byId = new Map(paras.map(para => [para.id, para]));
  const saved = new Map();     // paraId → catatan dari SQLite {note, stale, updatedAt, paraText}
  const values = new Map();    // paraId → teks catatan saat ini (termasuk yang belum tersimpan)
  const pending = new Map();
  const states = new Map();    // paraId → status simpan per catatan
  let orphans = [], timer, saving = false, loaded = false;
  let focusId = null, editing = null, filter = 'all', loc = null, confirmDelete = null;
  const mobile = () => matchMedia('(max-width: 900px)').matches;

  async function request(path, options = {}) {
    const response = await fetch(path, { ...options, signal: AbortSignal.timeout(8000) });
    const value = await response.json();
    if (!response.ok) throw Object.assign(new Error(value.error || `HTTP ${response.status}`), { status: response.status });
    return value;
  }
  const store = window.__STUDIO_DEMO__ ? 'browser (demo)' : 'SQLite';
  function say(text, error = false) { status.textContent = String(text).replace(/SQLite/g, store); status.dataset.error = String(error); }
  const wib = iso => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map(x => [x.type, x.value]));
    return `${p.day} ${p.month} ${p.hour}:${p.minute}`;
  };
  const has = id => Boolean(values.get(id)?.trim());
  const stale = id => has(id) && saved.get(id)?.stale && values.get(id) === saved.get(id)?.note;
  const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };

  // ── tampilan ──
  function marks() {
    let filled = 0;
    for (const para of paras) {
      const on = has(para.id);
      if (on) filled++;
      para.el.classList.toggle('has-note', on);
      para.el.classList.toggle('stale', Boolean(stale(para.id)));
      para.el.classList.toggle('focus', para.id === focusId);
    }
    const staleCount = paras.filter(para => stale(para.id)).length;
    $('sc-notes-filled').textContent = String(filled);
    $('sx-tab-count').textContent = String(filled);
    $('sx-n-all').textContent = String(filled);
    $('sx-n-stale').textContent = String(staleCount);
    for (const counter of root.querySelectorAll('[data-toc-count]')) {
      const n = paras.filter(para => para.id.startsWith(`${counter.dataset.tocCount}.`) && has(para.id)).length;
      counter.textContent = n ? String(n) : '';
    }
  }
  function card(para) {
    const id = para.id, note = saved.get(id), isEditing = editing === id;
    const node = el('div', `sx-card${isEditing ? ' sx-editor active' : id === focusId ? ' active' : ''}`);
    node.dataset.para = id;
    const head = el('div', 'sx-card-head');
    head.append(el('span', 'sx-cid', `¶${id}`));
    if (para.loc) { const chip = el('span', 'sx-loc', para.loc); chip.style.setProperty('--c', getComputedStyle(para.el.querySelector('.sx-loc') || para.el).getPropertyValue('--c')); head.append(chip); }
    const state = states.get(id);
    const when = el('span', `sx-when${state === 'gagal' ? ' err' : ''}`, state || (note?.updatedAt && values.get(id) === note.note ? wib(note.updatedAt) : has(id) ? 'belum tersimpan…' : 'catatan baru'));
    head.append(when);
    node.append(head, el('div', 'sx-ex', para.text));
    if (isEditing) {
      const area = el('textarea');
      area.value = values.get(id) || '';
      area.maxLength = 10000;
      area.placeholder = 'Catatan untuk paragraf ini…';
      area.setAttribute('aria-label', `Catatan ¶${id}`);
      area.dataset.para = id;
      area.oninput = () => {
        values.set(id, area.value);
        pending.set(id, area.value);
        states.set(id, 'belum tersimpan…');
        when.textContent = 'belum tersimpan…';
        say('Belum tersimpan…');
        marks();
        clearTimeout(timer);
        timer = setTimeout(save, 500);
      };
      const foot = el('div', 'sx-estate');
      foot.append(el('span', '', 'Tersimpan otomatis'), el('span', '', 'Esc selesai'));
      node.append(area, foot);
      return node;
    }
    node.append(el('div', 'sx-note-text', values.get(id)));
    if (stale(id)) {
      const warn = el('div', 'sx-warn');
      const old = el('div', 'sx-old', note.paraText || '');
      old.hidden = true;
      const show = el('button', '', 'Teks lama');
      show.type = 'button';
      show.onclick = event => { event.stopPropagation(); old.hidden = !old.hidden; };
      warn.append(el('span', '', '⚠ Paragraf sudah berubah'), show);
      node.append(warn, old);
    }
    const actions = el('div', 'sx-actions');
    const edit = el('button', '', 'Edit'); edit.type = 'button';
    edit.onclick = event => { event.stopPropagation(); open(id); };
    const del = el('button', confirmDelete === id ? 'confirm' : '', confirmDelete === id ? 'Yakin hapus?' : 'Hapus'); del.type = 'button';
    del.onclick = event => {
      event.stopPropagation();
      if (confirmDelete !== id) { confirmDelete = id; renderList(); setTimeout(() => { if (confirmDelete === id) { confirmDelete = null; renderList(); } }, 3000); return; }
      confirmDelete = null;
      values.set(id, ''); pending.set(id, ''); marks(); renderList(); save();
    };
    actions.append(edit, del);
    node.append(actions);
    node.onclick = () => focus(id, { scroll: true });
    return node;
  }
  function renderList() {
    if (!loaded) return;
    let ids = paras.filter(para => has(para.id) || para.id === editing).map(para => para.id);
    if (filter === 'stale') ids = ids.filter(id => stale(id) || id === editing);
    listEl.replaceChildren();
    if (!ids.length) {
      const empty = el('p', 'sx-empty');
      empty.append(el('b', '', filter === 'stale' ? 'Tidak ada catatan basi' : 'Belum ada catatan'), 'Pilih paragraf lalu tekan C, atau klik ikon catatan di kanan paragraf.');
      listEl.append(empty);
    } else for (const id of ids) listEl.append(card(byId.get(id)));
    if (orphans.length && filter === 'all') {
      listEl.append(el('div', 'sx-group', `Paragraf sudah tidak ada · ${orphans.length}`));
      for (const note of orphans) {
        const node = el('div', 'sx-card orphan');
        const head = el('div', 'sx-card-head');
        head.append(el('span', 'sx-cid', `¶${note.paraId}`), el('span', 'sx-when', wib(note.updatedAt)));
        node.append(head, el('div', 'sx-ex', note.paraText), el('div', 'sx-note-text', note.note));
        listEl.append(node);
      }
    }
    const area = listEl.querySelector('textarea');
    if (area && document.activeElement !== area) { area.focus({ preventScroll: true }); area.setSelectionRange(area.value.length, area.value.length); }
    (listEl.querySelector('.sx-card.active') || null)?.scrollIntoView({ block: 'nearest' });
  }

  // ── fokus & edit ──
  function setPanel(open) {
    root.classList.toggle('nopanel', !open);
    toggle?.setAttribute('aria-pressed', String(open));
  }
  function setTab(name) {
    for (const button of root.querySelectorAll('[data-sx-tab]')) button.setAttribute('aria-selected', String(button.dataset.sxTab === name));
    $('sx-pane-notes').hidden = name !== 'notes';
    $('sx-pane-toc').hidden = name !== 'toc';
  }
  function focus(id, { scroll = false } = {}) {
    focusId = id;
    if (editing && editing !== id) closeEditor(false);
    marks();
    if (scroll) byId.get(id)?.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    renderList();
  }
  function open(id) {
    if (!loaded) return;
    focusId = id; editing = id; filter = 'all';
    for (const button of root.querySelectorAll('[data-sx-filter]')) button.setAttribute('aria-pressed', String(button.dataset.sxFilter === 'all'));
    setTab('notes');
    setPanel(true);
    marks(); renderList();
  }
  function closeEditor(rerender = true, refocus = false) {
    if (!editing) return;
    const id = editing;
    editing = null;
    if (pending.has(id)) save();
    if (rerender) renderList();
    if (refocus) byId.get(id)?.el.focus({ preventScroll: true });
  }

  // ── simpan ──
  async function save() {
    clearTimeout(timer);
    if (saving || !loaded || !pending.size) return;
    saving = true;
    retry.hidden = true;
    say('Menyimpan ke SQLite…');
    try {
      while (pending.size) {
        const [id, note] = pending.entries().next().value;
        const value = await request(`${endpoint}/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note, paraHash: byId.get(id).hash }), keepalive: true });
        // Ketikan yang datang selama request berlangsung jangan tertimpa respons lama.
        if (pending.get(id) === note) {
          pending.delete(id);
          if (value.note) saved.set(id, { ...(saved.get(id) || {}), note: value.note, stale: false, updatedAt: value.updatedAt, paraText: byId.get(id).text });
          else saved.delete(id);
          states.delete(id);
        }
      }
      say('Semua catatan tersimpan di SQLite.');
    } catch (error) {
      for (const id of pending.keys()) states.set(id, 'gagal');
      say(error.status === 409 ? error.message : `Gagal menyimpan: ${error.message}. Catatan belum tersimpan; jangan tutup halaman.`, true);
      retry.hidden = false;
    } finally {
      saving = false;
      marks();
      if (!editing || !listEl.querySelector('textarea')) renderList();
      else for (const [id] of states) { const when = listEl.querySelector(`[data-para="${id}"] .sx-when`); if (when) when.textContent = states.get(id); }
      if (!pending.size && editing) { const when = listEl.querySelector(`.sx-card[data-para="${editing}"] .sx-when`); if (when) when.textContent = 'tersimpan'; }
    }
  }
  async function load() {
    retry.hidden = true;
    say('Memuat catatan dari SQLite…');
    try {
      const value = await request(endpoint);
      saved.clear(); values.clear();
      for (const note of value.notes) {
        if (note.orphan) continue;
        saved.set(note.paraId, note);
        values.set(note.paraId, note.note);
      }
      orphans = value.notes.filter(note => note.orphan);
      loaded = true;
      copy.disabled = false;
      marks(); renderList();
      const staleCount = paras.filter(para => stale(para.id)).length;
      say(`${values.size} catatan · tersimpan otomatis di SQLite${staleCount ? ` · ${staleCount} paragraf berubah` : ''}${orphans.length ? ` · ${orphans.length} catatan lama tanpa paragraf` : ''}`);
    } catch (error) {
      say(`Gagal memuat catatan: ${error.message}. Klik Coba lagi.`, true);
      listEl.replaceChildren(el('p', 'sx-empty', 'Catatan belum bisa dimuat.'));
      retry.hidden = false;
    }
  }

  // ── event ──
  copy.onclick = async () => {
    const lines = paras.filter(para => has(para.id)).map(para => `¶${para.id} — "${para.text.slice(0, 90)}${para.text.length > 90 ? '…' : ''}"\n→ ${values.get(para.id).trim()}`);
    try {
      await navigator.clipboard.writeText(lines.join('\n\n') || '(belum ada catatan)');
      copy.lastChild.textContent = 'Tersalin';
    } catch { copy.lastChild.textContent = 'Gagal menyalin'; }
    setTimeout(() => { copy.lastChild.textContent = 'Salin catatan'; }, 1600);
  };
  retry.onclick = () => loaded ? save() : load();
  toggle?.addEventListener('click', () => setPanel(root.classList.contains('nopanel')));
  root.querySelector('[data-sx-close]')?.addEventListener('click', () => { closeEditor(); setPanel(false); });
  for (const button of root.querySelectorAll('[data-sx-tab]')) button.onclick = () => setTab(button.dataset.sxTab);
  for (const button of root.querySelectorAll('[data-sx-filter]')) button.onclick = () => {
    filter = button.dataset.sxFilter;
    for (const other of root.querySelectorAll('[data-sx-filter]')) other.setAttribute('aria-pressed', String(other === button));
    renderList();
  };
  for (const button of root.querySelectorAll('.sx-locf')) button.onclick = () => {
    loc = loc === button.dataset.loc ? null : button.dataset.loc;
    for (const other of root.querySelectorAll('.sx-locf')) other.setAttribute('aria-pressed', String(other.dataset.loc === loc));
    for (const para of paras) para.el.classList.toggle('dim', Boolean(loc) && para.loc !== loc);
  };
  for (const link of root.querySelectorAll('.sx-toc a')) link.addEventListener('click', event => {
    event.preventDefault();
    const target = document.getElementById(link.getAttribute('href').slice(1));
    if (target?.tagName === 'DETAILS') target.open = true;
    target?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (mobile()) setPanel(false);
  });
  root.addEventListener('click', event => {
    const noteButton = event.target.closest('.sx-pnote');
    if (noteButton) { event.stopPropagation(); open(noteButton.dataset.note); return; }
    const para = event.target.closest('.sx-para');
    if (para && !event.target.closest('a, summary, details, button')) focus(para.dataset.para);
  });
  listEl.addEventListener('focusout', event => {
    if (!event.target.matches('textarea')) return;
    setTimeout(() => { if (!listEl.contains(document.activeElement) && editing === event.target.dataset.para) closeEditor(); }, 150);
  });
  addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector('.pal-back')) return;
    const target = event.target instanceof Element ? event.target : document.body;
    if (target.closest('textarea')) { if (event.key === 'Escape') { event.preventDefault(); closeEditor(true, true); } return; }
    if (target.closest('input, select, [contenteditable]')) return;
    const key = event.key.toLowerCase();
    const visible = paras.filter(para => !loc || para.loc === loc);
    if (key === 'j' || key === 'k') {
      event.preventDefault();
      const index = visible.findIndex(para => para.id === focusId);
      const next = index < 0 ? visible[0] : visible[Math.min(visible.length - 1, Math.max(0, index + (key === 'j' ? 1 : -1)))];
      if (next) focus(next.id, { scroll: true });
    } else if (key === 'c' && focusId) { event.preventDefault(); open(focusId); }
    else if (key === 'escape' && focusId) { focusId = null; marks(); renderList(); }
  });
  // Daftar isi: sorot bagian yang sedang terbaca.
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) for (const link of root.querySelectorAll('.sx-toc a')) link.classList.toggle('on', `s-${link.dataset.sec}` === entry.target.id);
  }, { root: scroller, rootMargin: '-10% 0px -80% 0px' });
  for (const section of root.querySelectorAll('.sx-sec, #s-appendix')) observer.observe(section);
  if (mobile()) setPanel(false);
  addEventListener('online', () => loaded ? save() : load());
  addEventListener('beforeunload', event => { if (pending.size) { event.preventDefault(); event.returnValue = ''; } });
  load();
})();
