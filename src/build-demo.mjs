// Generator situs demo statis (show-off interaktif tanpa server Node/SQLite).
// Pemakaian: node src/build-demo.mjs [--base=/content-studio] [--out=dist-demo]
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderStudio, createStaticUrls } from './studio.mjs';
import {
  discoverEpisodes, loadStudioMeta, loadFlowPlan, loadResearch,
  loadScript, loadChannel, loadCalendar, loadChapters,
  loadUploadPack, loadKemasan, loadKerangka, calendarIcs
} from './server.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const clientRoot = resolve(dirname(fileURLToPath(import.meta.url)), 'client');

function parseArgs(argv) {
  let base = '/content-studio';
  let out = resolve(projectRoot, 'dist-demo');
  for (const arg of argv) {
    if (arg.startsWith('--base=')) base = arg.slice(7);
    else if (arg.startsWith('--out=')) out = resolve(arg.slice(6));
  }
  return { base: base.replace(/\/+$/, ''), out };
}

function writePage(outDir, relPath, html) {
  const full = join(outDir, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, html, 'utf8');
}

async function main() {
  const { base, out } = parseArgs(process.argv.slice(2));
  const today = '2026-12-01';
  const defaultMonth = today.slice(0, 7);
  const urls = createStaticUrls(base, defaultMonth);
  const studio = await loadStudioMeta(projectRoot);
  const episodes = await discoverEpisodes(projectRoot);
  const calendar = await loadCalendar(projectRoot);
  const schedule = {};
  for (const event of calendar?.events || []) if (event.type === 'tayang' && event.episode) schedule[event.episode] = event;

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  // 1. Salin aset client CSS/JS
  const clientFiles = [
    'studio.css', 'final-feedback.css', 'studio-shell.js', 'studio-picker.js',
    'kerangka-studio.js', 'kemasan-studio.js', 'script-notes.js',
    'flow-studio.js', 'upload-studio.js', 'review-notes.js',
    'final-feedback.mjs', 'final-feedback-utils.mjs'
  ];
  for (const file of clientFiles) {
    cpSync(join(clientRoot, file), join(out, file));
  }

  // 2. Siapkan seed data demo interaktif (selaras dengan hash & videoVersion aktual)
  const seed = {
    videoVersions: {},
    scriptParagraphs: {},
    finalNotes: {},
    scriptNotes: {},
    storyboardNotes: {},
    kerangka: {},
    kemasan: {},
    flow: {},
    upload: {}
  };

  for (const ep of episodes) {
    if (ep.video) seed.videoVersions[ep.id] = String(ep.video.version);
    const sc = await loadScript(projectRoot, ep.id, 'draf').catch(() => null);
    if (sc?.paragraphs) seed.scriptParagraphs[ep.id] = sc.paragraphs;
  }

  const ep2 = '002-kopi-gerobak-vs-kafe';
  const ep2Obj = episodes.find(e => e.id === ep2);
  if (ep2Obj?.video) {
    const v = String(ep2Obj.video.version);
    seed.finalNotes[ep2] = {
      notes: [
        {
          id: '11111111-1111-4111-8111-111111111101',
          videoVersion: v,
          positionMs: 2200,
          note: 'Pembuka kontras Rp12,5 jt vs Rp185 jt langsung terbaca jelas. Pertahankan tempo potongannya.',
          createdAt: '2026-11-30T13:10:00.000Z',
          updatedAt: '2026-11-30T13:10:00.000Z',
          resolvedAt: '2026-11-30T13:22:00.000Z'
        },
        {
          id: '11111111-1111-4111-8111-111111111102',
          videoVersion: v,
          positionMs: 12400,
          note: 'Tahan kartu angka 2,8 bulan vs 35,9 bulan setengah detik lebih lama supaya penonton sempat membaca sub-catatan.',
          createdAt: '2026-11-30T13:15:00.000Z',
          updatedAt: '2026-11-30T13:15:00.000Z',
          resolvedAt: null
        },
        {
          id: '11111111-1111-4111-8111-111111111103',
          videoVersion: v,
          positionMs: 18200,
          note: 'Pastikan end screen tidak menutupi angka strategi validasi 90 hari di sisi kanan bawah.',
          createdAt: '2026-11-30T13:18:00.000Z',
          updatedAt: '2026-11-30T13:18:00.000Z',
          resolvedAt: null
        }
      ],
      previousNotes: [
        {
          id: '11111111-1111-4111-8111-111111111099',
          videoVersion: '1700000000000',
          positionMs: 8500,
          note: 'Render v1: audio cue terlalu keras di transisi bab 2 (sudah diturunkan di render terbaru).',
          createdAt: '2026-11-29T10:00:00.000Z',
          updatedAt: '2026-11-29T10:00:00.000Z',
          resolvedAt: '2026-11-30T12:00:00.000Z'
        }
      ]
    };
  }

  const ep2Paras = seed.scriptParagraphs[ep2] || [];
  if (ep2Paras.length >= 6) {
    const p1 = ep2Paras[0];
    const p5 = ep2Paras[4];
    seed.scriptNotes[ep2] = {
      [p1.id]: { paraId: p1.id, paraHash: p1.hash, paraText: p1.text, note: 'Pembuka langsung gambar nyata di jam 07:30 — cocok dengan hook h1.', updatedAt: '2026-11-28T11:30:00.000Z' },
      [p5.id]: { paraId: p5.id, paraHash: p5.hash, paraText: p5.text, note: 'Tekankan bahwa biaya sewa & listrik tetap jalan meski hujan seharian.', updatedAt: '2026-11-28T11:35:00.000Z' }
    };
  }

  seed.storyboardNotes[`${ep2}:1`] = {
    '01': 'Kontras warna ungu & hijau pada kartu angka langsung terbaca di layar kecil.',
    '04': 'Beri jeda napas 0,4 detik sebelum mengucapkan 35,9 bulan.'
  };

  const ep2Kr = await loadKerangka(projectRoot, ep2);
  seed.kerangka[ep2] = {
    status: { acc: true, accStale: false, hook: 'h1', updatedAt: '2026-11-26T14:00:00.000Z' },
    notes: {
      b04: { item: 'b04', itemHash: ep2Kr?.items.get('b04') || '', note: 'Jadikan titik ini sebagai puncak twist utama sebelum membahas risiko gerobak.', updatedAt: '2026-11-26T13:55:00.000Z' }
    }
  };
  seed.kerangka['001-mesin-cuci-koin-kampus'] = {
    status: { acc: false, accStale: false, hook: 'h1', updatedAt: '2026-11-29T09:00:00.000Z' },
    notes: {
      umum: { item: 'umum', itemHash: 'umum', note: 'Lengkapi estimasi tarif gas komersial dulu sebelum ACC.', updatedAt: '2026-11-29T09:00:00.000Z' }
    }
  };

  seed.kemasan[ep2] = { thumb: 'gerobak-vs-kafe', updatedAt: '2026-11-30T13:00:00.000Z' };
  seed.kemasan['001-mesin-cuci-koin-kampus'] = { thumb: 'mahasiswa-antre', updatedAt: '2026-11-29T09:10:00.000Z' };

  seed.flow[ep2] = { '01': true, '02': true, '04': false, '05': false };
  seed.upload[ep2] = { video: true, title: true, description: true, thumbnail: true, tags: true, settings: true, subtitles: false, endscreen: false, checks: false, published: false };

  // Gabungkan seed + demo-backend.js ke satu file demo-backend.js di output
  const backendSrc = readFileSync(join(clientRoot, 'demo-backend.js'), 'utf8');
  const bundledBackend = `window.__STUDIO_DEMO_SEED__ = ${JSON.stringify(seed).replace(/</g, '\\u003c')};\n${backendSrc}`;
  writeFileSync(join(out, 'demo-backend.js'), bundledBackend, 'utf8');

  // 3. Salin aset media episode + patch review-suara/index.html agar memuat demo-backend.js
  for (const ep of episodes) {
    const epSrc = join(projectRoot, 'episodes', ep.id);
    const epDst = join(out, 'episodes', ep.id);
    const copyIfExists = rel => {
      const from = join(epSrc, rel);
      if (existsSync(from)) cpSync(from, join(epDst, rel), { recursive: true });
    };
    copyIfExists('assets/voice.wav');
    copyIfExists('out/final.mp4');
    copyIfExists('out/subtitles.srt');
    copyIfExists('out/thumbnail-opsi');
    copyIfExists('out/review-suara/img');
    const revHtmlPath = join(epSrc, 'out/review-suara/index.html');
    if (existsSync(revHtmlPath)) {
      let revHtml = readFileSync(revHtmlPath, 'utf8');
      revHtml = revHtml.replace(
        '<script src="/review-notes.js"></script>',
        `<script src="${base}/demo-backend.js"></script><script src="${base}/review-notes.js"></script>`
      );
      writePage(epDst, 'out/review-suara/index.html', revHtml);
    }
  }

  // 4. Render seluruh halaman Episode × Menu
  let pageCount = 0;
  for (const ep of episodes) {
    // Kemasan
    const kemasan = await loadKemasan(projectRoot, ep.id);
    if (kemasan) kemasan.pick = seed.kemasan[ep.id] || null;
    writePage(out, `ep/${ep.id}/kemasan/index.html`, renderStudio({ menu: 'kemasan', episodes, selected: ep, kemasan, schedule, studio, urls, demoMode: true }));
    pageCount++;

    // Riset (index + per-doc tabs)
    const resDefault = await loadResearch(projectRoot, ep.id, null);
    writePage(out, `ep/${ep.id}/research/index.html`, renderStudio({ menu: 'research', episodes, selected: ep, research: resDefault, schedule, studio, urls, demoMode: true }));
    pageCount++;
    for (const doc of resDefault?.docs || []) {
      const resDoc = await loadResearch(projectRoot, ep.id, doc.key);
      writePage(out, `ep/${ep.id}/research/${doc.key}/index.html`, renderStudio({ menu: 'research', episodes, selected: ep, research: resDoc, schedule, studio, urls, demoMode: true }));
      pageCount++;
    }

    // Kerangka
    const kerangka = await loadKerangka(projectRoot, ep.id);
    if (kerangka) {
      const s = seed.kerangka[ep.id] || { status: { acc: false, accStale: false, hook: null }, notes: {} };
      kerangka.state = { status: s.status, notes: Object.values(s.notes || {}) };
    }
    writePage(out, `ep/${ep.id}/kerangka/index.html`, renderStudio({ menu: 'kerangka', episodes, selected: ep, kerangka, schedule, studio, urls, demoMode: true }));
    pageCount++;

    // Naskah (index + per-doc tabs)
    const scDefault = await loadScript(projectRoot, ep.id, null);
    writePage(out, `ep/${ep.id}/script/index.html`, renderStudio({ menu: 'script', episodes, selected: ep, script: scDefault, schedule, studio, urls, demoMode: true }));
    pageCount++;
    for (const doc of scDefault?.docs || []) {
      const scDoc = await loadScript(projectRoot, ep.id, doc.key);
      writePage(out, `ep/${ep.id}/script/${doc.key}/index.html`, renderStudio({ menu: 'script', episodes, selected: ep, script: scDoc, schedule, studio, urls, demoMode: true }));
      pageCount++;
    }

    // Storyboard
    writePage(out, `ep/${ep.id}/storyboard/index.html`, renderStudio({ menu: 'storyboard', episodes, selected: ep, schedule, studio, urls, demoMode: true }));
    pageCount++;

    // Klip Flow
    const flowPlan = ep.flow ? await loadFlowPlan(projectRoot, ep.id) : null;
    if (flowPlan) {
      const epFlow = seed.flow[ep.id] || {};
      for (const clip of flowPlan.clips) clip.done = clip.imported || Boolean(epFlow[clip.nn]);
    }
    writePage(out, `ep/${ep.id}/flow/index.html`, renderStudio({ menu: 'flow', episodes, selected: ep, flowPlan, schedule, studio, urls, demoMode: true }));
    pageCount++;

    // Video Final
    const chapters = ep.video ? await loadChapters(projectRoot, ep.id) : null;
    const finalHtml = renderStudio({ menu: 'final', episodes, selected: ep, chapters, schedule, studio, urls, demoMode: true });
    writePage(out, `ep/${ep.id}/final/index.html`, finalHtml);
    pageCount++;

    // Landing utama `/content-studio/` langsung menampilkan Video Final episode teratas (Frame.io + Linear showcase!)
    if (ep.id === episodes[0]?.id) {
      writePage(out, 'index.html', finalHtml);
      pageCount++;
    }

    // Upload YouTube
    const uploadPack = ep.upload ? await loadUploadPack(projectRoot, ep.id) : null;
    if (uploadPack) uploadPack.progress = seed.upload[ep.id] || {};
    writePage(out, `ep/${ep.id}/upload/index.html`, renderStudio({ menu: 'upload', episodes, selected: ep, uploadPack, schedule, studio, urls, demoMode: true }));
    pageCount++;
  }

  // 5. Halaman Channel (index + semua tab)
  const chDefault = await loadChannel(projectRoot, null);
  writePage(out, 'channel/index.html', renderStudio({ menu: 'channel', episodes, selected: episodes[0], channel: chDefault, schedule, studio, urls, demoMode: true }));
  pageCount++;
  for (const doc of chDefault?.docs || []) {
    const chDoc = await loadChannel(projectRoot, doc.key);
    writePage(out, `channel/${doc.key}/index.html`, renderStudio({ menu: 'channel', episodes, selected: episodes[0], channel: chDoc, schedule, studio, urls, demoMode: true }));
    pageCount++;
  }

  // 6. Halaman Kalender (2026-11, 2026-12, 2027-01) + file calendar.ics
  const allowedMonths = ['2026-11', '2026-12', '2027-01'];
  if (calendar) {
    writeFileSync(join(out, 'calendar.ics'), calendarIcs(calendar.events, studio.channelName), 'utf8');
    for (const month of allowedMonths) {
      const calHtml = renderStudio({
        menu: 'calendar',
        episodes,
        selected: episodes[0],
        calendar: { ...calendar, month, today, allowedMonths },
        schedule,
        studio,
        urls,
        demoMode: true
      });
      writePage(out, `calendar/${month}/index.html`, calHtml);
      pageCount++;
      if (month === defaultMonth) {
        writePage(out, 'calendar/index.html', calHtml);
        pageCount++;
      }
    }
  }

  console.log(`Static demo dibangun di ${out}`);
  console.log(`Base path: ${base || '/'} · Total halaman HTML: ${pageCount}`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
