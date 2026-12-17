// Kursy w miejscu banera tagu: kafelki, duży wykres po kliknięciu, własna lista aktywów.
globalThis.WGC_QUOTES = (() => {
  'use strict';
  const { h, ext, isLight } = globalThis.WGC_DOM;
  const L = globalThis.WGC;
  const KEY = 'wgc:quotes';
  const DEFAULTS = {
    type: 'line', range: '1d',
    symbols: [['NVDA', 'NVIDIA'], ['MSFT', 'Microsoft'], ['AAPL', 'Apple'], ['GOOGL', 'Alphabet'], ['AMZN', 'Amazon'], ['META', 'Meta'],
      ['TSLA', 'Tesla'], ['AVGO', 'Broadcom'], ['AMD', 'AMD'], ['PLTR', 'Palantir'], ['MU', 'Micron'], ['NFLX', 'Netflix']].map(([s, n]) => ({ s, n })),
  };
  const RANGES = [['1d', '1D'], ['5d', '5D'], ['1mo', '1M'], ['6mo', '6M'], ['1y', '1R'], ['5y', '5L']];
  const STEPS = { '1m': '1 min', '5m': '5 min', '15m': '15 min', '30m': '30 min', '60m': '1 godz.', '1d': 'dzień', '1wk': 'tydzień', '1mo': 'miesiąc' };
  const OPEN = 20000, CLOSED = 300000, MINI = 60000;
  const LIVE = 60000;         // rzadsze odpytywanie, gdy ceny płyną strumieniem
  const PHASE = { regular: 'sesja trwa', pre: 'przed sesją', post: 'po sesji', closed: 'giełda zamknięta' };

  // ---------- liczby i SVG ----------
  const num = (v, d = 2) => v.toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${num(Math.abs(v))}%`;
  const arrow = (v) => (v > 0 ? '▲ ' : v < 0 ? '▼ ' : '');
  const ud = (v) => (v > 0 ? 'u' : v < 0 ? 'd' : 'n');
  const money = (v, i) => `${num(v, i.digits)}${i.currency && i.currency !== 'USD' ? ` ${i.currency}` : ''}`;
  function s(tag, attrs = {}, ...kids) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    el.append(...kids);
    return el;
  }
  function candles(points, x, y, w) {
    const p = L.candlePaths(points, x, y, w);
    return [s('path', { class: 'wick su', d: p.up.wick }), s('path', { class: 'fu', d: p.up.body }), s('path', { class: 'wick sd', d: p.down.wick }), s('path', { class: 'fd', d: p.down.body })];
  }

  // ---------- stan ----------
  let cfg = null;
  const load = () => { let raw = null; try { raw = JSON.parse(localStorage.getItem(KEY)); } catch { /* uszkodzony zapis = domyślne */ } return L.cleanConfig(raw, DEFAULTS); };
  const save = () => localStorage.setItem(KEY, JSON.stringify(cfg));
  let host = null, box, grid, status, panel, editor, typeSeg, folioBtn, folio, folioBox, folioEditor, folioEdit, wrap;
  let timer, busy = false, again = false, fails = 0, data = null, at = null, running = false;
  const items = new Map(), tiles = new Map(), mini = new Map();
  let mode = 'top';           // układ strony: top, wide, left, right, tape
  let open = null, editing = false, folioEditing = false, miniBusy = false;
  let port = null, streamOpen = false, flushTimer = null, droppedAt = 0;
  const ticks = new Map(), dirty = new Set();

  async function ask(msg) {
    const r = await chrome.runtime.sendMessage(msg);
    if (!r || r.error) throw new Error(r ? r.error : 'Brak odpowiedzi');
    return r.data;
  }
  function segment(options, get, set) {
    const btns = options.map(([v, label]) => h('button', { onclick: () => { set(v); sync(); } }, label));
    const sync = () => btns.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === get())));
    const el = h('div', { class: 'seg' }, btns);
    sync();
    return { el, sync };
  }

  // ---------- kafelek ----------
  class Tile {
    constructor(sym) {
      this.sym = sym;
      this.box = h('div', { class: 'in' });
      this.hit = h('button', { class: 'hit', onclick: () => expand(open === sym ? null : sym) });
      const tool = (label, name, fn) => h('button', { title: name, 'aria-label': `${name}: ${sym}`, onclick: fn }, label);
      this.left = tool('◀', 'Przesuń w lewo', () => move(sym, -1));
      this.right = tool('▶', 'Przesuń w prawo', () => move(sym, 1));
      this.del = tool('✕', 'Usuń', () => removeSymbol(sym));
      this.el = h('div', { class: 'tile' }, this.box, this.hit, h('div', { class: 'tools' }, this.left, this.right, this.del));
    }
    draw(flash = false) {
      const i = items.get(this.sym);
      const was = this.price;
      const now = i && L.current(i);
      this.price = now?.price;
      const at = cfg.symbols.findIndex((x) => x.s === this.sym);
      this.left.disabled = at === 0;
      this.right.disabled = at === cfg.symbols.length - 1;
      this.del.disabled = cfg.symbols.length === 1;
      this.el.classList.toggle('open', open === this.sym);
      this.hit.setAttribute('aria-expanded', String(open === this.sym));
      if (!i) {
        this.hit.setAttribute('aria-label', this.sym);
        this.box.replaceChildren(h('div', { class: 'r' }, h('b', {}, this.sym)), h('div', { class: 'sub' }, data && !busy ? 'brak danych' : 'wczytuję…'));
        return;
      }
      const label = `${nameOf(this.sym)}: ${money(now.price, i)}, ${pct(now.pct)} od poprzedniego zamknięcia (${num(i.base, i.digits)})${i.after === null ? '' : `; koniec sesji ${money(i.price, i)}, po sesji ${pct(i.after)}`}`;
      this.hit.title = label;
      this.hit.setAttribute('aria-label', `${label}. Pokaż duży wykres`);
      this.box.replaceChildren(
        h('div', { class: 'r' }, h('b', {}, this.sym), h('span', { class: `p ${ud(now.pct)}` }, h('span', { class: 'ar' }, arrow(now.pct)), pct(now.pct))),
        h('div', { class: 'r sub' }, h('span', { class: flash && was && was !== now.price ? (now.price > was ? 'fl flu' : 'fl fld') : null }, money(now.price, i)), i.after !== null && h('span', { class: ud(i.after) }, `po sesji ${pct(i.after)}`)),
        this.chart(i));
    }
    chart(i) {
      const svg = s('svg', { class: 'mini', viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
      const bars = cfg.type === 'candle' ? (mini.get(this.sym)?.points || []) : [];
      if (bars.length > 1) {
        const y = L.scale(Math.min(i.base, ...bars.map((b) => b.l)), Math.max(i.base, ...bars.map((b) => b.h)), 100, 0);
        const slot = 100 / bars.length;
        svg.append(s('line', { class: 'prev', x1: 0, x2: 100, y1: y(i.base), y2: y(i.base) }), ...candles(bars, (n) => (n + 0.5) * slot, y, slot * 0.7));
        return svg;
      }
      const { path, base } = L.sparkPath(i.points, i.base);
      if (path) svg.append(s('line', { class: 'prev', x1: 0, x2: 100, y1: base, y2: base }), s('path', { class: `ln s${ud(L.current(i).pct)}`, d: path }));
      return svg;
    }
  }
  const listed = (sym) => cfg.symbols.some((x) => x.s === sym);
  const nameOf = (sym) => cfg.symbols.find((x) => x.s === sym)?.n || folio.name(sym) || sym;
  // Wszystko, co widać: lista, otwarty wykres i portfel razem z kursami walut.
  const needed = () => [...new Set([...cfg.symbols.map((x) => x.s), ...(open ? [open] : []), ...(cfg.folio ? folio.symbols() : [])])];

  function layout() {
    const want = cfg.symbols.map((x) => x.s);
    for (const [k, t] of tiles) if (!want.includes(k)) { t.el.remove(); tiles.delete(k); }
    want.forEach((sym, n) => {
      if (!tiles.has(sym)) tiles.set(sym, new Tile(sym));
      const el = tiles.get(sym).el;
      if (grid.children[n] !== el) grid.insertBefore(el, grid.children[n] || null);
    });
    const n = want.length;
    grid.style.setProperty('--cols', n <= 6 ? n : Math.min(6, Math.ceil(n / 2)));
    grid.style.setProperty('--side', Math.min(3, n));
    box.classList.toggle('banner', n <= 12 && !open && !editing && (mode === 'top' || mode === 'wide'));
    folioBox.hidden = !cfg.folio;
    folio.show(cfg.folio);
    box.classList.toggle('slim', cfg.folio);
    wrap.classList.toggle('side', mode === 'left' || mode === 'right');
    folioBox.classList.toggle('tape', mode === 'tape');
    folioEditor.el.hidden = !folioEditing;
    folioEdit.textContent = folioEditing ? 'Gotowe' : 'Edytuj portfel';
    folioBtn.setAttribute('aria-pressed', String(cfg.folio));
    box.classList.toggle('side', mode === 'left' || mode === 'right');
    box.classList.toggle('tape', mode === 'tape');
    box.classList.toggle('edit', editing);
    panel.el.hidden = !open;
    editor.el.hidden = !editing;
    draw();
  }
  function draw() {
    theme();
    tiles.forEach((t) => t.draw());
    if (cfg.folio) folio.draw();
    if (open) panel.head();
    drawStatus();
  }
  const fresh = (sym) => Date.now() - (ticks.get(sym)?.at || 0) < LIVE;
  const theme = () => [box, folioBox].forEach((b) => b.classList.toggle('light', isLight()));
  function drawStatus() {
    if (!data) return;
    const live = streamOpen && cfg.symbols.some((x) => fresh(x.s));
    const shown = cfg.symbols.map((x) => items.get(x.s)).filter(Boolean);
    const usd = shown.every((i) => i.currency === 'USD');
    const phase = shown.every((i) => i.phase === shown[0].phase) ? PHASE[shown[0]?.phase] : '';
    status.textContent = [phase, usd && 'USD', live ? `● na żywo ${new Date(Math.max(...[...ticks.values()].map((t) => t.at))).toLocaleTimeString('pl-PL')}` : `${fails ? 'brak świeżych danych, ostatnie z' : 'stan z'} ${at.toLocaleTimeString('pl-PL')}`, 'Yahoo Finance'].filter(Boolean).join(' · ');
  }

  // ---------- duży wykres ----------
  const LABEL = {
    '1d': (d) => `${d.getHours()}:00`,
    '5d': (d) => d.toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric' }),
    '1mo': (d) => d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' }),
    '6mo': (d) => d.toLocaleDateString('pl-PL', { month: 'short', year: 'numeric' }),
    '1y': (d) => d.toLocaleDateString('pl-PL', { month: 'short', year: 'numeric' }),
    '5y': (d) => String(d.getFullYear()),
  };
  function makePanel() {
    const title = h('h2'), nm = h('span', { class: 'nm' }), big = h('span', { class: 'big' }), link = ext('#', 'btn', h('span', { class: 'lt' }, 'Yahoo '), '↗');
    link.title = 'Otwórz w Yahoo Finance';
    const read = h('div', { class: 'read' }), msg = h('div', { class: 'msg' });
    const svg = s('svg', { tabindex: 0, role: 'img' });
    const plot = h('div', { class: 'plot' }, svg, msg);
    const ranges = segment(RANGES, () => cfg.range, (v) => { cfg.range = v; save(); drawSteps(); load(); });
    const steps = h('div', { class: 'steps' });
    const whole = h('button', { class: 'btn zr', hidden: true, title: 'Także podwójne kliknięcie na wykresie', onclick: () => { view = null; redraw(); } }, 'Cały zakres');
    // Każdy zakres pamięta swój interwał.
    const drawSteps = () => steps.replaceChildren('Interwał', segment(L.RANGES[cfg.range].steps.map((k) => [k, STEPS[k]]), () => cfg.steps[cfg.range], (v) => { cfg.steps[cfg.range] = v; save(); load(); }).el);
    drawSteps();
    const el = h('div', { class: 'panel', hidden: true },
      h('div', { class: 'ph' }, title, nm, big, ranges.el, link, h('button', { class: 'btn', title: 'Zwiń', 'aria-label': 'Zwiń wykres', onclick: () => expand(null) }, '✕')), h('div', { class: 'ri' }, read, whole, steps), plot);
    let chart = null, geo = null, cur = null;
    let view = null, frame = 0, drag = null, zoomedAt = 0; // view: przybliżony wycinek, null = cały zakres

    function head() {
      const i = items.get(open), now = i && L.current(i);
      title.textContent = open;
      nm.textContent = nameOf(open) === open ? '' : nameOf(open);
      link.href = `https://finance.yahoo.com/quote/${encodeURIComponent(open)}`;
      big.replaceChildren(...(i ? [`${money(now.price, i)} `, h('span', { class: ud(now.pct) }, arrow(now.pct) + pct(now.pct)), i.after !== null && h('span', { class: `aft ${ud(i.after)}` }, ` po sesji ${pct(i.after)}`)].filter(Boolean) : []));
    }
    async function load() {
      const sym = open, range = cfg.range, step = cfg.steps[range], key = `${sym}|${range}|${step}`;
      const stale = () => open !== sym || cfg.range !== range || cfg.steps[range] !== step;
      if (!sym) return;
      if (chart?.key !== key) { plot.classList.add('wait'); msg.textContent = chart ? '' : 'Wczytuję wykres…'; }
      try {
        const d = L.parseChart(await ask({ type: 'chart', symbol: sym, range, step }), step);
        if (stale()) return;
        if (chart?.key !== key) { cur = null; view = null; }
        chart = { ...d, key, range, step };
        if (ticks.has(sym)) take(ticks.get(sym));
        msg.textContent = d.points.length > 1 ? '' : 'Yahoo nie ma danych dla tego okresu.';
        render();
      } catch (e) {
        if (stale()) return;
        if (chart?.key !== key) { chart = null; svg.replaceChildren(); read.textContent = ''; msg.textContent = e.message; }
      }
      plot.classList.remove('wait');
    }
    // Poza sesją cena trafia tylko na wykres 1D; pozostałe pokazują same sesje.
    function take(t) {
      if (!chart || chart.key.split('|')[0] !== t.symbol || (chart.range !== '1d' && t.hours !== 1)) return false;
      L.pushTick(chart.points, t, chart.step);
      return true;
    }
    function show(n) {
      const b = chart.points[n];
      if (!b) return;
      const d = new Date(b.t * 1000), intraday = /\dm$/.test(chart.step);
      const first = chart.prev || chart.points[0].o;
      const when = d.toLocaleString('pl-PL', intraday ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'long', year: 'numeric' });
      const part = (name, v) => [` · ${name} `, h('strong', {}, num(v, chart.digits))];
      read.replaceChildren(when, ...part('otw.', b.o), ...part('maks.', b.h), ...part('min.', b.l), ...part('zamk.', b.c), ' · od początku okresu ', h('strong', { class: ud(b.c - first) }, pct((b.c / first - 1) * 100)));
    }
    function point(n) {
      if (n !== null && geo && (n < geo.from || n >= geo.to)) n = null;
      cur = n;
      const cross = svg.querySelector('.cross');
      if (!cross || !geo) return;
      const on = n !== null;
      cross.style.display = on ? '' : 'none';
      if (on) { cross.setAttribute('x1', geo.x(n)); cross.setAttribute('x2', geo.x(n)); }
      show(on ? n : chart.points.length - 1);
    }
    // Opis osi czasu: po przybliżeniu dokładniejszy niż dla całego zakresu.
    function timeLabels(pts) {
      if (!view) return { text: LABEL[chart.range], skipFirst: chart.range === '1d' };
      const hours = (pts[pts.length - 1].t - pts[0].t) / 3600;
      if (/\dm$/.test(chart.step)) return hours <= 36 ? { text: (d) => d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }), even: true } : { text: LABEL['5d'] };
      return { text: hours <= 24 * 130 ? LABEL['1mo'] : LABEL['6mo'] };
    }
    function render() {
      const W = plot.clientWidth, H = plot.clientHeight;
      if (!W || !chart) return;
      const every = chart.points;
      if (every.length < 2) { svg.replaceChildren(); read.textContent = ''; geo = null; return; }
      view = L.followView(view, every.length);
      const from = view ? Math.round(view.a) : 0, to = view ? Math.min(every.length, Math.max(from + 2, Math.round(view.b))) : every.length;
      const pts = every.slice(from, to);
      const left = 4, right = W - 66, top = 8, bottom = H - 22;
      const prev = chart.range === '1d' ? chart.prev : null;
      const line = cfg.type === 'line';
      const all = pts.flatMap((b) => (line ? [b.c] : [b.l, b.h])).concat((!view && prev) || []);
      const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo || hi * 0.01) * 0.04;
      const y = L.scale(lo - pad, hi + pad, bottom, top);
      const slot = (right - left) / pts.length;
      const x = (n) => +(left + (n - from + 0.5) * slot).toFixed(1);
      geo = { x, slot, left, right, from, to };
      const kids = [];
      const last = every[every.length - 1], ly = y(last.c), tagged = ly >= top && ly <= bottom;
      for (const t of L.ticks(lo, hi, 5)) {
        kids.push(s('line', { class: 'gr', x1: left, x2: right, y1: y(t), y2: y(t) }));
        if (!tagged || Math.abs(y(t) - ly) > 18) kids.push(s('text', { x: right + 6, y: y(t) + 4 }, num(t, chart.digits)));
      }
      const axis = timeLabels(pts), jump = Math.ceil(72 / slot);
      let lastX = -99, lastL = null;
      pts.forEach((b, k) => {
        const n = from + k, label = axis.text(new Date(b.t * 1000));
        const due = axis.even ? n % jump === 0 : label !== lastL && (lastL !== null || !axis.skipFirst);
        if (due && x(n) - lastX >= 72 && x(n) < right - 30) { kids.push(s('text', { x: x(n), y: H - 5, 'text-anchor': axis.even && x(n) > 20 ? 'middle' : 'start' }, label)); lastX = x(n); }
        lastL = label;
      });
      if (prev && y(prev) >= top && y(prev) <= bottom) kids.push(s('line', { class: 'prev', x1: left, x2: right, y1: y(prev), y2: y(prev) }));
      const dir = ud(last.c - (chart.prev || every[0].o));
      if (line) kids.push(s('path', { class: `ln s${dir}`, d: pts.map((b, k) => `${k ? 'L' : 'M'}${x(from + k)} ${y(b.c)}`).join('') }));
      else kids.push(...candles(pts, (k) => x(from + k), y, Math.max(1, Math.min(slot * 0.7, 40))));
      if (tagged) kids.push(s('g', { class: 'tag' }, s('rect', { class: dir === 'd' ? 'fd' : 'fu', x: right + 2, y: ly - 9, width: 63, height: 18, rx: 3 }), s('text', { x: right + 6, y: ly + 4 }, num(last.c, chart.digits))));
      kids.push(s('line', { class: 'cross', y1: top, y2: bottom, style: 'display:none' }));
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('aria-label', `${open}, wykres ${line ? 'liniowy' : 'świecowy'}, ${RANGES.find((r) => r[0] === chart.range)[1]}, interwał ${STEPS[chart.step]}. Strzałki przesuwają odczyt, plus i minus zmieniają przybliżenie, zero pokazuje całość.`);
      svg.replaceChildren(...kids);
      whole.hidden = !view;
      plot.classList.toggle('zoomed', !!view);
      point(cur);
    }
    const redraw = () => { frame ||= requestAnimationFrame(() => { frame = 0; render(); }); };
    const within = (e) => Math.max(0, Math.min(1, (e.clientX - svg.getBoundingClientRect().left - geo.left) / (geo.right - geo.left)));
    const under = (e) => Math.min(geo.to - 1, geo.from + Math.floor(within(e) * (geo.to - geo.from)));
    svg.addEventListener('wheel', (e) => {
      if (!geo || !e.deltaY) return;
      // Przy całym zakresie kółko w dół przewija stronę; tuż po oddalaniu jeszcze nie, żeby nie uciekła.
      if (!view && e.deltaY > 0 && !e.ctrlKey && Date.now() - zoomedAt > 400) return;
      e.preventDefault();
      zoomedAt = Date.now();
      const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 300 : 1) * (e.ctrlKey ? 6 : 1);
      view = L.zoomView(view, chart.points.length, within(e), Math.exp(Math.max(-300, Math.min(300, px)) * 0.002));
      redraw();
    }, { passive: false });
    svg.addEventListener('pointerdown', (e) => {
      if (!geo || !view || e.button !== 0) return;
      drag = { x: e.clientX, view };
      svg.setPointerCapture(e.pointerId);
      plot.classList.add('drag');
    });
    svg.addEventListener('pointermove', (e) => {
      if (!geo) return;
      if (!drag) { point(under(e)); return; }
      view = L.followView(L.panView(drag.view, (drag.x - e.clientX) / geo.slot), chart.points.length);
      redraw();
    });
    const drop = () => { drag = null; plot.classList.remove('drag'); };
    svg.addEventListener('pointerup', drop);
    svg.addEventListener('pointercancel', drop);
    svg.addEventListener('pointerleave', () => { if (geo && !drag) point(null); });
    svg.addEventListener('dblclick', () => { view = null; redraw(); });
    svg.addEventListener('keydown', (e) => {
      if (!geo || e.ctrlKey || e.metaKey || e.altKey) return;
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key], zoom = { '+': 0.8, '=': 0.8, '-': 1.25 }[e.key];
      if (!step && !zoom && e.key !== '0') return;
      e.preventDefault(); e.stopPropagation();
      const at = cur ?? geo.to - 1;
      if (step) point(Math.max(geo.from, Math.min(geo.to - 1, at + step)));
      else { view = zoom ? L.zoomView(view, chart.points.length, (at - geo.from + 0.5) / (geo.to - geo.from), zoom) : null; redraw(); }
    });
    new ResizeObserver(render).observe(plot);
    return { el, head, load, render, tick: (t) => { if (take(t)) render(); }, reset() { cur = null; view = null; drop(); } };
  }
  function expand(sym) {
    open = sym;
    panel.reset();
    layout();
    if (sym) panel.load();
  }

  // ---------- edycja listy ----------
  function makeEditor(own) { // own: portfel, inaczej lista kursów
    const found = h('div', { class: 'found', 'aria-live': 'polite' });
    const input = h('input', { type: 'text', placeholder: 'Dodaj: nazwa lub symbol, np. CD Projekt, bitcoin, ETF na złoto', 'aria-label': 'Szukaj aktywa' });
    let wait, turn = 0;
    const clear = () => { turn++; clearTimeout(wait); input.value = ''; found.replaceChildren(); };
    async function search() {
      const q = input.value.trim(), my = ++turn;
      if (q.length < 2) { found.replaceChildren(); return; }
      try {
        const list = L.parseSearch(await ask({ type: 'search', q }));
        if (my !== turn) return;
        found.replaceChildren(...(list.length ? list.map((r) => {
          const has = own ? folio.has(r.symbol) : listed(r.symbol), full = own ? folio.full() : cfg.symbols.length >= L.MAX_SYMBOLS;
          return h('button', { disabled: has || full, onclick: () => { clear(); if (own) { folio.add(r); refresh(); } else { add(r); input.focus(); } } }, h('b', {}, r.symbol), h('span', { class: 'nm' }, r.name), h('span', {}, has ? 'już jest' : full ? 'lista pełna' : r.where));
        }) : ['Nic nie znaleziono.']));
      } catch (e) { if (my === turn) found.replaceChildren(e.message); }
    }
    input.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(search, 300); });
    for (const ev of ['keydown', 'keyup', 'keypress']) input.addEventListener(ev, (e) => e.stopPropagation());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') found.querySelector('button:not(:disabled)')?.click();
      if (e.key === 'Escape') (own ? setFolioEdit : setEdit)(false);
    });
    const reset = h('button', { class: 'btn', onclick: () => { cfg.symbols = DEFAULTS.symbols.map((x) => ({ ...x })); changed(); } }, 'Przywróć domyślne');
    const el = h('div', { class: 'editor', hidden: true }, h('div', { class: 'row' }, input, !own && reset, !own &&
      h('button', { class: 'btn', onclick: () => setEdit(false) }, 'Gotowe')), found);
    return { el, input, clear };
  }
  function setEdit(on) { editing = on; editor.clear(); layout(); if (on) editor.input.focus(); }
  function setFolioEdit(on) { folioEditing = on; folioEditor.clear(); folio.edit(on); layout(); if (on) folioEditor.input.focus(); }
  function showFolio(on) { cfg.folio = on; if (!on && folioEditing) setFolioEdit(false); changed(); }
  function changed() {
    if (open && !listed(open) && !(cfg.folio && folio.has(open))) open = null;
    save(); layout(); refresh();
  }
  function add({ symbol, name }) { cfg.symbols.push({ s: symbol, n: name }); changed(); }
  function removeSymbol(sym) { cfg.symbols = cfg.symbols.filter((x) => x.s !== sym); changed(); }
  function move(sym, by) {
    const i = cfg.symbols.findIndex((x) => x.s === sym);
    cfg.symbols.splice(i + by, 0, ...cfg.symbols.splice(i, 1));
    save(); layout();
    const t = tiles.get(sym);
    const btn = by < 0 ? t.left : t.right;
    (btn.disabled ? (by < 0 ? t.right : t.left) : btn).focus();
  }

  // ---------- strumień ----------
  // Wołane po zmianie listy, widoczności karty i przy każdym odświeżeniu; powtórka nic nie psuje.
  function listen() {
    if (!chrome.runtime?.id) return;
    const want = running && !document.hidden ? needed() : [];
    if (!port) {
      if (!want.length) return;
      port = chrome.runtime.connect({ name: 'stream' });
      port.onMessage.addListener(onStream);
      port.onDisconnect.addListener(() => { port = null; dropped(); });
    }
    port.postMessage({ symbols: want });
  }
  function dropped() {
    streamOpen = false;
    drawStatus();
    // Strumień padł: od razu pytamy zwykłą drogą, ale nie częściej niż co 5 s.
    if (running && !document.hidden && Date.now() - droppedAt > 5000) { droppedAt = Date.now(); refresh(); }
  }
  function onStream(m) {
    if (m.tick) { onTick(m.tick); return; }
    if (m.open) streamOpen = true;
    else if (streamOpen) dropped();
  }
  function onTick(t) {
    const old = ticks.get(t.symbol), i = items.get(t.symbol);
    if (old && t.time < old.time) return;
    ticks.set(t.symbol, { ...t, at: Date.now() });
    if (!i || !L.applyTick(i, t)) return;
    const bars = mini.get(t.symbol)?.points;
    if (bars) L.pushTick(bars, t, '30m');
    dirty.add(t.symbol);
    flushTimer ||= setTimeout(flush, 250);
  }
  function flush() {
    flushTimer = null;
    for (const sym of dirty) tiles.get(sym)?.draw(true);
    if (cfg.folio) folio.draw();
    if (open && dirty.has(open)) { panel.head(); panel.tick(ticks.get(open)); }
    dirty.clear();
    drawStatus();
  }
  // Czy każdy otwarty rynek z listy naprawdę nadaje (indeksy i surowce często nie).
  const covered = () => streamOpen && needed().map((x) => items.get(x)).every((i) => !i || i.phase === 'closed' || fresh(i.symbol));

  // ---------- dane ----------
  async function loadMini() {
    if (cfg.type !== 'candle' || miniBusy) return;
    miniBusy = true;
    try {
      const due = cfg.symbols.map((x) => x.s).filter((sym) => Date.now() - (mini.get(sym)?.at || 0) > (items.get(sym)?.phase === 'closed' || (streamOpen && fresh(sym)) ? CLOSED : MINI));
      while (due.length && running && cfg.type === 'candle') {
        await Promise.all(due.splice(0, 3).map(async (sym) => {
          let points = mini.get(sym)?.points || [];
          try { points = L.parseChart(await ask({ type: 'chart', symbol: sym, range: 'mini' }), '30m').points; } catch { /* zostaje linia albo poprzednie świece */ }
          mini.set(sym, { at: Date.now(), points });
          tiles.get(sym)?.draw();
        }));
      }
    } finally { miniBusy = false; }
  }
  async function refresh() {
    if (!running) return;
    if (busy) { again = true; return; }
    clearTimeout(timer);
    const want = needed();
    if (cfg.folio) document.documentElement.classList.add('wgc-q');
    busy = true;
    let more = false;
    try {
      const parts = [];
      for (let i = 0; i < want.length; i += 18) parts.push(ask({ type: 'quotes', symbols: want.slice(i, i + 18) }));
      const got = L.parseQuotes({ spark: { result: (await Promise.all(parts)).flatMap((j) => j?.spark?.result || []) } }, Date.now() / 1000);
      if (!got.items.length) throw new Error('puste dane');
      data = got; at = new Date(); fails = 0;
      want.forEach((x) => items.delete(x));
      got.items.forEach((i) => { items.set(i.symbol, i); if (ticks.has(i.symbol)) L.applyTick(i, ticks.get(i.symbol)); });
      if (cfg.folio) more = folio.learn();
      if (running) document.documentElement.classList.add('wgc-q');
    } catch (e) {
      fails++;
      if (!chrome.runtime?.id) running = false; // rozszerzenie przeładowane, ta karta ma starą kopię
    } finally {
      busy = false;
      draw();
      if (running) timer = setTimeout(tick, Math.min((data && !data.active ? CLOSED : covered() ? LIVE : OPEN) * 2 ** fails, CLOSED));
    }
    if (running) listen();
    if (again || more) { again = false; refresh(); return; }
    if (fails || !running) return;
    loadMini();
    if (open) panel.load();
  }
  const tick = () => { if (document.hidden) timer = setTimeout(tick, OPEN); else refresh(); };

  function build() {
    cfg = load();
    host = h('div', { id: 'wgc-quotes' });
    grid = h('div', { class: 'grid' });
    status = h('span', { class: 'st' });
    panel = makePanel();
    editor = makeEditor(false);
    folioEditor = makeEditor(true);
    folio = globalThis.WGC_PORTFOLIO({ items, expand, opened: () => open, changed: () => { if (cfg.folio) changed(); } });
    folioBtn = h('button', { class: 'btn tog', onclick: () => showFolio(!cfg.folio) }, 'Mój portfel');
    folioEdit = h('button', { class: 'btn', onclick: () => setFolioEdit(!folioEditing) }, 'Edytuj portfel');
    folioBox = h('div', { class: 'q folio', hidden: true },
      h('div', { class: 'fh' }, h('span', {}, 'Mój portfel'), folioEdit, h('button', { class: 'btn', title: 'Zamknij portfel', 'aria-label': 'Zamknij portfel', onclick: () => { showFolio(false); folioBtn.focus(); } }, '✕')), folio.el, folioEditor.el);
    typeSeg = segment([['line', 'Linia'], ['candle', 'Świece']], () => cfg.type, (v) => { cfg.type = v; save(); draw(); panel.render(); loadMini(); });
    box = h('div', { class: 'q' }, grid, panel.el, editor.el, h('div', { class: 'foot' }, typeSeg.el, h('button', { class: 'btn', onclick: () => setEdit(!editing) }, 'Edytuj listę'), folioBtn, status));
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { const t = tiles.get(open); expand(null); t?.hit.focus(); } });
    // Zamknięty shadow root: skrypty strony nie odczytają z niej portfela.
    host.attachShadow({ mode: 'closed' }).append(h('style', {}, globalThis.WGC_QUOTES_CSS), wrap = h('div', { class: 'wrap' }, box, folioBox));
    document.head.append(h('style', {}, '#wgc-quotes { display: none; } html.wgc-q #wgc-quotes { display: block; } html.wgc-q aside.tag-top figure > img { display: none !important; }'));
    document.addEventListener('visibilitychange', () => { if (!running) return; listen(); if (!document.hidden) refresh(); });
    layout();
    folio.load();
  }

  return {
    // Wołane co pół sekundy: Wykop potrafi podmienić baner bez przeładowania strony.
    mount() {
      const fig = document.querySelector('aside.tag-top figure');
      if (!fig) return;
      if (!host) build();
      if (host.parentElement !== fig) { fig.append(host); draw(); }
      if (!running && chrome.runtime?.id) { running = true; if (data) document.documentElement.classList.add('wgc-q'); refresh(); }
    },
    unmount() {
      if (!running) return;
      running = false;
      clearTimeout(timer);
      port?.disconnect();
      port = null;
      streamOpen = false;
      document.documentElement.classList.remove('wgc-q');
      host.remove();
    },
    look(v) { if (v === mode) return; mode = v; if (host) layout(); },
    theme: () => { if (host) theme(); },
  };
})();
