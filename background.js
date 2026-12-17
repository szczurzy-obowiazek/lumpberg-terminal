// Dane z Yahoo Finance. Strona nie może pytać obcego serwera sama, robi to rozszerzenie.
importScripts('lib.js');
const HOST = 'https://query1.finance.yahoo.com';
const cache = new Map();

async function get(path, ttl) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttl) return hit.data;
  const res = await fetch(HOST + path, { credentials: 'omit' });
  if (!res.ok) throw new Error(res.status === 429 ? 'Yahoo: za dużo zapytań' : res.status === 404 ? 'Yahoo nie zna tego symbolu' : `Yahoo: błąd ${res.status}`);
  const data = await res.json();
  if (cache.size > 200) cache.clear();
  cache.set(path, { at: Date.now(), data });
  return data;
}

const enc = encodeURIComponent;
const actions = {
  quotes: ({ symbols }) => get(`/v7/finance/spark?symbols=${enc(symbols.slice(0, 18).join(','))}&range=1d&interval=5m&includePrePost=true`, 10000),
  // range „mini”: świece w kafelkach
  chart: ({ symbol, range, step }) => {
    const small = range === 'mini';
    if (!small && !globalThis.WGC.RANGES[range]?.steps.includes(step)) throw new Error('Nieobsługiwany interwał');
    const day = small || range === '1d';
    return get(`/v8/finance/chart/${enc(symbol)}?range=${small ? '1d' : range}&interval=${small ? '30m' : step}&includePrePost=${day}`, day ? 15000 : range === '5d' ? 60000 : 300000);
  },
  search: ({ q }) => get(`/v1/finance/search?q=${enc(q.slice(0, 60))}&quotesCount=8&newsCount=0&listsCount=0`, 300000),
};

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !Object.hasOwn(actions, msg?.type)) return false;
  Promise.resolve().then(() => actions[msg.type](msg)).then((data) => reply({ data }), (e) => reply({ error: e.message }));
  return true;
});

// ---------- strumień cen: jedno połączenie na wszystkie karty ----------
const STREAM = 'wss://streamer.finance.yahoo.com/?version=2';
const ports = new Map();    // karta → symbole, które chce
let ws = null, subscribed = new Set(), retry = 0, retryTimer = null, beat = null;

const tell = (msg) => ports.forEach((_, p) => p.postMessage(msg));
function sync() {
  const want = new Set([...ports.values()].flatMap((s) => [...s]));
  if (!want.size) { closeStream(); return; }
  if (!ws) { if (!retryTimer) openStream(); return; }
  if (ws.readyState !== WebSocket.OPEN) return;
  const add = [...want].filter((s) => !subscribed.has(s)), drop = [...subscribed].filter((s) => !want.has(s));
  if (drop.length) ws.send(JSON.stringify({ unsubscribe: drop }));
  if (add.length) ws.send(JSON.stringify({ subscribe: add }));
  subscribed = want;
}
function openStream() {
  const me = ws = new WebSocket(STREAM);
  me.onopen = () => {
    if (ws !== me) return;
    subscribed = new Set();
    sync();
    tell({ open: true });
    // Ponawiana subskrypcja podtrzymuje połączenie i tło rozszerzenia.
    beat = setInterval(() => me.send(JSON.stringify({ subscribe: [...subscribed] })), 15000);
  };
  me.onmessage = (e) => {
    let tick = null;
    try { const j = JSON.parse(e.data); if (j.type === 'pricing') tick = globalThis.WGC.decodePricing(j.message); } catch { return; }
    if (!tick) return;
    retry = 0;
    ports.forEach((set, p) => { if (set.has(tick.symbol)) p.postMessage({ tick }); });
  };
  me.onclose = () => {
    if (ws !== me) return;
    ws = null;
    clearInterval(beat);
    tell({ open: false });
    retryTimer = setTimeout(() => { retryTimer = null; sync(); }, Math.min(1000 * 2 ** retry++, 25000));
  };
}
function closeStream() {
  clearTimeout(retryTimer);
  clearInterval(beat);
  retryTimer = null;
  const old = ws;
  ws = null;
  subscribed = new Set();
  old?.close();
}
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'stream' || port.sender?.id !== chrome.runtime.id) { port.disconnect(); return; }
  ports.set(port, new Set());
  port.onDisconnect.addListener(() => { ports.delete(port); sync(); });
  port.onMessage.addListener((m) => {
    ports.set(port, new Set((Array.isArray(m?.symbols) ? m.symbols : []).slice(0, 80)));
    sync();
    if (ws?.readyState === WebSocket.OPEN) port.postMessage({ open: true });
  });
});
