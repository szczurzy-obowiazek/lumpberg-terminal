// Czysta logika bez DOM i sieci (testy: node --test test/).
(function (root) {
  'use strict';

  const parseDate = (s) => new Date(String(s).replace(' ', 'T'));
  const dayKey = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  function ageLabel(d, now = new Date()) {
    const s = Math.max(0, (now - d) / 1000);
    if (s < 60) return 'teraz';
    if (s < 3600) return `${Math.floor(s / 60)} min`;
    if (s < 86400) return `${Math.floor(s / 3600)} godz.`;
    return `${Math.floor(s / 86400)} d`;
  }

  function plural(n, one, few, many) {
    if (n === 1) return one;
    const d = n % 10, h = n % 100;
    return d >= 2 && d <= 4 && !(h >= 12 && h <= 14) ? few : many;
  }

  // Usuwa #tag z początku i końca wpisu; tagi stojące po nim zwraca jako etykiety.
  // Tagi wplecione w zdanie zostają w treści.
  function splitTags(content, tag) {
    let text = String(content || '').replace(/\r/g, '').trim();
    const flairs = [];
    const isTag = (t) => t.slice(1).toLowerCase() === tag;
    const lead = new RegExp(`^#${tag}(?![\\p{L}\\p{N}_])[\\s,.:–-]*`, 'iu');
    const run = text.match(/(?:^|\s)(#[\p{L}\p{N}_]+(?:\s+#[\p{L}\p{N}_]+)*)\s*$/u);
    if (run) {
      const tags = run[1].split(/\s+/);
      const start = text.length - text.slice(run.index).trimStart().length;
      const ownLine = start === 0 || /\n\s*$/.test(text.slice(0, start));
      const at = ownLine ? 0 : tags.findIndex(isTag);
      if (at >= 0) {
        flairs.push(...tags.slice(at).filter((t) => !isTag(t)).map((t) => t.slice(1)));
        text = `${text.slice(0, start)}${tags.slice(0, at).join(' ')}`.trim();
      }
    }
    while (lead.test(text)) text = text.replace(lead, '');
    return { text, flairs: [...new Set(flairs)] };
  }

  function withTag(content, tag) {
    const text = content.trim();
    return new RegExp(`(^|[^\\p{L}\\p{N}_])#${tag}(?![\\p{L}\\p{N}_])`, 'iu').test(text) ? text : `${text}\n\n#${tag}`;
  }

  const safeUrl = (u) => {
    try {
      const x = new URL(u);
      return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null;
    } catch { return null; }
  };

  const INLINE = new RegExp([
    '\\[([^\\]\\n]+)\\]\\((https?:\\/\\/[^\\s)]+)\\)', // 1,2 link opisany
    '(https?:\\/\\/[^\\s<>]+)',                         // 3 goły adres
    '\\*\\*(?=\\S)(.+?)(?<=\\S)\\*\\*',                 // 4 pogrubienie
    '(?<![\\p{L}\\p{N}\\\\_])_(?=\\S)([^_\\n]+)(?<=\\S)_(?![\\p{L}\\p{N}_])', // 5 kursywa
    '`([^`\\n]+)`',                                     // 6 kod
    '(?<![\\p{L}\\p{N}_])@([\\p{L}\\p{N}_-]+)',         // 7 użytkownik
    '(?<![\\p{L}\\p{N}_&/])#([\\p{L}\\p{N}_]+)',        // 8 tag
  ].join('|'), 'gu');

  function inline(text) {
    const out = [];
    let last = 0;
    const push = (t) => { if (t) out.push({ t: 'text', v: t }); };
    for (const m of text.matchAll(INLINE)) {
      push(text.slice(last, m.index));
      last = m.index + m[0].length;
      if (m[1]) out.push({ t: 'link', v: m[1], href: m[2] });
      else if (m[3]) {
        const url = m[3].replace(/[.,;:!?)\]'"]+$/, '');
        out.push({ t: 'link', v: url.replace(/^https?:\/\/(www\.)?/, ''), href: url });
        last -= m[3].length - url.length;
      } else if (m[4]) out.push({ t: 'b', v: m[4] });
      else if (m[5]) out.push({ t: 'i', v: m[5] });
      else if (m[6]) out.push({ t: 'code', v: m[6] });
      else if (m[7]) out.push({ t: 'user', v: m[7] });
      else if (m[8]) out.push({ t: 'tag', v: m[8] });
    }
    push(text.slice(last));
    return out;
  }

  function parseText(text) {
    return text.replace(/\n{2,}/g, '\n').split('\n').map((line) => {
      let type = 'text', body = line;
      if (/^>\s?/.test(line)) { type = 'quote'; body = line.replace(/^>\s?/, ''); }
      else if (/^!\s?\S/.test(line)) { type = 'spoiler'; body = line.replace(/^!\s?/, ''); }
      return { type, tokens: inline(body) };
    });
  }

  function normalize(raw, tag, entry = null) {
    const link = raw.resource === 'link';
    const { text, flairs } = link
      ? { text: raw.description || '', flairs: [] }
      : splitTags(raw.content, tag);
    const media = raw.media || {};
    const root = entry || raw;
    const items = (raw.comments && raw.comments.items) || [];
    const path = `/${link ? 'link' : 'wpis'}/${root.id}/${root.slug || ''}`;
    return {
      id: raw.id,
      key: `${entry ? 'c' : link ? 'l' : 'e'}${raw.id}`,
      kind: entry ? 'comment' : link ? 'link' : 'entry',
      entryId: root.id,
      author: {
        name: (raw.author && raw.author.username) || '?',
        avatar: safeUrl(raw.author && raw.author.avatar),
        color: (raw.author && raw.author.color) || '',
      },
      date: parseDate(raw.created_at),
      title: link ? raw.title : null,
      source: link ? safeUrl(raw.source && raw.source.url) : null,
      text, flairs,
      score: raw.votes ? (raw.votes.up || 0) - (raw.votes.down || 0) : 0,
      voted: raw.voted === 1,
      canVote: !link && !!raw.actions && !!(raw.actions.vote_up || raw.actions.undo_vote),
      canReply: !link && !raw.archive,
      photos: [...(media.photos || []), ...(media.photo ? [media.photo] : [])].map((p) => ({ src: safeUrl(p.url), w: +p.width || 0, h: +p.height || 0 })).filter((p) => p.src),
      embed: media.embed ? { type: media.embed.type, url: safeUrl(media.embed.url), thumb: safeUrl(media.embed.thumbnail) } : null,
      survey: !!media.survey,
      adult: !!raw.adult,
      deleted: !!raw.deleted,
      hidden: !!raw.blacklist || !!(raw.author && raw.author.blacklist),
      url: entry ? `${path}#${raw.id}` : path,
      replies: items.map((c) => normalize(c, tag, root)).filter((c) => !c.hidden),
      replyCount: (raw.comments && raw.comments.count) || 0,
      partial: items.length < ((raw.comments && raw.comments.count) || 0),
    };
  }

  // Niepełna lista odpowiedzi z odświeżenia nie może skasować już wczytanych.
  function merge(old, fresh) {
    if (!old || !fresh.partial) return fresh;
    const byId = new Map(old.replies.map((r) => [r.id, r]));
    fresh.replies.forEach((r) => byId.set(r.id, r));
    const replies = [...byId.values()].sort((a, b) => a.date - b.date || a.id - b.id);
    return { ...fresh, replies, partial: replies.length < fresh.replyCount };
  }

  function sortItems(items, mode) {
    const newest = (a, b) => b.date - a.date || b.id - a.id;
    return [...items].sort(mode === 'best' ? (a, b) => b.score - a.score || newest(a, b) : newest);
  }

  const digits = (m) => Math.min(6, Math.max(2, Number.isInteger(m.priceHint) ? m.priceHint : 2));

  // Zakres → dozwolone interwały (Yahoo: minutowe tylko z ostatnich dni) i domyślny.
  const RANGES = {
    '1d': { steps: ['1m', '5m', '15m', '30m', '60m'], def: '5m' },
    '5d': { steps: ['5m', '15m', '30m', '60m'], def: '30m' },
    '1mo': { steps: ['30m', '60m', '1d'], def: '60m' },
    '6mo': { steps: ['1d', '1wk'], def: '1d' },
    '1y': { steps: ['1d', '1wk', '1mo'], def: '1d' },
    '5y': { steps: ['1d', '1wk', '1mo'], def: '1wk' },
  };

  const stepSecs = (step) => (/^\d+m$/.test(step) ? parseInt(step, 10) * 60 : 0);

  // Wiadomość ze strumienia Yahoo (protobuf w base64). Bierzemy symbol, cenę, czas i rodzaj sesji;
  // procentów nie, bo dla części rynków Yahoo liczy je tam od innego punktu niż na wykresie.
  function decodePricing(b64) {
    const bin = atob(b64), bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0)), view = new DataView(bytes.buffer);
    let i = 0;
    const varint = () => {
      let v = 0, k = 1, b;
      do { if (i >= bytes.length) throw new Error('ucięta wiadomość'); b = bytes[i++]; v += (b & 127) * k; k *= 128; } while (b & 128);
      return v;
    };
    const f = {};
    while (i < bytes.length) {
      const key = varint(), no = Math.floor(key / 8), type = key % 8;
      if (type === 0) f[no] = varint();
      else if (type === 5) { f[no] = view.getFloat32(i, true); i += 4; }
      else if (type === 1) i += 8;
      else if (type === 2) { const n = varint(); if (no === 1) f[no] = new TextDecoder().decode(bytes.subarray(i, i + n)); i += n; }
      else throw new Error('nieznany typ pola');
    }
    if (typeof f[1] !== 'string' || !(f[2] > 0) || !(f[3] > 0)) return null;
    return { symbol: f[1], price: f[2], time: f[3] / 2000, hours: f[7] || 0 }; // hours: 0 przed sesją, 1 sesja, 2 po sesji
  }

  // Dopisuje cenę ze strumienia do kafelka. false = cena stara albo z innej fazy sesji.
  function applyTick(item, t) {
    if (t.time < item.time) return false;
    const day = (item.phase === 'regular' && t.hours === 1) || (item.phase === 'pre' && t.hours === 0);
    if (day) { item.price = t.price; item.pct = (t.price / item.base - 1) * 100; }
    else if ((item.phase === 'post' || item.phase === 'closed') && t.hours === 2) item.after = (t.price / item.price - 1) * 100;
    else return false;
    item.time = t.time;
    const last = item.points[item.points.length - 1];
    if (last && t.time - last[0] < 300) last[1] = t.price; else item.points.push([t.time, t.price]);
    return true;
  }
  // Ostatnia znana cena razem z handlem po sesji i jej zmiana od poprzedniego zamknięcia. item.price to cena z sesji.
  function current(item) {
    if (item.after === null) return { price: item.price, pct: (item.price / item.base - 1) * 100 };
    const price = item.price * (1 + item.after / 100);
    return { price, pct: (price / item.base - 1) * 100 };
  }
  // Cena w trwającej świecy albo początek następnej. Świece dzienne i dłuższe: zawsze ostatnia.
  function pushTick(bars, t, step) {
    const last = bars[bars.length - 1], secs = stepSecs(step), p = t.price;
    if (!last || t.time < last.t) return;
    if (!secs || t.time < last.t + secs) Object.assign(last, { c: p, h: Math.max(last.h, p), l: Math.min(last.l, p) });
    else bars.push({ t: last.t + Math.floor((t.time - last.t) / secs) * secs, o: p, h: p, l: p, c: p });
  }

  // Odpowiedź Yahoo „chart” → świece; niepełne słupki odpadają. Yahoo dokleja na końcu ostatnią
  // transakcję jako osobny punkt: jeśli mieści się w trwającej świecy, dołączamy ją do niej.
  function parseChart(json, step = '') {
    const d = json && json.chart && json.chart.result && json.chart.result[0];
    if (!d) return { points: [], prev: null, digits: 2 };
    const q = (d.indicators && d.indicators.quote && d.indicators.quote[0]) || {};
    const points = (d.timestamp || []).map((t, i) => {
      const [o, hi, lo, c] = ['open', 'high', 'low', 'close'].map((k) => (q[k] ? q[k][i] : null));
      if (![o, hi, lo, c].every((v) => v > 0)) return null;
      return { t, o, c, h: Math.max(o, hi, lo, c), l: Math.min(o, hi, lo, c) };
    }).filter(Boolean);
    const last = points[points.length - 1], before = points[points.length - 2];
    const secs = stepSecs(step);
    if (before && last.h === last.l && last.t - before.t < secs) {
      points.pop();
      Object.assign(before, { c: last.c, h: Math.max(before.h, last.c), l: Math.min(before.l, last.c) });
    } else if (before && secs && last.h === last.l) {
      last.t = before.t + Math.floor((last.t - before.t) / secs) * secs; // początek świecy, nie chwila transakcji
    }
    const m = d.meta || {};
    return { points, prev: m.chartPreviousClose || m.previousClose || null, digits: digits(m) };
  }

  const TYPES = { EQUITY: 'akcje', ETF: 'ETF', INDEX: 'indeks', CRYPTOCURRENCY: 'krypto', CURRENCY: 'waluty', FUTURE: 'kontrakt', MUTUALFUND: 'fundusz' };
  const SYMBOL = /^[A-Z0-9.^=_&-]{1,24}$/i;
  const MAX_SYMBOLS = 18;
  function parseSearch(json) {
    return ((json && json.quotes) || []).filter((q) => q && SYMBOL.test(q.symbol || '') && TYPES[q.quoteType])
      .map((q) => ({ symbol: q.symbol, name: String(q.shortname || q.longname || q.symbol), where: [TYPES[q.quoteType], q.exchDisp].filter(Boolean).join(', ') }));
  }

  function cleanConfig(raw, def) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const seen = new Set();
    const symbols = (Array.isArray(r.symbols) ? r.symbols : []).filter((x) => x && typeof x.s === 'string' && SYMBOL.test(x.s) && !seen.has(x.s) && seen.add(x.s))
      .slice(0, MAX_SYMBOLS).map((x) => ({ s: x.s, n: String(x.n || x.s).slice(0, 80) }));
    return {
      folio: r.folio === true || r.view === 'portfolio', // view: zapis z wersji 0.8
      type: ['line', 'candle'].includes(r.type) ? r.type : def.type,
      range: Object.hasOwn(RANGES, r.range) ? r.range : def.range,
      steps: Object.fromEntries(Object.entries(RANGES).map(([k, v]) => [k, v.steps.includes(r.steps && r.steps[k]) ? r.steps[k] : v.def])),
      symbols: symbols.length ? symbols : def.symbols.map((x) => ({ ...x })),
    };
  }

  // ---------- portfel ----------
  const MAX_POSITIONS = 40;
  const MINOR = { GBp: 'GBP', GBX: 'GBP', ZAc: 'ZAR', ILA: 'ILS' }; // giełdy notujące w setnych częściach waluty
  const fxSymbol = (c) => `${MINOR[c] || c}PLN=X`;

  // „1 234,56”, „1.234,56”, „0,0023”, „10” → liczba dodatnia; inaczej null.
  function parseAmount(text) {
    let t = String(text).replace(/[\s\u00a0\u202f]/g, '');
    const comma = t.lastIndexOf(','), dot = t.lastIndexOf('.');
    if (comma >= 0 && dot >= 0) t = comma > dot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    else t = t.replace(',', '.');
    if (!/^\d+(\.\d*)?$|^\.\d+$/.test(t)) return null;
    const v = Number(t);
    return v > 0 && v < 1e12 ? v : null;
  }
  function cleanPortfolio(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const seen = new Set(), ok = (v) => (typeof v === 'number' && v > 0 && v < 1e12 ? v : null);
    return {
      cur: ['PLN', 'USD', 'EUR'].includes(r.cur) ? r.cur : 'PLN',
      hide: r.hide === true,
      items: (Array.isArray(r.items) ? r.items : []).filter((x) => x && typeof x.s === 'string' && SYMBOL.test(x.s) && !seen.has(x.s) && seen.add(x.s)).slice(0, MAX_POSITIONS)
        .map((x) => ({ s: x.s, n: String(x.n || x.s).slice(0, 80), q: ok(x.q), b: ok(x.b), c: /^[A-Za-z]{3}$/.test(x.c || '') ? x.c : '' })),
    };
  }
  const fxSymbols = (positions, cur) => [...new Set([cur, ...positions.map((x) => x.c)].filter((c) => c && c !== 'PLN').map(fxSymbol))];

  // Wartość i zmiana w wybranej walucie. Zmiana dzienna zawiera ruch kursu waluty; zysk liczony jest od ceny
  // zakupu po dzisiejszym kursie waluty, bo kursu z dnia zakupu nie znamy. Pozycja bez kursu nie wchodzi do sumy.
  function portfolio(positions, items, cur) {
    const rate = (c) => {
      if (c === 'PLN') return { now: 1, prev: 1 };
      const i = items.get(fxSymbol(c)), k = MINOR[c] ? 100 : 1;
      return i ? { now: i.price / k, prev: i.base / k } : null;
    };
    const to = rate(cur);
    let total = 0, before = 0, cost = 0, worth = 0;
    const rows = positions.map((x) => {
      const i = items.get(x.s);
      const row = { s: x.s, ok: false, reason: 'quote', price: null, pct: null, currency: '', digits: 2, value: null, day: null, gain: null, gainPct: null, share: null };
      if (!i) return row;
      const { price: last, pct } = current(i);
      Object.assign(row, { price: last, pct, currency: i.currency, digits: i.digits });
      if (!x.q) return { ...row, reason: 'quantity' };
      const from = i.currency ? rate(i.currency) : null;
      if (!from || !to) return { ...row, reason: 'fx' };
      const fx = from.now / to.now, value = x.q * last * fx, was = x.q * i.base * (from.prev / to.prev);
      total += value; before += was;
      if (x.b) {
        const paid = x.q * x.b * fx;
        cost += paid; worth += value;
        Object.assign(row, { gain: value - paid, gainPct: (last / x.b - 1) * 100 });
      }
      return { ...row, ok: true, reason: '', value, day: value - was };
    });
    rows.forEach((r) => { if (r.ok) r.share = (r.value / total) * 100; });
    return { rows, total, day: total - before, dayPct: before ? (total / before - 1) * 100 : 0, gain: cost ? worth - cost : null, gainPct: cost ? (worth / cost - 1) * 100 : null };
  }

  function scale(lo, hi, from, to) {
    const span = hi - lo || 1;
    return (v) => +(from + ((v - lo) / span) * (to - from)).toFixed(1);
  }
  function ticks(lo, hi, n) {
    const raw = (hi - lo) / n;
    if (!(raw > 0)) return [lo];
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw);
    const out = [];
    for (let i = Math.ceil(lo / step - 1e-9); i * step <= hi + step * 1e-9; i++) out.push(+(i * step).toPrecision(12));
    return out;
  }
  // Wycinek wykresu { a, b, n }: słupki od a do b (ułamkowo) z n. null = całość.
  const MIN_BARS = 8;
  function clampView(a, span, n) {
    if (span >= n - 0.01) return null;
    const from = Math.max(0, Math.min(n - span, a));
    return { a: from, b: from + span, n };
  }
  // f: położenie kursora na wykresie (0–1); słupek pod kursorem zostaje w miejscu.
  function zoomView(view, n, f, factor) {
    const a = view ? view.a : 0, span = view ? view.b - view.a : n;
    const next = Math.max(Math.min(MIN_BARS, n), Math.min(n, span * factor));
    return clampView(a + f * (span - next), next, n);
  }
  const panView = (view, by) => view && clampView(view.a + by, view.b - view.a, view.n);
  // Doszły nowe słupki: widok przy prawej krawędzi idzie za ceną, przesunięty w przeszłość stoi.
  function followView(view, n) {
    if (!view || view.n === n) return view;
    return clampView(view.a + (view.b >= view.n - 0.5 ? n - view.n : 0), view.b - view.a, n);
  }

  // Wszystkie świece jednego koloru w jednej ścieżce – mało elementów nawet przy kilkuset słupkach.
  function candlePaths(points, x, y, w) {
    const out = { up: { wick: '', body: '' }, down: { wick: '', body: '' } };
    points.forEach((b, i) => {
      const side = b.c >= b.o ? out.up : out.down, cx = x(i);
      const top = y(Math.max(b.o, b.c)), tall = Math.max(1, y(Math.min(b.o, b.c)) - top);
      side.wick += `M${+cx.toFixed(2)} ${y(b.h)}V${y(b.l)}`;
      side.body += `M${+(cx - w / 2).toFixed(2)} ${top}h${+w.toFixed(2)}v${+tall.toFixed(1)}h${-w.toFixed(2)}z`;
    });
    return out;
  }

  // Odpowiedź Yahoo „spark” → kafelki. Przed sesją zmiana liczona jest od wczorajszego zamknięcia,
  // po sesji zapisujemy cenę zamknięcia i osobno ruch po sesji; razem składa je current().
  function parseQuotes(json, now) {
    const items = [];
    for (const r of (json && json.spark && json.spark.result) || []) {
      const d = r.response && r.response[0];
      const m = d && d.meta;
      if (!m || !(m.regularMarketPrice > 0)) continue;
      const closes = (d.indicators && d.indicators.quote && d.indicators.quote[0] && d.indicators.quote[0].close) || [];
      const points = (d.timestamp || []).map((t, i) => [t, closes[i]]).filter((p) => p[1] > 0);
      const reg = m.regularMarketPrice;
      const prev = m.previousClose || m.chartPreviousClose || reg;
      const c = m.currentTradingPeriod;
      const within = (x) => !!x && x.start <= now && now < x.end;
      const ph = !c ? '' : within(c.regular) ? 'regular' : within(c.pre) ? 'pre' : within(c.post) ? 'post' : 'closed';
      const last = points.length ? points[points.length - 1] : null;
      const outside = last && c && c.regular && (last[0] < c.regular.start || last[0] >= c.regular.end) ? last[1] : null;
      const off = ph === 'regular' || ph === '' ? null : m.fulldayPrice || outside;
      const item = { symbol: r.symbol, price: reg, base: prev, pct: (reg / prev - 1) * 100, after: null, points, phase: ph, time: m.regularMarketTime || 0, currency: m.currency || '', digits: digits(m) };
      if (ph === 'pre' && off) Object.assign(item, { price: off, base: reg, pct: (off / reg - 1) * 100 });
      else if (off && Math.abs(off / reg - 1) >= 0.00005) item.after = (off / reg - 1) * 100;
      items.push(item);
    }
    // Wspólna etykieta tylko wtedy, gdy wszystkie rynki są w tym samym stanie.
    const phases = new Set(items.map((i) => i.phase));
    return { phase: phases.size === 1 ? items[0].phase : '', active: items.some((i) => i.phase !== 'closed'), items };
  }

  // Ścieżka w układzie 0–100; linia poprzedniego zamknięcia zawsze mieści się na wykresie.
  function sparkPath(points, base) {
    if (points.length < 2) return { path: '', base: 50 };
    const t0 = points[0][0], dt = points[points.length - 1][0] - t0 || 1;
    const all = points.map((p) => p[1]).concat(base);
    const lo = Math.min(...all), span = Math.max(...all) - lo || 1;
    const y = (v) => +(100 - ((v - lo) / span) * 100).toFixed(1);
    return { path: points.map(([t, v], i) => `${i ? 'L' : 'M'}${+(((t - t0) / dt) * 100).toFixed(1)} ${y(v)}`).join(''), base: y(base) };
  }

  const api = { parseQuotes, sparkPath, parseChart, parseSearch, cleanConfig, MAX_SYMBOLS, RANGES, decodePricing, applyTick, current, pushTick,
    zoomView, panView, followView, parseAmount, cleanPortfolio, portfolio, fxSymbols, MAX_POSITIONS, scale, ticks, candlePaths, parseDate, dayKey, ageLabel, plural, splitTags, withTag, safeUrl, inline, parseText, normalize, merge, sortItems };
  root.WGC = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
