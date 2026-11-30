import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, createReadStream } from 'node:fs';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { dirname, join, resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderStudio } from './studio.mjs';
import { scriptParagraphs } from './markdown.mjs';
import { gate, loadAccessKey, parseRemoteHosts } from './remote-access.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const clientRoot = resolve(dirname(fileURLToPath(import.meta.url)), 'client');
const fail = (status, message) => Object.assign(new Error(message), { status });

function json(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(value));
}

async function readJson(req) {
  const expected = req.studioOrigin || `http://${req.headers.host}`;
  if (req.headers.origin && req.headers.origin !== expected) throw fail(403, 'Origin ditolak.');
  if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) throw fail(403, 'Origin ditolak.');
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw fail(415, 'Gunakan application/json.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 65536) throw fail(413, 'Catatan terlalu panjang.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw fail(400, 'JSON tidak valid.'); }
}

async function safeFile(root, relative) {
  const base = await realpath(root);
  const path = await realpath(join(base, relative));
  if (!path.startsWith(base + sep)) throw fail(404, 'Tidak ditemukan.');
  return path;
}

async function serveFile(req, res, path) {
  const info = await stat(path);
  if (!info.isFile()) throw fail(404, 'Tidak ditemukan.');
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.srt': 'application/x-subrip; charset=utf-8',
    '.wav': 'audio/wav',
    '.mp4': 'video/mp4'
  };
  const headers = { 'content-type': types[extname(path)] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' };
  let start = 0, end = info.size - 1, status = 200;
  if (req.headers.range) {
    const range = req.headers.range.match(/^bytes=(\d*)-(\d*)$/);
    if (range && (range[1] || range[2])) {
      if (range[1]) { start = Number(range[1]); end = range[2] ? Math.min(Number(range[2]), end) : end; }
      else { start = Math.max(0, info.size - Number(range[2])); }
    }
    if (!range || (!range[1] && !range[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= info.size) {
      res.writeHead(416, { ...headers, 'content-range': `bytes */${info.size}`, 'content-length': '0' });
      return res.end();
    }
    status = 206;
    headers['content-range'] = `bytes ${start}-${end}/${info.size}`;
  }
  headers['content-length'] = String(Math.max(0, end - start + 1));
  res.writeHead(status, headers);
  if (req.method === 'HEAD' || info.size === 0) return res.end();
  const stream = createReadStream(path, { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

async function availableFile(root, relative) {
  try {
    const info = await stat(await safeFile(root, relative));
    return info.isFile() && info.size > 0 ? info : null;
  } catch (error) {
    if (error.status === 404 || ['ENOENT', 'ENOTDIR'].includes(error.code)) return null;
    throw error;
  }
}

export async function loadStudioMeta(root) {
  const defaults = { name: 'Studio Demo', monogram: 'S', channelName: 'Studio Demo', repoUrl: 'https://github.com/nazhifsetya27/content-studio' };
  try {
    const raw = JSON.parse(await readFile(await safeFile(root, 'channel/studio.json'), 'utf8'));
    return {
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : defaults.name,
      monogram: typeof raw.monogram === 'string' && raw.monogram.trim() ? raw.monogram.trim().slice(0, 2) : defaults.monogram,
      channelName: typeof raw.channelName === 'string' && raw.channelName.trim() ? raw.channelName.trim() : defaults.channelName,
      repoUrl: typeof raw.repoUrl === 'string' ? raw.repoUrl.trim() : defaults.repoUrl
    };
  } catch {
    return defaults;
  }
}

const THUMB_KEY = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const THUMB_FILE = /^[a-zA-Z0-9][a-zA-Z0-9_-]*\.jpg$/;

export async function discoverEpisodes(root) {
  let entries;
  try { entries = await readdir(await safeFile(root, 'episodes'), { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT' || error.status === 404) return []; throw error; }
  const episodes = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(entry.name)) continue;
    const prefix = `episodes/${entry.name}/out`;
    const [research, scriptDraft, scriptFinal, storyboard, video, flow, upload] = await Promise.all([
      availableFile(root, `episodes/${entry.name}/research.md`),
      availableFile(root, `episodes/${entry.name}/script-draft.md`),
      availableFile(root, `episodes/${entry.name}/script.md`),
      availableFile(root, `${prefix}/review-suara/index.html`),
      availableFile(root, `${prefix}/final.mp4`),
      availableFile(root, `${prefix}/flow-plan.json`),
      availableFile(root, `${prefix}/upload-pack.json`)
    ]);
    const kerangka = Boolean(await availableFile(root, `episodes/${entry.name}/kerangka.json`));
    let kemasan = false;
    try { kemasan = (await readdir(await safeFile(root, `${prefix}/thumbnail-opsi`))).some(name => THUMB_FILE.test(name)); } catch { kemasan = false; }
    episodes.push({
      id: entry.name,
      research: Boolean(research),
      script: Boolean(scriptDraft || scriptFinal),
      storyboard: Boolean(storyboard),
      video: video ? { size: video.size, version: Math.trunc(video.mtimeMs) } : null,
      flow: Boolean(flow),
      upload: Boolean(upload),
      kemasan,
      kerangka
    });
  }
  return episodes.sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }));
}

export async function loadFlowPlan(root, episode) {
  if (!await availableFile(root, `episodes/${episode}/out/flow-plan.json`)) return null;
  let plan;
  try { plan = JSON.parse(await readFile(await safeFile(root, `episodes/${episode}/out/flow-plan.json`), 'utf8')); }
  catch { throw fail(500, 'flow-plan.json rusak.'); }
  if (!Array.isArray(plan?.clips)) throw fail(500, 'flow-plan.json rusak.');
  const exists = async relative => Boolean(await availableFile(root, relative));
  for (const clip of plan.clips) {
    if (!/^\d{2,4}$/.test(clip.nn)) throw fail(500, 'flow-plan.json rusak.');
    const base = `episodes/${episode}`;
    [clip.imported, clip.preview] = await Promise.all([
      exists(`${base}/assets/images/${clip.nn}.mp4`),
      exists(`${base}/out/review-suara/img/${clip.nn}.jpg`)
    ]);
  }
  try {
    const entries = await readdir(await safeFile(root, `episodes/${episode}/flow-download`));
    plan.downloads = entries.filter(name => /\.mp4$/i.test(name)).length;
  } catch { plan.downloads = 0; }
  return plan;
}

export async function loadResearch(root, episode, doc = null) {
  const docs = [];
  if (await availableFile(root, `episodes/${episode}/research.md`)) docs.push({ key: 'ringkasan', label: 'Ringkasan riset', file: 'research.md' });
  try {
    const entries = await readdir(await safeFile(root, `episodes/${episode}/research-raw`));
    for (const name of entries.filter(name => /^[a-zA-Z0-9][a-zA-Z0-9_-]*\.md$/.test(name)).sort()) {
      if (await availableFile(root, `episodes/${episode}/research-raw/${name}`)) docs.push({ key: name.slice(0, -3), label: name.slice(0, -3).replace(/-/g, ' '), file: `research-raw/${name}` });
    }
  } catch (error) { if (!['ENOENT', 'ENOTDIR'].includes(error.code) && error.status !== 404) throw error; }
  if (!docs.length) return null;
  const current = doc === null ? docs[0] : docs.find(item => item.key === doc);
  if (!current) throw fail(404, 'Dokumen riset tidak ditemukan.');
  const path = `episodes/${episode}/${current.file}`;
  const info = await availableFile(root, path);
  return { docs, current: { ...current, text: await readFile(await safeFile(root, path), 'utf8'), version: Math.trunc(info.mtimeMs) } };
}

const SCRIPT_DOCS = [
  { key: 'draf', label: 'Naskah draf', file: 'script-draft.md' },
  { key: 'produksi', label: 'Naskah produksi (build)', file: 'script.md' }
];

export async function loadScript(root, episode, doc = null) {
  const docs = [];
  for (const item of SCRIPT_DOCS) if (await availableFile(root, `episodes/${episode}/${item.file}`)) docs.push(item);
  if (!docs.length) return null;
  const current = doc === null ? docs[0] : docs.find(item => item.key === doc);
  if (!current) throw fail(404, 'Dokumen naskah tidak ditemukan.');
  const path = `episodes/${episode}/${current.file}`;
  const info = await availableFile(root, path);
  const text = await readFile(await safeFile(root, path), 'utf8');
  const paragraphs = current.key === 'draf' ? scriptParagraphs(text) : null;
  return { docs, current: { ...current, text, version: Math.trunc(info.mtimeMs) }, paragraphs };
}

export const CHANNEL_DOCS = [
  { key: 'riset', label: '1. Hasil Riset', file: 'channel/riset-pertumbuhan.md' },
  { key: 'action-plan', label: '2. Rekomendasi Action Plan', file: 'channel/action-plan.md' }
];

export async function loadChannel(root, doc = null, docs = CHANNEL_DOCS) {
  const available = [];
  for (const item of docs) if (await availableFile(root, item.file)) available.push(item);
  if (!available.length) return null;
  const current = doc === null ? available[0] : available.find(item => item.key === doc);
  if (!current) throw fail(404, 'Dokumen channel tidak ditemukan.');
  const info = await availableFile(root, current.file);
  const text = await readFile(await safeFile(root, current.file), 'utf8');
  return { docs: available, current: { ...current, text, version: Math.trunc(info.mtimeMs) } };
}

export const CALENDAR_TYPES = ['tayang', 'short', 'evaluasi', 'tugas'];
export const CALENDAR_STATUSES = ['rencana', 'terjadwal', 'berjalan', 'selesai', 'batal'];

export async function loadCalendar(root) {
  const info = await availableFile(root, 'channel/calendar.json');
  if (!info) return null;
  let data;
  try { data = JSON.parse(await readFile(await safeFile(root, 'channel/calendar.json'), 'utf8')); }
  catch { throw fail(500, 'calendar.json rusak.'); }
  if (!Array.isArray(data?.events)) throw fail(500, 'calendar.json rusak.');
  const ids = new Set();
  const events = data.events.map(event => {
    const ok = event && typeof event.id === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(event.id) && !ids.has(event.id)
      && /^\d{4}-\d{2}-\d{2}$/.test(event.date || '') && !Number.isNaN(Date.parse(`${event.date}T00:00:00Z`))
      && (event.time === undefined || /^([01]\d|2[0-3]):[0-5]\d$/.test(event.time))
      && typeof event.title === 'string' && event.title.trim()
      && CALENDAR_TYPES.includes(event.type) && CALENDAR_STATUSES.includes(event.status)
      && (event.link === undefined || /^https:\/\//.test(event.link));
    if (!ok) throw fail(500, `calendar.json: event tidak valid (${typeof event?.id === 'string' ? event.id : '?'}).`);
    ids.add(event.id);
    return event;
  }).sort((a, b) => `${a.date} ${a.time || '99:99'}`.localeCompare(`${b.date} ${b.time || '99:99'}`));
  return { events, version: Math.trunc(info.mtimeMs) };
}

export async function loadChapters(root, episode) {
  if (!await availableFile(root, `episodes/${episode}/out/chapters.txt`)) return [];
  const text = await readFile(await safeFile(root, `episodes/${episode}/out/chapters.txt`), 'utf8');
  return text.split(/\r?\n/).map(line => line.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})\s+(.+)$/)).filter(Boolean)
    .map(([, h, m, sec, title]) => ({ t: Number(h || 0) * 3600 + Number(m) * 60 + Number(sec), title: title.trim().slice(0, 120) }));
}

const todayWib = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now);

export function calendarIcs(events, calName = 'Content Studio') {
  const esc = text => String(text).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${esc(calName)}//Content Studio//ID`, 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${esc(calName)}`, 'X-WR-TIMEZONE:Asia/Jakarta'];
  for (const event of events) {
    if (event.status === 'batal') continue;
    const day = event.date.replace(/-/g, '');
    lines.push('BEGIN:VEVENT', `UID:${event.id}@content-studio`, `DTSTAMP:${stamp}`);
    if (event.time) {
      const start = new Date(`${event.date}T${event.time}:00+07:00`);
      const fmt = date => date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
      lines.push(`DTSTART:${fmt(start)}`, `DTEND:${fmt(new Date(start.getTime() + 30 * 60000))}`);
    } else {
      const next = new Date(`${event.date}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + 1);
      lines.push(`DTSTART;VALUE=DATE:${day}`, `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replace(/-/g, '')}`);
    }
    lines.push(`SUMMARY:${esc(`[${event.type}] ${event.title}`)}`);
    const desc = [event.note, event.link, `Status: ${event.status}`].filter(Boolean).join('\n');
    lines.push(`DESCRIPTION:${esc(desc)}`);
    if (event.link) lines.push(`URL:${event.link}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export const UPLOAD_STEPS = ['video', 'title', 'description', 'thumbnail', 'tags', 'settings', 'subtitles', 'endscreen', 'checks', 'published'];

export async function loadUploadPack(root, episode) {
  if (!await availableFile(root, `episodes/${episode}/out/upload-pack.json`)) return null;
  let pack;
  try { pack = JSON.parse(await readFile(await safeFile(root, `episodes/${episode}/out/upload-pack.json`), 'utf8')); }
  catch { throw fail(500, 'upload-pack.json rusak.'); }
  if (typeof pack?.title !== 'string' || !Array.isArray(pack.tags) || !Array.isArray(pack.thumbnails)) throw fail(500, 'upload-pack.json rusak.');
  pack.thumbnails = (await Promise.all(pack.thumbnails.map(async thumb => {
    if (!/^(?:thumbnail|thumbnail-opsi\/[a-zA-Z0-9][a-zA-Z0-9_-]*)\.jpg$/.test(thumb.file || '')) return null;
    const info = await availableFile(root, `episodes/${episode}/out/${thumb.file}`);
    return info ? { ...thumb, version: Math.trunc(info.mtimeMs) } : null;
  }))).filter(Boolean);
  const video = await availableFile(root, `episodes/${episode}/out/final.mp4`);
  pack.videoVersion = video ? Math.trunc(video.mtimeMs) : null;
  pack.stale = Boolean(video && pack.video?.bytes !== video.size);
  return pack;
}

export async function loadKemasan(root, episode) {
  let data;
  try { data = JSON.parse(await readFile(await safeFile(root, `episodes/${episode}/scenes.json`), 'utf8')); }
  catch (error) {
    if (error.status === 404 || ['ENOENT', 'ENOTDIR'].includes(error.code)) return null;
    throw fail(500, 'scenes.json rusak.');
  }
  const variants = data?.thumbnail?.variants && typeof data.thumbnail.variants === 'object' ? data.thumbnail.variants : {};
  const thumbnails = [];
  for (const [key, variant] of Object.entries(variants)) {
    if (!THUMB_KEY.test(key)) continue;
    const info = await availableFile(root, `episodes/${episode}/out/thumbnail-opsi/${key}.jpg`);
    if (!info) continue;
    const overlay = variant?.overlay || {};
    const text = typeof overlay.line1 === 'string' || typeof overlay.line2 === 'string'
      ? [overlay.line1, overlay.line2]
      : [...(Array.isArray(overlay.lines) ? overlay.lines.map(line => Array.isArray(line) ? line.map(part => Array.isArray(part) ? String(part[0] ?? '') : '').join('') : '') : []), overlay.sub];
    thumbnails.push({ key, file: `thumbnail-opsi/${key}.jpg`, version: Math.trunc(info.mtimeMs), text: text.filter(line => typeof line === 'string' && line.trim()) });
  }
  if (!thumbnails.length) return null;
  const metadata = data.metadata && typeof data.metadata === 'object' ? data.metadata : {};
  const title = typeof metadata.title === 'string' ? metadata.title : typeof data.title === 'string' ? data.title : '';
  const options = Array.isArray(metadata.title_options) ? metadata.title_options : metadata.title_options && typeof metadata.title_options === 'object' ? Object.values(metadata.title_options) : [];
  return {
    title,
    titleOptions: options.filter(option => typeof option === 'string' && option !== title),
    thumbnails,
    buildPick: typeof data.thumbnail.pick === 'string' ? data.thumbnail.pick : null,
    note: typeof data.thumbnail.angka_catatan === 'string' ? data.thumbnail.angka_catatan : ''
  };
}

const KERANGKA_ITEM = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,31}$/;
const hashOf = value => createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 12);
const clockSeconds = value => { const m = /^(\d{1,2}):([0-5]\d)$/.exec(String(value ?? '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

export async function loadKerangka(root, episode) {
  let raw;
  try { raw = await readFile(await safeFile(root, `episodes/${episode}/kerangka.json`), 'utf8'); }
  catch (error) {
    if (error.status === 404 || ['ENOENT', 'ENOTDIR'].includes(error.code)) return null;
    throw error;
  }
  let data;
  try { data = JSON.parse(raw); } catch { throw fail(500, 'kerangka.json rusak.'); }
  if (!data || typeof data !== 'object' || !Array.isArray(data.beats)) throw fail(500, 'kerangka.json rusak: "beats" harus berupa array.');
  const items = new Map([['umum', 'umum']]);
  const valid = list => (Array.isArray(list) ? list : []).filter(item => item && typeof item === 'object' && KERANGKA_ITEM.test(item.id || ''));
  const beats = [];
  for (const beat of valid(data.beats)) {
    if (items.has(beat.id)) continue;
    const start = clockSeconds(beat.mulai), end = clockSeconds(beat.selesai);
    const item = { ...beat, seconds: start !== null && end !== null && end > start ? end - start : null, hash: hashOf(beat) };
    items.set(beat.id, item.hash);
    beats.push(item);
  }
  const hooks = [];
  for (const hook of valid(data.hook_opsi)) {
    if (items.has(hook.id)) continue;
    const item = { ...hook, hash: hashOf(hook) };
    items.set(hook.id, item.hash);
    hooks.push(item);
  }
  return { ...data, beats, hooks, items, hash: hashOf(data) };
}

const CLIENT_FILES = new Set([
  '/review-notes.js', '/studio-picker.js', '/studio.css', '/studio-shell.js',
  '/final-feedback.mjs', '/final-feedback-utils.mjs', '/final-feedback.css',
  '/flow-studio.js', '/upload-studio.js', '/script-notes.js',
  '/kemasan-studio.js', '/kerangka-studio.js'
]);

async function servePreview(req, res, url, root, flowProgress, uploadProgress, kemasanPick, kerangkaState, today = todayWib()) {
  if (!['GET', 'HEAD'].includes(req.method)) throw fail(405, 'Metode tidak didukung.');
  const studio = await loadStudioMeta(root);
  if (url.pathname === '/calendar.ics') {
    const calendar = await loadCalendar(root);
    if (!calendar) throw fail(404, 'Kalender belum dibuat.');
    const body = calendarIcs(calendar.events, studio.channelName);
    res.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="content-studio.ics"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-length': String(Buffer.byteLength(body)) });
    return res.end(req.method === 'HEAD' ? undefined : body);
  }
  if (['/', '/kemasan', '/research', '/kerangka', '/script', '/storyboard', '/final', '/flow', '/upload', '/channel', '/calendar'].includes(url.pathname)) {
    const menu = url.pathname === '/' ? 'final' : url.pathname.slice(1);
    const episodes = await discoverEpisodes(root);
    const id = url.searchParams.get('episode');
    const selected = id === null ? episodes[0] : episodes.find(episode => episode.id === id);
    if (id !== null && !selected) throw fail(404, 'Episode tidak ditemukan.');
    let flowPlan = null;
    if (menu === 'flow' && selected?.flow) {
      flowPlan = await loadFlowPlan(root, selected.id);
      const done = new Set(flowProgress(selected.id).filter(row => row.done).map(row => `${row.scene}:${row.promptHash}`));
      for (const clip of flowPlan.clips) clip.done = clip.imported || done.has(`${clip.nn}:${clip.promptHash}`);
    }
    const research = menu === 'research' && selected?.id ? await loadResearch(root, selected.id, url.searchParams.get('doc')) : null;
    const script = menu === 'script' && selected?.id ? await loadScript(root, selected.id, url.searchParams.get('doc')) : null;
    const channel = menu === 'channel' ? await loadChannel(root, url.searchParams.get('doc')) : null;
    let calendar = null;
    if (menu === 'calendar') {
      calendar = await loadCalendar(root);
      const month = url.searchParams.get('month') ?? today.slice(0, 7);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw fail(400, 'Format bulan YYYY-MM.');
      if (calendar) Object.assign(calendar, { month, today });
    }
    let uploadPack = null;
    if (menu === 'upload' && selected?.upload) {
      uploadPack = await loadUploadPack(root, selected.id);
      uploadPack.progress = Object.fromEntries(uploadProgress(selected.id).map(row => [row.step, row.done]));
    }
    const schedule = {};
    for (const event of (await loadCalendar(root).catch(() => null))?.events || []) if (event.type === 'tayang' && event.episode) schedule[event.episode] = event;
    const chapters = menu === 'final' && selected?.video ? await loadChapters(root, selected.id) : null;
    const kemasan = menu === 'kemasan' && selected ? await loadKemasan(root, selected.id) : null;
    if (kemasan) kemasan.pick = kemasanPick(selected.id);
    const kerangka = menu === 'kerangka' && selected ? await loadKerangka(root, selected.id) : null;
    if (kerangka) kerangka.state = kerangkaState(selected.id, kerangka);
    const html = renderStudio({ menu, episodes, selected, flowPlan, uploadPack, research, script, channel, calendar, schedule, chapters, kemasan, kerangka, studio });
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-length': String(Buffer.byteLength(html)) });
    return res.end(req.method === 'HEAD' ? undefined : html);
  }
  if (CLIENT_FILES.has(url.pathname)) return serveFile(req, res, await safeFile(clientRoot, url.pathname.slice(1)));
  const match = url.pathname.match(/^\/episodes\/([a-zA-Z0-9][a-zA-Z0-9_-]*)\/(out\/review-suara\/(?:index\.html|img\/(?:\d{2,4}|bab-\d{1,2})\.jpg)?|out\/final\.mp4|assets\/voice\.wav|assets\/images\/\d{2,4}\.png|out\/(?:thumbnail|thumbnail-opsi\/[a-zA-Z0-9][a-zA-Z0-9_-]*)\.jpg|out\/subtitles\.srt)$/);
  if (!match) throw fail(404, 'Tidak ditemukan.');
  let relative = `episodes/${match[1]}/${match[2]}`;
  if (relative.endsWith('/')) relative += 'index.html';
  return serveFile(req, res, await safeFile(root, relative));
}

export function createReviewServer({ root = projectRoot, dbPath = join(root, 'data/reviews.sqlite'), remoteHosts = [], accessKey = null, qrSvg, today: todayOption = null } = {}) {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS notes (
      episode TEXT NOT NULL, round INTEGER NOT NULL, scene TEXT NOT NULL,
      note TEXT NOT NULL, updated_at TEXT NOT NULL,
      PRIMARY KEY (episode, round, scene)
    );
    CREATE TABLE IF NOT EXISTS final_notes (
      episode TEXT NOT NULL, id TEXT NOT NULL, video_version TEXT NOT NULL,
      position_ms INTEGER NOT NULL CHECK(position_ms >= 0 AND position_ms <= 86400000),
      note TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      PRIMARY KEY (episode, id)
    );
    CREATE INDEX IF NOT EXISTS final_notes_timeline ON final_notes(episode, video_version, position_ms, created_at);
    CREATE TABLE IF NOT EXISTS flow_progress (
      episode TEXT NOT NULL, scene TEXT NOT NULL, prompt_hash TEXT NOT NULL,
      done INTEGER NOT NULL CHECK(done IN (0, 1)), updated_at TEXT NOT NULL,
      PRIMARY KEY (episode, scene, prompt_hash)
    );`);
  if (!db.prepare('PRAGMA table_info(final_notes)').all().some(column => column.name === 'resolved_at')) db.exec('ALTER TABLE final_notes ADD COLUMN resolved_at TEXT');
  const flowList = db.prepare('SELECT scene, prompt_hash AS promptHash, done, updated_at AS updatedAt FROM flow_progress WHERE episode=? ORDER BY scene');
  const flowUpsert = db.prepare(`INSERT INTO flow_progress (episode, scene, prompt_hash, done, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(episode, scene, prompt_hash) DO UPDATE SET done=excluded.done, updated_at=excluded.updated_at`);
  const flowProgress = episode => flowList.all(episode).map(row => ({ ...row, done: row.done === 1 }));
  db.exec(`CREATE TABLE IF NOT EXISTS upload_progress (
      episode TEXT NOT NULL, step TEXT NOT NULL, done INTEGER NOT NULL CHECK(done IN (0, 1)), updated_at TEXT NOT NULL,
      PRIMARY KEY (episode, step)
    );`);
  const uploadList = db.prepare('SELECT step, done, updated_at AS updatedAt FROM upload_progress WHERE episode=? ORDER BY step');
  const uploadUpsert = db.prepare(`INSERT INTO upload_progress (episode, step, done, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(episode, step) DO UPDATE SET done=excluded.done, updated_at=excluded.updated_at`);
  const uploadProgress = episode => uploadList.all(episode).map(row => ({ ...row, done: row.done === 1 }));
  db.exec(`CREATE TABLE IF NOT EXISTS kemasan_pick (
      episode TEXT PRIMARY KEY, thumb TEXT NOT NULL, updated_at TEXT NOT NULL
    );`);
  const kemasanGet = db.prepare('SELECT thumb, updated_at AS updatedAt FROM kemasan_pick WHERE episode=?');
  const kemasanUpsert = db.prepare(`INSERT INTO kemasan_pick (episode, thumb, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(episode) DO UPDATE SET thumb=excluded.thumb, updated_at=excluded.updated_at`);
  const kemasanPick = episode => kemasanGet.get(episode) || null;
  db.exec(`CREATE TABLE IF NOT EXISTS kerangka_notes (
      episode TEXT NOT NULL, item TEXT NOT NULL, item_hash TEXT NOT NULL, note TEXT NOT NULL, updated_at TEXT NOT NULL,
      PRIMARY KEY (episode, item)
    );
    CREATE TABLE IF NOT EXISTS kerangka_status (
      episode TEXT PRIMARY KEY, acc INTEGER NOT NULL CHECK(acc IN (0, 1)), acc_hash TEXT, hook TEXT, updated_at TEXT NOT NULL
    );`);
  const kerangkaNoteList = db.prepare('SELECT item, item_hash AS itemHash, note, updated_at AS updatedAt FROM kerangka_notes WHERE episode=? ORDER BY item');
  const kerangkaNoteUpsert = db.prepare(`INSERT INTO kerangka_notes (episode, item, item_hash, note, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(episode, item) DO UPDATE SET item_hash=excluded.item_hash, note=excluded.note, updated_at=excluded.updated_at`);
  const kerangkaNoteDelete = db.prepare('DELETE FROM kerangka_notes WHERE episode=? AND item=?');
  const kerangkaStatusGet = db.prepare('SELECT acc, acc_hash AS accHash, hook, updated_at AS updatedAt FROM kerangka_status WHERE episode=?');
  const kerangkaStatusUpsert = db.prepare(`INSERT INTO kerangka_status (episode, acc, acc_hash, hook, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(episode) DO UPDATE SET acc=excluded.acc, acc_hash=excluded.acc_hash, hook=excluded.hook, updated_at=excluded.updated_at`);
  const kerangkaState = (episode, kerangka) => {
    const row = kerangkaStatusGet.get(episode);
    const status = row
      ? { acc: row.acc === 1, accStale: row.acc === 1 && row.accHash !== kerangka.hash, hook: row.hook, updatedAt: row.updatedAt }
      : { acc: false, accStale: false, hook: null, updatedAt: null };
    const notes = kerangkaNoteList.all(episode).map(note => ({ ...note, orphan: !kerangka.items.has(note.item), stale: kerangka.items.has(note.item) && kerangka.items.get(note.item) !== note.itemHash }));
    return { status, notes };
  };
  db.exec(`CREATE TABLE IF NOT EXISTS script_notes (
      episode TEXT NOT NULL, para_id TEXT NOT NULL, para_hash TEXT NOT NULL, para_text TEXT NOT NULL,
      note TEXT NOT NULL, updated_at TEXT NOT NULL,
      PRIMARY KEY (episode, para_id)
    );`);
  const scriptNoteList = db.prepare('SELECT para_id AS paraId, para_hash AS paraHash, para_text AS paraText, note, updated_at AS updatedAt FROM script_notes WHERE episode=? ORDER BY para_id');
  const scriptNoteUpsert = db.prepare(`INSERT INTO script_notes (episode, para_id, para_hash, para_text, note, updated_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(episode, para_id) DO UPDATE SET para_hash=excluded.para_hash, para_text=excluded.para_text, note=excluded.note, updated_at=excluded.updated_at`);
  const scriptNoteDelete = db.prepare('DELETE FROM script_notes WHERE episode=? AND para_id=?');
  const select = db.prepare('SELECT scene, note FROM notes WHERE episode=? AND round=? ORDER BY scene');
  const upsert = db.prepare(`INSERT INTO notes (episode, round, scene, note, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(episode, round, scene) DO UPDATE SET note=excluded.note, updated_at=excluded.updated_at`);
  const finalColumns = 'id, video_version AS videoVersion, position_ms AS positionMs, note, created_at AS createdAt, updated_at AS updatedAt, resolved_at AS resolvedAt';
  const finalList = db.prepare(`SELECT ${finalColumns} FROM final_notes WHERE episode=? ORDER BY position_ms, created_at, id`);
  const finalGet = db.prepare(`SELECT ${finalColumns} FROM final_notes WHERE episode=? AND id=?`);
  const finalUpsert = db.prepare(`INSERT INTO final_notes (episode, id, video_version, position_ms, note, created_at, updated_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(episode, id) DO UPDATE SET position_ms=excluded.position_ms, note=excluded.note, updated_at=excluded.updated_at, resolved_at=excluded.resolved_at`);

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const access = await gate(req, res, url, { remoteHosts, accessKey, ...(qrSvg ? { qrSvg } : {}) });
      if (access.handled) return;
      req.studioOrigin = access.origin;

      const uploadApi = url.pathname.match(/^\/api\/upload\/([a-zA-Z0-9][a-zA-Z0-9_-]*)\/progress(?:\/([a-z]+))?$/);
      if (uploadApi) {
        const [, episode, step] = uploadApi;
        if (!await loadUploadPack(root, episode)) throw fail(404, 'Paket upload belum dibuat.');
        if (req.method === 'GET' && !step) return json(res, 200, { episode, progress: uploadProgress(episode) });
        if (req.method !== 'PUT' || !step) throw fail(405, 'Metode tidak didukung.');
        if (!UPLOAD_STEPS.includes(step)) throw fail(404, 'Langkah upload tidak dikenal.');
        const value = await readJson(req);
        if (!value || typeof value.done !== 'boolean') throw fail(400, 'Isi done (boolean).');
        const updatedAt = new Date().toISOString();
        uploadUpsert.run(episode, step, value.done ? 1 : 0, updatedAt);
        return json(res, 200, { episode, step, done: value.done, updatedAt });
      }

      const kerangkaApi = url.pathname.match(/^\/api\/kerangka\/([a-zA-Z0-9][a-zA-Z0-9_-]*)(?:\/(status|notes)(?:\/([a-zA-Z0-9][a-zA-Z0-9_-]{0,31}))?)?$/);
      if (kerangkaApi) {
        const [, episode, sub, item] = kerangkaApi;
        const kerangka = await loadKerangka(root, episode);
        if (!kerangka) throw fail(404, 'Kerangka belum dibuat.');
        if (req.method === 'GET' && !sub) return json(res, 200, { episode, hash: kerangka.hash, ...kerangkaState(episode, kerangka) });
        if (req.method !== 'PUT' || !sub || (sub === 'notes') !== Boolean(item)) throw fail(405, 'Metode tidak didukung.');
        const value = await readJson(req);
        const updatedAt = new Date().toISOString();
        if (sub === 'status') {
          const validHook = value?.hook === undefined || value.hook === null || kerangka.hooks.some(hook => hook.id === value.hook);
          if (!value || (value.acc === undefined && value.hook === undefined) || (value.acc !== undefined && typeof value.acc !== 'boolean') || !validHook) throw fail(400, 'Isi acc (boolean) dan/atau hook (id opsi hook atau null).');
          const row = kerangkaStatusGet.get(episode);
          const acc = value.acc ?? row?.acc === 1;
          const accHash = value.acc === true ? kerangka.hash : acc ? row?.accHash ?? null : null;
          kerangkaStatusUpsert.run(episode, acc ? 1 : 0, accHash, value.hook !== undefined ? value.hook : row?.hook ?? null, updatedAt);
          return json(res, 200, { episode, ...kerangkaState(episode, kerangka) });
        }
        if (!kerangka.items.has(item)) throw fail(404, 'Bagian kerangka tidak ditemukan.');
        if (!value || typeof value.note !== 'string' || value.note.length > 10000 || typeof value.itemHash !== 'string') throw fail(400, 'Isi note (teks maks 10.000 karakter) dan itemHash.');
        if (value.itemHash !== kerangka.items.get(item)) throw fail(409, 'Kerangka berubah sejak halaman dibuka. Muat ulang; draf catatan belum dibuang.');
        if (!value.note.trim()) kerangkaNoteDelete.run(episode, item);
        else kerangkaNoteUpsert.run(episode, item, value.itemHash, value.note, updatedAt);
        return json(res, 200, { episode, item, note: value.note.trim() ? value.note : '', updatedAt });
      }

      const kemasanApi = url.pathname.match(/^\/api\/kemasan\/([a-zA-Z0-9][a-zA-Z0-9_-]*)\/pick$/);
      if (kemasanApi) {
        const [, episode] = kemasanApi;
        const kemasan = await loadKemasan(root, episode);
        if (!kemasan) throw fail(404, 'Opsi thumbnail belum dibuat.');
        if (req.method === 'GET') return json(res, 200, { episode, pick: kemasanPick(episode) });
        if (req.method !== 'PUT') throw fail(405, 'Metode tidak didukung.');
        const value = await readJson(req);
        if (!value || typeof value.thumb !== 'string' || !kemasan.thumbnails.some(thumb => thumb.key === value.thumb)) throw fail(400, 'Isi thumb dengan key opsi yang ada.');
        const updatedAt = new Date().toISOString();
        kemasanUpsert.run(episode, value.thumb, updatedAt);
        return json(res, 200, { episode, pick: { thumb: value.thumb, updatedAt } });
      }

      const scriptApi = url.pathname.match(/^\/api\/script-notes\/([a-zA-Z0-9][a-zA-Z0-9_-]*)(?:\/(\d{2}\.\d{1,3}))?$/);
      if (scriptApi) {
        const [, episode, paraId] = scriptApi;
        const script = await loadScript(root, episode, 'draf').catch(error => { if (error.status === 404) return null; throw error; });
        if (!script?.paragraphs) throw fail(404, 'Naskah draf belum tersedia.');
        const current = new Map(script.paragraphs.map(para => [para.id, para]));
        if (req.method === 'GET' && !paraId) {
          const notes = scriptNoteList.all(episode).map(note => ({ ...note, stale: current.get(note.paraId)?.hash !== note.paraHash, orphan: !current.has(note.paraId) }));
          return json(res, 200, { episode, paragraphs: script.paragraphs.map(({ id, hash }) => ({ id, hash })), notes });
        }
        if (req.method !== 'PUT' || !paraId) throw fail(405, 'Metode tidak didukung.');
        const para = current.get(paraId);
        if (!para) throw fail(404, 'Paragraf tidak ditemukan.');
        const value = await readJson(req);
        if (!value || typeof value.note !== 'string' || value.note.length > 10000 || typeof value.paraHash !== 'string') throw fail(400, 'Isi note (teks maks 10.000 karakter) dan paraHash.');
        if (value.paraHash !== para.hash) throw fail(409, 'Naskah berubah sejak halaman dibuka. Muat ulang; draf catatan belum dibuang.');
        const updatedAt = new Date().toISOString();
        if (!value.note.trim()) scriptNoteDelete.run(episode, paraId);
        else scriptNoteUpsert.run(episode, paraId, para.hash, para.text, value.note, updatedAt);
        return json(res, 200, { episode, paraId, paraHash: para.hash, note: value.note.trim() ? value.note : '', updatedAt });
      }

      const flowApi = url.pathname.match(/^\/api\/flow\/([a-zA-Z0-9][a-zA-Z0-9_-]*)\/progress(?:\/(\d{2,4}))?$/);
      if (flowApi) {
        const [, episode, scene] = flowApi;
        const plan = await loadFlowPlan(root, episode);
        if (!plan) throw fail(404, 'Rencana klip Flow belum dibuat.');
        if (req.method === 'GET' && !scene) return json(res, 200, { episode, progress: flowProgress(episode) });
        if (req.method !== 'PUT' || !scene) throw fail(405, 'Metode tidak didukung.');
        const value = await readJson(req);
        if (!value || typeof value.done !== 'boolean' || typeof value.promptHash !== 'string') throw fail(400, 'Isi done (boolean) dan promptHash.');
        const clip = plan.clips.find(item => item.nn === scene);
        if (!clip) throw fail(404, 'Adegan tidak ada di rencana klip Flow.');
        if (clip.promptHash !== value.promptHash) throw fail(409, 'Prompt adegan ini berubah. Muat ulang halaman.');
        const updatedAt = new Date().toISOString();
        flowUpsert.run(episode, scene, value.promptHash, value.done ? 1 : 0, updatedAt);
        return json(res, 200, { episode, scene, promptHash: value.promptHash, done: value.done, updatedAt });
      }

      const finalApi = url.pathname.match(/^\/api\/final-reviews\/([a-zA-Z0-9][a-zA-Z0-9_-]*)\/notes(?:\/([a-fA-F0-9-]+))?$/);
      if (finalApi) {
        const [, episode, id] = finalApi;
        const video = await availableFile(root, `episodes/${episode}/out/final.mp4`);
        if (!video) throw fail(404, 'Video final belum tersedia.');
        const videoVersion = String(Math.trunc(video.mtimeMs));
        if (req.method === 'GET' && !id) {
          if (url.searchParams.has('videoVersion') && url.searchParams.get('videoVersion') !== videoVersion) throw fail(409, 'Versi render berubah. Muat ulang halaman.');
          const all = finalList.all(episode);
          return json(res, 200, { episode, videoVersion, notes: all.filter(note => note.videoVersion === videoVersion), previousNotes: all.filter(note => note.videoVersion !== videoVersion) });
        }
        if (req.method !== 'PUT' || !id) throw fail(405, 'Metode tidak didukung.');
        if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) throw fail(400, 'ID catatan tidak valid.');
        const value = await readJson(req);
        if (!value || typeof value.videoVersion !== 'string' || !Number.isSafeInteger(value.positionMs) || value.positionMs < 0 || value.positionMs > 86400000 || typeof value.note !== 'string' || !value.note.trim() || value.note.length > 10000 || (value.resolved !== undefined && typeof value.resolved !== 'boolean')) {
          throw fail(400, 'Isi catatan, versi video, atau timestamp tidak valid (0–24 jam, maksimal 10.000 karakter).');
        }
        if (value.videoVersion !== videoVersion) throw fail(409, 'Versi render berubah. Muat ulang halaman; draft belum dibuang.');
        const existing = finalGet.get(episode, id);
        if (existing && existing.videoVersion !== videoVersion) throw fail(409, 'Catatan ini milik render sebelumnya.');
        const now = new Date().toISOString();
        const resolvedAt = value.resolved === undefined ? existing?.resolvedAt ?? null : value.resolved ? existing?.resolvedAt || now : null;
        finalUpsert.run(episode, id, videoVersion, value.positionMs, value.note, now, now, resolvedAt);
        return json(res, 200, { episode, note: finalGet.get(episode, id) });
      }

      const api = url.pathname.match(/^\/api\/reviews\/([a-zA-Z0-9][a-zA-Z0-9_-]*)\/([1-9]\d{0,5})\/notes(?:\/(\d{2,4}))?$/);
      if (!api) return await servePreview(req, res, url, root, flowProgress, uploadProgress, kemasanPick, kerangkaState, todayOption ?? todayWib());
      const [, episode, roundText, scene] = api;
      const round = Number(roundText);
      const page = await readFile(await safeFile(root, `episodes/${episode}/out/review-suara/index.html`), 'utf8');
      if (req.method === 'GET' && !scene) {
        return json(res, 200, { episode, round, notes: Object.fromEntries(select.all(episode, round).map(row => [row.scene, row.note])) });
      }
      if (req.method !== 'PUT' || !scene) throw fail(405, 'Metode tidak didukung.');
      const currentRound = Number(page.match(/review-suara-r(\d+)/)?.[1]);
      if (round !== currentRound) throw fail(409, 'Putaran preview berubah. Muat ulang halaman.');
      if (![...page.matchAll(/data-id="(\d+)"/g)].some(match => match[1] === scene)) throw fail(404, 'Adegan tidak ditemukan.');
      const value = await readJson(req);
      if (!value || typeof value.note !== 'string' || value.note.length > 10000) throw fail(400, 'Catatan harus berupa teks maksimal 10.000 karakter.');
      const updatedAt = new Date().toISOString();
      upsert.run(episode, round, scene, value.note, updatedAt);
      json(res, 200, { scene, note: value.note, updatedAt });
    } catch (error) {
      const status = error.status || (error.code === 'ENOENT' ? 404 : 500);
      json(res, status, { error: status === 500 ? 'Terjadi kesalahan server.' : error.message });
    }
  });

  return {
    server,
    db,
    async close() {
      if (server.listening) await new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
      db.close();
    }
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('PORT harus berupa angka 0–65535.');
    process.exit(1);
  }
  const root = process.env.CONTENT_ROOT ? resolve(process.env.CONTENT_ROOT) : projectRoot;
  const dbPath = process.env.REVIEW_DB_PATH ? resolve(process.env.REVIEW_DB_PATH) : join(root, 'data/reviews.sqlite');
  const remoteHosts = parseRemoteHosts(process.env.STUDIO_REMOTE_HOSTS);
  const accessKey = remoteHosts.length ? loadAccessKey(process.env.STUDIO_ACCESS_FILE ? resolve(process.env.STUDIO_ACCESS_FILE) : join(root, 'data/studio-access.json')) : null;
  const app = createReviewServer({ root, dbPath, remoteHosts, accessKey });
  app.server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} sedang dipakai. Jalankan dengan PORT lain.` : `Server gagal: ${error.code || 'unknown'}`);
    app.db.close();
    process.exitCode = 1;
  });
  app.server.listen(port, '127.0.0.1', () => {
    console.log(`Content Studio: http://127.0.0.1:${app.server.address().port}`);
    console.log(`Content root: ${root}`);
    console.log(`SQLite: ${dbPath}`);
    if (remoteHosts.length) console.log(`Akses HP aktif untuk: ${remoteHosts.join(', ')} (link: http://127.0.0.1:${app.server.address().port}/akses-hp)`);
  });
  let stopping = false;
  const stop = async () => { if (stopping) return; stopping = true; await app.close(); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
