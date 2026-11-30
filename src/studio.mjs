// Shell review lintas episode. Tidak menjalankan generation/render atau mengubah aset.
// Gaya: kerangka ala Linear (sidebar ringkas, ⌘K) + review video ala Frame.io; CSS di studio.css / final-feedback.css.
import { renderMarkdown, scriptBlocks, inline } from './markdown.mjs';

const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const label = id => id.replace(/-/g, ' ');
// Nama episode untuk tampilan: kata tanpa vokal dianggap singkatan (umkm → UMKM), sisanya huruf awal kapital.
const episodeName = id => (id.match(/^\d+-(.+)$/)?.[1] || id).split('-').map(word => /[aiueo]/i.test(word) ? word[0].toUpperCase() + word.slice(1) : word.toUpperCase()).join(' ');
const episodeNumber = id => { const number = id.match(/^(\d+)-/)?.[1]; return number ? String(Number(number)).padStart(2, '0') : 'EP'; };
const icon = (path, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

const ICONS = {
  search: icon('<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/>'),
  chevron: icon('<path d="m4.5 6 3.5 3.5L11.5 6"/>', 14).replace('<svg', '<svg class="ep-chevron"'),
  menu: icon('<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/>'),
  panel: icon('<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M10 2.5v11"/>'),
  copy: icon('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"/>', 14),
  note: icon('<path d="M3 3.5h10v7H7.5L4.5 13v-2.5H3z"/>'),
  eye: icon('<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>', 14),
  mic: icon('<rect x="6" y="2" width="4" height="7.5" rx="2"/><path d="M3.5 8a4.5 4.5 0 0 0 9 0M8 12.5V14"/>', 12),
  lock: icon('<rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>', 12),
  right: icon('<path d="m6 4 4 4-4 4"/>', 12).replace('<svg', '<svg class="fold-chev"'),
  clock: icon('<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/>', 13),
  ext: icon('<path d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v4h-9v-9h4"/>', 13),
  play: icon('<path d="M5 3.5v9l7.5-4.5z" fill="currentColor"/>'),
  volume: icon('<path d="M2.5 6v4h2.5l3.5 3V3L5 6z"/><path d="M11 5.5a3.5 3.5 0 0 1 0 5"/>'),
  full: icon('<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>')
};

export function createServerUrls() {
  return {
    basePath: '',
    home: ep => ep ? `/?episode=${encodeURIComponent(ep)}` : '/',
    menu: (key, ep) => ep && !['calendar'].includes(key) ? `/${key}?episode=${encodeURIComponent(ep)}` : `/${key}`,
    research: (ep, doc) => `/research?episode=${encodeURIComponent(ep)}&doc=${encodeURIComponent(doc)}`,
    script: (ep, doc) => `/script?episode=${encodeURIComponent(ep)}&doc=${encodeURIComponent(doc)}`,
    channel: (doc, ep) => `/channel?${ep ? `episode=${encodeURIComponent(ep)}&` : ''}doc=${encodeURIComponent(doc)}`,
    calendar: month => month ? `/calendar?month=${encodeURIComponent(month)}` : '/calendar',
    ics: () => '/calendar.ics',
    asset: file => `/${file.replace(/^\/+/, '')}`,
    episodeAsset: (ep, rel) => `/episodes/${encodeURIComponent(ep)}/${rel}`
  };
}

export function createStaticUrls(basePath = '', defaultMonth = null) {
  const base = basePath.replace(/\/+$/, '');
  return {
    basePath: base,
    home: () => `${base}/`,
    menu: (key, ep) => {
      if (key === 'calendar') return defaultMonth ? `${base}/calendar/${defaultMonth}/` : `${base}/calendar/`;
      if (key === 'channel') return `${base}/channel/`;
      if (!ep) return `${base}/`;
      return `${base}/ep/${encodeURIComponent(ep)}/${key}/`;
    },
    research: (ep, doc) => `${base}/ep/${encodeURIComponent(ep)}/research/${encodeURIComponent(doc)}/`,
    script: (ep, doc) => `${base}/ep/${encodeURIComponent(ep)}/script/${encodeURIComponent(doc)}/`,
    channel: doc => `${base}/channel/${encodeURIComponent(doc)}/`,
    calendar: month => month ? `${base}/calendar/${encodeURIComponent(month)}/` : `${base}/calendar/`,
    ics: () => `${base}/calendar.ics`,
    asset: file => `${base}/${file.replace(/^\/+/, '')}`,
    episodeAsset: (ep, rel) => `${base}/episodes/${encodeURIComponent(ep)}/${rel}`
  };
}

// Panel catatan Video Final (gaya Frame.io): tab render ini / arsip render lama. Isi diisi final-feedback.mjs.
function renderFinalNotes() {
  return `<aside class="fx-panel" aria-label="Catatan video">
<div class="fx-tabs" role="tablist" aria-label="Catatan"><button type="button" role="tab" class="fx-tab" id="fn-tab-current" aria-selected="true" aria-controls="fn-pane-current">Render ini<span class="fx-n" id="fn-count">0</span></button><button type="button" role="tab" class="fx-tab" id="fn-tab-history" aria-selected="false" aria-controls="fn-pane-history" hidden>Arsip<span class="fx-n" id="fn-history-count">0</span></button></div>
<div class="fx-pane" id="fn-pane-current" role="tabpanel" aria-labelledby="fn-tab-current"><div class="fn-divider"><span>Versi render</span><span id="fn-version"></span></div><p id="fn-empty" class="fn-empty" hidden><b>Belum ada catatan untuk render ini.</b> Putar video, lalu tekan <kbd>C</kbd> di bagian yang perlu diperbaiki.</p><ol id="fn-list" class="fn-list" aria-label="Catatan video"></ol></div>
<div class="fx-pane" id="fn-pane-history" role="tabpanel" aria-labelledby="fn-tab-history" hidden><p class="fn-hint" id="fn-history-title">Arsip baca-saja. Timestamp dari render lama, mungkin tidak cocok dengan video ini.</p><ol id="fn-history-list" class="fn-list" aria-label="Arsip catatan render sebelumnya"></ol></div></aside>`;
}

// Halaman Video Final: video + timeline bab/penanda catatan + kolom catatan di bawah video.
function renderFinal(selected, chapters, urls, demoMode) {
  const path = urls.episodeAsset(selected.id, 'out/final.mp4');
  const chapterJson = escape(JSON.stringify(chapters || []));
  return `<section class="fx" data-final-review data-episode="${escape(selected.id)}" data-video-version="${selected.video.version}" data-chapters="${chapterJson}">
<div class="fx-stage"><div class="fx-box">
<div class="fx-video" id="fx-video"><video controls id="final-video" preload="metadata" playsinline aria-label="Video final ${escape(selected.id)}"><source src="${path}?v=${selected.video.version}" type="video/mp4">Browser tidak mendukung pemutar video.</video><span class="fx-bigplay" aria-hidden="true">${icon('<path d="M5 3.5v9l7.5-4.5z" fill="currentColor"/>', 26)}</span></div>
<div class="fx-timeline" id="fx-timeline" hidden><div class="fx-marks" id="fx-marks"></div><div class="fx-track" id="fx-track"></div><div class="fx-head" id="fx-head"></div></div>
<div class="fx-controls" id="fx-controls" hidden><button type="button" class="icon-btn" id="fx-play" aria-label="Putar (Spasi)">${ICONS.play}</button><span class="fx-time" id="fx-time">00:00</span><span class="fx-chap" id="fx-chap"></span><span class="spacer"></span><button type="button" class="fx-speed" id="fx-speed" aria-label="Kecepatan putar">1×</button><button type="button" class="icon-btn" id="fx-mute" aria-label="Bisukan">${ICONS.volume}</button><button type="button" class="icon-btn" id="fx-full" aria-label="Layar penuh">${ICONS.full}</button></div>
<form id="fn-form" class="fx-composer" autocomplete="off"><fieldset id="fn-fields" disabled>
<div class="fx-ts"><button id="fn-capture" type="button" title="Ambil waktu video (video dijeda)" aria-label="Ambil waktu video">${ICONS.clock}</button><input id="fn-time" name="timestamp" type="text" value="00:00" placeholder="01:25.500" maxlength="20" autocomplete="off" required aria-label="Timestamp (MM:SS atau HH:MM:SS)"></div>
<textarea id="fn-text" name="note" rows="1" maxlength="10000" placeholder="Tulis catatan di titik ini…" aria-label="Feedback / catatan" required></textarea>
<div class="fn-actions"><button id="fn-cancel" type="button" hidden>Batal</button><button class="fn-save" id="fn-save" type="submit">Simpan</button></div></fieldset></form>
<div class="fx-statusrow"><p id="fn-status" class="fn-status" role="status">${demoMode ? 'Memuat catatan demo…' : 'Memuat catatan dari SQLite…'}</p><button id="fn-retry" type="button" class="btn" hidden>Coba lagi</button></div>
<div class="fx-hint"><span><kbd>Spasi</kbd> putar/jeda</span><span><kbd>J</kbd><kbd>L</kbd> ±5 dtk</span><span><kbd>←</kbd><kbd>→</kbd> ±1 dtk</span><span><kbd>C</kbd> catatan di sini</span><span><kbd>↵</kbd> simpan · <kbd>⇧↵</kbd> baris baru</span></div>
<div class="video-meta"><span>final.mp4 · ${(selected.video.size / 1048576).toFixed(1)} MB · ${escape(selected.id)} · terakhir diedit <time datetime="${new Date(selected.video.version).toISOString()}">${editedAt(selected.video.version)}</time></span><a href="${path}?v=${selected.video.version}" target="_blank" rel="noopener">Buka video langsung ↗</a></div>
</div></div>${renderFinalNotes()}</section>`;
}

// Waktu ubah terakhir (mtime), selalu WIB agar konsisten.
function editedAt(ms) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(part => [part.type, part.value]));
  return `${parts.day} ${parts.month} ${parts.year} ${parts.hour}:${parts.minute}:${parts.second} WIB`;
}

const copyButton = (text, label, cls = '') => `<button type="button" class="fl-copy${cls}" data-copy="${escape(text)}" data-label="${escape(label)}">${escape(label)}</button>`;
const pathCopy = (path, label) => `${copyButton(path, label, ' ghost')}<code class="fl-path" title="${escape(path)}">${escape(path)}</code>`;

function renderFlow(selected, plan, urls) {
  const ep = escape(selected.id);
  const r = plan.rules, s = plan.stats;
  const pct = value => `${Math.round(value * 100)}%`;
  const done = plan.clips.filter(clip => clip.done).length;
  const cards = plan.clips.map(clip => {
    const img = clip.preview ? urls.episodeAsset(selected.id, `out/review-suara/img/${clip.nn}.jpg`) : urls.episodeAsset(selected.id, `assets/images/${clip.nn}.png`);
    const tag = clip.tag ? `<span class="fl-tag${clip.tag === 'boleh dilewati' ? ' skip' : ''}">${escape(clip.tag)}</span>` : '';
    return `<article class="fl-clip${clip.done ? ' done' : ''}" data-nn="${escape(clip.nn)}" data-hash="${escape(clip.promptHash)}" data-half="${escape(clip.half)}">
<img src="${img}" alt="Adegan ${escape(clip.nn)}" loading="lazy"><div class="fl-body"><div class="fl-head"><span class="fl-nn">${escape(clip.nn)}</span><span class="fl-half">separuh ${escape(clip.half)}</span>${tag}${clip.imported ? '<span class="fl-tag ok">sudah diimpor</span>' : ''}
<label class="fl-done"><input type="checkbox"${clip.done ? ' checked' : ''}${clip.imported ? ' disabled' : ''}> selesai</label></div>
${clip.info ? `<div class="fl-info">${escape(clip.info)}</div>` : ''}<div class="fl-narr">“${escape(clip.text)}”</div>
<pre class="fl-prompt">${escape(clip.prompt)}</pre><div class="fl-row">${copyButton(clip.prompt, 'Salin prompt')}${pathCopy(clip.imagePath, 'Salin path gambar')}</div></div></article>`;
  }).join('');
  return `<section class="fl-wrap" data-flow data-episode="${ep}">
<div class="fl-rules"><div><span class="eyebrow">ATURAN KLIP GERAK · TERKUNCI DI PIPELINE</span><h2>${s.clips} klip dari ${s.imageScenes} adegan bergambar</h2></div>
<ul><li><b>${pct(r.videoShare)}</b> adegan bergambar jadi video (target ${Math.round(s.imageScenes * r.videoShare)})</li><li><b>${pct(r.frontShare)}</b> klip di separuh awal · ${s.front} awal / ${s.back} akhir</li><li>Hook: <b>${r.hook}</b> adegan pertama selalu video</li><li>Rasio <b>${escape(r.aspect)}</b> · ${escape(r.model)} · output x${r.outputs} · silent</li></ul>
<p class="fl-hint">${r.locked ? 'Pilihan klip dikunci di <code>scenes.json</code> → <code>flow_clips</code>.' : 'Pilihan klip belum dikunci.'} Tetap foto: ${s.stills.map(id => String(id).padStart(2, '0')).join(', ') || '—'}. Kartu angka tidak dihitung.</p></div>
<details class="fl-setup"><summary>Langkah sekali di awal &amp; per klip</summary><ol>
<li>Buka generator video AI (mis. <b>labs.google/flow</b>), buat project baru. Mode <b>Frames to Video</b>, model <b>${escape(r.model)}</b>, rasio <b>${escape(r.aspect)}</b>, output <b>x${r.outputs}</b>, setting <b>Return silent videos</b> ON.</li>
<li>Per klip: unggah gambar adegan sebagai frame awal, lalu pilih <b>Animate</b>. Pastikan frame awal tampil sebelum generate.</li>
<li><b>Salin prompt</b> → tempel → generate. Cek konsistensi tokoh &amp; tidak ada teks acak.</li>
<li>Download <b>720p Original</b> ke folder di bawah, lalu centang <b>selesai</b>. Centang tersimpan otomatis.</li>
<li>Selesai semua → lanjut ke tahap impor klip dan render video final.</li></ol>
<div class="fl-row">${pathCopy(plan.flowDir, 'Salin path folder download')}<span class="fl-hint">${plan.downloads} mp4 sudah ada di folder</span></div></details>
<div class="fl-bar"><span id="fl-count">${done} / ${plan.clips.length} klip selesai</span><span class="fl-filter"><button type="button" data-filter="all" aria-pressed="true">Semua</button><button type="button" data-filter="todo" aria-pressed="false">Belum</button></span><span id="fl-status" role="status"></span></div>
<div class="fl-list">${cards}</div></section>`;
}

function renderUpload(selected, pack, urls) {
  const ep = escape(selected.id);
  const progress = pack.progress || {};
  const limit = (value, max) => `<span class="up-limit${value > max ? ' over' : ''}">${value.toLocaleString('id-ID')}/${max.toLocaleString('id-ID')}</span>`;
  const step = (key, number, heading, body, aside = '') => `<section class="up-step${progress[key] ? ' done' : ''}" data-step="${key}"><div class="up-head"><span class="up-no">${number}</span><h3>${heading}</h3>${aside}<label class="fl-done"><input type="checkbox"${progress[key] ? ' checked' : ''}> selesai</label></div>${body}</section>`;
  const x = pack.extras || {};
  const out = urls.episodeAsset(selected.id, 'out');
  const thumbs = pack.thumbnails.map(thumb => `<figure class="up-thumb"><img src="${out}/${escape(thumb.file)}?v=${thumb.version}" alt="Thumbnail ${escape(thumb.label)}" loading="lazy"><img class="up-phone" src="${out}/${escape(thumb.file)}?v=${thumb.version}" alt="" aria-hidden="true" loading="lazy"><figcaption><b>${escape(thumb.label)}</b><a href="${out}/${escape(thumb.file)}?v=${thumb.version}" download="${ep}-${escape(thumb.key)}.jpg">Unduh</a>${pathCopy(`${pack.video.path.replace(/final\.mp4$/, '')}${thumb.file}`, 'Salin path')}</figcaption></figure>`).join('');
  const done = Object.values(progress).filter(Boolean).length;
  const steps = [
    step('video', 1, 'File video', `<div class="fl-row"><span class="fl-hint">${(pack.video.bytes / 1048576).toFixed(1)} MB · ${escape(pack.video.duration)}</span>${pathCopy(pack.video.path, 'Salin path video')}<a class="up-link" href="${out}/final.mp4" download="${ep}.mp4">Unduh</a></div>${pack.stale ? '<p class="up-warn">final.mp4 berubah setelah paket ini dibuat. Perbarui <code>upload-pack.json</code> sebelum upload.</p>' : ''}`),
    step('title', 2, 'Judul', `<pre class="fl-prompt">${escape(pack.title)}</pre><div class="fl-row">${copyButton(pack.title, 'Salin judul')}</div>`, limit([...pack.title].length, 100)),
    step('description', 3, 'Deskripsi', `<pre class="fl-prompt up-desc">${escape(pack.description)}</pre><div class="fl-row">${copyButton(pack.description, 'Salin deskripsi')}${pack.descriptionNoLinks ? copyButton(pack.descriptionNoLinks, 'Salin versi tanpa link', ' ghost') : ''}<span class="fl-hint">${pack.chapters.length} chapter otomatis dari deskripsi</span></div>`, limit([...pack.description].length, 5000)),
    step('thumbnail', 4, 'Thumbnail', `<p class="fl-hint">Pilih satu. Gambar kecil = ukuran tampil di HP.</p><div class="up-thumbs">${thumbs || '<p class="fl-hint">Belum ada thumbnail.</p>'}</div>`),
    step('tags', 5, 'Tag', `<div class="up-tags">${pack.tags.map(tag => `<span>${escape(tag)}</span>`).join('')}</div><div class="fl-row">${copyButton(pack.tagsText, 'Salin semua tag')}</div>`, limit(pack.tagsChars, 500)),
    step('settings', 6, 'Pengaturan', `<dl class="up-settings">${pack.settings.map(item => `<dt>${escape(item.name)}</dt><dd>${escape(item.value)}</dd>`).join('')}</dl>`),
    step('subtitles', 7, 'Subtitle', `<p class="fl-hint">Subtitles → Add language Indonesian → Upload file → <b>With timing</b> · ${pack.subtitles.cues} baris</p><div class="fl-row">${pathCopy(pack.subtitles.path, 'Salin path .srt')}<a class="up-link" href="${out}/subtitles.srt" download="${ep}.srt">Unduh .srt</a></div>`),
    step('endscreen', 8, 'End screen, card, komentar sematan', `${x.endScreen ? `<p><b>End screen:</b> ${escape(x.endScreen)}</p>` : ''}${(x.cards || []).map(card => `<p><b>Card:</b> ${escape(card)}</p>`).join('')}${x.pinnedComment ? `<pre class="fl-prompt">${escape(x.pinnedComment)}</pre><div class="fl-row">${copyButton(x.pinnedComment, 'Salin komentar sematan')}</div>` : '<p class="fl-hint">Opsional.</p>'}`),
    step('checks', 9, 'Checks', `<p>${escape(x.checks || 'Tunggu cek Copyright selesai sebelum publish.')}</p>`),
    step('published', 10, 'Publish', '<p>Visibility → <b>Public</b> atau <b>Scheduled</b> → Publish. Catat URL dan jadwal tayang di kalender.</p>')
  ].join('');
  return `<section class="fl-wrap" data-upload data-episode="${ep}"><div class="fl-rules"><div><span class="eyebrow">PAKET UPLOAD YOUTUBE · CHECKLIST MANUAL</span><h2>${escape(pack.title)}</h2></div><p class="fl-hint">Halaman ini hanya menyalin dan menampilkan; tidak ada yang di-upload otomatis. Sumber: <code>out/upload-pack.json</code>.</p></div>
<div class="fl-bar"><span id="up-count">${done} / 10 langkah selesai</span><span id="fl-status" role="status"></span></div>${steps}</section>`;
}

// Menu Kerangka: kerangka cerita sebelum naskah (penonton, Story Spine, hook, beat sheet HEIA, loop, checklist).
const BAGIAN = { hook: 'Hook', empati: 'Empati', isi: 'Isi', aksi: 'Aksi' };
const bagianKey = value => { const key = String(value || '').toLowerCase(); return BAGIAN[key] ? key : 'lain'; };

function renderKerangka(selected, k) {
  const ep = escape(selected.id);
  const str = value => (typeof value === 'string' ? value : '');
  const notes = new Map((k.state?.notes || []).map(note => [note.item, note]));
  const status = k.state?.status || { acc: false, accStale: false, hook: null };
  const noteBox = (id, hash, label = 'Catatan reviewer') => {
    const note = notes.get(id);
    const cls = `kr-note${note?.note ? ' has-note' : ''}${note?.stale ? ' stale' : ''}`;
    return `<div class="${cls}" data-note><label class="kr-note-label" for="kr-n-${escape(id)}">${label}${note?.stale ? ' <span class="chip kr-warn">ditulis untuk versi lama</span>' : ''}</label><textarea id="kr-n-${escape(id)}" data-item="${escape(id)}" data-hash="${escape(hash)}" rows="2" placeholder="Catatan untuk bagian ini…">${escape(note?.note || '')}</textarea><span class="kr-note-st" role="status"></span></div>`;
  };
  const p = k.penonton || {};
  const penonton = [['Siapa & situasinya', p.siapa], ['Yang sudah/belum mereka tahu', p.sudah_tahu], ['Yang dibawa pulang', p.dibawa_pulang], ['Aksi sesudahnya', p.aksi]]
    .filter(([, value]) => str(value)).map(([term, value]) => `<div><dt>${term}</dt><dd>${escape(value)}</dd></div>`).join('');
  const s = k.spine || {};
  const chain = (Array.isArray(s.gara_gara) ? s.gara_gara : [s.gara_gara]).filter(item => str(item));
  const slot = (label, value) => str(value) ? `<li><b>${label}</b><span>${escape(value)}</span></li>` : '';
  const spine = `${slot('Dulu ada', s.dulu)}${slot('Setiap hari', s.setiap_hari)}${slot('Suatu hari', s.suatu_hari)}${chain.length ? `<li><b>Gara-gara itu</b><ol class="kr-chain">${chain.map(item => `<li>${escape(item)}</li>`).join('')}</ol></li>` : ''}${slot('Sampai akhirnya', s.sampai_akhirnya)}${slot('Yang berubah dari tokohnya', s.yang_berubah)}`;
  const hooks = k.hooks.map(hook => {
    const id = escape(hook.id), chosen = status.hook === hook.id;
    return `<article class="kr-hook${chosen ? ' picked' : ''}" data-id="${id}"><div class="kr-hook-head"><b>${id}</b>${str(hook.pintu) ? `<span class="chip">${escape(hook.pintu)}</span>` : ''}${k.hook_rekomendasi === hook.id ? '<span class="chip kr-rec">rekomendasi</span>' : ''}</div><p class="kr-hook-text">${escape(str(hook.teks))}</p>${str(hook.pertanyaan) ? `<p class="fl-hint">Pertanyaan di kepala penonton: ${escape(hook.pertanyaan)}</p>` : ''}<label class="km-choose"><input type="radio" name="kr-hook" value="${id}"${chosen ? ' checked' : ''}> Pakai hook ini</label>${noteBox(hook.id, hook.hash)}</article>`;
  }).join('');
  const total = k.beats.reduce((sum, beat) => sum + (beat.seconds || 0), 0);
  const target = str(k.durasi_target);
  const timeline = k.beats.filter(beat => beat.seconds).map(beat => `<a class="kr-seg b-${bagianKey(beat.bagian)}" href="#beat-${escape(beat.id)}" style="flex:${beat.seconds}" title="${escape(beat.id)} · ${escape(str(beat.judul))} · ${clock(beat.seconds)}"><span>${escape(beat.id)}</span></a>`).join('');
  const legend = Object.entries(BAGIAN).map(([key, text]) => {
    const seconds = k.beats.filter(beat => bagianKey(beat.bagian) === key).reduce((sum, beat) => sum + (beat.seconds || 0), 0);
    return `<span class="kr-leg b-${key}"><i></i>${text}${seconds ? ` · ${clock(seconds)}` : ''}</span>`;
  }).join('');
  const loopsAt = new Map();
  for (const loop of Array.isArray(k.loops) ? k.loops : []) {
    for (const [where, verb] of [[loop?.dibuka, 'buka'], [loop?.ditutup, 'tutup']]) if (str(where)) loopsAt.set(where, [...(loopsAt.get(where) || []), `${verb} ${str(loop.id)}`]);
  }
  const beats = k.beats.map(beat => {
    const id = escape(beat.id), key = bagianKey(beat.bagian);
    const meta = [str(beat.mulai) && str(beat.selesai) ? `${escape(beat.mulai)}–${escape(beat.selesai)}` : '', beat.seconds ? clock(beat.seconds) : ''].filter(Boolean).join(' · ');
    const rows = [['Detail spesifik', beat.detail], ['Emosi', beat.emosi], ['Tempo', beat.tempo]].filter(([, value]) => str(value)).map(([term, value]) => `<div><dt>${term}</dt><dd>${escape(value)}</dd></div>`).join('');
    const angka = Array.isArray(beat.angka) ? beat.angka.filter(item => str(item)) : [];
    return `<article class="kr-beat b-${key}" id="beat-${id}"><div class="kr-beat-head"><span class="kr-id">${id}</span><span class="kr-bagian">${BAGIAN[key] || escape(str(beat.bagian) || 'Lainnya')}</span><h3>${escape(str(beat.judul))}</h3><span class="kr-time">${meta}</span>${(loopsAt.get(beat.id) || []).map(tag => `<span class="chip kr-loop">${escape(tag)}</span>`).join('')}</div>
<p class="kr-isi">${escape(str(beat.isi))}</p>${rows ? `<dl class="kr-dl">${rows}</dl>` : ''}${angka.length ? `<div class="kr-angka">${angka.map(item => `<span>${escape(item)}</span>`).join('')}</div>` : ''}${noteBox(beat.id, beat.hash)}</article>`;
  }).join('');
  const loops = (Array.isArray(k.loops) ? k.loops : []).filter(loop => str(loop?.pertanyaan)).map(loop => `<tr><td><b>${escape(str(loop.id))}</b></td><td>${escape(loop.pertanyaan)}</td><td>${str(loop.dibuka) ? `<a href="#beat-${escape(loop.dibuka)}">${escape(loop.dibuka)}</a>` : '–'}</td><td>${str(loop.ditutup) ? `<a href="#beat-${escape(loop.ditutup)}">${escape(loop.ditutup)}</a>` : '<span class="kr-warn">belum ditutup</span>'}</td></tr>`).join('');
  const checks = (Array.isArray(k.cek) ? k.cek : []).filter(item => str(item?.butir)).map(item => `<li class="${item.ok ? 'ok' : 'no'}"><span aria-hidden="true">${item.ok ? '✓' : '✗'}</span><span>${escape(item.butir)}${str(item.catatan) ? ` <small>${escape(item.catatan)}</small>` : ''}</span></li>`).join('');
  const framework = (Array.isArray(k.catatan_framework) ? k.catatan_framework : []).filter(item => str(item)).map(item => `<li>${escape(item)}</li>`).join('');
  const section = (id, title, body) => body ? `<section class="kr-sec" id="${id}"><h2 class="kr-h">${title}</h2>${body}</section>` : '';
  const nav = [['kr-janji', 'Janji & penonton'], ['kr-spine', 'Story Spine'], ['kr-hooks', 'Hook'], ['kr-beats', 'Beat sheet'], ['kr-loops', 'Loop'], ['kr-cek', 'Cek']]
    .map(([id, text]) => `<a href="#${id}">${text}</a>`).join('');
  return `<section class="fl-wrap kr-wrap" data-kerangka data-episode="${ep}" data-hook="${escape(status.hook || '')}">
<div class="fl-rules"><div><span class="eyebrow">KERANGKA · SESUDAH RISET, SEBELUM NASKAH</span><h2>${escape(str(k.judul) || 'Judul belum diisi')}</h2></div>
${str(k.janji) ? `<p class="kr-janji"><b>Janji judul + thumbnail:</b> ${escape(k.janji)}</p>` : ''}
<div class="kr-facts">${str(k.emosi) ? `<span><b>Emosi yang ditinggalkan</b>${escape(k.emosi)}</span>` : ''}<span><b>Durasi beat</b>${clock(total)}${target ? ` dari target ${escape(target)}` : ''}</span><span><b>Beat</b>${k.beats.length}</span></div>
${status.accStale ? '<p class="kr-warn" id="kr-acc-stale">ACC diberikan untuk versi kerangka yang lama. Cek perubahannya, lalu ACC ulang.</p>' : ''}
<p class="fl-hint">Sumber: <code>episodes/${ep}/kerangka.json</code>. Catatan per bagian, hook pilihan, dan status ACC tersimpan di database lokal.</p></div>
<nav class="seg kr-nav" aria-label="Bagian kerangka">${nav}</nav>
<div class="fl-bar kr-bar"><label class="kr-acc${status.acc ? ' on' : ''}"><input type="checkbox" id="kr-acc"${status.acc ? ' checked' : ''}> <span id="kr-acc-text">${status.acc ? 'Kerangka di-ACC: boleh lanjut ke naskah' : 'Belum di-ACC: naskah belum boleh ditulis'}</span></label><span class="kr-bar-meta">${k.beats.length} beat · ${k.hooks.length} opsi hook${status.hook ? ` · hook ${escape(status.hook)}` : ''}</span><span id="fl-status" role="status"></span></div>
${section('kr-janji', 'Janji & penonton', `${penonton ? `<dl class="kr-dl kr-grid2">${penonton}</dl>` : ''}${noteBox('umum', 'umum', 'Catatan umum untuk kerangka ini')}`)}
${section('kr-spine', 'Story Spine', spine ? `<ol class="kr-spine">${spine}</ol>` : '')}
${section('kr-hooks', 'Opsi hook (pilih satu)', hooks ? `<div class="kr-hooks">${hooks}</div>` : '')}
${section('kr-beats', 'Beat sheet', `<div class="kr-timeline" aria-label="Timeline durasi per beat">${timeline}</div><div class="kr-legend">${legend}</div>${beats}`)}
${section('kr-loops', 'Loop (pertanyaan yang menggantung)', loops ? `<table class="kr-table"><thead><tr><th>Loop</th><th>Pertanyaan di kepala penonton</th><th>Dibuka</th><th>Ditutup</th></tr></thead><tbody>${loops}</tbody></table>` : '')}
${section('kr-cek', 'Cek sebelum diserahkan', `${checks ? `<ul class="kr-cek">${checks}</ul>` : ''}${framework ? `<h3 class="kr-h3">Catatan framework</h3><ul class="kr-fw">${framework}</ul>` : ''}`)}
</section>`;
}

// Menu Kemasan: judul + opsi thumbnail dengan pratinjau kartu feed HP.
function renderKemasan(selected, k, urls, studio) {
  const ep = escape(selected.id);
  const out = urls.episodeAsset(selected.id, 'out');
  const pick = k.pick?.thumb || null;
  const titleLen = [...k.title].length;
  const options = k.titleOptions.length
    ? `<details class="km-options"><summary>${k.titleOptions.length} opsi judul lain</summary><ul>${k.titleOptions.map(option => `<li>${escape(option)} <span class="fl-hint">${[...option].length} karakter</span></li>`).join('')}</ul></details>`
    : '';
  const cards = k.thumbnails.map(thumb => {
    const src = `${out}/${escape(thumb.file)}?v=${thumb.version}`;
    const key = escape(thumb.key);
    const chosen = thumb.key === pick;
    return `<article class="km-card${chosen ? ' picked' : ''}" data-key="${key}">
<img class="km-big" src="${src}" alt="Thumbnail ${key}" loading="lazy">
<div class="km-side"><div class="km-feed" aria-label="Pratinjau feed HP ${key}"><img src="${src}" alt="" aria-hidden="true" loading="lazy"><div class="km-meta"><span class="km-avatar" aria-hidden="true">${escape(studio.monogram)}</span><div><p class="km-title">${escape(k.title)}</p><p class="km-ch">${escape(studio.channelName)} · pratinjau</p></div></div></div>
<div class="km-info"><div class="km-key"><b>${key}</b>${k.buildPick === thumb.key ? '<span class="chip">thumbnail.pick</span>' : ''}</div>
${thumb.text.length ? `<ul class="km-text">${thumb.text.map(line => `<li>${escape(line)}</li>`).join('')}</ul>` : ''}
<label class="km-choose"><input type="radio" name="km-pick" value="${key}"${chosen ? ' checked' : ''}> Pilih thumbnail ini</label>
<a class="up-link" href="${src}" download="${ep}-${key}.jpg">Unduh</a></div></div></article>`;
  }).join('');
  return `<section class="fl-wrap km-wrap" data-kemasan data-episode="${ep}"><div class="fl-rules"><div><span class="eyebrow">KEMASAN · JUDUL + THUMBNAIL</span><h2>${escape(k.title || 'Judul belum diisi')}</h2></div>
<p class="fl-hint">${titleLen} karakter. Tiap opsi punya pratinjau kartu feed HP (lebar 330 px, judul maksimal 2 baris). Sumber: <code>scenes.json</code> + <code>out/thumbnail-opsi/</code>.</p>
${k.note ? `<p class="km-note"><b>Catatan angka:</b> ${escape(k.note)}</p>` : ''}${options}</div>
<div class="fl-bar"><span id="km-pick-text">${pick ? `Pilihan: ${escape(pick)}` : 'Belum dipilih'}</span><span id="fl-status" role="status"></span></div>
<div class="km-grid">${cards}</div></section>`;
}

const WORDS_PER_MINUTE = 128;
function scriptStats(text) {
  const body = text.split(/\n## Catatan/)[0];
  let words = 0, sarkas = 0;
  for (const line of body.split('\n')) {
    if (/^\s*(#|\||>|-|\*|Status|Format|Label|Kode|Opsi|Ide)/.test(line) || /^\s*\[QUOTE/.test(line)) continue;
    if (!/^\s*\[[A-Z]+\]/.test(line)) continue;
    sarkas += (line.match(/\[SARKAS\]/g) || []).length;
    words += line.replace(/\[[^\]]*\]/g, ' ').split(/\s+/).filter(Boolean).length;
  }
  return { words, sarkas, quotes: (body.match(/^\s*\[QUOTE/gm) || []).length };
}
const clock = seconds => { const s = Math.round(seconds); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const LOC_COLORS = { DAPUR: '#e3a35c', KANTOR: '#7fa6f5', SEKOLAH: '#72c993', KOTA: '#c39cf0', DESA: '#7fd0c4', LAYAR: '#ef9fc6', RUMAH: '#e2c27a', GUDANG: '#d49a6a', KAFE: '#e3a35c', JALAN: '#7fd0c4', KAMPUS: '#72c993' };
const locColor = loc => LOC_COLORS[loc] || Object.values(LOC_COLORS)[[...loc].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 8];
const codeText = text => escape(text).replace(/`([^`]+)`/g, '<code>$1</code>');

function scriptPart(text) {
  if (/^\[QUOTE/.test(text)) {
    const [, rawMeta = '', rest = ''] = text.match(/^\[QUOTE([^\]]*)\]\s*(.*)$/) || [];
    const meta = rawMeta.replace(/^\s*:?\s*/, '');
    const said = meta.match(/—\s*"([^"]+)"/)?.[1] || rest.match(/"([^"]+)"/)?.[1] || '';
    return {
      quote: true, words: 0, said,
      key: meta.match(/^([A-Z]\d+[a-z]?)\s*:/)?.[1] || '',
      speaker: meta.match(/asli\s+([^,—]+)/)?.[1]?.trim() || '',
      seconds: Number((meta.match(/(\d+(?:,\d+)?)\s*dtk/)?.[1] || '0').replace(',', '.')),
      refs: [...rest.matchAll(/\[([^\]]+)\]/g)].map(match => match[1]),
      detail: meta.replace(/^([A-Z]\d+[a-z]?)\s*:\s*/, '').replace(/—\s*"[^"]+"/, '').trim()
    };
  }
  const loc = text.match(/^\[([A-Z]{3,10})\]\s*/);
  let body = loc ? text.slice(loc[0].length) : text;
  const visuals = [], refs = [];
  body = body.replace(/\[VISUAL:?\s*([^\]]*)\]/g, (_, visual) => { visuals.push(visual.trim()); return ''; });
  let html = '';
  for (const piece of body.split(/(\[[^\]]+\])/)) {
    const tag = piece.match(/^\[([^\]]+)\]$/);
    if (!tag) html += inline(piece);
    else if (tag[1] === 'SARKAS') html += '<mark class="sx-tag sarkas" title="Kalimat sarkas: tidak dibaca TTS">sarkas</mark>';
    else if (tag[1] === 'JARANG') html += '<mark class="sx-tag jarang" title="Fakta yang jarang dibahas">jarang</mark>';
    else refs.push(tag[1]);
  }
  return { quote: false, loc: loc?.[1] || null, html: html.trim(), visuals, refs, words: body.replace(/\[[^\]]*\]/g, ' ').split(/\s+/).filter(Boolean).length };
}

function scriptParaHtml(para, part) {
  const refs = part.refs.length ? ` <span class="sx-refs">${part.refs.map(ref => `<span class="sx-ref">${escape(ref)}</span>`).join('')}</span>` : '';
  const inner = part.quote
    ? `<div class="sx-qhead"><span class="sx-qtag">${ICONS.mic}Suara asli</span>${part.speaker ? `<b>${escape(part.speaker)}</b>` : ''}${part.key ? `<span class="sx-qkey">${escape(part.key)}</span>` : ''}${part.seconds ? `<span class="sx-qkey">${String(part.seconds).replace('.', ',')} dtk</span>` : ''}</div>
${part.said ? `<blockquote>“${escape(part.said)}”${refs}</blockquote>${part.detail ? `<details class="sx-qmeta"><summary>Sumber &amp; klip</summary><div>${codeText(part.detail)}</div></details>` : ''}` : `<div class="sx-qraw">${codeText(part.detail || para.text)}${refs}</div>`}`
    : `${part.loc ? `<span class="sx-loc" style="--c:${locColor(part.loc)}">${escape(part.loc)}</span> ` : ''}${part.html}${refs}${part.visuals.map(visual => `<div class="sx-visual">${ICONS.eye}<span><b>Arahan visual</b> · ${codeText(visual)}</span></div>`).join('')}`;
  return `<div class="sx-para${part.quote ? ' sx-quote' : ''}" id="p-${para.id}" data-para="${para.id}" data-hash="${para.hash}"${part.loc ? ` data-loc="${escape(part.loc)}"` : ''} tabindex="-1"><span class="sx-pid" aria-hidden="true">${para.id}</span><div class="sx-text">${inner}</div><button type="button" class="sx-pnote" data-note="${para.id}" aria-label="Catatan ¶${para.id}" title="Catatan (C)">${ICONS.note}</button></div>`;
}

function renderScriptDraft(selected, script, demoMode) {
  const doc = scriptBlocks(script.current.text);
  const stats = scriptStats(script.current.text);
  const locs = {};
  let quoteSeconds = 0;
  const sections = doc.sections.map(section => {
    let words = 0, seconds = 0, count = 0;
    const html = section.items.map(item => {
      if (item.type === 'md') return item.text.trim() ? `<div class="sx-md">${renderMarkdown(item.text).html}</div>` : '';
      const part = scriptPart(item.text);
      count++; words += part.words; seconds += part.seconds || 0;
      if (part.loc) locs[part.loc] = (locs[part.loc] || 0) + 1;
      return scriptParaHtml(item, part);
    }).join('\n');
    quoteSeconds += seconds;
    const title = `${section.num} — ${section.title}`;
    return { num: section.num, title: section.title, count, html: `<section class="sx-sec" id="s-${section.num}" data-cmd-section="${escape(title)}"><div class="sx-sec-head"><span class="sx-num">${section.num}</span><h2>${inline(section.title)}</h2><span class="sx-sec-meta">${count} ¶ · ${words.toLocaleString('id-ID')} kata · ±${clock(words / WORDS_PER_MINUTE * 60 + seconds)}</span></div>\n${html}</section>` };
  });
  const total = stats.words / WORDS_PER_MINUTE * 60 + quoteSeconds;
  const statusMatch = doc.preface.match(/^Status:\s*(?:\*\*([^*]+)\*\*|([^\n]+))/m);
  const status = (statusMatch?.[1] || statusMatch?.[2] || '').trim().replace(/\s*\([^)]*\)\.?$/, '').replace(/\.$/, '');
  const locked = /ACC|dikunci/i.test(statusMatch?.[0] || '');
  const appendixHeading = doc.appendix.match(/^#{2,3}\s+(.+)$/m);
  const appendixBody = appendixHeading ? doc.appendix.replace(appendixHeading[0], '') : doc.appendix;
  const paraCount = sections.reduce((sum, section) => sum + section.count, 0);
  const article = `<h1 class="sx-title">${inline(doc.title.replace(/^Naskah draf\s*[—–-]\s*/, '') || 'Naskah draf')}</h1>
<div class="sx-props">${status ? `<span class="sx-prop${locked ? ' lock' : ''}" title="${escape((statusMatch[1] || statusMatch[2]).trim())}">${locked ? ICONS.lock : ''}${escape(status.length > 70 ? `${status.slice(0, 68)}…` : status)}</span>` : ''}<span class="sx-prop"><b>${stats.words.toLocaleString('id-ID')}</b> kata narasi</span><span class="sx-prop" title="Narasi ${stats.words} kata pada ${WORDS_PER_MINUTE} kata/menit + ${stats.quotes} kutipan suara asli ${String(quoteSeconds.toFixed(1)).replace('.', ',')} dtk">±<b>${clock(total)}</b> @${WORDS_PER_MINUTE} kata/menit</span><span class="sx-prop"><b>${stats.sarkas}</b> kalimat sarkas</span><span class="sx-prop"><b>${stats.quotes}</b> kutipan suara asli</span><span class="sx-prop"><b id="sc-notes-filled">–</b>/${paraCount} ¶ dicatat</span></div>
${Object.keys(locs).length ? `<div class="sx-locs" role="group" aria-label="Saring lokasi"><span class="sx-locs-label">Lokasi</span>${Object.entries(locs).sort((a, b) => b[1] - a[1]).map(([loc, count]) => `<button type="button" class="sx-locf" data-loc="${escape(loc)}" aria-pressed="false" style="--c:${locColor(loc)}"><i></i>${escape(loc)}<small>${count}</small></button>`).join('')}</div>` : ''}
${doc.preface.replace(/^Status:.*$/m, '').trim() || status ? `<details class="sx-fold"><summary>${ICONS.right}Catatan produksi &amp; legenda tag<small>judul, keputusan, kode sumber</small></summary><div class="sx-md">${renderMarkdown(doc.preface).html}</div></details>` : ''}
${sections.map(section => section.html).join('\n')}
${doc.appendix ? `<details class="sx-fold sx-appendix" id="s-appendix" data-cmd-section="${escape(appendixHeading?.[1] || 'Lampiran')}"><summary>${ICONS.right}${inline(appendixHeading?.[1] || 'Lampiran')}<small>revisi, hitungan, keputusan</small></summary><div class="sx-md">${renderMarkdown(appendixBody).html}</div></details>` : ''}
<p class="sx-source">Sumber: <code>episodes/${escape(selected.id)}/${escape(script.current.file)}</code> · terakhir diubah ${editedAt(script.current.version)}</p>`;
  const toc = `${sections.map(section => `<a href="#s-${section.num}" data-sec="${section.num}"><span class="tn">${section.num}</span><span class="tt">${inline(section.title)}</span><span class="tc" data-toc-count="${section.num}"></span></a>`).join('')}${doc.appendix ? `<a href="#s-appendix" data-sec="appendix"><span class="tn">·</span><span class="tt">${inline(appendixHeading?.[1] || 'Lampiran')}</span></a>` : ''}`;
  return `<div class="sx" id="sx" data-script data-episode="${escape(selected.id)}">
<div class="sx-scroll" id="sx-scroll"><article class="sx-doc">${article}</article></div>
<aside class="sx-panel" id="sx-panel" aria-label="Catatan naskah">
<div class="sx-ptabs" role="tablist" aria-label="Panel naskah"><button type="button" role="tab" class="sx-ptab" id="sx-tab-notes" data-sx-tab="notes" aria-selected="true" aria-controls="sx-pane-notes">Catatan<span class="sx-n" id="sx-tab-count"></span></button><button type="button" role="tab" class="sx-ptab" id="sx-tab-toc" data-sx-tab="toc" aria-selected="false" aria-controls="sx-pane-toc">Daftar isi</button><span class="spacer"></span><button type="button" class="icon-btn" data-sx-close aria-label="Tutup panel">✕</button></div>
<div class="sx-pane" id="sx-pane-notes" role="tabpanel" aria-labelledby="sx-tab-notes"><div class="sx-filter" role="group" aria-label="Saring catatan"><button type="button" class="chip" data-sx-filter="all" aria-pressed="true">Semua <span id="sx-n-all">0</span></button><button type="button" class="chip" data-sx-filter="stale" aria-pressed="false">Paragraf berubah <span id="sx-n-stale">0</span></button></div><div class="sx-list" id="sx-list"><p class="sx-empty">${demoMode ? 'Memuat catatan demo…' : 'Memuat catatan dari SQLite…'}</p></div></div>
<nav class="sx-pane sx-toc" id="sx-pane-toc" role="tabpanel" aria-labelledby="sx-tab-toc" hidden>${toc}</nav>
<div class="sx-foot"><span><kbd>J</kbd><kbd>K</kbd> pindah ¶</span><span><kbd>C</kbd> catatan</span><span><kbd>Esc</kbd> selesai</span><span><kbd>⌘K</kbd> perintah</span></div></aside></div>`;
}

function renderResearch(selected, research, urls, base = 'research') {
  let { html, toc } = renderMarkdown(research.current.text);
  if (base === 'script') {
    html = html.replace(/\[SARKAS\]/g, '<mark class="sc-sarkas" title="Kalimat sarkas: tidak dibaca TTS">SARKAS</mark>')
      .replace(/\[(QUOTE[^\]]*)\]/g, '<span class="sc-quote">[$1]</span>')
      .replace(/(<p[^>]*>)\[([A-Z]{3,10})\]\s*/g, (_, open, loc) => `${open}<span class="sc-loc" style="--c:${locColor(loc)}">${loc}</span> `);
  }
  const tabs = base === 'script' ? '' : `<div class="rs-tabs" role="navigation" aria-label="Dokumen riset">${research.docs.map(doc => `<a class="rs-tab" href="${escape(urls.research(selected.id, doc.key))}"${doc.key === research.current.key ? ' aria-current="page"' : ''}>${escape(doc.label)}</a>`).join('')}</div>`;
  const outline = toc.filter(item => item.level >= 2).map(item => `<a class="rs-toc-l${item.level}" href="#${escape(item.id)}">${escape(item.text.replace(/[`*]/g, ''))}</a>`).join('');
  return `<section class="rs-wrap">${tabs}<div class="rs-grid"><article class="rs-doc">${html}<p class="fl-hint">Sumber: <code>episodes/${escape(selected.id)}/${escape(research.current.file)}</code> · terakhir diubah ${editedAt(research.current.version)}</p></article>
${outline ? `<nav class="rs-toc" aria-label="Daftar isi"><span class="eyebrow">Daftar isi</span>${outline}</nav>` : ''}</div></section>`;
}

function renderChannel(selected, channel, urls) {
  let { html, toc } = renderMarkdown(channel.current.text);
  html = html.replace(/<pre>([\s\S]*?)<\/pre>/g, (_, codeHtml) => `<pre>${codeHtml}</pre><div class="fl-row"><button type="button" class="fl-copy" data-copy="${codeHtml}" data-label="Salin teks">Salin teks</button></div>`);
  const tabs = channel.docs.map(doc => `<a class="rs-tab" href="${escape(urls.channel(doc.key, selected?.id))}"${doc.key === channel.current.key ? ' aria-current="page"' : ''}>${escape(doc.label)}</a>`).join('');
  const outline = toc.filter(item => item.level >= 2).map(item => `<a class="rs-toc-l${item.level}" href="#${escape(item.id)}">${escape(item.text.replace(/[`*]/g, ''))}</a>`).join('');
  return `<section class="rs-wrap" data-channel><div class="rs-tabs" role="navigation" aria-label="Dokumen channel">${tabs}</div>
<div class="rs-grid"><article class="rs-doc">${html}<p class="fl-hint">Sumber: <code>${escape(channel.current.file)}</code> · terakhir diubah ${editedAt(channel.current.version)}</p></article>
${outline ? `<nav class="rs-toc" aria-label="Daftar isi"><span class="eyebrow">DAFTAR ISI</span>${outline}</nav>` : ''}</div></section>`;
}

const CAL_TYPE = { tayang: 'Tayang', short: 'Short', evaluasi: 'Evaluasi', tugas: 'Tugas' };
const CAL_STATUS = { rencana: 'Rencana', terjadwal: 'Terjadwal', berjalan: 'Berjalan', selesai: 'Selesai', batal: 'Batal' };
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const DAYS_LONG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function renderCalendar(calendar, urls) {
  const [year, mon] = calendar.month.split('-').map(Number);
  const shift = delta => { const d = new Date(Date.UTC(year, mon - 1 + delta, 1)); return d.toISOString().slice(0, 7); };
  const prevMonth = shift(-1), nextMonth = shift(1);
  const hasPrev = !calendar.allowedMonths || calendar.allowedMonths.includes(prevMonth);
  const hasNext = !calendar.allowedMonths || calendar.allowedMonths.includes(nextMonth);
  const first = new Date(Date.UTC(year, mon - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const byDate = new Map();
  for (const event of calendar.events) byDate.set(event.date, [...(byDate.get(event.date) || []), event]);
  const chip = event => `<a class="cal-chip t-${event.type} s-${event.status}" href="#ev-${escape(event.id)}" title="${escape(`${event.time ? event.time + ' · ' : ''}${event.title} (${CAL_STATUS[event.status]})`)}">${event.time ? `<b>${escape(event.time)}</b> ` : ''}${escape(event.title)}</a>`;
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<div class="cal-cell pad" aria-hidden="true"></div>');
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${calendar.month}-${String(day).padStart(2, '0')}`;
    const items = byDate.get(date) || [];
    cells.push(`<div class="cal-cell${date === calendar.today ? ' today' : ''}${date < calendar.today ? ' past' : ''}" data-date="${date}"><span class="cal-day">${day}</span>${items.map(chip).join('')}</div>`);
  }
  while (cells.length % 7) cells.push('<div class="cal-cell pad" aria-hidden="true"></div>');
  const fmtDate = date => { const d = new Date(`${date}T00:00:00Z`); return `${DAYS_LONG[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`; };
  const row = event => `<li class="cal-item s-${event.status}${event.date === calendar.today ? ' today' : ''}" id="ev-${escape(event.id)}"><div class="cal-when"><span>${fmtDate(event.date)}</span><b>${event.time ? `${escape(event.time)} WIB` : 'Sepanjang hari'}</b></div><div class="cal-what"><div class="cal-tags"><span class="cal-type t-${event.type}">${CAL_TYPE[event.type]}</span><span class="cal-status s-${event.status}">${CAL_STATUS[event.status]}</span>${event.episode ? `<span class="cal-ep">${escape(episodeName(event.episode))}</span>` : ''}</div><h3>${escape(event.title)}</h3>${event.note ? `<p>${escape(event.note)}</p>` : ''}${event.link ? `<a class="up-link" href="${escape(event.link)}" target="_blank" rel="noopener">${escape(event.link)} ↗</a>` : ''}</div></li>`;
  const upcoming = calendar.events.filter(event => event.date >= calendar.today && !['selesai', 'batal'].includes(event.status));
  const past = calendar.events.filter(event => !upcoming.includes(event)).reverse();
  const prevBtn = hasPrev ? `<a class="cal-nav" href="${escape(urls.calendar(prevMonth))}" aria-label="Bulan sebelumnya">‹</a>` : '<span class="cal-nav" aria-disabled="true" style="opacity:.35">‹</span>';
  const nextBtn = hasNext ? `<a class="cal-nav" href="${escape(urls.calendar(nextMonth))}" aria-label="Bulan berikutnya">›</a>` : '<span class="cal-nav" aria-disabled="true" style="opacity:.35">›</span>';
  return `<section class="fl-wrap" data-calendar>
<div class="cal-head">${prevBtn}<h2>${MONTHS[mon - 1]} ${year}</h2>${nextBtn}<a class="cal-today" href="${escape(urls.calendar(calendar.today.slice(0, 7)))}">Hari ini</a><span class="cal-legend">${Object.entries(CAL_TYPE).map(([key, text]) => `<span class="cal-type t-${key}">${text}</span>`).join('')}</span><a class="fl-copy cal-ics" href="${escape(urls.ics())}" download>Unduh .ics</a></div>
<div class="cal-grid" role="grid" aria-label="Kalender ${MONTHS[mon - 1]} ${year}">${DAYS.map(day => `<div class="cal-dow" role="columnheader">${day}</div>`).join('')}${cells.join('')}</div>
<div class="cal-lists"><div><h2 class="cal-h">Akan datang <span>${upcoming.length}</span></h2>${upcoming.length ? `<ol class="cal-list">${upcoming.map(row).join('')}</ol>` : '<p class="fl-hint">Tidak ada agenda terbuka.</p>'}</div>
<details class="cal-past"${upcoming.length ? '' : ' open'}><summary>Selesai &amp; lewat <span>${past.length}</span></summary><ol class="cal-list">${past.map(row).join('')}</ol></details></div>
<p class="fl-hint">Sumber: <code>channel/calendar.json</code> · terakhir diubah ${editedAt(calendar.version)} · semua jam WIB.</p></section>`;
}

export const MENUS = [
  { key: 'kemasan', text: 'Kemasan', group: 'Produksi', ready: episode => episode.kemasan, sub: 'Judul dan opsi thumbnail dengan pratinjau feed HP' },
  { key: 'research', text: 'Riset', group: 'Produksi', ready: episode => episode.research, sub: 'Angka bersumber, kronologi, alur, dan sinyal audiens per episode' },
  { key: 'kerangka', text: 'Kerangka', group: 'Produksi', ready: episode => episode.kerangka, sub: 'Kerangka cerita sebelum naskah: penonton, Story Spine, hook, beat sheet HEIA, loop, dan ACC' },
  { key: 'script', text: 'Naskah', group: 'Produksi', ready: episode => episode.script, sub: 'Narasi per bagian, label lokasi, kutipan suara asli, dan catatan per paragraf' },
  { key: 'storyboard', text: 'Review Storyboard', group: 'Produksi', ready: episode => episode.storyboard, sub: 'Audio, gambar adegan, dan catatan review tersimpan otomatis' },
  { key: 'flow', text: 'Klip Flow', group: 'Produksi', ready: episode => episode.flow, sub: 'Template salin-tempel prompt gerak untuk generator video AI' },
  { key: 'final', text: 'Video Final', group: 'Produksi', ready: episode => Boolean(episode.video), sub: 'Tonton final.mp4 dan beri catatan bertimestamp ala Frame.io' },
  { key: 'upload', text: 'Upload YouTube', group: 'Produksi', ready: episode => episode.upload, sub: 'Judul, deskripsi, thumbnail, tag, dan checklist YouTube Studio' },
  { key: 'channel', text: 'Channel', group: 'Channel', sub: 'Observasi analytics, riset pertumbuhan YouTube, dan action plan' },
  { key: 'calendar', text: 'Kalender', group: 'Channel', sub: 'Jadwal tayang, Short, evaluasi 72 jam, dan tugas channel (WIB)' }
];

const STATUS_TEXT = {
  kemasan: ['Opsi thumbnail siap', 'Belum ada opsi thumbnail'],
  kerangka: ['Kerangka tersedia', 'Belum ada kerangka'],
  research: ['Riset tersedia', 'Belum ada riset'],
  script: ['Naskah tersedia', 'Belum ada naskah'],
  storyboard: ['Siap review', 'Belum ada preview'],
  flow: ['Rencana klip siap', 'Belum ada rencana klip'],
  upload: ['Paket upload siap', 'Belum ada paket upload'],
  final: ['Final tersedia', 'Belum dirender'],
  channel: ['Dokumen channel siap', 'Belum ada dokumen'],
  calendar: ['Kalender siap', 'Belum ada kalender']
};

function airingText(event) {
  const date = new Date(`${event.date}T00:00:00Z`);
  return `Tayang ${DAYS_LONG[date.getUTCDay()].slice(0, 3)}, ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()].slice(0, 3)}${event.time ? ` · ${event.time}` : ''} · ${CAL_STATUS[event.status].toLowerCase()}`;
}

export function renderStudio({
  menu, episodes, selected,
  flowPlan = null, uploadPack = null, research = null, script = null,
  channel = null, calendar = null, schedule = {}, chapters = null,
  kemasan = null, kerangka = null,
  studio = { name: 'Studio Demo', monogram: 'S', channelName: 'Studio Demo', repoUrl: 'https://github.com/nazhifsetya27/content-studio' },
  urls = createServerUrls(),
  demoMode = false
}) {
  const current = MENUS.find(item => item.key === menu) || MENUS[0];
  const nav = item => {
    const ready = item.ready && selected ? ` data-ready="${Boolean(item.ready(selected))}"` : '';
    const href = urls.menu(item.key, selected?.id);
    return `<a class="nav" data-icon="${item.key}" href="${escape(href)}"${menu === item.key ? ' aria-current="page"' : ''}${ready}>${item.text}</a>`;
  };
  const navGroups = ['Produksi', 'Channel'].map(group => `<div class="nav-group"><div class="nav-label">${group}</div>${MENUS.filter(item => item.group === group).map(nav).join('')}</div>`).join('');
  const options = episodes.map((episode, index) => {
    const ready = { kemasan: episode.kemasan, kerangka: episode.kerangka, research: episode.research, script: episode.script, storyboard: episode.storyboard, flow: episode.flow, upload: episode.upload, final: Boolean(episode.video), channel: Boolean(channel), calendar: Boolean(calendar) }[menu];
    return `<a id="episode-option-${index}" class="ep-option" role="option" aria-selected="${episode.id === selected?.id}" tabindex="-1" href="${escape(urls.menu(menu, episode.id))}" data-search="${escape(`${label(episode.id)} ${episodeName(episode.id)}`.toLowerCase())}"><span class="ep-number">${escape(episodeNumber(episode.id))}</span><span class="ep-option-copy"><span class="ep-name">${escape(episodeName(episode.id))}</span><span class="ep-status${ready ? ' ready' : ''}"><i aria-hidden="true"></i>${STATUS_TEXT[menu][ready ? 0 : 1]}</span></span><span class="ep-check" aria-hidden="true">✓</span></a>`;
  }).join('');
  const airing = selected && schedule[selected.id];
  const picker = episodes.length && menu !== 'calendar' ? `<div class="ep-picker" data-episode-picker><span class="sr" id="episode-label">Episode</span><button type="button" class="ep-trigger" id="episode-trigger" aria-expanded="false" aria-haspopup="dialog" aria-controls="episode-panel" aria-labelledby="episode-label episode-current"><span class="ep-number" aria-hidden="true">${escape(episodeNumber(selected.id))}</span><span class="ep-name" id="episode-current">${escape(episodeName(selected.id))}</span>${ICONS.chevron}</button>
${airing ? `<div class="ep-air"><i class="dot s-${escape(airing.status)}"></i>${escape(airingText(airing))}</div>` : '<div class="ep-air"><i class="dot"></i>Belum ada jadwal tayang</div>'}
<div id="episode-panel" class="ep-panel" role="dialog" aria-label="Pilih episode" hidden><div class="ep-heading">Pilih episode<span class="ep-count">${episodes.length} episode</span></div><div class="ep-search-wrap">${ICONS.search}<input class="ep-search" id="episode-search" type="search" role="combobox" aria-label="Cari episode" placeholder="Cari episode…" autocomplete="off" spellcheck="false" aria-autocomplete="list" aria-controls="episode-list" aria-expanded="false"></div><div class="ep-list" id="episode-list" role="listbox" aria-label="Episode">${options}</div><div class="ep-no-results" id="episode-empty" role="status" hidden>Tidak ada episode yang cocok.</div><div class="ep-foot"><kbd>↑</kbd><kbd>↓</kbd> pilih <kbd>↵</kbd> buka<span><kbd>esc</kbd> tutup</span></div></div></div>` : '';
  const empty = (heading, text) => `<section class="empty"><span class="eyebrow">Menunggu output pipeline</span><h2>${heading}</h2><p>${text}</p></section>`;
  let content, actions = '';
  if (menu === 'calendar') {
    content = calendar
      ? renderCalendar(calendar, urls)
      : empty('Kalender belum dibuat', 'Tulis <code>channel/calendar.json</code> berisi <code>{"events": [...]}</code>.');
  } else if (menu === 'channel') {
    content = channel
      ? renderChannel(selected, channel, urls)
      : empty('Dokumen channel belum tersedia', 'Tulis <code>channel/riset-pertumbuhan.md</code> dan <code>channel/action-plan.md</code>.');
  } else if (!selected) {
    content = empty('Belum ada episode', 'Episode akan muncul otomatis dari folder <code>episodes/&lt;episode&gt;/</code>.');
  } else if (menu === 'kemasan') {
    content = kemasan
      ? renderKemasan(selected, kemasan, urls, studio)
      : empty('Opsi thumbnail belum ada', `Isi <code>thumbnail.variants</code> di <code>episodes/${escape(selected.id)}/scenes.json</code> lalu simpan gambarnya di <code>out/thumbnail-opsi/</code>.`);
  } else if (menu === 'kerangka') {
    content = kerangka
      ? renderKerangka(selected, kerangka)
      : empty('Kerangka belum dibuat', `Susun <code>episodes/${escape(selected.id)}/kerangka.json</code> sesudah riset. Naskah baru ditulis sesudah kerangka di-ACC di halaman ini.`);
  } else if (menu === 'research') {
    content = research
      ? renderResearch(selected, research, urls)
      : empty('Riset belum tersedia', `Tulis <code>episodes/${escape(selected.id)}/research.md</code> (dan bahan per jalur di <code>research-raw/*.md</code>).`);
  } else if (menu === 'script') {
    if (script) {
      const draft = script.current.key === 'draf' && script.paragraphs;
      content = draft ? renderScriptDraft(selected, script, demoMode) : renderResearch(selected, script, urls, 'script');
      actions = `<div class="seg" role="navigation" aria-label="Dokumen naskah">${script.docs.map(doc => `<a href="${escape(urls.script(selected.id, doc.key))}"${doc.key === script.current.key ? ' aria-current="page"' : ''}>${doc.key === 'draf' ? 'Draf' : 'Produksi'}</a>`).join('')}</div><span class="spacer"></span>`
        + (draft ? `<span class="tb-status" id="sc-notes-st" role="status">Memuat catatan…</span><button type="button" class="btn" id="sc-notes-retry" hidden>Coba lagi</button><button type="button" class="btn hide-sm" id="sc-notes-copy" data-cmd-action="Salin semua catatan naskah" disabled>${ICONS.copy}Salin catatan</button><button type="button" class="icon-btn" id="sx-panel-toggle" aria-controls="sx-panel" aria-pressed="true" aria-label="Panel catatan" title="Panel catatan">${ICONS.panel}</button>` : '');
    } else content = empty('Naskah belum tersedia', `Tulis <code>episodes/${escape(selected.id)}/script-draft.md</code> atau <code>script.md</code>.`);
  } else if (menu === 'storyboard') {
    content = selected.storyboard
      ? `<iframe class="storyboard" title="Review storyboard ${escape(selected.id)}" src="${escape(urls.episodeAsset(selected.id, 'out/review-suara/'))}" allow="autoplay; clipboard-write"></iframe>`
      : empty('Storyboard belum tersedia', `Preview episode ini belum dibuat. Output yang dibaca: <code>episodes/${escape(selected.id)}/out/review-suara/index.html</code>.`);
  } else if (menu === 'upload') {
    content = uploadPack
      ? renderUpload(selected, uploadPack, urls)
      : empty('Paket upload belum ada', `Simpan metadata upload di <code>episodes/${escape(selected.id)}/out/upload-pack.json</code> setelah video final dirender.`);
  } else if (menu === 'flow') {
    content = flowPlan
      ? renderFlow(selected, flowPlan, urls)
      : empty('Rencana klip Flow belum ada', `Simpan daftar klip gerak di <code>episodes/${escape(selected.id)}/out/flow-plan.json</code>.`);
  } else if (selected.video) {
    content = renderFinal(selected, chapters, urls, demoMode);
    actions = `<span class="spacer"></span><span class="tb-status hide-sm">${ICONS.clock}Render ${editedAt(selected.video.version).replace(/:\d{2} WIB$/, ' WIB')} · ${(selected.video.size / 1048576).toFixed(1)} MB</span>`;
  } else {
    content = empty('Belum dirender', `Video final episode ini belum tersedia di <code>episodes/${escape(selected.id)}/out/final.mp4</code>.`);
  }
  const crumb = selected && !['channel', 'calendar'].includes(menu) ? `<span class="crumb-ep">${escape(episodeNumber(selected.id))} ${escape(episodeName(selected.id))}</span><span class="crumb-sep" aria-hidden="true">/</span>` : '';
  const commands = JSON.stringify({
    episodes: episodes.map(episode => ({ label: `${episodeNumber(episode.id)} ${episodeName(episode.id)}`, href: urls.menu(menu, episode.id), current: episode.id === selected?.id })),
    menus: MENUS.map(item => ({ label: item.text, href: urls.menu(item.key, selected?.id), current: item.key === menu }))
  }).replace(/</g, '\\u003c');
  const finalPage = menu === 'final' && selected?.video;
  const demoBanner = demoMode
    ? `<div class="demo-strip" role="note"><span class="demo-badge">DEMO INTERAKTIF</span><span>Data fiktif · Coba tulis catatan, pilih thumbnail, ACC kerangka, atau tekan <kbd>⌘K</kbd>. Semua perubahan tersimpan di browser Anda.</span>${studio.repoUrl ? `<a href="${escape(studio.repoUrl)}" target="_blank" rel="noopener">Kode sumber GitHub ↗</a>` : ''}<button type="button" class="demo-reset" id="demo-reset">Reset data demo</button></div>`
    : '';
  const sideFoot = demoMode
    ? `<div class="side-foot"><div><span class="dot s-terjadwal"></span> Mode Demo · localStorage</div><div class="side-links"><a href="https://nazhifsetya.pages.dev/">← Portfolio</a>${studio.repoUrl ? `<span>·</span><a href="${escape(studio.repoUrl)}" target="_blank" rel="noopener">GitHub ↗</a>` : ''}</div></div>`
    : `<div class="side-foot"><span class="dot s-selesai"></span>Lokal · Node.js + SQLite</div>`;
  const demoScript = demoMode ? `<script src="${escape(urls.asset('demo-backend.js'))}"></script>` : '';
  return `<!doctype html>
<html lang="id" data-base="${escape(urls.basePath)}"${demoMode ? ' data-demo="true"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Content Studio: meja review produksi video YouTube bergaya Linear & Frame.io — riset, kerangka cerita, naskah, storyboard bersuara, klip AI, kemasan, review video bertimestamp, upload, dan kalender.">
<title>${current.text} · Content Studio</title><link rel="stylesheet" href="${escape(urls.asset('studio.css'))}">${finalPage ? `<link rel="stylesheet" href="${escape(urls.asset('final-feedback.css'))}">` : ''}</head>
<body><div class="app" id="app" data-menu="${menu}" data-episode="${escape(selected?.id || '')}">
<aside class="sidebar" id="sidebar" aria-label="Navigasi"><a class="ws" href="${escape(urls.home(selected?.id))}"><span class="ws-logo" aria-hidden="true">${escape(studio.monogram)}</span><span><b>${escape(studio.name)}</b><small>Content Studio</small></span></a>
<button type="button" class="search" data-palette-open>${ICONS.search}<span>Cari atau lompat…</span><kbd>⌘K</kbd></button>
${picker}<nav aria-label="Menu pipeline">${navGroups}</nav>
${sideFoot}</aside>
<div class="scrim" id="scrim" hidden></div>
<main class="workspace">${demoBanner}<header class="topbar"><button type="button" class="icon-btn nav-toggle" id="nav-toggle" aria-controls="sidebar" aria-expanded="false" aria-label="Buka menu">${ICONS.menu}</button><div class="crumb">${crumb}<h1 title="${escape(current.sub)}">${current.text}</h1></div>${actions}</header>
<div class="view">${content}</div></main></div>
<script type="application/json" id="studio-commands">${commands}</script>
${demoScript}<script src="${escape(urls.asset('studio-shell.js'))}" defer></script><script src="${escape(urls.asset('studio-picker.js'))}" defer></script>${menu === 'flow' && flowPlan ? `<script src="${escape(urls.asset('flow-studio.js'))}" defer></script>` : ''}${menu === 'upload' && uploadPack ? `<script src="${escape(urls.asset('upload-studio.js'))}" defer></script>` : ''}${menu === 'kemasan' && kemasan ? `<script src="${escape(urls.asset('kemasan-studio.js'))}" defer></script>` : ''}${menu === 'kerangka' && kerangka ? `<script src="${escape(urls.asset('kerangka-studio.js'))}" defer></script>` : ''}${finalPage ? `<script type="module" src="${escape(urls.asset('final-feedback.mjs'))}"></script>` : ''}${menu === 'script' && script?.paragraphs && script.current.key === 'draf' ? `<script src="${escape(urls.asset('script-notes.js'))}" defer></script>` : ''}</body></html>`;
}
