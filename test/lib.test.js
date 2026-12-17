const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../lib.js');
const raw = (o = {}) => ({ id: 1, slug: 's', resource: 'entry', author: { username: 'a', color: 'orange' }, created_at: '2026-12-17 10:00:00', content: 'x #gielda', votes: { up: 3, down: 1 }, voted: 0, actions: { vote_up: true }, comments: { count: 0, items: [] }, ...o });

test('tag z początku znika', () => {
  assert.equal(L.splitTags('#gielda\n\nByły znaki xD', 'gielda').text, 'Były znaki xD');
  assert.equal(L.splitTags('#gielda z racji', 'gielda').text, 'z racji');
});
test('końcowe tagi idą do etykiet, tag w zdaniu zostaje', () => {
  assert.deepEqual(L.splitTags('spada #gielda #xtb #gpw', 'gielda'), { text: 'spada', flairs: ['xtb', 'gpw'] });
  assert.deepEqual(L.splitTags('kupuję #nvidia #gielda', 'gielda'), { text: 'kupuję #nvidia', flairs: [] });
  assert.deepEqual(L.splitTags('kupuję #nvidia', 'gielda'), { text: 'kupuję #nvidia', flairs: [] });
  assert.deepEqual(L.splitTags('tekst\n#xtb #gielda', 'gielda'), { text: 'tekst', flairs: ['xtb'] });
  assert.equal(L.splitTags('na #gielda dziś', 'gielda').text, 'na #gielda dziś');
  assert.equal(L.splitTags('#gieldowegownowpisy xd', 'gielda').text, '#gieldowegownowpisy xd');
  assert.deepEqual(L.splitTags('#gielda', 'gielda'), { text: '', flairs: [] });
});
test('tag dopisywany tylko, gdy go brak', () => {
  assert.equal(L.withTag('hej', 'gielda'), 'hej\n\n#gielda');
  assert.equal(L.withTag('hej #Gielda!', 'gielda'), 'hej #Gielda!');
  assert.equal(L.withTag('#gieldaxd', 'gielda'), '#gieldaxd\n\n#gielda');
});
test('formatowanie', () => {
  const t = (s) => L.inline(s).map((x) => `${x.t}:${x.v}`);
  assert.deepEqual(t('**a** _b_ `c` @d #e'), ['b:a', 'text: ', 'i:b', 'text: ', 'code:c', 'text: ', 'user:d', 'text: ', 'tag:e']);
  assert.deepEqual(t('¯\\_(ツ)_/¯ snake_case_x'), ['text:¯\\_(ツ)_/¯ snake_case_x']);
  assert.deepEqual(L.inline('patrz https://a.pl/x#y.'), [{ t: 'text', v: 'patrz ' }, { t: 'link', v: 'a.pl/x#y', href: 'https://a.pl/x#y' }, { t: 'text', v: '.' }]);
  assert.deepEqual(L.inline('[z](javascript:alert(1))').map((x) => x.t), ['text']);
  assert.deepEqual(L.parseText('> cyt\n! spoj\nok').map((l) => l.type), ['quote', 'spoiler', 'text']);
});
test('niebezpieczne adresy odrzucone', () => {
  assert.equal(L.safeUrl('javascript:alert(1)'), null);
  assert.deepEqual(L.normalize(raw({ media: { photos: [{ url: 'data:text/html,x' }] } }), 'gielda').photos, []);
});
test('obrazek niesie wymiary', () => {
  assert.deepEqual(L.normalize(raw({ media: { photos: [{ url: 'https://a.pl/x.png', width: 1200, height: 600 }, { url: 'https://a.pl/y.png' }] } }), 'gielda').photos,
    [{ src: 'https://a.pl/x.png', w: 1200, h: 600 }, { src: 'https://a.pl/y.png', w: 0, h: 0 }]);
});
test('normalizacja wpisu, komentarzy i czarnej listy', () => {
  const n = L.normalize(raw({ comments: { count: 3, items: [
    raw({ id: 2, resource: 'entry_comment' }), raw({ id: 3, author: { username: 'z', blacklist: true } })] } }), 'gielda');
  assert.equal(n.score, 2);
  assert.equal(n.partial, true);
  assert.deepEqual(n.replies.map((r) => [r.key, r.entryId, r.url]), [['c2', 1, '/wpis/1/s#2']]);
});
test('link z null w komentarzach', () => {
  const n = L.normalize(raw({ resource: 'link', title: 'T', description: 'D', source: { url: 'https://a.pl' }, comments: { count: 1, items: null } }), 'gielda');
  assert.deepEqual([n.key, n.title, n.text, n.replies.length, n.canVote], ['l1', 'T', 'D', 0, false]);
});
test('częściowe odświeżenie nie gubi odpowiedzi, pełne je zastępuje', () => {
  const c = (id) => raw({ id, created_at: `2026-12-17 10:00:0${id}` });
  const full = L.normalize(raw({ comments: { count: 3, items: [c(2), c(3), c(4)] } }), 'gielda');
  const part = L.normalize(raw({ comments: { count: 4, items: [c(5)] } }), 'gielda');
  assert.deepEqual(L.merge(full, part).replies.map((r) => r.id), [2, 3, 4, 5]);
  assert.equal(L.merge(full, part).partial, false);
  const less = L.normalize(raw({ comments: { count: 1, items: [c(2)] } }), 'gielda');
  assert.deepEqual(L.merge(full, less).replies.map((r) => r.id), [2]);
});
test('czas, odmiana, sortowanie', () => {
  const now = new Date(2026, 11, 17, 12, 0, 0);
  assert.equal(L.ageLabel(new Date(2026, 11, 17, 11, 57), now), '3 min');
  assert.equal(L.ageLabel(new Date(2026, 11, 17, 12, 1), now), 'teraz');
  assert.deepEqual([1, 2, 5, 12, 22, 112].map((n) => L.plural(n, 'a', 'b', 'c')), ['a', 'b', 'c', 'c', 'b', 'c']);
  const items = [{ id: 1, date: 1, score: 9 }, { id: 2, date: 2, score: 1 }];
  assert.deepEqual(L.sortItems(items, 'newest').map((i) => i.id), [2, 1]);
  assert.deepEqual(L.sortItems(items, 'best').map((i) => i.id), [1, 2]);
});

const period = { pre: { start: 0, end: 100 }, regular: { start: 100, end: 200 }, post: { start: 200, end: 300 } };
const spark = (meta = {}, ts = [110, 120, 130], close = [101, null, 110]) => ({ spark: { result: [
  { symbol: 'NVDA', response: [{ meta: { regularMarketPrice: 110, previousClose: 100, currentTradingPeriod: period, ...meta }, timestamp: ts, indicators: { quote: [{ close }] } }] },
  { symbol: 'ZLY', response: [{ meta: {} }] }] } });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
test('kursy w sesji: zmiana od poprzedniego zamknięcia, luki i puste spółki pominięte', () => {
  const q = L.parseQuotes(spark({ fulldayPrice: 111 }), 150);
  assert.deepEqual([q.phase, q.items.length, q.items[0].price, q.items[0].after, q.items[0].points.length], ['regular', 1, 110, null, 2]);
  near(q.items[0].pct, 10);
});
test('kursy przed sesją: zmiana od wczorajszego zamknięcia', () => {
  const q = L.parseQuotes(spark({ fulldayPrice: 99 }, [10], [99]), 50);
  assert.deepEqual([q.phase, q.items[0].price, q.items[0].base], ['pre', 99, 110]);
  near(q.items[0].pct, -10);
});
test('kursy po sesji i po zamknięciu: wynik dnia plus ruch po sesji', () => {
  const q = L.parseQuotes(spark({}, [110, 210], [110, 121]), 250);
  assert.deepEqual([q.phase, q.items[0].price], ['post', 110]);
  near(q.items[0].pct, 10); near(q.items[0].after, 10);
  const z = L.parseQuotes(spark({ fulldayPrice: 110 }), 999);
  assert.deepEqual([z.phase, z.items[0].after], ['closed', null]);
});
test('kursy: zła odpowiedź nie wywraca paska', () => {
  for (const x of [null, {}, { spark: { result: null } }]) assert.deepEqual(L.parseQuotes(x, 1).items, []);
});
test('wykres mieści poprzednie zamknięcie', () => {
  assert.deepEqual(L.sparkPath([[0, 10], [10, 20]], 5), { path: 'M0 66.7L100 0', base: 100 });
  assert.equal(L.sparkPath([[0, 1]], 1).path, '');
});

test('świece: niepełne słupki odpadają, zakres zawsze obejmuje korpus', () => {
  const d = L.parseChart({ chart: { result: [{ meta: { chartPreviousClose: 9, priceHint: 4 }, timestamp: [1, 2, 3], indicators: { quote: [{ open: [10, null, 5], high: [12, 1, 5.5], low: [9, 1, 4], close: [11, 1, 6] }] } }] } });
  assert.deepEqual(d, { points: [{ t: 1, o: 10, c: 11, h: 12, l: 9 }, { t: 3, o: 5, c: 6, h: 6, l: 4 }], prev: 9, digits: 4 });
  for (const x of [null, {}, { chart: { result: null } }]) assert.deepEqual(L.parseChart(x).points, []);
});
test('ścieżki świec rozdzielone na wzrosty i spadki', () => {
  const p = L.candlePaths([{ o: 1, c: 3, h: 4, l: 0 }, { o: 3, c: 1, h: 4, l: 0 }], (i) => i * 10 + 5, L.scale(0, 4, 100, 0), 4);
  assert.deepEqual(p, { up: { wick: 'M5 0V100', body: 'M3 25h4v50h-4z' }, down: { wick: 'M15 0V100', body: 'M13 25h4v50h-4z' } });
});
test('podziałka', () => {
  assert.deepEqual(L.ticks(101, 119, 5), [105, 110, 115]);
  assert.deepEqual(L.ticks(0.11, 0.19, 4), [0.12, 0.14, 0.16, 0.18]);
  assert.deepEqual(L.ticks(5, 5, 4), [5]);
});
test('wyszukiwanie: tylko znane rodzaje', () => {
  assert.deepEqual(L.parseSearch({ quotes: [{ symbol: 'CDR.WA', shortname: 'CDPROJEKT', quoteType: 'EQUITY', exchDisp: 'Warsaw' }, { symbol: 'X', quoteType: 'OPTION' }, { symbol: 'a b', quoteType: 'ETF' }] }),
    [{ symbol: 'CDR.WA', name: 'CDPROJEKT', where: 'akcje, Warsaw' }]);
  assert.deepEqual(L.parseSearch(null), []);
});
test('ustawienia: śmieci odrzucone, pusta lista wraca do domyślnej', () => {
  const def = { type: 'line', range: '1d', symbols: [{ s: 'A', n: 'A' }] };
  const steps = { '1d': '5m', '5d': '30m', '1mo': '60m', '6mo': '1d', '1y': '1d', '5y': '1wk' };
  assert.equal(L.cleanConfig({ view: 'portfolio' }, def).folio, true);
  assert.deepEqual(L.cleanConfig(null, def), { ...def, folio: false, steps });
  assert.deepEqual(L.cleanConfig({ steps: { '1d': '15m', '5d': '1m', '1y': '1mo' } }, def).steps, { ...steps, '1d': '15m', '1y': '1mo' });
  assert.deepEqual(L.cleanConfig({ type: 'x', range: '1y', symbols: [{ s: 'EURUSD=X', n: 'Euro' }, { s: 'EURUSD=X' }, { s: '<b>' }, 5] }, def), { folio: false, type: 'line', range: '1y', steps, symbols: [{ s: 'EURUSD=X', n: 'Euro' }] });
  assert.equal(L.cleanConfig({ symbols: Array.from({ length: 40 }, (_, i) => ({ s: `S${i}` })) }, def).symbols.length, L.MAX_SYMBOLS);
});
test('kursy z różnych rynków nie mają wspólnej etykiety sesji', () => {
  const a = spark().spark.result[0], b = JSON.parse(JSON.stringify(a));
  b.symbol = 'CDR.WA'; b.response[0].meta.currentTradingPeriod = { regular: { start: 0, end: 10 } };
  const q = L.parseQuotes({ spark: { result: [a, b] } }, 150);
  assert.deepEqual([q.phase, q.active, q.items.map((i) => i.phase)], ['', true, ['regular', 'closed']]);
});

test('ostatnia transakcja trafia do trwającej świecy, nie tworzy nowej', () => {
  const j = (t) => ({ chart: { result: [{ meta: {}, timestamp: [0, 900, t], indicators: { quote: [{ open: [5, 6, 9], high: [6, 7, 9], low: [4, 5, 9], close: [6, 6, 9] }] } }] } });
  assert.deepEqual(L.parseChart(j(1000), '15m').points.at(-1), { t: 900, o: 6, c: 9, h: 9, l: 5 });
  assert.equal(L.parseChart(j(1800), '15m').points.length, 3);
  assert.equal(L.parseChart(j(1000), '1d').points.length, 3);
});

const { pricing } = require('./atrapa-ws.js');
test('strumień: wiadomość Yahoo rozkodowana, śmieci odrzucone', () => {
  const t = L.decodePricing(pricing({ symbol: 'EURUSD=X', price: 1.25, time: 1797530071 }));
  assert.deepEqual(t, { symbol: 'EURUSD=X', price: 1.25, time: 1797530071, hours: 1 });
  assert.equal(L.decodePricing(pricing({ symbol: 'NVDA', price: 1, time: 5, hours: 0 })).hours, 0);
  assert.equal(L.decodePricing(''), null);
  assert.throws(() => L.decodePricing('////'));
});
test('strumień: cena trafia do kafelka tylko w swojej fazie sesji', () => {
  const at = (phase) => ({ phase, price: 110, base: 100, pct: 10, after: null, time: 50, points: [[40, 109]] });
  const a = at('regular');
  assert.equal(L.applyTick(a, { price: 120, time: 60, hours: 1 }), true);
  near(a.pct, 20); assert.deepEqual(a.points, [[40, 120]]);
  assert.equal(L.applyTick(a, { price: 90, time: 55, hours: 1 }), false);
  assert.equal(L.applyTick(a, { price: 90, time: 70, hours: 2 }), false);
  assert.equal(a.price, 120);
  const b = at('post');
  assert.equal(L.applyTick(b, { price: 121, time: 400, hours: 2 }), true);
  assert.equal(b.price, 110); near(b.after, 10); assert.equal(b.points.length, 2);
});
test('strumień: cena dopisuje się do świecy albo zaczyna nową', () => {
  const bars = [{ t: 0, o: 5, h: 6, l: 4, c: 5 }];
  L.pushTick(bars, { time: 899, price: 7 }, '15m');
  L.pushTick(bars, { time: 2000, price: 3 }, '15m');
  assert.deepEqual(bars, [{ t: 0, o: 5, h: 7, l: 4, c: 7 }, { t: 1800, o: 3, h: 3, l: 3, c: 3 }]);
  L.pushTick(bars, { time: 10, price: 99 }, '15m');
  assert.equal(bars[1].h, 3);
  const day = [{ t: 0, o: 5, h: 6, l: 4, c: 5 }];
  L.pushTick(day, { time: 99999, price: 2 }, '1d');
  assert.deepEqual(day, [{ t: 0, o: 5, h: 6, l: 2, c: 2 }]);
});

test('portfel: odczyt liczb przepisanych z aplikacji', () => {
  assert.deepEqual(['10', '0,0023', '1 234,56', '1.234,56', '1,234.56', '12.5', ' 7\u00a0000 '].map(L.parseAmount), [10, 0.0023, 1234.56, 1234.56, 1234.56, 12.5, 7000]);
  assert.deepEqual(['', '0', '-5', 'abc', '1,2,3', '1e5', '12 szt'].map(L.parseAmount), Array(7).fill(null));
});
const quote = (price, base, currency, after = null) => ({ price, base, currency, after, digits: 2 });
test('portfel: wartość, zmiana z kursem waluty, zysk', () => {
  const items = new Map([['NVDA', quote(105, 100, 'USD')], ['CDR.WA', quote(95, 100, 'PLN')], ['USDPLN=X', quote(4, 3.9, 'PLN')]]);
  const pos = [{ s: 'NVDA', q: 10, b: 50 }, { s: 'CDR.WA', q: 2, b: null }];
  const r = L.portfolio(pos, items, 'PLN');
  near(r.total, 4390); near(r.day, 290); near(r.dayPct, (4390 / 4100 - 1) * 100);
  near(r.gain, 2200); near(r.gainPct, 110);
  near(r.rows[0].value, 4200); near(r.rows[0].day, 300); near(r.rows[1].day, -10); near(r.rows[0].share + r.rows[1].share, 100);
  assert.equal(r.rows[1].gain, null);
  near(L.portfolio(pos, items, 'USD').total, 4390 / 4);
});
test('portfel: pozycja bez kursu, waluty lub ilości nie wchodzi po cichu do sumy', () => {
  const items = new Map([['A', quote(10, 10, 'PLN')], ['B', quote(10, 10, 'EUR')], ['C', quote(10, 10, 'PLN')]]);
  const r = L.portfolio([{ s: 'A', q: 1 }, { s: 'B', q: 1 }, { s: 'C', q: null }, { s: 'D', q: 1 }], items, 'PLN');
  assert.deepEqual(r.rows.map((x) => x.reason), ['', 'fx', 'quantity', 'quote']);
  near(r.total, 10); near(r.day, 0); assert.equal(r.gain, null);
  assert.deepEqual(L.portfolio([{ s: 'A', q: 1 }], items, 'USD').rows[0].reason, 'fx');
});
test('portfel: Londyn w pensach, ruch po sesji, zapis z błędami', () => {
  const items = new Map([['X.L', quote(500, 400, 'GBp')], ['GBPPLN=X', quote(5, 5, 'PLN')], ['Y', quote(100, 100, 'PLN', 10)]]);
  const r = L.portfolio([{ s: 'X.L', q: 10 }, { s: 'Y', q: 1 }], items, 'PLN');
  near(r.rows[0].value, 250); near(r.rows[0].day, 50); near(r.rows[1].value, 110); near(r.rows[1].pct, 10);
  assert.deepEqual(L.fxSymbols([{ c: 'GBp' }, { c: 'USD' }, { c: 'PLN' }, { c: '' }], 'USD'), ['USDPLN=X', 'GBPPLN=X']);
  assert.deepEqual(L.cleanPortfolio({ cur: 'XXX', hide: 1, items: [{ s: 'A', q: -1, b: 2, c: 'USD' }, { s: 'A' }, { s: '<' }] }), { cur: 'PLN', hide: false, items: [{ s: 'A', n: 'A', q: null, b: 2, c: 'USD' }] });
});

test('przybliżanie: słupek pod kursorem zostaje, granice trzymają', () => {
  const v = L.zoomView(null, 200, 0.25, 0.5);
  assert.deepEqual(v, { a: 25, b: 125, n: 200 });           // słupek 50 nadal na 25% szerokości
  near(v.a + 0.25 * (v.b - v.a), 50);
  assert.deepEqual(L.zoomView(v, 200, 1, 0.0001), { a: 117, b: 125, n: 200 }); // najmniej 8 słupków
  assert.equal(L.zoomView(v, 200, 0.5, 10), null);          // oddalenie do całości
  assert.deepEqual(L.zoomView({ a: 100, b: 200, n: 200 }, 200, 0, 1.5), { a: 50, b: 200, n: 200 });
  assert.equal(L.zoomView(null, 5, 0.5, 0.5), null);
});
test('przesuwanie i nowe słupki w przybliżeniu', () => {
  const v = { a: 50, b: 100, n: 200 };
  assert.deepEqual(L.panView(v, -80), { a: 0, b: 50, n: 200 });
  assert.deepEqual(L.panView(v, 500), { a: 150, b: 200, n: 200 });
  assert.equal(L.panView(null, 5), null);
  assert.deepEqual(L.followView(v, 201), { a: 50, b: 100, n: 201 });
  assert.deepEqual(L.followView({ a: 150, b: 200, n: 200 }, 201), { a: 151, b: 201, n: 201 });
});
test('po sesji: pokazywana cena i zmiana idą za handlem posesyjnym', () => {
  const i = { phase: 'post', price: 110, base: 100, pct: 10, after: null, time: 50, points: [[40, 109]] };
  near(L.current(i).price, 110); near(L.current(i).pct, 10);
  L.applyTick(i, { price: 121, time: 60, hours: 2 });
  near(L.current(i).price, 121); near(L.current(i).pct, 21); near(i.after, 10);
  L.applyTick(i, { price: 99, time: 70, hours: 2 });
  near(L.current(i).price, 99); near(L.current(i).pct, -1);
});
