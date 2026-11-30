// Pemilih episode di sidebar: pencarian lokal, akses keyboard, tanpa library atau penyimpanan browser.
(() => {
  const picker = document.querySelector('[data-episode-picker]');
  if (!picker) return;
  const trigger = document.getElementById('episode-trigger');
  const panel = document.getElementById('episode-panel');
  const search = document.getElementById('episode-search');
  const list = document.getElementById('episode-list');
  const empty = document.getElementById('episode-empty');
  const options = [...list.querySelectorAll('[role="option"]')];
  let active = null;
  const visible = () => options.filter(option => !option.hidden);

  function activate(option) {
    for (const item of options) item.classList.toggle('is-active', item === option);
    active = option || null;
    if (active) {
      search.setAttribute('aria-activedescendant', active.id);
      active.scrollIntoView({ block: 'nearest' });
    } else search.removeAttribute('aria-activedescendant');
  }
  function fit() {
    // Panel memakai position:fixed supaya tidak terpotong overflow sidebar; ikuti posisi tombol saat ini.
    const rect = trigger.getBoundingClientRect();
    panel.style.setProperty('--ep-panel-top', `${rect.bottom + 6}px`);
    panel.style.setProperty('--ep-panel-left', `${Math.max(8, rect.left)}px`);
    list.style.maxHeight = '320px';
    const chrome = panel.offsetHeight - list.offsetHeight;
    const available = window.innerHeight - panel.getBoundingClientRect().top - chrome - 16;
    list.style.maxHeight = `${Math.max(50, Math.min(320, available))}px`;
  }
  function filter() {
    const terms = search.value.trim().toLocaleLowerCase('id').split(/\s+/).filter(Boolean);
    for (const option of options) option.hidden = !terms.every(term => option.dataset.search.includes(term));
    const items = visible();
    empty.hidden = items.length > 0;
    activate(items.find(option => option.getAttribute('aria-selected') === 'true') || items[0]);
    fit();
  }
  function close(restoreFocus = false) {
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    search.setAttribute('aria-expanded', 'false');
    search.removeAttribute('aria-activedescendant');
    if (restoreFocus) trigger.focus();
  }
  function open() {
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    search.setAttribute('aria-expanded', 'true');
    search.value = '';
    filter();
    search.focus({ preventScroll: true });
  }
  trigger.addEventListener('click', () => panel.hidden ? open() : close(true));
  trigger.addEventListener('keydown', event => {
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      open();
      const items = visible();
      activate(event.key === 'ArrowUp' ? items.at(-1) : items.find(option => option.getAttribute('aria-selected') === 'true') || items[0]);
    }
  });
  search.addEventListener('input', filter);
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
    else if (event.key === 'Tab') close(false);
    else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      const items = visible();
      const index = items.indexOf(active);
      if (items.length) activate(items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]);
    } else if (event.key === 'Enter' && event.target === search) {
      // Jangan submit form "Buka" ketika pencarian tidak memiliki hasil.
      event.preventDefault();
      active?.click();
    }
  });
  for (const option of options) {
    option.addEventListener('pointermove', () => activate(option));
    option.addEventListener('click', event => {
      // Memilih episode aktif tidak me-reload iframe dan tidak membuang draft catatan.
      if (option.getAttribute('aria-selected') === 'true') event.preventDefault();
      close(option.getAttribute('aria-selected') === 'true');
    });
  }
  document.addEventListener('pointerdown', event => { if (!picker.contains(event.target)) close(); });
  document.addEventListener('focusin', event => { if (!picker.contains(event.target)) close(); });
  // Klik di iframe tidak mem-bubble ke parent document.
  window.addEventListener('blur', () => close());
  window.addEventListener('resize', () => { if (!panel.hidden) fit(); });
})();
