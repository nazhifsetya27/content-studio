import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReviewServer } from '../src/server.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function startTestServer() {
  const dir = mkdtempSync(join(tmpdir(), 'content-studio-test-'));
  const app = createReviewServer({ root: projectRoot, dbPath: join(dir, 'reviews.sqlite'), today: '2026-12-01' });
  await new Promise(resolveListen => app.server.listen(0, '127.0.0.1', resolveListen));
  const { port } = app.server.address();
  const base = `http://127.0.0.1:${port}`;
  return {
    base,
    async close() {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

test('Semua halaman utama & menu pipeline mengembalikan 200', async () => {
  const srv = await startTestServer();
  try {
    const ep = '002-kopi-gerobak-vs-kafe';
    const routes = [
      '/',
      `/kemasan?episode=${ep}`,
      `/research?episode=${ep}`,
      `/kerangka?episode=${ep}`,
      `/script?episode=${ep}`,
      `/script?episode=${ep}&doc=produksi`,
      `/storyboard?episode=${ep}`,
      `/flow?episode=${ep}`,
      `/final?episode=${ep}`,
      `/upload?episode=${ep}`,
      '/channel',
      '/channel?doc=action-plan',
      '/calendar',
      '/calendar?month=2026-11',
      '/calendar.ics',
      '/studio.css',
      '/final-feedback.css',
      '/studio-shell.js'
    ];
    for (const route of routes) {
      const res = await fetch(srv.base + route);
      assert.equal(res.status, 200, `Route ${route} gagal (${res.status})`);
    }
  } finally {
    await srv.close();
  }
});

test('API SQLite: Kemasan, Kerangka, Naskah, Storyboard, Flow, Video Final, dan Upload', async () => {
  const srv = await startTestServer();
  const ep = '002-kopi-gerobak-vs-kafe';
  const put = (path, body) => fetch(srv.base + path, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });

  try {
    // 1. Kemasan pick
    let res = await put(`/api/kemasan/${ep}/pick`, { thumb: 'angka-modal' });
    assert.equal(res.status, 200);
    let data = await (await fetch(`${srv.base}/api/kemasan/${ep}/pick`)).json();
    assert.equal(data.pick.thumb, 'angka-modal');

    // 2. Kerangka status + note
    res = await put(`/api/kerangka/${ep}/status`, { acc: true, hook: 'h2' });
    assert.equal(res.status, 200);
    res = await put(`/api/kerangka/${ep}/notes/umum`, { note: 'Cek ulang angka listrik', itemHash: 'umum' });
    assert.equal(res.status, 200);
    data = await (await fetch(`${srv.base}/api/kerangka/${ep}`)).json();
    assert.equal(data.status.acc, true);
    assert.equal(data.status.hook, 'h2');
    assert.equal(data.notes[0].note, 'Cek ulang angka listrik');

    // 3. Script paragraph notes
    const scriptGet = await (await fetch(`${srv.base}/api/script-notes/${ep}`)).json();
    const firstPara = scriptGet.paragraphs[0];
    res = await put(`/api/script-notes/${ep}/${firstPara.id}`, { note: 'Mantap pembukanya', paraHash: firstPara.hash });
    assert.equal(res.status, 200);
    const scriptAfter = await (await fetch(`${srv.base}/api/script-notes/${ep}`)).json();
    assert.equal(scriptAfter.notes.length, 1);

    // 4. Storyboard scene note
    res = await put(`/api/reviews/${ep}/1/notes/01`, { note: 'Perjelas teks angka' });
    assert.equal(res.status, 200);
    const revAfter = await (await fetch(`${srv.base}/api/reviews/${ep}/1/notes`)).json();
    assert.equal(revAfter.notes['01'], 'Perjelas teks angka');

    // 5. Flow progress
    res = await put(`/api/flow/${ep}/progress/01`, { done: true, promptHash: 'a1b2c3d4e501' });
    assert.equal(res.status, 200);

    // 6. Final video timestamped note
    const finalInit = await (await fetch(`${srv.base}/api/final-reviews/${ep}/notes`)).json();
    const noteId = '22222222-2222-4222-8222-222222222201';
    res = await put(`/api/final-reviews/${ep}/notes/${noteId}`, {
      videoVersion: finalInit.videoVersion,
      positionMs: 4200,
      note: 'Potong jeda 0,3 detik di sini'
    });
    assert.equal(res.status, 200);
    const finalAfter = await (await fetch(`${srv.base}/api/final-reviews/${ep}/notes`)).json();
    assert.equal(finalAfter.notes.length, 1);
    assert.equal(finalAfter.notes[0].positionMs, 4200);

    // 7. Upload checklist
    res = await put(`/api/upload/${ep}/progress/title`, { done: true });
    assert.equal(res.status, 200);
    const upAfter = await (await fetch(`${srv.base}/api/upload/${ep}/progress`)).json();
    assert.equal(upAfter.progress.find(r => r.step === 'title')?.done, true);
  } finally {
    await srv.close();
  }
});

test('Keamanan: tolak cross-origin write dan path traversal', async () => {
  const srv = await startTestServer();
  try {
    const evil = await fetch(`${srv.base}/api/kemasan/002-kopi-gerobak-vs-kafe/pick`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ thumb: 'angka-modal' })
    });
    assert.equal(evil.status, 403);

    const traversal = await fetch(`${srv.base}/episodes/../../package.json`);
    assert.equal(traversal.status, 404);
  } finally {
    await srv.close();
  }
});
