// „Mój portfel”: pozycje wpisane ręcznie, wartość liczona na żywo z kursów.
// Dane leżą w chrome.storage rozszerzenia (nie w localStorage strony), a do Yahoo idą same symbole.
// Na stronę trafiają tylko, gdy okno jest otwarte; ilości i ceny zakupu w polach tylko podczas edycji.
globalThis.WGC_PORTFOLIO = ({ items, changed, expand, opened }) => {
  const { h } = globalThis.WGC_DOM;
  const L = globalThis.WGC;
  const KEY = 'portfel';
  const SIGN = { PLN: 'zł', USD: '$', EUR: '€' };
  let p = L.cleanPortfolio(null), ready = false, problem = '', editing = false, shown = false, mine = '';
  const rows = new Map();

  const num = (v, d) => v.toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sign = (v) => (v > 0 ? '+' : v < 0 ? '−' : '');
  const pct = (v) => `${sign(v)}${num(Math.abs(v), 2)}%`;
  const cash = (v) => (p.hide ? '••••' : `${num(v, Math.abs(v) >= 100000 ? 0 : 2)} ${SIGN[p.cur]}`);
  const delta = (v) => (p.hide ? '••••' : `${sign(v)}${cash(Math.abs(v))}`);
  const tone = (v) => (v > 0 ? 'u' : v < 0 ? 'd' : '');
  const plain = (v) => (v === null ? '' : String(v).replace('.', ','));

  // ---------- zapis ----------
  async function save() {
    if (!ready) return;
    mine = JSON.stringify(p);
    try { await chrome.storage.local.set({ [KEY]: p }); problem = ''; } catch { problem = 'Nie udało się zapisać portfela – odśwież stronę.'; draw(); }
  }
  async function load() {
    try {
      p = L.cleanPortfolio((await chrome.storage.local.get(KEY))[KEY]);
      ready = true;
    } catch { problem = 'Nie udało się wczytać portfela – odśwież stronę.'; }
    rebuild();
    changed();
  }
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'local' || !c[KEY] || editing || JSON.stringify(c[KEY].newValue) === mine) return;
    p = L.cleanPortfolio(c[KEY].newValue); // zmiana z innej karty
    rebuild();
    changed();
  });

  // ---------- wiersz ----------
  class Row {
    constructor(pos) {
      this.pos = pos;
      const cell = () => { const a = h('div'), b = h('div', { class: 'sub' }); return { a, b, el: h('td', {}, a, b) }; };
      this.name = h('button', { class: 'nmb', title: 'Pokaż wykres', onclick: () => expand(opened() === pos.s ? null : pos.s) }, pos.s);
      this.qty = h('div', { class: 'sub' });
      const field = (label, key) => {
        const el = h('input', { type: 'text', inputmode: 'decimal', placeholder: label, 'aria-label': `${label}: ${pos.s}` });
        el.addEventListener('input', () => {
          const empty = !el.value.trim(), v = empty ? null : L.parseAmount(el.value);
          const bad = !empty && v === null;
          el.setAttribute('aria-invalid', String(bad));
          if (bad) return; // błędny wpis nie nadpisuje poprzedniej liczby
          pos[key] = v;
          save();
          draw();
        });
        for (const ev of ['keydown', 'keyup', 'keypress']) el.addEventListener(ev, (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
        return el;
      };
      this.q = field('Ilość', 'q');
      this.b = field('Cena zakupu', 'b');
      this.fill();
      this.form = h('div', { class: 'form' }, this.q, this.b, h('button', { class: 'btn', title: 'Usuń z portfela', 'aria-label': `Usuń: ${pos.s}`, onclick: () => { p.items = p.items.filter((x) => x !== pos); save(); rebuild(); changed(); } }, '✕'));
      [this.price, this.value, this.day, this.gain] = [cell(), cell(), cell(), cell()];
      this.el = h('tr', {}, h('td', {}, this.name, this.qty, this.form), this.price.el, this.value.el, this.day.el, this.gain.el);
    }
    // Pola mają liczby tylko w trakcie edycji; poza nią są puste.
    fill() {
      for (const [el, key] of [[this.q, 'q'], [this.b, 'b']]) { el.value = editing ? plain(this.pos[key]) : ''; el.removeAttribute('aria-invalid'); }
    }
    draw(r) {
      const { pos } = this;
      this.el.classList.toggle('open', opened() === pos.s);
      this.qty.textContent = [pos.q !== null && !p.hide && `${num(pos.q, 0) === num(pos.q, 8).replace(/,0+$/, '') ? num(pos.q, 0) : plain(pos.q)} szt.`, pos.n !== pos.s && pos.n].filter(Boolean).join(' · ');
      this.form.hidden = !editing;
      const put = (c, a, b = '', t = '') => { c.a.textContent = a; c.b.textContent = b; c.el.className = t; };
      if (r.price === null) put(this.price, '…'); else { put(this.price, `${num(r.price, r.digits)} ${r.currency}`, pct(r.pct)); this.price.b.className = `sub ${tone(r.pct)}`; }
      if (!r.ok) {
        put(this.value, '—', { quantity: 'podaj ilość', quote: 'brak kursu', fx: 'brak kursu waluty' }[r.reason]);
        put(this.day, '—'); put(this.gain, '—');
        return;
      }
      put(this.value, cash(r.value), `${num(r.share, 1)}%`);
      put(this.day, delta(r.day), '', tone(r.day));
      if (r.gain === null) put(this.gain, '—'); else put(this.gain, delta(r.gain), pct(r.gainPct), tone(r.gain));
    }
  }

  // ---------- całość ----------
  const total = h('span', { class: 'tot' }), day = h('span'), gain = h('span'), note = h('div', { class: 'note' });
  const curBtns = Object.keys(SIGN).map((c) => h('button', { onclick: () => { p.cur = c; save(); draw(); changed(); } }, c));
  const eye = h('button', { class: 'btn', onclick: () => { p.hide = !p.hide; save(); draw(); } });
  const more = h('button', { class: 'btn more', onclick: () => { el.classList.toggle('show'); draw(); } });
  const body = h('tbody');
  const table = h('table', {}, h('thead', {}, h('tr', {}, ['Aktywo', 'Kurs', 'Wartość', 'Dziś', 'Zysk'].map((t) => h('th', { scope: 'col' }, t)))), body);
  const el = h('div', { class: 'pf' }, h('div', { class: 'sum' }, total, day, gain, h('span', { class: 'gap' }), more, h('div', { class: 'seg' }, curBtns), eye), note, table);

  function rebuild() {
    if (!shown) return;
    for (const [s, r] of rows) if (!p.items.includes(r.pos)) { r.el.remove(); rows.delete(s); }
    for (const pos of p.items) if (!rows.has(pos.s)) { const r = new Row(pos); rows.set(pos.s, r); body.append(r.el); }
    draw();
  }
  function draw() {
    if (!shown) return;
    const r = L.portfolio(p.items, items, p.cur);
    const any = r.rows.some((x) => x.ok);
    total.textContent = any ? cash(r.total) : p.items.length ? '—' : '';
    day.textContent = any ? `${delta(r.day)} (${pct(r.dayPct)}) dziś` : '';
    day.className = tone(r.day);
    gain.textContent = r.gain === null ? '' : `zysk ${delta(r.gain)} (${pct(r.gainPct)})`;
    gain.className = r.gain === null ? '' : tone(r.gain);
    // Suma bez części pozycji musi to mówić wprost.
    const out = r.rows.filter((x) => !x.ok && x.reason !== 'quantity').map((x) => x.s);
    note.textContent = problem || (!ready ? 'Wczytuję portfel…' : !p.items.length ? 'Portfel jest pusty. Kliknij „Edytuj portfel” i przepisz aktywa ze swojej aplikacji.'
      : out.length && any ? `Suma niepełna, brak kursu: ${out.join(', ')}` : '');
    note.hidden = !note.textContent;
    table.hidden = !p.items.length;
    curBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === p.cur)));
    eye.textContent = p.hide ? 'Pokaż kwoty' : 'Ukryj kwoty';
    more.textContent = el.classList.contains('show') ? 'Zwiń pozycje' : `Pozycje (${p.items.length})`;
    el.classList.toggle('editing', editing);
    r.rows.forEach((x) => rows.get(x.s)?.draw(x));
  }
  return {
    el, load, draw,
    symbols: () => [...new Set([...p.items.map((x) => x.s), ...(p.items.length ? L.fxSymbols(p.items, p.cur) : [])])],
    has: (s) => p.items.some((x) => x.s === s),
    full: () => !ready || p.items.length >= L.MAX_POSITIONS,
    name: (s) => p.items.find((x) => x.s === s)?.n,
    edit(on) { editing = on; rows.forEach((r) => r.fill()); draw(); },
    // Zamknięte okno: pozycje i kwoty znikają ze strony, zostają tylko w pamięci rozszerzenia.
    show(on) {
      if (on === shown) return;
      shown = on;
      if (on) { rebuild(); return; }
      rows.forEach((r) => r.el.remove());
      rows.clear();
      [total, day, gain, note, more].forEach((x) => { x.textContent = ''; });
    },
    add({ symbol, name }) { p.items.push({ s: symbol, n: name, q: null, b: null, c: '' }); save(); rebuild(); rows.get(symbol).q.focus(); },
    // Waluta pozycji jest znana dopiero z pierwszego kursu; true = trzeba dociągnąć kurs waluty.
    learn() {
      const before = this.symbols().length;
      let news = false;
      for (const x of p.items) { const c = items.get(x.s)?.currency; if (c && c !== x.c) { x.c = c; news = true; } }
      if (news && !editing) save(); else if (news) mine = '';
      return this.symbols().length > before;
    },
  };
};
