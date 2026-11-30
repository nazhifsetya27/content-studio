// Kerangka Content Studio: drawer menu di HP dan palet perintah ⌘K (episode, menu, bagian halaman, aksi).
// Tanpa library dan tanpa penyimpanan browser; semua tujuan berupa tautan biasa.
(() => {
  const app = document.getElementById('app');
  const sidebar = document.getElementById('sidebar');
  const toggle = document.getElementById('nav-toggle');
  const scrim = document.getElementById('scrim');
  const setNav = open => {
    app.classList.toggle('nav-open', open);
    scrim.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) sidebar.querySelector('a, button')?.focus({ preventScroll: true });
  };
  toggle?.addEventListener('click', () => setNav(!app.classList.contains('nav-open')));
  scrim?.addEventListener('click', () => setNav(false));

  let data = { episodes: [], menus: [] };
  try { data = JSON.parse(document.getElementById('studio-commands')?.textContent || '{}'); } catch {}
  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

  function items() {
    const sections = [...document.querySelectorAll('[data-cmd-section]')].map(node => ({ group: 'Bagian halaman', label: node.dataset.cmdSection, run: () => { if (node.tagName === 'DETAILS') node.open = true; node.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }));
    const headings = sections.length ? [] : [...document.querySelectorAll('.rs-toc a')].map(link => ({ group: 'Bagian halaman', label: link.textContent, run: () => link.click() }));
    const actions = [...document.querySelectorAll('[data-cmd-action]')].filter(node => !node.disabled).map(node => ({ group: 'Aksi', label: node.dataset.cmdAction, run: () => node.click() }));
    return [
      ...data.episodes.map(item => ({ group: 'Episode', label: item.label, hint: item.current ? 'sekarang' : '', href: item.href })),
      ...data.menus.map(item => ({ group: 'Pindah ke', label: item.label, hint: item.current ? 'sekarang' : '', href: item.href })),
      ...sections, ...headings, ...actions
    ];
  }

  function openPalette(initial = '') {
    if (document.querySelector('.pal-back')) return;
    const all = items();
    const back = document.createElement('div');
    back.className = 'pal-back';
    back.innerHTML = `<div class="pal" role="dialog" aria-modal="true" aria-label="Perintah"><input type="text" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-autocomplete="list" placeholder="Cari episode, menu, atau bagian…" autocomplete="off" spellcheck="false"><div class="pal-list" id="pal-list" role="listbox"></div><div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> pilih</span><span><kbd>↵</kbd> buka</span><span><kbd>esc</kbd> tutup</span></div></div>`;
    document.body.append(back);
    const input = back.querySelector('input'), list = back.querySelector('.pal-list');
    const previous = document.activeElement;
    let shown = [], active = 0;
    const draw = () => {
      const terms = input.value.toLocaleLowerCase('id').split(/\s+/).filter(Boolean);
      shown = all.filter(item => terms.every(term => `${item.group} ${item.label}`.toLocaleLowerCase('id').includes(term)));
      active = Math.min(active, Math.max(0, shown.length - 1));
      let group = '';
      list.innerHTML = shown.length ? shown.map((item, index) => `${item.group !== group ? `<div class="pal-g">${escape(group = item.group)}</div>` : ''}<${item.href ? `a href="${escape(item.href)}"` : 'div'} class="pal-i" role="option" id="pal-${index}" data-i="${index}" aria-selected="${index === active}"><span>${escape(item.label)}</span>${item.hint ? `<span class="k">${escape(item.hint)}</span>` : ''}</${item.href ? 'a' : 'div'}>`).join('') : '<div class="pal-empty">Tidak ada yang cocok.</div>';
      if (shown.length) input.setAttribute('aria-activedescendant', `pal-${active}`); else input.removeAttribute('aria-activedescendant');
      list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    };
    const close = () => { back.remove(); previous?.focus?.({ preventScroll: true }); };
    const pick = index => {
      const item = shown[index];
      if (!item) return;
      close();
      if (item.href) location.href = item.href; else item.run();
    };
    input.addEventListener('input', () => { active = 0; draw(); });
    input.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown') { event.preventDefault(); active = Math.min(shown.length - 1, active + 1); draw(); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); active = Math.max(0, active - 1); draw(); }
      else if (event.key === 'Enter') { event.preventDefault(); pick(active); }
      else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
      else if (event.key === 'Tab') event.preventDefault();
    });
    list.addEventListener('click', event => {
      const row = event.target.closest('.pal-i');
      if (!row) return;
      event.preventDefault();
      pick(Number(row.dataset.i));
    });
    list.addEventListener('pointermove', event => {
      const row = event.target.closest('.pal-i');
      if (row && Number(row.dataset.i) !== active) { active = Number(row.dataset.i); for (const node of list.querySelectorAll('.pal-i')) node.setAttribute('aria-selected', String(node === row)); input.setAttribute('aria-activedescendant', row.id); }
    });
    back.addEventListener('pointerdown', event => { if (event.target === back) close(); });
    input.value = initial;
    draw();
    input.focus();
  }
  document.querySelector('[data-palette-open]')?.addEventListener('click', () => { setNav(false); openPalette(); });
  addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      const open = document.querySelector('.pal-back');
      if (open) open.remove(); else openPalette();
    } else if (event.key === 'Escape' && app.classList.contains('nav-open')) setNav(false);
  });

  // Tombol "Salin teks" di dokumen Channel.
  document.querySelector('[data-channel]')?.addEventListener('click', async event => {
    const button = event.target.closest('.fl-copy');
    if (!button) return;
    const text = button.dataset.copy;
    try { await navigator.clipboard.writeText(text); }
    catch {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    button.textContent = 'Tersalin ✓';
    setTimeout(() => { button.textContent = button.dataset.label; }, 1500);
  });
})();
