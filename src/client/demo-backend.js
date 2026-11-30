// Backend simulasi di browser (localStorage) untuk mode demo statis tanpa server Node/SQLite.
// Hanya dimuat oleh hasil build static demo (build-demo.mjs).
(() => {
  const STORAGE_KEY = 'content-studio-demo-v1';
  const seed = window.__STUDIO_DEMO_SEED__ || {};
  window.__STUDIO_DEMO__ = true;

  const clone = value => JSON.parse(JSON.stringify(value));

  function defaultState() {
    return {
      finalNotes: clone(seed.finalNotes || {}),
      scriptNotes: clone(seed.scriptNotes || {}),
      storyboardNotes: clone(seed.storyboardNotes || {}),
      kerangka: clone(seed.kerangka || {}),
      kemasan: clone(seed.kemasan || {}),
      flow: clone(seed.flow || {}),
      upload: clone(seed.upload || {})
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return { ...defaultState(), ...parsed };
    } catch {
      return defaultState();
    }
  }

  function saveState(state) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  }

  function okJson(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8' }
    });
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const rawUrl = typeof input === 'string' ? input : input?.url || '';
    const url = new URL(rawUrl, location.href);
    const apiIdx = url.pathname.indexOf('/api/');
    if (apiIdx < 0) return realFetch(input, init);

    const apiPath = url.pathname.slice(apiIdx);
    const method = (init.method || 'GET').toUpperCase();
    const body = init.body ? JSON.parse(String(init.body)) : null;
    const now = new Date().toISOString();
    const state = loadState();

    // 1. Video Final timestamp notes
    const finalMatch = apiPath.match(/^\/api\/final-reviews\/([^/]+)\/notes(?:\/([^/]+))?$/);
    if (finalMatch) {
      const episode = decodeURIComponent(finalMatch[1]);
      const id = finalMatch[2];
      const epData = state.finalNotes[episode] || { notes: [], previousNotes: [] };
      const reqVersion = url.searchParams.get('videoVersion') || body?.videoVersion || seed.videoVersions?.[episode] || '1';
      if (method === 'GET' && !id) {
        const notes = (epData.notes || []).map(n => ({ ...n, videoVersion: reqVersion }));
        return okJson({ episode, videoVersion: reqVersion, notes, previousNotes: epData.previousNotes || [] });
      }
      if (method === 'PUT' && id) {
        const list = epData.notes || [];
        const existingIdx = list.findIndex(n => n.id === id);
        const existing = existingIdx >= 0 ? list[existingIdx] : null;
        const resolvedAt = body.resolved === undefined
          ? existing?.resolvedAt ?? null
          : body.resolved ? (existing?.resolvedAt || now) : null;
        const next = {
          id,
          videoVersion: body.videoVersion || reqVersion,
          positionMs: body.positionMs,
          note: body.note,
          createdAt: existing?.createdAt || now,
          updatedAt: now,
          resolvedAt
        };
        if (existingIdx >= 0) list[existingIdx] = next; else list.push(next);
        state.finalNotes[episode] = { ...epData, notes: list };
        saveState(state);
        return okJson({ episode, note: next });
      }
    }

    // 2. Script draft paragraph notes
    const scriptMatch = apiPath.match(/^\/api\/script-notes\/([^/]+)(?:\/([^/]+))?$/);
    if (scriptMatch) {
      const episode = decodeURIComponent(scriptMatch[1]);
      const paraId = scriptMatch[2];
      const epNotes = state.scriptNotes[episode] || {};
      const paras = seed.scriptParagraphs?.[episode] || [];
      const paraMap = new Map(paras.map(p => [p.id, p]));
      if (method === 'GET' && !paraId) {
        const notes = Object.values(epNotes).map(n => ({
          ...n,
          stale: Boolean(paraMap.get(n.paraId) && paraMap.get(n.paraId).hash !== n.paraHash),
          orphan: !paraMap.has(n.paraId)
        }));
        return okJson({ episode, paragraphs: paras, notes });
      }
      if (method === 'PUT' && paraId) {
        const para = paraMap.get(paraId);
        if (!body.note || !body.note.trim()) {
          delete epNotes[paraId];
        } else {
          epNotes[paraId] = {
            paraId,
            paraHash: body.paraHash || para?.hash || '',
            paraText: para?.text || '',
            note: body.note,
            updatedAt: now
          };
        }
        state.scriptNotes[episode] = epNotes;
        saveState(state);
        return okJson({ episode, paraId, paraHash: body.paraHash || '', note: body.note?.trim() ? body.note : '', updatedAt: now });
      }
    }

    // 3. Storyboard scene notes
    const revMatch = apiPath.match(/^\/api\/reviews\/([^/]+)\/(\d+)\/notes(?:\/([^/]+))?$/);
    if (revMatch) {
      const episode = decodeURIComponent(revMatch[1]);
      const round = Number(revMatch[2]);
      const scene = revMatch[3];
      const key = `${episode}:${round}`;
      const epNotes = state.storyboardNotes[key] || {};
      if (method === 'GET' && !scene) {
        return okJson({ episode, round, notes: epNotes });
      }
      if (method === 'PUT' && scene) {
        if (!body.note) delete epNotes[scene];
        else epNotes[scene] = body.note;
        state.storyboardNotes[key] = epNotes;
        saveState(state);
        return okJson({ scene, note: body.note || '', updatedAt: now });
      }
    }

    // 4. Kerangka status & notes
    const krMatch = apiPath.match(/^\/api\/kerangka\/([^/]+)(?:\/(status|notes)(?:\/([^/]+))?)?$/);
    if (krMatch) {
      const episode = decodeURIComponent(krMatch[1]);
      const sub = krMatch[2];
      const item = krMatch[3];
      const epData = state.kerangka[episode] || { status: { acc: false, accStale: false, hook: null }, notes: {} };
      if (method === 'GET' && !sub) {
        return okJson({ episode, status: epData.status, notes: Object.values(epData.notes || {}) });
      }
      if (method === 'PUT' && sub === 'status') {
        epData.status = {
          ...epData.status,
          ...(body.acc !== undefined ? { acc: Boolean(body.acc), accStale: false } : {}),
          ...(body.hook !== undefined ? { hook: body.hook } : {}),
          updatedAt: now
        };
        state.kerangka[episode] = epData;
        saveState(state);
        return okJson({ episode, status: epData.status, notes: Object.values(epData.notes || {}) });
      }
      if (method === 'PUT' && sub === 'notes' && item) {
        epData.notes = epData.notes || {};
        if (!body.note || !body.note.trim()) delete epData.notes[item];
        else epData.notes[item] = { item, itemHash: body.itemHash || '', note: body.note, updatedAt: now };
        state.kerangka[episode] = epData;
        saveState(state);
        return okJson({ episode, item, note: body.note?.trim() ? body.note : '', updatedAt: now });
      }
    }

    // 5. Kemasan thumbnail pick
    const kmMatch = apiPath.match(/^\/api\/kemasan\/([^/]+)\/pick$/);
    if (kmMatch) {
      const episode = decodeURIComponent(kmMatch[1]);
      if (method === 'GET') return okJson({ episode, pick: state.kemasan[episode] || null });
      if (method === 'PUT') {
        state.kemasan[episode] = { thumb: body.thumb, updatedAt: now };
        saveState(state);
        return okJson({ episode, pick: state.kemasan[episode] });
      }
    }

    // 6. Klip Flow progress
    const flMatch = apiPath.match(/^\/api\/flow\/([^/]+)\/progress(?:\/([^/]+))?$/);
    if (flMatch) {
      const episode = decodeURIComponent(flMatch[1]);
      const scene = flMatch[2];
      const epFlow = state.flow[episode] || {};
      if (method === 'GET' && !scene) return okJson({ episode, progress: Object.entries(epFlow).map(([s, done]) => ({ scene: s, done })) });
      if (method === 'PUT' && scene) {
        epFlow[scene] = Boolean(body.done);
        state.flow[episode] = epFlow;
        saveState(state);
        return okJson({ episode, scene, promptHash: body.promptHash || '', done: Boolean(body.done), updatedAt: now });
      }
    }

    // 7. Upload checklist progress
    const upMatch = apiPath.match(/^\/api\/upload\/([^/]+)\/progress(?:\/([^/]+))?$/);
    if (upMatch) {
      const episode = decodeURIComponent(upMatch[1]);
      const step = upMatch[2];
      const epUp = state.upload[episode] || {};
      if (method === 'GET' && !step) return okJson({ episode, progress: Object.entries(epUp).map(([s, done]) => ({ step: s, done })) });
      if (method === 'PUT' && step) {
        epUp[step] = Boolean(body.done);
        state.upload[episode] = epUp;
        saveState(state);
        return okJson({ episode, step, done: Boolean(body.done), updatedAt: now });
      }
    }

    return okJson({ error: 'Endpoint demo tidak dikenal.' }, 404);
  };

  // Sinkronkan kontrol SSR (Kemasan, Kerangka, Flow, Upload) dengan state localStorage saat halaman dibuka.
  function hydrate() {
    const state = loadState();
    const km = document.querySelector('[data-kemasan]');
    if (km) {
      const pick = state.kemasan[km.dataset.episode]?.thumb;
      if (pick) {
        for (const card of km.querySelectorAll('.km-card')) {
          const on = card.dataset.key === pick;
          card.classList.toggle('picked', on);
          const input = card.querySelector('input[name="km-pick"]');
          if (input) input.checked = on;
        }
        const label = document.getElementById('km-pick-text');
        if (label) label.textContent = `Pilihan: ${pick}`;
      }
    }
    const kr = document.querySelector('[data-kerangka]');
    if (kr) {
      const epData = state.kerangka[kr.dataset.episode];
      if (epData) {
        const acc = document.getElementById('kr-acc');
        const accText = document.getElementById('kr-acc-text');
        if (acc && epData.status) {
          acc.checked = Boolean(epData.status.acc);
          acc.closest('.kr-acc')?.classList.toggle('on', Boolean(epData.status.acc));
          if (accText) accText.textContent = epData.status.acc ? 'Kerangka di-ACC: boleh lanjut ke naskah' : 'Belum di-ACC: naskah belum boleh ditulis';
        }
        if (epData.status?.hook) {
          kr.dataset.hook = epData.status.hook;
          for (const card of kr.querySelectorAll('.kr-hook')) {
            const on = card.dataset.id === epData.status.hook;
            card.classList.toggle('picked', on);
            const r = card.querySelector('input[name="kr-hook"]');
            if (r) r.checked = on;
          }
        }
        for (const area of kr.querySelectorAll('textarea[data-item]')) {
          const savedNote = epData.notes?.[area.dataset.item]?.note;
          if (typeof savedNote === 'string') {
            area.value = savedNote;
            area.closest('[data-note]')?.classList.toggle('has-note', Boolean(savedNote.trim()));
          }
        }
      }
    }
    const fl = document.querySelector('[data-flow]');
    if (fl) {
      const epFlow = state.flow[fl.dataset.episode];
      if (epFlow) {
        let done = 0;
        const clips = [...fl.querySelectorAll('.fl-clip')];
        for (const clip of clips) {
          const box = clip.querySelector('input[type="checkbox"]');
          if (!box || box.disabled) continue;
          const isDone = Boolean(epFlow[clip.dataset.nn]);
          box.checked = isDone;
          clip.classList.toggle('done', isDone);
          if (isDone) done++;
        }
        const count = document.getElementById('fl-count');
        if (count) count.textContent = `${done} / ${clips.length} klip selesai`;
      }
    }
    const up = document.querySelector('[data-upload]');
    if (up) {
      const epUp = state.upload[up.dataset.episode];
      if (epUp) {
        let done = 0;
        const steps = [...up.querySelectorAll('.up-step')];
        for (const step of steps) {
          const box = step.querySelector('input[type="checkbox"]');
          if (!box) continue;
          const isDone = Boolean(epUp[step.dataset.step]);
          box.checked = isDone;
          step.classList.toggle('done', isDone);
          if (isDone) done++;
        }
        const count = document.getElementById('up-count');
        if (count) count.textContent = `${done} / ${steps.length} langkah selesai`;
      }
    }
    document.getElementById('demo-reset')?.addEventListener('click', () => {
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
      location.reload();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hydrate);
  else hydrate();
})();
