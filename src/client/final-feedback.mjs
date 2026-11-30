import { parseTimestamp, formatTimestamp } from './final-feedback-utils.mjs';

// Review video final ala Frame.io: timeline bab + penanda catatan, kolom catatan di bawah video, panel kanan
// (render ini / arsip). Simpan eksplisit ke SQLite dengan UUID stabil supaya retry tidak menggandakan catatan.
const root = document.querySelector('[data-final-review]');
if (root) {
  const $ = id => document.getElementById(id);
  const video = $('final-video');
  const form = $('fn-form');
  const fields = $('fn-fields');
  const time = $('fn-time');
  const text = $('fn-text');
  const capture = $('fn-capture');
  const saveButton = $('fn-save');
  const cancel = $('fn-cancel');
  const retry = $('fn-retry');
  const status = $('fn-status');
  const list = $('fn-list');
  const historyList = $('fn-history-list');
  const box = $('fx-video');
  const timeline = $('fx-timeline');
  const track = $('fx-track');
  const marks = $('fx-marks');
  const head = $('fx-head');
  const endpoint = `/api/final-reviews/${encodeURIComponent(root.dataset.episode)}/notes`;
  const videoVersion = root.dataset.videoVersion;
  let chapters = [];
  try { chapters = JSON.parse(root.dataset.chapters || '[]'); } catch {}
  let notes = [], history = [], loaded = false, busy = false, dirty = false;
  let editId = null, pendingId = null, tab = 'current', hot = null, frame = 0;

  const store = window.__STUDIO_DEMO__ ? 'browser (demo)' : 'SQLite';
  function message(value, error = false) {
    status.textContent = String(value).replace(/SQLite/g, store);
    status.dataset.error = String(error);
  }
  function controls() {
    fields.disabled = !loaded || busy;
    capture.disabled = video.readyState < 1 || busy || !loaded;
    for (const button of document.querySelectorAll('.fn-edit, .fn-done input')) button.disabled = busy;
  }
  async function request(path, options = {}) {
    const response = await fetch(path, { ...options, signal: AbortSignal.timeout(8000) });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || `HTTP ${response.status}`);
    return value;
  }
  const duration = () => Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null;
  const follow = () => !dirty && !editId && document.activeElement !== time;
  function grow() { text.style.height = 'auto'; text.style.height = `${Math.min(text.scrollHeight, 180)}px`; }
  function resetDraft() {
    editId = pendingId = null;
    dirty = false;
    text.value = '';
    grow();
    time.value = formatTimestamp(video.currentTime * 1000);
    time.removeAttribute('aria-invalid');
    saveButton.textContent = 'Simpan';
    cancel.hidden = retry.hidden = true;
    renderLists();
  }
  function jump(note, previous) {
    if (video.readyState < 1 || !duration()) return message('Tunggu video selesai memuat metadata.', true);
    video.pause();
    video.currentTime = Math.min(note.positionMs / 1000, video.duration);
    if (previous) message('Catatan render sebelumnya: timestamp mungkin berbeda dari video saat ini.');
  }
  const sorted = entries => [...entries].sort((a, b) => a.positionMs - b.positionMs || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

  function renderItems(target, entries, previous = false) {
    target.replaceChildren();
    for (const note of sorted(entries)) {
      const row = document.createElement('li');
      row.className = `fn-note${note.resolvedAt ? ' resolved' : ''}${note.id === editId ? ' editing' : ''}${note.id === hot ? ' active' : ''}`;
      row.dataset.noteId = note.id;
      row.onclick = event => { if (!event.target.closest('button, label, input')) jump(note, previous); };
      const top = document.createElement('div'); top.className = 'fn-note-head';
      const stamp = document.createElement('button');
      stamp.type = 'button'; stamp.className = 'fn-stamp';
      stamp.textContent = formatTimestamp(note.positionMs);
      stamp.setAttribute('aria-label', `Lompat ke ${stamp.textContent}`);
      stamp.onclick = () => jump(note, previous);
      const date = document.createElement('small');
      date.textContent = new Date(note.updatedAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
      top.append(stamp, date);
      const body = document.createElement('p'); body.textContent = note.note;
      row.append(top, body);
      if (!previous) {
        const actions = document.createElement('div'); actions.className = 'fn-note-actions';
        const done = document.createElement('label'); done.className = 'fn-done';
        const check = document.createElement('input'); check.type = 'checkbox'; check.checked = Boolean(note.resolvedAt);
        check.onchange = () => resolve(note, check);
        done.append(check, ' Sudah diperbaiki');
        const edit = document.createElement('button');
        edit.type = 'button'; edit.className = 'fn-edit'; edit.textContent = 'Edit';
        edit.onclick = () => {
          if (dirty || busy) return message('Simpan atau batalkan draft yang sedang ditulis terlebih dahulu.', true);
          editId = note.id; pendingId = null;
          text.value = note.note; time.value = formatTimestamp(note.positionMs); grow();
          saveButton.textContent = 'Simpan perubahan'; cancel.hidden = false;
          message('Mengedit catatan. Timestamp juga dapat diubah.');
          renderLists();
          text.focus();
        };
        actions.append(done, edit);
        row.append(actions);
      }
      target.append(row);
    }
  }
  function renderLists() {
    renderItems(list, notes);
    renderItems(historyList, history, true);
    renderMarks();
    controls();
  }
  function render() {
    const open = notes.filter(note => !note.resolvedAt).length;
    $('fn-count').textContent = notes.length && open !== notes.length ? `${open}/${notes.length}` : String(notes.length);
    $('fn-empty').hidden = notes.length !== 0;
    $('fn-tab-history').hidden = history.length === 0;
    $('fn-history-count').textContent = String(history.length);
    if (!history.length && tab === 'history') setTab('current');
    renderLists();
  }
  function setTab(next) {
    tab = next;
    for (const [key, id] of [['current', 'fn-tab-current'], ['history', 'fn-tab-history']]) {
      $(id).setAttribute('aria-selected', String(key === tab));
      $(key === 'current' ? 'fn-pane-current' : 'fn-pane-history').hidden = key !== tab;
    }
    hot = null;
    renderMarks();
  }
  $('fn-tab-current').onclick = () => setTab('current');
  $('fn-tab-history').onclick = () => setTab('history');

  async function load() {
    retry.hidden = true;
    message('Memuat catatan dari SQLite…');
    try {
      const value = await request(`${endpoint}?videoVersion=${encodeURIComponent(videoVersion)}`);
      notes = value.notes; history = value.previousNotes;
      loaded = true; render();
      message('Catatan tersimpan di SQLite. Putar video, lalu tulis catatan di titik yang perlu diperbaiki.');
    } catch (error) {
      message(`Gagal memuat catatan: ${error.message}`, true);
      retry.hidden = false;
    }
  }
  async function save() {
    if (!loaded || busy) return;
    retry.hidden = true;
    const positionMs = parseTimestamp(time.value);
    if (positionMs === null) { time.setAttribute('aria-invalid', 'true'); return message('Timestamp tidak valid. Gunakan MM:SS atau HH:MM:SS, opsional .milidetik.', true); }
    if (!duration()) return message('Video belum siap. Tunggu metadata video sebelum menyimpan.', true);
    if (positionMs > Math.ceil(video.duration * 1000)) { time.setAttribute('aria-invalid', 'true'); return message('Timestamp tidak boleh melewati akhir video.', true); }
    if (!text.value.trim()) return message('Isi catatan terlebih dahulu.', true);
    time.removeAttribute('aria-invalid');
    const id = editId || pendingId || (pendingId = crypto.randomUUID());
    const payload = { videoVersion, positionMs, note: text.value };
    busy = true; controls(); message('Menyimpan catatan ke SQLite…');
    try {
      const value = await request(`${endpoint}/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), keepalive: true });
      notes = notes.filter(note => note.id !== value.note.id).concat(value.note);
      resetDraft(); render();
      text.blur();
      message(`Tersimpan di SQLite pada ${formatTimestamp(value.note.positionMs)}.`);
    } catch (error) {
      // ID draft dipertahankan: retry request yang responsnya hilang tidak membuat duplikat.
      dirty = true; retry.hidden = false;
      message(`Gagal menyimpan: ${error.message} Draft belum dibuang; jangan tutup halaman.`, true);
    } finally { busy = false; controls(); }
  }
  // Centang "sudah diperbaiki": PUT ulang catatan yang sama (UUID-nya) dengan resolved; isi catatan tidak berubah.
  async function resolve(note, check) {
    if (busy) { check.checked = !check.checked; return; }
    busy = true; controls();
    try {
      const value = await request(`${endpoint}/${note.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ videoVersion, positionMs: note.positionMs, note: note.note, resolved: check.checked }) });
      notes = notes.filter(item => item.id !== value.note.id).concat(value.note);
      busy = false; render();
      message(check.checked ? `Catatan ${formatTimestamp(note.positionMs)} ditandai sudah diperbaiki.` : `Tanda diperbaiki di ${formatTimestamp(note.positionMs)} dibatalkan.`);
    } catch (error) {
      check.checked = !check.checked;
      message(`Gagal menyimpan tanda diperbaiki: ${error.message}`, true);
    } finally { busy = false; controls(); }
  }
  form.addEventListener('submit', event => { event.preventDefault(); save(); });
  for (const field of [time, text]) field.addEventListener('input', () => { dirty = true; cancel.hidden = false; });
  text.addEventListener('input', grow);
  text.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); form.requestSubmit(); }
    else if (event.key === 'Escape' && !dirty) text.blur();
  });
  // Fokus ke kolom catatan = mulai menulis di titik ini: video dijeda dan timestamp dikunci (seperti Frame.io).
  text.addEventListener('focus', () => {
    if (dirty || editId) return;
    video.pause();
    time.value = formatTimestamp(video.currentTime * 1000);
  });
  capture.onclick = () => {
    video.pause(); time.value = formatTimestamp(video.currentTime * 1000);
    dirty = true; cancel.hidden = false;
    message(`Timestamp diambil: ${time.value}. Video dijeda.`);
    text.focus();
  };
  cancel.onclick = () => { resetDraft(); message('Draft dibatalkan. Catatan yang sudah tersimpan tetap utuh.'); };
  retry.onclick = () => loaded ? save() : load();
  video.addEventListener('loadedmetadata', () => { controls(); setupTimeline(); });
  addEventListener('beforeunload', event => {
    if (dirty || busy) { event.preventDefault(); event.returnValue = ''; }
  });
  $('fn-version').textContent = new Date(Number(videoVersion)).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

  // ── Timeline & kontrol custom. Tanpa metadata (atau tanpa JS) kontrol bawaan <video controls> tetap dipakai. ──
  let segments = [];
  const chapterAt = seconds => [...segments].reverse().find(segment => seconds >= segment.t);
  function setupTimeline() {
    const total = duration();
    if (!total || !timeline.hidden) return;
    video.controls = false;
    box.classList.add('custom');
    timeline.hidden = false;
    $('fx-controls').hidden = false;
    const source = chapters.filter(item => item.t < total).length ? chapters.filter(item => item.t < total) : [{ t: 0, title: '' }];
    segments = source.map((item, index) => ({ ...item, end: source[index + 1]?.t ?? total }));
    track.replaceChildren(...segments.map((segment, index) => {
      const el = document.createElement('div');
      el.className = 'fx-seg';
      el.style.left = `calc(${segment.t / total * 100}% + ${index ? 1.5 : 0}px)`;
      el.style.width = `calc(${(segment.end - segment.t) / total * 100}% - ${index ? 1.5 : 0}px)`;
      el.append(document.createElement('i'));
      return el;
    }));
    renderMarks();
    sync();
  }
  function renderMarks() {
    const total = duration();
    if (!total || timeline.hidden) return;
    const shown = tab === 'history' ? history : notes;
    marks.replaceChildren(...sorted(shown).map(note => {
      const mark = document.createElement('button');
      mark.type = 'button';
      mark.className = `fx-mark${tab === 'history' ? ' arch' : ''}${note.resolvedAt ? ' done' : ''}${note.id === hot ? ' hot' : ''}`;
      mark.dataset.noteId = note.id;
      mark.style.left = `${Math.min(100, note.positionMs / 10 / total)}%`;
      mark.title = `${formatTimestamp(note.positionMs)} · ${note.note.slice(0, 90)}`;
      mark.setAttribute('aria-label', `Catatan di ${formatTimestamp(note.positionMs)}`);
      mark.onclick = event => { event.stopPropagation(); jump(note, tab === 'history'); };
      return mark;
    }));
  }
  function sync() {
    const total = duration();
    if (!total || timeline.hidden) return;
    const now = video.currentTime;
    head.style.left = `${now / total * 100}%`;
    segments.forEach((segment, index) => {
      const fill = Math.min(1, Math.max(0, (now - segment.t) / (segment.end - segment.t)));
      track.children[index].firstChild.style.width = `${fill * 100}%`;
    });
    $('fx-time').innerHTML = `${formatTimestamp(now * 1000).replace(/\.\d+$/, '')} <span>/ ${formatTimestamp(total * 1000).replace(/\.\d+$/, '')}</span>`;
    $('fx-chap').textContent = chapterAt(now)?.title || '';
    if (follow()) time.value = formatTimestamp(Math.round(now * 10) * 100);
    // Catatan terdekat yang baru dilewati playhead disorot di panel dan di timeline.
    const shown = sorted(tab === 'history' ? history : notes);
    const near = shown.filter(note => note.positionMs <= now * 1000 + 250 && now * 1000 - note.positionMs < 4000).pop();
    if ((near?.id || null) !== hot) {
      hot = near?.id || null;
      for (const row of document.querySelectorAll('.fn-note')) row.classList.toggle('active', row.dataset.noteId === hot);
      for (const mark of marks.children) mark.classList.toggle('hot', mark.dataset.noteId === hot);
      if (hot) document.querySelector(`#${tab === 'history' ? 'fn-history-list' : 'fn-list'} [data-note-id="${hot}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
  const loop = () => { sync(); frame = video.paused ? 0 : requestAnimationFrame(loop); };
  const toggle = () => video.paused ? video.play() : video.pause();
  video.addEventListener('play', () => { box.classList.remove('paused'); $('fx-play').innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5v9M11 3.5v9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'; $('fx-play').setAttribute('aria-label', 'Jeda (Spasi)'); cancelAnimationFrame(frame); loop(); });
  video.addEventListener('pause', () => { box.classList.add('paused'); $('fx-play').innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5v9l7.5-4.5z" fill="currentColor"/></svg>'; $('fx-play').setAttribute('aria-label', 'Putar (Spasi)'); sync(); });
  video.addEventListener('seeked', sync);
  video.addEventListener('timeupdate', () => { if (video.paused) sync(); });
  video.addEventListener('click', () => { if (!video.controls) toggle(); });
  box.classList.add('paused');
  $('fx-play').onclick = toggle;
  $('fx-speed').onclick = event => {
    const rates = [1, 1.25, 1.5, 2];
    video.playbackRate = rates[(rates.indexOf(video.playbackRate) + 1) % rates.length];
    event.currentTarget.textContent = `${video.playbackRate}×`;
  };
  $('fx-mute').onclick = event => { video.muted = !video.muted; event.currentTarget.style.opacity = video.muted ? .45 : 1; event.currentTarget.setAttribute('aria-label', video.muted ? 'Bunyikan' : 'Bisukan'); };
  $('fx-full').onclick = () => box.requestFullscreen?.();
  let dragging = false, tip = null;
  const at = event => { const rect = timeline.getBoundingClientRect(); return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) * (duration() || 0); };
  timeline.addEventListener('pointerdown', event => {
    if (event.target.closest('.fx-mark')) return;
    dragging = true; timeline.setPointerCapture(event.pointerId); video.currentTime = at(event);
  });
  timeline.addEventListener('pointermove', event => {
    if (dragging) video.currentTime = at(event);
    if (event.target.closest('.fx-mark')) { tip?.remove(); return; }
    const seconds = at(event);
    tip ||= Object.assign(document.createElement('div'), { className: 'fx-tip' });
    tip.innerHTML = '';
    const stampEl = document.createElement('b'); stampEl.textContent = formatTimestamp(seconds * 1000).replace(/\.\d+$/, '');
    tip.append(stampEl, chapterAt(seconds)?.title || '');
    tip.style.left = `${seconds / (duration() || 1) * 100}%`;
    timeline.append(tip);
  });
  timeline.addEventListener('pointerup', () => { dragging = false; });
  timeline.addEventListener('pointerleave', () => tip?.remove());

  // Shortcut ala Frame.io; tidak aktif saat mengetik atau saat fokus di tombol/tab (Spasi = klik tombol).
  addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector('.pal-back')) return;
    const target = event.target instanceof Element ? event.target : document.body;
    if (target.closest('input, textarea, select, button, [role="tab"], [contenteditable], a')) return;
    const key = event.key.toLowerCase();
    const step = seconds => { video.currentTime = Math.min(duration() || 0, Math.max(0, video.currentTime + seconds)); };
    if (key === ' ' || key === 'k') { event.preventDefault(); toggle(); }
    else if (key === 'j') step(-5);
    else if (key === 'l') step(5);
    else if (key === 'arrowleft') { event.preventDefault(); step(-1); }
    else if (key === 'arrowright') { event.preventDefault(); step(1); }
    else if (key === 'c' && loaded) { event.preventDefault(); text.focus(); }
  });
  if (video.readyState >= 1) setupTimeline();
  load();
}
