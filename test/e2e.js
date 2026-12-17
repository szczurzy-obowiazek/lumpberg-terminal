// node test/e2e.js <folder na zrzuty>          – scenariusze na lokalnej atrapie strony, bez ruchu do Wykopu
// ZYWE=1 node test/e2e.js <folder na zrzuty>   – jedno wejście na prawdziwy tag, tylko odczyt (Wykop ma limit zapytań)
const LIVE = !!process.env.ZYWE;
const MOCK = `<!doctype html><html lang="pl"><head><title>atrapa</title></head><body style="margin:0;background:#222225"><script>localStorage.setItem('token','a.b.c')</script>
<header style="position:fixed;top:0;left:0;right:0;height:48px;background:#3c3c3c;z-index:100"></header><main class="main" style="margin-top:54px"><aside class="tag-top" style="width:927px"><figure style="margin:0"><img src="/cdn/foto.png" style="width:100%;height:146px"></figure><div class="content" style="height:54px;color:#ddd">#gielda, obserwuj</div></aside><section style="display:flex;width:927px"><div class="content" style="width:calc(100% - 235px)"><section class="tag-page"><div>pole Wykopu</div><section class="stream" style="height:500px">strumień</section></section></div><section class="sidebar" style="width:220px;height:300px;margin-left:15px;color:#ddd">powiązane tagi, stopka</section></section></main></body></html>`;
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const assert = require('node:assert/strict');
const out = process.argv[2] || os.tmpdir();
const profile = fs.mkdtempSync(path.join(out, 'profil-'));
const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', `--user-data-dir=${profile}`,
  '--no-first-run', '--window-size=1500,1000', '--lang=pl-PL', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
// Lokalny serwer zamiast Yahoo; yahooUp = false to odmowa 429.
let yahooUp = false, afterHours = false;
const asked = [];
const yahooServer = require('node:http').createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  asked.push(decodeURIComponent(req.url));
  const body = !yahooUp ? null : u.pathname.endsWith('/spark') ? market(u.searchParams.get('symbols').split(','))
    : u.pathname.includes('/chart/') ? bars(u.searchParams.get('range'))
    : { quotes: [{ symbol: 'CDR.WA', shortname: 'CDPROJEKT', quoteType: 'EQUITY', exchDisp: 'Warsaw' }, { symbol: 'NVDA', shortname: 'NVIDIA', quoteType: 'EQUITY', exchDisp: 'NASDAQ' }] };
  res.writeHead(body ? 200 : 429, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
});
const stream2 = require('./atrapa-ws.js').attach(yahooServer);
const poll = async (what, fn, ms = 8000) => { for (const end = Date.now() + ms; !fn();) { assert.ok(Date.now() < end, `Nie doczekałem się: ${what}`); await new Promise((r) => setTimeout(r, 50)); } };
const bars = (range) => {
  const n = range === '1d' ? 60 : 200, step = range === '1d' ? 300 : 86400, now = Math.floor(Date.now() / 1000);
  const close = Array.from({ length: n }, (_, i) => 100 + i * 0.1 + 3 * Math.sin(i / 4)), open = close.map((c, i) => (i ? close[i - 1] : 100));
  return { chart: { result: [{ meta: { chartPreviousClose: 100 }, timestamp: close.map((_, i) => now - (n - i) * step), indicators: { quote: [{ open, close, high: close.map((c, i) => Math.max(c, open[i]) + 0.6), low: close.map((c, i) => Math.min(c, open[i]) - 0.6) }] } }] } };
};
let id = 0, buf = '', sess;
const wait = new Map(), errors = [], writes = [];
let stream = null, fail429 = false, reads = 0;
const send = (method, params = {}, sessionId = sess) => new Promise((ok, no) => {
  const n = ++id;
  const timer = setTimeout(() => { wait.delete(n); no(new Error(`${method}: brak odpowiedzi przez 10 s`)); }, 10000);
  wait.set(n, { ok: (v) => { clearTimeout(timer); ok(v); }, no: (e) => { clearTimeout(timer); no(e); }, method });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
});
chrome.stdio[4].on('data', (d) => {
  buf += d;
  for (let i; (i = buf.indexOf('\0')) >= 0;) {
    const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.id) { const w = wait.get(m.id); wait.delete(m.id); if (!w) continue; m.error ? w.no(new Error(`${w.method}: ${m.error.message}`)) : w.ok(m.result); }
    else if (m.method === 'Fetch.requestPaused') paused(m.params).catch((e) => errors.push(`fetch: ${e.message}`));
    else if (m.method === 'Runtime.exceptionThrown') { const x = m.params.exceptionDetails; if (/chrome-extension/.test(JSON.stringify(x))) errors.push(x.exception?.description || x.text); }
  }
});
const reply = (requestId, code, body) => send('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(body)).toString('base64') });
async function paused({ requestId, request: { url, method, postData } }) {
  const p = new URL(url).pathname.replace('/api/v3', '');
  if (/^\/entries/.test(p) && method !== 'GET' && method !== 'OPTIONS') {
    writes.push({ method, p, data: postData ? JSON.parse(postData).data : null });
    if (p === '/entries') return reply(requestId, 201, { data: entry(900, JSON.parse(postData).data.content, { author: { username: 'ja', color: 'green' } }) });
    return reply(requestId, 200, { data: {} });
  }
  if (/^\/tags-threads\/gielda\/stream/.test(p) && /comments_limit=25/.test(url)) {
    reads++;
    if (fail429) return reply(requestId, 429, {});
    if (stream) { const n = +new URL(url).searchParams.get('page'); return reply(requestId, 200, { data: stream.slice((n - 1) * 25, n * 25) }); }
  }
  if (stream && /^\/entries\/\d+\/comments/.test(p)) return reply(requestId, 200, { data: Array.from({ length: 30 }, (_, i) => entry(500 + i, `odp ${i}`)) });
  if (LIVE) return send('Fetch.continueRequest', { requestId });
  const file = (type, body) => send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: type }], body: Buffer.from(body).toString('base64') });
  if (p === '/tag/gielda') return file('text/html; charset=utf-8', MOCK);
  if (p === '/cdn/foto.png') return file('image/png', fs.readFileSync(path.resolve(__dirname, '../icons/48.png')));
  return reply(requestId, 404, {});
}
const pad = (n) => String(n).padStart(2, '0');
const at = (min) => { const d = new Date(Date.now() - min * 60000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
function entry(i, content, o = {}) {
  return { id: i, slug: 's', resource: 'entry', author: { username: `u${i}`, color: 'orange' }, created_at: at(o.min ?? 0), content, votes: { up: o.up ?? 1, down: 0 }, voted: 0, actions: { vote_up: true }, media: {}, comments: { count: 0, items: [] }, ...o };
}
const js = async (expression) => {
  const r = await send('Runtime.evaluate', { expression: `(() => { const R = document.querySelector('#wgc')?.shadowRoot; const $ = (s) => R?.querySelector(s), $$ = (s) => [...(R?.querySelectorAll(s) || [])]; return (${expression}); })()`, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const until = async (what, expr, ms = 25000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await js(expr).catch(() => false)) return; await new Promise((r) => setTimeout(r, 100)); }
  console.error('stan:', await js(`JSON.stringify({ y: scrollY, wys: document.documentElement.scrollHeight, okno: innerHeight, body: getComputedStyle(document.body).overflow + ' ' + getComputedStyle(document.body).position, html: getComputedStyle(document.documentElement).overflow, przycisk: $('.foot button')?.getBoundingClientRect().top, napis: $('.foot button')?.textContent, wpisy: $$('.list > .msg').length, stat: $('.stat')?.textContent })`).catch((e) => e.message), 'odczyty:', reads);
  await shot('blad'); throw new Error(`Nie doczekałem się: ${what}`);
};
const Q = "document.querySelector('#wgc-quotes').shadowRoot";
const shotQuotes = async (name, width, light) => {
  await js(`(() => { const w = document.querySelector('#wgc-quotes'); w.popover = 'manual'; w.style.cssText = 'position:fixed;inset:0 auto auto 0;margin:0;border:0;padding:0;width:${width}px'; w.showPopover(); ${Q}.querySelector('.q').classList.toggle('light', ${!!light}); return true; })()`);
  const height = await js(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(document.querySelector('#wgc-quotes').offsetHeight))))`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } });
  fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(data, 'base64'));
  await js(`(() => { const w = document.querySelector('#wgc-quotes'); w.hidePopover(); w.removeAttribute('popover'); w.style.cssText = ''; return true; })()`);
};
// 12 spółek, trwająca sesja (afterHours: handel po sesji); co druga spada
const market = (names) => {
  const now = Math.floor(Date.now() / 1000), start = now - 7200, end = afterHours ? now - 600 : now + 9000;
  return { spark: { result: names.map((symbol, i) => {
    if (symbol.endsWith('=X')) return { symbol, response: [{ meta: { currency: 'PLN', regularMarketPrice: 4, previousClose: 3.9, currentTradingPeriod: { regular: { start: start - 9000, end: now + 9000 } } }, timestamp: [start, now], indicators: { quote: [{ close: [3.9, 4] }] } }] };
    const k = i % 2 || symbol.endsWith('.WA') ? -1 : 1, close = Array.from({ length: 25 }, (_, n) => 100 + k * n * 0.2 + Math.sin(n + i));
    return { symbol, response: [{ meta: { currency: symbol.endsWith('.WA') ? 'PLN' : 'USD', regularMarketPrice: 100 + k * 5, ...(afterHours ? { fulldayPrice: 106 } : {}), previousClose: 100, currentTradingPeriod: { pre: { start: start - 9000, end: start }, regular: { start, end }, post: { start: end, end: now + 20000 } } }, timestamp: close.map((_, n) => start + n * 300), indicators: { quote: [{ close }] } }] };
  }).reverse() } };
};
// Środek czatu względem paska kursów (albo banera) i wysokości ukrywanych części.
const place = () => js(`(() => { const b = (q) => document.querySelector(q)?.getBoundingClientRect(), c = b('#wgc'), f = b('aside.tag-top figure'); return { obok: Math.round((c.left + c.right - f.left - f.right) / 2), czat: Math.round(c.width), kursy: Math.round(f.width), pasek: Math.round(b('aside.tag-top > .content')?.height ?? -1), kolumna: Math.round(b('section.sidebar')?.height ?? -1) }; })()`);
const look = (k) => js(`($('.lay [data-look=${k}]').click(), true)`);
const geo = () => js(`(() => { const b = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; }; return { k: b('#wgc-quotes'), c: b('#wgc'), poziomy: document.documentElement.scrollWidth > innerWidth }; })()`);
// Wspólne dla atrapy i żywej strony: położenie czatu i kursów w każdym układzie.
async function checkLooks(after = async () => {}) {
  for (const [k, ok] of Object.entries({
    top: ({ k: q, c }) => c.t >= q.t + q.h && c.w < q.w && Math.abs(c.l + c.r - q.l - q.r) <= 2,
    wide: ({ k: q, c }) => c.t >= q.t + q.h && Math.abs(c.w - q.w) <= 2,
    left: ({ k: q, c }) => q.r < c.l && c.w > q.w && q.w > 300 && Math.abs(q.t - c.t) <= 12,
    right: ({ k: q, c }) => c.r < q.l && c.w > q.w && q.w > 300 && Math.abs(q.t - c.t) <= 12,
    tape: ({ k: q, c }) => q.h <= (q.w > 1100 ? 66 : 95) && c.t >= q.t + q.h,
  })) {
    await look(k);
    const g = await geo();
    console.log(`   ${k}:`, JSON.stringify(g));
    assert.ok(ok(g) && !g.poziomy, `układ ${k}`);
    assert.equal(await js(`[...${Q}.querySelectorAll('.tile .in')].filter((e) => e.scrollWidth > e.clientWidth + 1 || [...e.querySelectorAll('b')].some((b) => b.scrollWidth > b.clientWidth + 1)).map((e) => e.textContent).join()`), '', `ucięte kafelki: ${k}`);
    await after(k);
  }
}
// Portfel: dodaje pozycję przez wyszukiwarkę, liczby są zmyślone.
const pfText = (q) => js(`${Q}.querySelector('${q}').textContent.replace(/[\\u00a0\\u202f]/g, ' ')`);
const qbtn = (text) => js(`([...${Q}.querySelectorAll('button')].find((b) => b.textContent === '${text}').click(), true)`);
const fbtn = (text) => js(`([...${Q}.querySelectorAll('.folio button')].find((b) => b.textContent === '${text}').click(), true)`);
async function addPosition(q, sym, amount, paid) {
  await js(`(() => { const i = ${Q}.querySelector('.folio .editor input'); i.value = '${q}'; i.dispatchEvent(new Event('input')); return true; })()`);
  await until(`wynik ${sym}`, `[...${Q}.querySelectorAll('.folio .found button')].some((b) => b.querySelector('b').textContent === '${sym}')`, 8000);
  await js(`([...${Q}.querySelectorAll('.folio .found button')].find((b) => b.querySelector('b').textContent === '${sym}').click(), true)`);
  await js(`(() => { const f = [...${Q}.querySelectorAll('.pf tbody tr')].at(-1).querySelectorAll('input'); [${JSON.stringify(amount)}, ${JSON.stringify(paid)}].forEach((v, i) => { f[i].value = v; f[i].dispatchEvent(new Event('input')); }); return true; })()`);
}
const shot = async (name) => fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
// Sam czat na wierzchniej warstwie: okno zgody na cookies zostaje nietknięte.
const shotChat = async (name, dark) => {
  await js(`(() => { const w = document.querySelector('#wgc'); w.popover = 'manual'; w.style.cssText = 'position:fixed;inset:0 auto auto 0;width:692px;margin:0;border:0;padding:0;height:1000px;overflow:hidden'; w.showPopover(); $('.app').classList.toggle('light', ${!dark}); return true; })()`);
  await js(`Promise.all($$('img').filter((i) => i.getBoundingClientRect().top < 1000).map((i) => i.complete || new Promise((r) => { i.onload = i.onerror = r; }))).then(() => true)`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 692, height: 900, scale: 1 } });
  fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(data, 'base64'));
  await js(`(() => { const w = document.querySelector('#wgc'); w.hidePopover(); w.removeAttribute('popover'); w.style.cssText = ''; return true; })()`);
};
const poke = () => js(`document.dispatchEvent(new Event('visibilitychange'))`);
const type = (sel, v) => js(`(() => { const a = $('${sel}'); a.value = ${JSON.stringify(v)}; return true; })()`);
const step = (t) => console.log('ok –', t);
const top = `$$('.list > .msg')`;

(async () => {
  const source = path.resolve(__dirname, '..');
  if (!LIVE) await new Promise((r) => yahooServer.listen(0, '127.0.0.1', r));
  // Test działa na kopii: ma podgląd zamkniętego okna kursów, a na atrapie pyta lokalny serwer zamiast Yahoo.
  const dir = path.join(profile, 'rozszerzenie');
  fs.cpSync(source, dir, { recursive: true, filter: (f) => path.basename(f) !== 'test' });
  const swap = (f, pairs) => {
    let t = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const [a, b] of pairs) { assert.ok(t.includes(a), `${f}: ${a}`); t = t.replace(a, b); }
    fs.writeFileSync(path.join(dir, f), t);
  };
  swap('quotes.js', [["mode: 'closed'", "mode: 'open'"]]);
  if (!LIVE) {
    const port = yahooServer.address().port;
    swap('manifest.json', [['https://query1.finance.yahoo.com', 'http://127.0.0.1']]);
    swap('background.js', [['https://query1.finance.yahoo.com', `http://127.0.0.1:${port}`], ['< ttl', '< 0'], ['wss://streamer.finance.yahoo.com/?version=2', `ws://127.0.0.1:${port}/`]]);
  }
  await send('Extensions.loadUnpacked', { path: dir }, null);
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, null);
  sess = (await send('Target.attachToTarget', { targetId, flatten: true }, null)).sessionId;
  await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Fetch.enable', { patterns: [{ urlPattern: LIVE ? 'https://wykop.pl/api/v3/*' : 'https://wykop.pl/*' }] })]);
  const go = (url) => send('Page.navigate', { url });

  if (LIVE) {
  // A. żywa strona, tylko odczyt
  await go('https://wykop.pl/tag/gielda');
  await until('wiadomości z żywego tagu', `${top}.length > 10 && !$('.dot.off')`);
  console.log('   żywe dane:', await js(`JSON.stringify({ stat: $('.stat').textContent, wpisy: ${top}.length, odpowiedzi: $$('.kids .msg').length, obrazki: $$('.media img').length })`));
  assert.equal(await js(`[...document.querySelectorAll('section.tag-page > :not(#wgc)')].every((e) => getComputedStyle(e).display === 'none')`), true);
  step('wątek dnia z żywych danych, oryginalny strumień ukryty');
  await until('kursy z Yahoo', `document.querySelector('#wgc-quotes') && ${Q}.querySelectorAll('.tile .p').length > 0`, 15000);
  console.log('   kursy:', await js(`${Q}.querySelector('.st').textContent + ' | ' + [...${Q}.querySelectorAll('.tile')].map((a) => a.innerText.replace(/\\s+/g, ' ')).join(' | ')`));
  assert.equal(await js(`${Q}.querySelectorAll('.tile').length`), 12);
  step('kursy 12 spółek z prawdziwego Yahoo');
  const on = await place();
  console.log('   układ:', JSON.stringify(on));
  assert.ok(Math.abs(on.obok) <= 1 && on.pasek === 0 && on.kolumna === 0 && on.czat > 500);
  await js(`$$('.ghost').find((b) => b.textContent === 'Widok Wykopu').click()`);
  const off = await place();
  console.log('   układ w widoku Wykopu:', JSON.stringify(off));
  assert.ok(off.pasek > 20 && off.kolumna > 100);
  await js(`$('.bar button').click()`);
  step('czat na środku, pasek i prawa kolumna ukryte tylko w dyskusji dnia');
  await checkLooks();
  console.log('   nagłówek Wykopu i blokady przyklejania:', await js(`(() => { const hd = [...document.querySelectorAll('header')].map((e) => [getComputedStyle(e).position, Math.round(e.getBoundingClientRect().bottom)]).find((x) => x[0] === 'fixed' || x[0] === 'sticky'); const bad = []; for (let e = document.querySelector('aside.tag-top').parentElement; e && e !== document.documentElement; e = e.parentElement) { const c = getComputedStyle(e); if (c.overflowX !== 'visible' || c.overflowY !== 'visible') bad.push(e.tagName + '.' + e.className + ' ' + c.overflowX + '/' + c.overflowY); } return JSON.stringify({ hd, bad }); })()`));
  await look('top');
  step('pięć układów na prawdziwej stronie');
  await js(`(window.__seen = new Set(), true)`);
  const t0 = Date.now();
  await until('5 różnych cen NVDA ze strumienia', `(window.__seen.add(${Q}.querySelector('.tile .sub').textContent), window.__seen.size >= 5 && /● na żywo/.test(${Q}.querySelector('.st').textContent))`, 60000);
  console.log(`   5 różnych cen NVDA w ${((Date.now() - t0) / 1000).toFixed(1)} s:`, await js(`[...window.__seen].join(' → ')`));
  step('ceny na żywo z prawdziwego strumienia Yahoo');
  const btn = (text) => js(`([...${Q}.querySelectorAll('button')].find((b) => b.textContent === '${text}').click(), true)`);
  await btn('Edytuj listę');
  for (const [q, sym] of [['cd projekt', 'CDR.WA'], ['bitcoin', 'BTC-USD']]) {
    await js(`(() => { const i = ${Q}.querySelector('input'); i.value = '${q}'; i.dispatchEvent(new Event('input')); return true; })()`);
    await until(`wynik ${sym}`, `[...${Q}.querySelectorAll('.found button')].some((b) => b.querySelector('b').textContent === '${sym}')`, 8000);
    await js(`([...${Q}.querySelectorAll('.found button')].find((b) => b.querySelector('b').textContent === '${sym}').click(), true)`);
    await until(`kafelek ${sym}`, `[...${Q}.querySelectorAll('.tile')].at(-1).querySelector('.p') && [...${Q}.querySelectorAll('.tile')].at(-1).textContent.includes('${sym}')`, 8000);
  }
  await btn('Gotowe'); await btn('Świece');
  await until('świece z Yahoo', `${Q}.querySelectorAll('.tile .wick').length === 28`, 20000);
  console.log('   dodane:', await js(`[...${Q}.querySelectorAll('.tile')].slice(-2).map((a) => a.textContent.replace(/[◀▶✕]/g, '')).join(' | ')`));
  step('wyszukiwanie, świece, GPW i krypto z prawdziwego Yahoo');
  await js(`(${Q}.querySelector('.hit').click(), true)`);
  for (const r of ['1D', '5D', '1M', '6M', '1R', '5L']) {
    await btn(r);
    const all = await js(`[...${Q}.querySelectorAll('.steps button')].map((b) => b.textContent)`), seen = [];
    for (const k of all) {
      await btn(k);
      await until(`${r} / ${k}`, `!${Q}.querySelector('.plot').classList.contains('wait') && ${Q}.querySelectorAll('.plot .wick').length === 2 && !${Q}.querySelector('.msg').textContent`, 8000);
      seen.push(`${k}: ${await js(`[...${Q}.querySelectorAll('.plot .wick')].map((p) => p.getAttribute('d').split('M').length - 1).reduce((a, b) => a + b)`)} świec`);
    }
    console.log(`   ${r}:`, seen.join(', '));
  }
  step('wszystkie zakresy i interwały z prawdziwego Yahoo');
  await shotQuotes('zywe-5L', 927, true);
  await btn('1D'); await btn('15 min');
  await until('powrót do 1D', `!${Q}.querySelector('.plot').classList.contains('wait')`, 8000);
  await shotQuotes('zywe-1D', 1260);
  console.log('   stopka:', await js(`${Q}.querySelector('.st').textContent`), '| BTC:', await js(`[...${Q}.querySelectorAll('.tile')].at(-1).querySelector('.in').textContent`));
  await shotChat('zywe-ciemny', true);
  await shotChat('zywe-jasny', false);

  await look('right');
  await qbtn('Mój portfel'); await fbtn('Edytuj portfel');
  await addPosition('nvidia', 'NVDA', '10', '100');
  await addPosition('cd projekt', 'CDR.WA', '5', '200');
  await addPosition('bitcoin', 'BTC-USD', '0,01', '');
  await fbtn('Gotowe');
  await until('pełna suma portfela', `/zł$/.test(${Q}.querySelector('.tot').textContent) && ${Q}.querySelector('.note').hidden && ![...${Q}.querySelectorAll('.pf tbody td')].some((t) => /brak kursu|…/.test(t.textContent))`, 15000);
  await js(`(window.__sum = new Set(), true)`);
  await until('zmiany wartości portfela na żywo', `(window.__sum.add(${Q}.querySelector('.tot').textContent), window.__sum.size >= 4)`, 60000);
  console.log('   portfel próbny:', await pfText('.sum'), '|', await js(`[...window.__sum].join(' → ')`));
  console.log('   pozycje:', await js(`[...${Q}.querySelectorAll('.pf tbody tr')].map((r) => [...r.cells].map((c) => c.innerText.replace(/\\s+/g, ' ')).join(' ; ')).join(' | ')`));
  step('portfel na prawdziwych kursach');
  await shotQuotes('portfel-zywy', 640);
  // Wykop czyści stronę, gdy wykryje blokowanie reklam; ukryta kolumna nie może tego wywołać.
  assert.ok(await js(`!!document.body && !!document.querySelector('main section.tag-page #wgc') && ${top}.length >= 100`), 'strona zniknęła');
  console.log('   strona stoi po', await js(`Math.round(performance.now() / 1000)`), 's');
  assert.deepEqual(errors, []); return;
  }

  // B. dane próbne na atrapie
  // Kursy: bez danych zostaje baner, potem wchodzą kafelki, przy awarii zostają ostatnie.
  stream = [];
  await go('https://wykop.pl/tag/gielda?t=1');
  await until('pasek osadzony', `!!document.querySelector('aside.tag-top figure #wgc-quotes')`);
  for (const end = Date.now() + 8000; !asked.length;) { assert.ok(Date.now() < end, 'brak zapytania o kursy'); await new Promise((r) => setTimeout(r, 50)); }
  assert.deepEqual(await js(`[document.querySelector('aside.tag-top img').offsetHeight, document.querySelector('#wgc-quotes').offsetHeight]`), [146, 0]);
  step('bez kursów zostaje oryginalny baner');
  yahooUp = true;
  await until('kafelki', `(document.dispatchEvent(new Event('visibilitychange')), ${Q}.querySelectorAll('.tile .p').length === 12)`, 8000);
  assert.deepEqual(await js(`[document.querySelector('aside.tag-top img').offsetHeight, ${Q}.querySelector('.tile .p.u').textContent, ${Q}.querySelector('.tile .p.d').textContent, ${Q}.querySelectorAll('.tile svg path').length]`), [0, '▲ +5,00%', '▼ −5,00%', 12]);
  assert.equal(await js(`[...${Q}.querySelectorAll('.r')].every((r) => r.scrollWidth <= r.clientWidth + 1) && document.querySelector('#wgc-quotes').offsetHeight <= 150`), true);
  assert.match(await js(`${Q}.querySelector('.st').textContent`), /^sesja trwa · USD · stan z/);
  assert.match(asked.filter((x) => x.includes('/spark')).at(-1), /symbols=NVDA,MSFT,.*NFLX&range=1d/);
  assert.equal(await js(`[...${Q}.querySelectorAll('b')].map((b) => b.textContent).join()`), 'NVDA,MSFT,AAPL,GOOGL,AMZN,META,TSLA,AVGO,AMD,PLTR,MU,NFLX');
  await shotQuotes('kursy-probne', 927);
  step('kafelki zastępują baner i mieszczą się w jego wysokości');
  yahooUp = false;
  await until('komunikat o braku świeżych danych', `(document.dispatchEvent(new Event('visibilitychange')), /brak świeżych danych/.test(${Q}.querySelector('.st').textContent) && ${Q}.querySelectorAll('.tile').length === 12)`, 8000);
  yahooUp = true;
  step('awaria Yahoo: zostają ostatnie kursy z godziną');
  // Strumień cen
  const status = () => js(`${Q}.querySelector('.st').textContent`);
  const tile = (sym) => js(`[...${Q}.querySelectorAll('.tile')].find((t) => t.querySelector('b').textContent === '${sym}').textContent`);
  await poll('subskrypcja 12 spółek', () => stream2.subscribed.size === 12);
  stream2.tick({ symbol: 'NVDA', price: 110 });
  stream2.tick({ symbol: 'OBCY', price: 1 });
  await until('cena ze strumienia', `/110,00/.test(${Q}.querySelector('.tile').textContent) && /● na żywo/.test(${Q}.querySelector('.st').textContent)`, 5000);
  assert.match(await tile('NVDA'), /▲ \+10,00%/);
  stream2.tick({ symbol: 'NVDA', price: 50, time: 1000 });
  stream2.tick({ symbol: 'MSFT', price: 80 });
  await until('kolejna cena z czerwonym błyskiem', `/80,00/.test(${Q}.querySelectorAll('.tile')[1].querySelector('.fld')?.textContent)`, 5000);
  assert.match(await tile('NVDA'), /110,00/);
  // Błysk zatrzymany w połowie: cena ma być czytelna przez cały czas.
  stream2.tick({ symbol: 'MSFT', price: 81 });
  await until('błysk', `(() => { const el = ${Q}.querySelectorAll('.tile')[1].querySelector('.flu'), a = el?.getAnimations()[0]; if (!a) return false; a.pause(); a.currentTime = 500; return getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)'; })()`, 5000);
  await shotQuotes('blysk', 927);
  step('ceny wchodzą strumieniem, stare i obce pominięte');
  const askedBefore = asked.length;
  stream2.drop();
  await poll('zapytanie zastępcze po zerwaniu', () => asked.length > askedBefore);
  await poll('ponowne połączenie i subskrypcja', () => stream2.sockets.size === 1 && stream2.subscribed.size === 12);
  stream2.tick({ symbol: 'NVDA', price: 111 });
  await until('cena po wznowieniu', `/111,00/.test(${Q}.querySelector('.tile').textContent)`, 5000);
  step('zerwany strumień: zapasowe zapytanie i samo wznowienie');

  // Duży wykres, świece, zakresy, odczyt pod kursorem
  const btn = (text) => js(`([...${Q}.querySelectorAll('button')].find((b) => b.textContent === '${text}').click(), true)`);
  const names = () => js(`[...${Q}.querySelectorAll('.tile .r b')].map((b) => b.textContent).join()`);
  await js(`(${Q}.querySelector('.hit').click(), true)`);
  await until('duży wykres', `!${Q}.querySelector('.panel').hidden && ${Q}.querySelector('.plot .ln') && /^NVDA/.test(${Q}.querySelector('h2').textContent)`, 8000);
  assert.ok(await js(`document.querySelector('#wgc-quotes').offsetHeight`) > 450);
  stream2.tick({ symbol: 'NVDA', price: 112.5 });
  await until('cena na dużym wykresie', `${Q}.querySelector('.plot .tag text').textContent === '112,50' && /112,50/.test(${Q}.querySelector('.big').textContent)`, 5000);
  step('kliknięcie rozwija kafelek w duży wykres, który idzie za strumieniem');
  await btn('Świece');
  await until('świece', `${Q}.querySelectorAll('.tile .wick').length === 24 && ${Q}.querySelectorAll('.plot .wick').length === 2 && !${Q}.querySelector('.plot .ln')`, 8000);
  step('przełączenie na świece w kafelkach i na dużym wykresie');
  await btn('1R');
  for (const end = Date.now() + 5000; !asked.some((x) => /chart\/NVDA\?range=1y&interval=1d/.test(x));) { assert.ok(Date.now() < end, 'brak zapytania o rok'); await new Promise((r) => setTimeout(r, 50)); }
  await until('wykres roczny', `!${Q}.querySelector('.plot').classList.contains('wait')`, 5000);
  const readout = () => js(`${Q}.querySelector('.read').textContent`);
  const last = await readout();
  await js(`(() => { const v = ${Q}.querySelector('.plot svg'), r = v.getBoundingClientRect(); v.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 200, clientY: r.top + 50 })); return true; })()`);
  assert.notEqual(await readout(), last);
  assert.match(await readout(), /otw\. .* maks\. .* min\. .* zamk\. /);
  await shotQuotes('rozwiniety-probny', 927);
  step('zakres 1R i odczyt świecy pod kursorem');
  // Przybliżanie prawdziwą myszą: wykres roczny, 200 świec
  const area = () => js(`(() => { const r = ${Q}.querySelector('.plot svg').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const mouse = (type, x, y, o = {}) => send('Input.dispatchMouseEvent', { type, x, y, ...o });
  const bars = () => js(`[...${Q}.querySelectorAll('.plot .wick')].map((p) => p.getAttribute('d').split('M').length - 1).reduce((a, b) => a + b)`);
  const settle = () => js(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))`);
  const when = async () => (await readout()).split(' · ')[0];
  const a0 = await area(), mx = a0.x + a0.w * 0.3, my = a0.y + a0.h / 2;
  await mouse('mouseMoved', mx, my); await settle();
  const day0 = await when(), y0 = await js('scrollY');
  assert.equal(await bars(), 200);
  for (let i = 0; i < 4; i++) { await mouse('mouseWheel', mx, my, { deltaX: 0, deltaY: -120 }); await settle(); }
  const zoomed = await bars();
  await mouse('mouseMoved', mx + 1, my); await settle();
  const ms = (t) => { const [d, mon, yr] = t.split(' '); return new Date(+yr, ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'].indexOf(mon), +d).getTime(); };
  console.log('   przybliżenie: świec', zoomed, 'z 200, pod kursorem przed/po:', day0, '/', await when());
  assert.ok(zoomed > 40 && zoomed < 110 && Math.abs(ms(await when()) - ms(day0)) <= 1.1 * 86400000);
  assert.equal(await js('scrollY'), y0, 'strona nie może się przewinąć');
  await shotQuotes('przyblizenie', 927);
  step('kółko przybliża w stronę kursora, strona stoi');
  const d1 = await when();
  await mouse('mousePressed', mx, my, { button: 'left', clickCount: 1 });
  await mouse('mouseMoved', mx + 150, my, { button: 'left', buttons: 1 }); await settle();
  await mouse('mouseReleased', mx + 150, my, { button: 'left', clickCount: 1 });
  await mouse('mouseMoved', mx, my); await settle();
  assert.ok(ms(await when()) < ms(d1) && await bars() === zoomed, 'przeciągnięcie w prawo cofa w czasie');
  await btn('Cały zakres'); await settle();
  assert.equal(await bars(), 200);
  await mouse('mouseWheel', mx, my, { deltaX: 0, deltaY: -120 }); await settle();
  assert.ok(await bars() < 200);
  for (const clickCount of [1, 2]) { await mouse('mousePressed', mx, my, { button: 'left', clickCount }); await mouse('mouseReleased', mx, my, { button: 'left', clickCount }); }
  await settle();
  assert.equal(await bars(), 200);
  await mouse('mouseWheel', mx, my, { deltaX: 0, deltaY: -120 }); await settle();
  await btn('6M');
  await until('zmiana zakresu zeruje przybliżenie', `!${Q}.querySelector('.plot').classList.contains('wait') && !${Q}.querySelector('.plot').classList.contains('zoomed') && ${Q}.querySelector('.zr').hidden`, 5000);
  await btn('1R');
  await until('powrót do roku', `!${Q}.querySelector('.plot').classList.contains('wait')`, 5000);
  await mouse('mouseMoved', 5, 900);
  step('przeciąganie, przycisk i podwójne kliknięcie przywracają całość');
  // Interwały: lista zależy od zakresu, wybór pamiętany osobno
  const steps = () => js(`[...${Q}.querySelectorAll('.steps button')].map((b) => (b.getAttribute('aria-pressed') === 'true' ? '*' : '') + b.textContent).join()`);
  assert.equal(await steps(), '*dzień,tydzień,miesiąc');
  await btn('1D');
  assert.equal(await steps(), '1 min,*5 min,15 min,30 min,1 godz.');
  await btn('15 min');
  for (const end = Date.now() + 5000; !asked.some((x) => /chart\/NVDA\?range=1d&interval=15m&includePrePost=true/.test(x));) { assert.ok(Date.now() < end, 'brak zapytania o 15 min'); await new Promise((r) => setTimeout(r, 50)); }
  await until('wykres 15 min', `!${Q}.querySelector('.plot').classList.contains('wait') && /15 min/.test(${Q}.querySelector('.plot svg').getAttribute('aria-label'))`, 5000);
  await btn('5D');
  assert.equal(await steps(), '5 min,15 min,*30 min,1 godz.');
  await btn('1D');
  assert.equal(await steps(), '1 min,5 min,*15 min,30 min,1 godz.');
  await until('powrót do 15 min', `!${Q}.querySelector('.plot').classList.contains('wait')`, 5000);
  assert.equal(await js(`JSON.parse(localStorage.getItem('wgc:quotes')).steps['1d']`), '15m');
  await shotQuotes('interwaly-probne', 927);
  for (let i = 0; i < 4; i++) { await mouse('mouseWheel', mx, my, { deltaX: 0, deltaY: -120 }); await settle(); }
  const hours = await js(`[...${Q}.querySelectorAll('.plot svg > text')].map((t) => t.textContent).filter((t) => /^\\d\\d:\\d\\d$/.test(t))`);
  assert.ok(hours.length >= 3 && new Set(hours).size === hours.length, `godziny na osi: ${hours}`);
  await mouse('mouseMoved', 5, 900);
  await shotQuotes('przyblizenie-dzien', 927);
  await btn('Cały zakres');
  step('interwał zależny od zakresu i zapamiętany');
  // Własna lista
  await btn('Edytuj listę');
  await js(`(() => { const i = ${Q}.querySelector('input'); i.value = 'cd projekt'; i.dispatchEvent(new Event('input')); return true; })()`);
  await until('wyniki wyszukiwania', `${Q}.querySelectorAll('.found button').length === 2`, 5000);
  assert.equal(await js(`${Q}.querySelectorAll('.found button')[1].disabled`), true);
  await shotQuotes('edycja-probna', 927);
  await js(`(${Q}.querySelector('.found button').click(), true)`);
  await until('dodana spółka', `${Q}.querySelectorAll('.tile .p').length === 13 && /PLN/.test([...${Q}.querySelectorAll('.tile')].at(-1).textContent)`, 8000);
  await js(`(${Q}.querySelectorAll('.tile')[12].querySelectorAll('.tools button')[0].click(), ${Q}.querySelectorAll('.tile')[0].querySelectorAll('.tools button')[2].click(), true)`);
  const own = 'MSFT,AAPL,GOOGL,AMZN,META,TSLA,AVGO,AMD,PLTR,MU,CDR.WA,NFLX';
  assert.equal(await names(), own);
  assert.equal(await js(`${Q}.querySelector('.panel').hidden`), true);
  await poll('subskrypcja po zmianie listy', () => stream2.subscribed.has('CDR.WA') && !stream2.subscribed.has('NVDA'));
  await btn('Gotowe');
  step('wyszukanie, dodanie, przesunięcie i usunięcie aktywa');
  await go('https://wykop.pl/tag/gielda?t=1b');
  await until('zapamiętane ustawienia', `location.search === '?t=1b' && document.querySelector('#wgc-quotes') && ${Q}.querySelectorAll('.tile .wick').length === 24`, 10000);
  assert.equal(await names(), own);
  await btn('Edytuj listę'); await btn('Przywróć domyślne'); await btn('Gotowe'); await btn('Linia');
  assert.match(await names(), /^NVDA,MSFT.*NFLX$/);
  step('ustawienia przetrwały przeładowanie, powrót do domyślnych');

  const on = await place();
  assert.deepEqual([on.obok, on.pasek, on.kolumna], [0, 0, 0]);
  assert.ok(on.czat > 600 && on.czat < on.kursy);
  await shot('uklad-probny');
  await js(`$$('.ghost').find((b) => b.textContent === 'Widok Wykopu').click()`);
  const off = await place();
  assert.deepEqual([off.pasek, off.kolumna], [54, 300]);
  step('pasek tagu i prawa kolumna ukryte, czat na środku; w widoku Wykopu wracają');
  assert.equal(await js(`document.querySelector('#wgc-quotes').offsetHeight > 100`), true);
  await js(`$('.bar button').click()`);
  step('kursy widać też przy wyłączonym czacie');

  stream = [entry(3, '#gielda\ntrzeci **wpis** <img src=x onerror=alert(1)>', { min: 1, up: 2 }), entry(2, 'drugi #gielda #xtb', { min: 5, up: 50, comments: { count: 30, items: [entry(21, 'odpowiedź')] } }), entry(5, 'foto #gielda', { min: 7, media: { photos: [{ url: 'https://wykop.pl/cdn/foto.png', width: 1200, height: 600 }] } }), entry(1, 'pierwszy #gielda', { min: 9, up: 5, author: { username: 'zly', blacklist: true } })];
  await go('https://wykop.pl/tag/gielda?t=2');
  await until('dane próbne', `${top}.length === 3 && $$('.kids .msg').length === 1`);
  assert.equal(await js(`$('.body').textContent.includes('<img src=x') && !$('.body').querySelector('img')`), true);
  assert.equal(await js(`$('.flair').textContent`), 'xtb');
  assert.deepEqual(await js(`[$('.media img').offsetWidth, $('.media img').offsetHeight]`), [300, 150]);
  await js(`$('.media img').click()`);
  assert.ok(await js(`$('.media img').offsetWidth`) > 500);
  await js(`$('.media img').click()`);
  step('obrazek ma zarezerwowane miejsce i powiększa się po kliknięciu');
  step('czarna lista pominięta, HTML z wpisu jest zwykłym tekstem, tag jako etykieta');

  await js(`$('.more:not([hidden])').click()`);
  await until('wszystkie odpowiedzi', `$$('.kids .msg').length === 30 && !$('.more:not([hidden])')`);
  step('dociąganie wszystkich odpowiedzi');

  await js(`$$('.ghost').find((b) => b.textContent === 'Najlepsze').click()`);
  assert.match(await js(`${top}[0].textContent`), /drugi/);
  await js(`$$('.ghost').find((b) => b.textContent === 'Najnowsze').click()`);
  assert.match(await js(`${top}[0].textContent`), /trzeci/);
  step('sortowanie');

  await js(`${top}[0].querySelector('.vote').click()`);
  await until('plus', `${top}[0].querySelector('.vote').textContent === '▲ 3'`);
  await js(`${top}[0].querySelector('.vote').click()`);
  await until('cofnięty plus', `${top}[0].querySelector('.vote').textContent === '▲ 2'`);
  step('plus i cofnięcie plusa');

  await type('.head textarea', 'hej'); await js(`$('.head .go').click()`);
  assert.match(await js(`$('.head .hint').textContent`), /5 znaków/);
  await type('.head textarea', 'kupuję dołek'); await js(`$('.head .go').click()`);
  await until('własny wpis', `${top}[0].textContent.includes('kupuję dołek')`);
  step('wysłanie wpisu');

  await js(`${top}[1].querySelectorAll('.acts button')[1].click()`);
  assert.equal(await js(`$('.list textarea').value`), '@u3: ');
  await type('.list textarea', '@u3: racja'); await js(`$('.list .go').click()`);
  await until('zamknięte pole odpowiedzi', `!$('.list textarea')`);
  step('odpowiedź');
  assert.deepEqual(writes, [
    { method: 'POST', p: '/entries/3/votes', data: null }, { method: 'DELETE', p: '/entries/3/votes', data: null },
    { method: 'POST', p: '/entries', data: { content: 'kupuję dołek\n\n#gielda' } }, { method: 'POST', p: '/entries/3/comments', data: { content: '@u3: racja' } }]);
  step('żądania mają właściwe ścieżki i treść');

  // nowe wpisy podczas czytania niżej; szkic ma przetrwać
  await type('.head textarea', 'szkic w toku');
  await js(`$$('.ghost').find((b) => b.textContent === 'Najlepsze').click()`);
  stream = [entry(4, 'świeżynka #gielda'), ...stream];
  await until('nowy wpis bez klikania', `${top}.some((e) => e.textContent.includes('świeżynka'))`);
  assert.equal(await js(`$('.head textarea').value === 'szkic w toku' && /drugi/.test(${top}[0].textContent)`), true);
  step('nowy wpis wchodzi sam, szkic i kolejność zachowane');
  await shotChat('probne', true);

  fail429 = true; await poke();
  await until('stan błędu', `!!$('.dot.err')`);
  assert.equal(await js(`${top}.length >= 3`), true);
  fail429 = false; await poke();
  await until('powrót po błędzie', `!$('.dot.err')`);
  step('błąd 429 pokazany, wiadomości zostają');

  await js(`$$('.ghost').find((b) => b.textContent === 'Widok Wykopu').click()`);
  assert.equal(await js(`getComputedStyle(document.querySelector('section.tag-page section.stream, section.tag-page > :not(#wgc)')).display !== 'none' && $('.bar').offsetHeight > 0`), true);
  await js(`$('.bar button').click()`);
  assert.equal(await js(`$('.head').offsetHeight > 0`), true);
  step('przełączanie na widok Wykopu i z powrotem');

  stream = Array.from({ length: 130 }, (_, i) => entry(3000 - i, `wpis ${3000 - i} #gielda`, { min: i / 100 }));
  await go('https://wykop.pl/tag/gielda?t=3');
  await until('pierwsze 100', `${top}.length === 100 && $('.stat').textContent.includes('100+')`);
  await js(`(window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }), true)`);
  await until('doczytanie przy przewijaniu', `${top}.length === 125`, 8000);
  await js(`(window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }), true)`);
  await until('koniec listy', `${top}.length === 130 && $('.stat').textContent.includes('130 wiad') && $('.foot button').hidden`, 8000);
  await js(`(window.scrollTo({ top: 0, behavior: 'instant' }), true)`);
  step('start od 100 wpisów, reszta przy przewijaniu, licznik z plusem do końca dnia');
  stream = [...Array.from({ length: 60 }, (_, i) => entry(4000 - i, `luka ${i} #gielda`)), ...stream];
  await poke();
  // Na górze listy nowe wpisy wchodzą od razu, bez przycisku.
  await until('uzupełnienie luki', `${top}.length === 190 && /luka 0/.test(${top}[0].textContent)`, 8000);
  // Nowe wpisy nad czytanym miejscem nie mogą go przesunąć ani zabrać kursora.
  const pos = () => js(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r({ top: Math.round(window.__el.getBoundingClientRect().top), y: Math.round(scrollY), n: ${top}.length, pisze: $('.list textarea') !== null && $('.list textarea') === document.querySelector('#wgc').shadowRoot.activeElement }))))`);
  const still = async (what, id0, n, writing) => {
    const before = await pos();
    stream = [...Array.from({ length: 10 }, (_, i) => entry(id0 - i, `nad głową ${i} #gielda`)), ...stream];
    await poke();
    await until(what, `${top}.length === ${n}`, 8000);
    const after = await pos();
    console.log('   pozycja:', JSON.stringify({ before, after }));
    assert.ok(before.y > 1000 && Math.abs(after.top - before.top) <= 2 && after.y > before.y + 300 && after.pisze === writing, what);
    step(what);
  };
  await js(`(window.__el = ${top}[90], window.scrollTo({ top: scrollY + window.__el.getBoundingClientRect().top - 300, behavior: 'instant' }), true)`);
  await still('czytany fragment stoi w miejscu', 5000, 200, false);
  await js(`(window.__el.querySelectorAll('.acts button')[1].click(), true)`);
  await still('przy pisaniu odpowiedzi widok stoi, kursor zostaje', 6000, 210, true);
  // Na górze listy nowe wpisy mają być widoczne od razu.
  await js(`(window.scrollTo({ top: 0, behavior: 'instant' }), document.querySelector('#wgc').shadowRoot.activeElement?.blur(), true)`);
  stream = [entry(7000, 'na oczach #gielda'), ...stream];
  await poke();
  await until('wpis na oczach', `/na oczach/.test(${top}[0].textContent) && ${top}[0].getBoundingClientRect().top < innerHeight && scrollY === 0`, 8000);
  step('na górze listy nowy wpis widać od razu');
  step('luka po karcie w tle uzupełniona, bez duplikatów');

  // Portfel
  await js(`(window.scrollTo({ top: 0, behavior: 'instant' }), true)`);
  await qbtn('Mój portfel');
  assert.match(await pfText('.note'), /Portfel jest pusty/);
  await fbtn('Edytuj portfel');
  await addPosition('nvidia', 'NVDA', '10', '50');
  await addPosition('cd projekt', 'CDR.WA', '2', '');
  await until('suma z kursem dolara', `${Q}.querySelector('.tot').textContent.replace(/\\s/g, ' ') === '4390,00 zł'`, 8000);
  assert.match(await pfText('.sum'), /\+290,00 zł \(\+7,07%\) dziś.*zysk \+2200,00 zł \(\+110,00%\)/);
  await poll('subskrypcja portfela i listy', () => ['NVDA', 'CDR.WA', 'USDPLN=X'].every((x) => stream2.subscribed.has(x)) && stream2.subscribed.has('MSFT'));
  // Cena wpada w trakcie pisania: pole i kursor mają zostać.
  await js(`(() => { const i = ${Q}.querySelector('.form input'); i.focus(); i.value = '10,'; i.dispatchEvent(new Event('input')); window.__in = i; return true; })()`);
  stream2.tick({ symbol: 'NVDA', price: 110 });
  await until('wartość po zmianie ceny', `${Q}.querySelector('.tot').textContent.startsWith('4590,00')`, 5000);
  assert.equal(await js(`window.__in.isConnected && ${Q}.activeElement === window.__in && window.__in.value === '10,'`), true);
  await js(`(() => { window.__in.value = '10x'; window.__in.dispatchEvent(new Event('input')); return true; })()`);
  assert.equal(await js(`window.__in.getAttribute('aria-invalid') === 'true' && ${Q}.querySelector('.tot').textContent.startsWith('4590,00')`), true);
  stream2.tick({ symbol: 'USDPLN=X', price: 4.5 });
  await until('wartość po zmianie kursu dolara', `${Q}.querySelector('.tot').textContent.startsWith('5140,00')`, 5000);
  await js(`(() => { window.__in.value = '10'; window.__in.dispatchEvent(new Event('input')); return true; })()`);
  await shotQuotes('portfel-edycja', 927);
  await fbtn('Gotowe');
  step('portfel: dodawanie, suma w złotówkach, zmiana na żywo z ceną i kursem dolara');
  await qbtn('USD');
  assert.match(await pfText('.tot'), /^1142,22 \$/);
  await qbtn('PLN'); await qbtn('Ukryj kwoty');
  assert.doesNotMatch(await pfText('.pf'), /5140|4950|szt\./);
  // Ukryte kwoty nie mogą zostać w ukrytych polach edycji.
  assert.deepEqual(await js(`[...${Q}.querySelectorAll('.pf input')].map((i) => i.value).filter(Boolean)`), []);
  await qbtn('Pokaż kwoty');
  await js(`(${Q}.querySelector('.nmb').click(), true)`);
  await until('wykres pozycji', `!${Q}.querySelector('.panel').hidden && ${Q}.querySelector('.plot .ln')`, 8000);
  await js(`(${Q}.querySelector('.nmb').click(), true)`);
  await shotQuotes('portfel', 927); await shotQuotes('portfel-waski', 452);
  assert.equal(await js(`Object.keys(localStorage).some((k) => /portfel/i.test(k) || /"q":/.test(localStorage.getItem(k)))`), false);
  await go('https://wykop.pl/tag/gielda?t=5');
  await until('portfel po przeładowaniu', `location.search === '?t=5' && document.querySelector('#wgc-quotes') && /^4390,00/.test(${Q}.querySelector('.tot')?.textContent)`, 10000);
  // Oba okna naraz, w każdym układzie portfel pod kursami.
  await js(`(${Q}.querySelector('.hit').click(), true)`);
  await until('wykres nad portfelem', `${Q}.querySelector('.plot .ln') && !${Q}.querySelector('.plot').classList.contains('wait')`, 8000);
  for (const k of ['top', 'wide', 'left', 'right', 'tape']) {
    await look(k);
    const g = await geo();
    const w = await js(`(() => { const b = (q) => { const r = ${Q}.querySelector(q).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(r.width)]; }; return { rynek: b('.q'), portfel: b('.folio'), wykres: b('.plot'), kafelki: b('.grid') }; })()`);
    console.log(`   okna ${k}:`, JSON.stringify(w));
    assert.ok(!g.poziomy && w.portfel[0] >= w.rynek[1] && w.portfel[2] === w.rynek[2] && w.portfel[1] - w.portfel[0] > 30 && w.wykres[1] - w.wykres[0] >= 190 && w.kafelki[1] > w.kafelki[0], `okna w układzie ${k}`);
    if (k === 'right') {
      assert.ok(w.portfel[1] <= 913, 'wykres i portfel mieszczą się razem na ekranie');
      // Długa lista: przewija się portfel, a wykres zostaje na miejscu.
      const long = await js(`(() => { const f = ${Q}.querySelector('.folio'), t = f.querySelector('tbody'), extra = Array.from({ length: 20 }, () => t.rows[0].cloneNode(true)); t.append(...extra); const r = [Math.round(f.getBoundingClientRect().bottom), Math.round(${Q}.querySelector('.plot').getBoundingClientRect().top), f.scrollHeight > f.clientHeight + 500]; extra.forEach((x) => x.remove()); return r; })()`);
      assert.ok(long[0] <= 913 && long[1] === w.wykres[0] && long[2], `długi portfel: ${long}`);
    }
    await shot(`portfel-${k}`);
  }
  await js(`(${Q}.querySelector('.hit').click(), true)`);
  await look('top');
  await qbtn('Mój portfel');
  await until('zamknięte okno portfela', `${Q}.querySelectorAll('.tile .p').length === 12 && ${Q}.querySelector('.folio').hidden`, 8000);
  // Zamknięty portfel nie zostawia na stronie pozycji ani kwot.
  assert.doesNotMatch(await js(`${Q}.querySelector('.folio').textContent`), /NVDA|CDR|\d/);
  assert.equal(await js(`${Q}.querySelectorAll('.folio input:not(.editor input), .folio tbody tr').length`), 0);
  step('portfel: waluty, ukrywanie kwot, wykres pozycji, zapis poza zasięgiem strony, osobne okno pod wykresem');

  // Układy
  await js(`(window.scrollTo({ top: 0, behavior: 'instant' }), true)`);
  await until('kafelki do układów', `${Q}.querySelectorAll('.tile .p').length === 12`, 8000);
  await checkLooks(async (k) => {
    if (k === 'left') await js(`(${Q}.querySelector('.hit').click(), true)`);
    if (k === 'left') await until('wykres w kolumnie', `${Q}.querySelector('.plot .ln') && !${Q}.querySelector('.plot').classList.contains('wait')`, 8000);
    await shot(`uklad-${k}`);
    await js(`(window.scrollTo({ top: 2500, behavior: 'instant' }), true)`);
    const { k: q } = await geo();
    assert.ok(['left', 'right', 'tape'].includes(k) ? q.t >= 40 && q.t < 70 : q.t < 0, `przyklejenie ${k}: ${q.t}`);
    await js(`(window.scrollTo({ top: 0, behavior: 'instant' }), true)`);
    if (k === 'left') await js(`(${Q}.querySelector('.hit').click(), true)`);
  });
  await look('right');
  await go('https://wykop.pl/tag/gielda?t=4');
  await until('zapamiętany układ', `location.search === '?t=4' && $('.lay [data-look=right]')?.getAttribute('aria-pressed') === 'true' && ${top}.length > 10 && ${Q}.querySelectorAll('.tile .p').length === 12`, 10000);
  { const { k: q, c } = await geo(); assert.ok(c.r < q.l); }
  await js(`$$('.ghost').find((b) => b.textContent === 'Widok Wykopu').click()`);
  { const { k: q, c } = await geo(); assert.ok(c.t >= q.t + q.h && (await place()).kolumna === 300); }
  await js(`$('.bar button').click()`);
  step('pięć układów: położenie, przyklejanie, pamięć, powrót do widoku Wykopu');

  // Po sesji: zamknięcie 105, zapytanie daje 106, potem strumień posesyjny
  afterHours = true;
  await go('https://wykop.pl/tag/gielda?t=6');
  await until('kursy po sesji', `location.search === '?t=6' && /106,00/.test(${Q}.querySelector('.tile').textContent) && /^po sesji/.test(${Q}.querySelector('.st').textContent)`, 10000);
  await look('top');
  await js(`(${Q}.querySelector('.hit').click(), true)`);
  await until('wykres po sesji', `${Q}.querySelector('.plot .ln') && !${Q}.querySelector('.plot').classList.contains('wait')`, 8000);
  await poll('subskrypcja po sesji', () => stream2.subscribed.has('NVDA'));
  stream2.tick({ symbol: 'NVDA', price: 99.75, hours: 2 });
  await until('cena po sesji na kafelku i błysk', `/99,75/.test(${Q}.querySelector('.tile .fld')?.textContent)`, 5000);
  assert.match(await tile('NVDA'), /▼ −0,25%.*99,75.*po sesji −5,00%/);
  assert.match(await js(`${Q}.querySelector('.big').textContent`), /^99,75 ▼ −0,25% po sesji −5,00%$/);
  assert.equal(await js(`${Q}.querySelector('.plot .tag text').textContent`), '99,75');
  await shotQuotes('po-sesji', 927);
  await js(`(${Q}.querySelector('.hit').click(), true)`);
  await look('tape');
  stream2.tick({ symbol: 'NVDA', price: 98, hours: 2 });
  await until('cena po sesji na taśmie', `/98,00/.test(${Q}.querySelector('.tile').innerText) && /−2,00%/.test(${Q}.querySelector('.tile').innerText)`, 5000);
  await shot('po-sesji-tasma');
  await look('top');
  step('po sesji cena idzie dalej: kafelek, duży wykres, taśma');

  await js(`(history.pushState({}, '', '/mikroblog'), true)`);
  await until('sprzątnięcie', `!document.querySelector('#wgc') && !document.querySelector('#wgc-quotes') && document.documentElement.className === '' && !document.documentElement.dataset.wgc && document.querySelector('aside.tag-top img').offsetHeight > 0`);
  await poll('zamknięty strumień', () => stream2.sockets.size === 0);
  step('wyjście z tagu sprząta po rozszerzeniu i zamyka strumień');
  assert.deepEqual(errors, []);
  step('brak błędów JS z rozszerzenia');
})().then(() => 0, (e) => { console.error('BŁĄD:', e.message, (e.stack || '').match(/e2e\.js:\d+/g), errors); return 1; }).then(async (code) => {
  const closed = new Promise((r) => chrome.once('exit', r));
  send('Browser.close', {}, null).catch(() => chrome.kill()); await closed;
  stream2.drop(); yahooServer.close();
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  process.exit(code);
});
