// Akses Content Studio dari HP lewat Tailscale Serve, dikunci dengan kunci akses (cookie).
// Lokal (127.0.0.1/localhost tanpa header proxy) = tepercaya seperti sebelumnya.
// Remote = Host terdaftar di STUDIO_REMOTE_HOSTS (atau opsi remoteHosts) + cookie kunci yang valid.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';

export const COOKIE_NAME = 'studio_key';
const COOKIE_MAX_AGE = 180 * 24 * 3600;
const LOCAL_HOST = /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/;
const PROXY_HEADERS = ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'tailscale-user-login', 'forwarded'];

export function parseRemoteHosts(value) {
  return String(value || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}

export function loadAccessKey(path) {
  if (existsSync(path)) {
    const data = JSON.parse(readFileSync(path, 'utf8'));
    if (typeof data.key === 'string' && data.key.length >= 32) return data.key;
  }
  const key = randomBytes(32).toString('base64url');
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ key, createdAt: new Date().toISOString() }) + '\n', { mode: 0o600 });
  chmodSync(path, 0o600);
  return key;
}

function sameKey(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function cookieValue(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

const page = (title, body) => `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font:16px/1.5 system-ui,sans-serif;background:#161812;color:#eeeee8;margin:0;padding:24px;max-width:560px}a{color:#e0b46e}code{word-break:break-all;background:#11130f;padding:2px 6px;border-radius:4px}svg{background:#fff;padding:12px;border-radius:8px;width:260px;height:260px}</style>${body}</html>`;

/**
 * Gerbang akses. Mengembalikan:
 *  - { handled: true } bila respons sudah dikirim (login, 401/403/404, halaman /akses-hp)
 *  - { handled: false, origin } bila request boleh lanjut; origin = Origin yang sah untuk tulis.
 */
export async function gate(req, res, url, { remoteHosts, accessKey, qrSvg = qrViaUvx }) {
  const host = String(req.headers.host || '').toLowerCase();
  const proxied = PROXY_HEADERS.some(h => req.headers[h] !== undefined);
  if (LOCAL_HOST.test(host) && !proxied) {
    if (url.pathname === '/akses-hp') return { handled: true, ...(await accessPage(res, remoteHosts, accessKey, qrSvg)) };
    return { handled: false, origin: `http://${req.headers.host}` };
  }
  if (!remoteHosts.includes(host) || !accessKey) {
    res.writeHead(403, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ error: 'Host lokal saja.' }));
    return { handled: true };
  }
  const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
  if (url.pathname === '/akses') {
    if (sameKey(url.searchParams.get('k'), accessKey)) {
      res.writeHead(303, { ...headers, location: '/', 'set-cookie': `${COOKIE_NAME}=${encodeURIComponent(accessKey)}; Path=/; Max-Age=${COOKIE_MAX_AGE}; HttpOnly; Secure; SameSite=Lax` });
      res.end();
    } else {
      res.writeHead(401, { ...headers, 'content-type': 'text/html; charset=utf-8' });
      res.end(page('Kunci tidak valid', '<h2>Kunci akses tidak valid</h2><p>Buka link akses terbaru dari halaman <code>http://127.0.0.1:4173/akses-hp</code> di Mac.</p>'));
    }
    return { handled: true };
  }
  if (url.pathname === '/akses-hp') {
    res.writeHead(404, { ...headers, 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Tidak ditemukan.' }));
    return { handled: true };
  }
  if (!sameKey(cookieValue(req, COOKIE_NAME), accessKey)) {
    const wantsHtml = req.method === 'GET' && !url.pathname.startsWith('/api/') && /text\/html/.test(String(req.headers.accept || ''));
    if (wantsHtml) {
      res.writeHead(401, { ...headers, 'content-type': 'text/html; charset=utf-8' });
      res.end(page('Perlu kunci akses', '<h2>Content Studio terkunci</h2><p>Scan QR atau buka link akses dari halaman <code>http://127.0.0.1:4173/akses-hp</code> di Mac.</p>'));
    } else {
      res.writeHead(401, { ...headers, 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Perlu kunci akses.' }));
    }
    return { handled: true };
  }
  return { handled: false, origin: `https://${req.headers.host}` };
}

async function accessPage(res, remoteHosts, accessKey, qrSvg) {
  const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
  if (!remoteHosts.length || !accessKey) {
    res.writeHead(200, headers);
    res.end(page('Akses HP', '<h2>Akses HP belum aktif</h2><p>Jalankan server dengan <code>STUDIO_REMOTE_HOSTS</code> (lihat README.md, bagian "Akses dari HP").</p>'));
    return {};
  }
  const link = `https://${remoteHosts[0]}/akses?k=${encodeURIComponent(accessKey)}`;
  let svg = '';
  try { svg = await qrSvg(link); } catch { svg = ''; }
  res.writeHead(200, headers);
  res.end(page('Akses HP', `<h2>Buka Content Studio di HP</h2><ol><li>Nyalakan Tailscale di HP (tailnet yang sama dengan Mac).</li><li>Scan QR ini dengan kamera HP, atau kirim link ke HP sendiri.</li><li>HP akan diingat 180 hari.</li></ol>${svg || '<p>(QR tidak tersedia; pakai link di bawah.)</p>'}<p><code>${link.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></p><p>Halaman ini hanya bisa dibuka di Mac. Jangan bagikan link ke orang lain. Ganti kunci: hapus <code>data/studio-access.json</code> lalu restart layanan.</p>`));
  return {};
}

// QR sebagai SVG via `uvx --from qrcode` (tanpa dependency npm). Hanya dipakai di halaman lokal /akses-hp.
export function qrViaUvx(text) {
  const candidates = [process.env.UVX, `${homedir()}/.local/bin/uvx`, '/opt/homebrew/bin/uvx', '/usr/local/bin/uvx'].filter(Boolean);
  const uvx = candidates.find(p => existsSync(p));
  if (!uvx) return Promise.reject(new Error('uvx tidak ditemukan'));
  return new Promise((resolve, reject) => {
    const child = spawn(uvx, ['--quiet', '--from', 'qrcode', 'qr', '--factory', 'svg-path', text], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('timeout')); }, 60000);
    child.stdout.on('data', d => { out += d; });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      const i = out.indexOf('<svg');
      if (code === 0 && i >= 0) resolve(out.slice(i)); else reject(new Error(`qr exit ${code}`));
    });
  });
}
