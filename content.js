(() => {
  'use strict';
  const L = globalThis.WGC;
  const quotes = globalThis.WGC_QUOTES;
  const TAG = 'gielda';
  const ROUTE = new RegExp(`^/tag/${TAG}/?$`, 'i');
  const PAGE = 25;            // maksimum API
  const FAST = 10000;        // najnowsze wpisy; po odmowie 429 tempo samo spada
  const SLOWEST = 60000;
  const DEEP_EVERY = 4;       // co który cykl także strony 2–3 (nowe odpowiedzi pod starszymi)
  const START_PAGES = 4;      // na start; reszta dochodzi przy przewijaniu
  const MAX_PAGES = 40;       // bezpiecznik jednego ciągu zapytań
  const PREF = 'wgc:on';
  const LAYOUT = 'wgc:layout';
  // Układy: nazwa i schemat (prostokąty x, y, szer., wys.; pierwszy to wykresy, drugi czat).
  const LAYOUTS = {
    top: ['Kursy na górze, czat na środku', [1, 1, 22, 5], [5, 8, 14, 9]],
    wide: ['Kursy na górze, czat na całą szerokość', [1, 1, 22, 5], [1, 8, 22, 9]],
    left: ['Wykresy z lewej, czat z prawej', [1, 1, 8, 16], [11, 1, 12, 16]],
    right: ['Wykresy z prawej, czat z lewej', [15, 1, 8, 16], [1, 1, 12, 16]],
    tape: ['Cienki pasek z cenami i czat', [1, 1, 22, 2], [5, 5, 14, 12]],
  };
  function schema(boxes) {
    const make = (tag, attrs) => { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
    const svg = make('svg', { viewBox: '0 0 24 18', width: 24, height: 18, 'aria-hidden': 'true' });
    boxes.forEach(([x, y, width, height], i) => svg.append(make('rect', { x, y, width, height, rx: 1, class: i ? 'sc' : 'sq' })));
    return svg;
  }

  // ---------- API ----------
  async function api(path, method = 'GET', data) {
    const token = (localStorage.getItem('token') || '').replace(/"/g, '');
    if (!token) throw new Error('Brak sesji Wykopu – odśwież stronę.');
    const res = await fetch(`https://wykop.pl/api/v3${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(data ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(data ? { body: JSON.stringify({ data }) } : {}),
    });
    const json = await res.json().catch(() => null);
    if (res.ok) return json;
    const msg = res.status === 401 || res.status === 403
      ? 'Wykop odmówił – zaloguj się albo odśwież stronę.'
      : res.status === 429 ? 'Za dużo zapytań – zwalniam.'
      : (json && json.error && json.error.message) || `Błąd Wykopu (${res.status}).`;
    throw Object.assign(new Error(msg), { status: res.status });
  }
  const streamPage = (p) =>
    api(`/tags-threads/${TAG}/stream?limit=${PAGE}&sort=newest&page=${p}&comments_sort=oldest&comments_limit=25`)
      .then((j) => (j && j.data) || []);

  // ---------- DOM ----------
  const { h, ext, isLight } = globalThis.WGC_DOM;

  const token = (t) => {
    switch (t.t) {
      case 'b': return h('strong', {}, t.v);
      case 'i': return h('em', {}, t.v);
      case 'code': return h('code', {}, t.v);
      case 'link': return L.safeUrl(t.href) ? ext(t.href, null, t.v) : document.createTextNode(t.v);
      case 'user': return ext(`/ludzie/${encodeURIComponent(t.v)}`, null, `@${t.v}`);
      case 'tag': return ext(`/tag/${encodeURIComponent(t.v)}`, null, `#${t.v}`);
      default: return document.createTextNode(t.v);
    }
  };

  // Znane wymiary rezerwują miejsce, więc doczytany obrazek nie przesuwa listy.
  function photo({ src, w, h: high }) {
    const img = h('img', { src, loading: 'lazy', alt: 'Obrazek z wpisu', onclick: () => img.classList.toggle('big') });
    if (w && high) {
      img.classList.add('sized');
      img.style.setProperty('--small', `${Math.round(w * Math.min(1, 150 / high))}px`);
      img.style.setProperty('--full', `${w}px`);
      img.style.aspectRatio = `${w} / ${high}`;
    }
    return img;
  }

  function bodyNodes(m) {
    if (m.deleted) return [h('p', { class: 'quote' }, '[usunięte]')];
    const out = [];
    if (m.title) out.push(h('p', { class: 'title' }, ext(m.url, null, m.title)));
    if (m.text) {
      for (const line of L.parseText(m.text)) {
        if (line.type === 'spoiler') {
          const s = h('span', { class: 'spoiler', title: 'Pokaż spoiler', onclick: () => s.classList.add('open') }, h('span', {}, line.tokens.map(token)));
          out.push(h('p', {}, s));
        } else out.push(h('p', { class: line.type === 'quote' ? 'quote' : null }, line.tokens.map(token)));
      }
    }
    const media = [
      ...m.photos.map(photo),
      m.embed && m.embed.url && ext(m.embed.url, null, `▶ ${m.embed.type || 'wideo'}`),
      m.survey && ext(m.url, null, '📊 ankieta – otwórz na Wykopie'),
    ].filter(Boolean);
    if (media.length) {
      const box = h('div', { class: 'media' }, m.adult ? [] : media);
      if (m.adult) box.append(h('button', { class: 'ghost', onclick: () => box.replaceChildren(...media) }, '+18 – pokaż'));
      out.push(box);
    }
    return out;
  }

  // ---------- pole pisania ----------
  function composer({ placeholder, button, initial = '', onsend, oncancel }) {
    const area = h('textarea', { placeholder, rows: 1, 'aria-label': placeholder });
    area.value = initial;
    const hint = h('span', { class: 'hint' }, 'Ctrl+Enter wysyła');
    const go = h('button', { class: 'go' }, button);
    const say = (t, bad) => { hint.textContent = t; hint.classList.toggle('bad', !!bad); };
    const send = async () => {
      const text = area.value.trim();
      if (go.disabled) return;
      if (text.length < 5) { say('Wykop wymaga co najmniej 5 znaków.', true); return; }
      go.disabled = true;
      say('Wysyłam…');
      try {
        await onsend(text);
        area.value = '';
        say('Wysłane.');
      } catch (e) { say(e.message, true); } finally { go.disabled = false; }
    };
    go.addEventListener('click', send);
    // Strona ma własne skróty klawiszowe; nie mogą działać podczas pisania.
    for (const ev of ['keydown', 'keyup', 'keypress']) area.addEventListener(ev, (e) => e.stopPropagation());
    area.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); }
      if (e.key === 'Escape' && oncancel) oncancel();
    });
    const cancel = oncancel && h('button', { class: 'ghost', onclick: oncancel }, 'Anuluj');
    return { el: h('div', {}, area, h('div', { class: 'send' }, hint, cancel, go)), area };
  }

  // ---------- wiadomość ----------
  class Message {
    constructor(chat, m, fresh) {
      this.chat = chat;
      this.kids = new Map();
      this.nick = ext(`/ludzie/${encodeURIComponent(m.author.name)}`, `nick ${m.author.color.replace(/[^\w-]/g, '')}`, m.author.name);
      this.time = ext(m.url, null);
      this.time.title = m.date.toLocaleString('pl-PL');
      this.info = h('span');
      this.body = h('div', { class: 'body' });
      this.vote = h('button', { class: 'vote', onclick: () => this.toggleVote() });
      this.replyBtn = h('button', { onclick: () => this.openReply() }, 'Odpowiedz');
      this.slot = h('div', { class: 'reply' });
      this.kidBox = h('div', { class: 'kids' });
      this.more = h('button', { class: 'more', onclick: () => this.loadAll() });
      this.fold = h('button', { class: 'fold', title: 'Zwiń / rozwiń', 'aria-label': 'Zwiń lub rozwiń wątek', onclick: () => { this.el.classList.toggle('folded'); this.label(); } });
      this.el = h('div', { class: `msg${fresh ? ' fresh' : ''}` },
        h('div', { class: 'side' }, m.author.avatar ? h('img', { class: 'ava', src: m.author.avatar, alt: '', loading: 'lazy' }) : h('span', { class: 'ava' }), this.fold),
        h('div', { class: 'main' },
          h('div', { class: 'meta' }, this.nick, '·', this.time, m.flairs.map((f) => ext(`/tag/${encodeURIComponent(f)}`, 'flair', f)), this.info),
          this.body, h('div', { class: 'acts' }, this.vote, this.replyBtn), this.slot, this.kidBox, this.more));
      this.update(m, false);
    }
    label() {
      const n = this.m.replyCount;
      this.info.textContent = this.el.classList.contains('folded') ? `[+]${n ? ` ${n} ${L.plural(n, 'odpowiedź', 'odpowiedzi', 'odpowiedzi')}` : ''}` : '';
    }
    update(m, fresh = true) {
      const sig = JSON.stringify([m.text, m.title, m.photos, m.deleted]);
      if (sig !== this.sig) { this.sig = sig; this.body.replaceChildren(...bodyNodes(m)); }
      this.m = m;
      this.vote.textContent = `▲ ${m.score}`;
      this.vote.classList.toggle('on', m.voted);
      this.vote.setAttribute('aria-pressed', String(m.voted));
      this.vote.disabled = !m.canVote;
      this.vote.title = m.canVote ? (m.voted ? 'Cofnij plusa' : 'Plusuj') : 'Głosowanie niedostępne';
      this.replyBtn.hidden = !m.canReply;
      const ids = new Set(m.replies.map((r) => r.key));
      for (const [k, kid] of this.kids) if (!ids.has(k)) { kid.el.remove(); this.kids.delete(k); }
      let cur = this.kidBox.firstChild;
      for (const r of m.replies) {
        let kid = this.kids.get(r.key);
        if (kid) kid.update(r, fresh);
        else { kid = new Message(this.chat, r, fresh); this.kids.set(r.key, kid); }
        if (kid.el === cur) cur = cur.nextSibling;
        else this.kidBox.insertBefore(kid.el, cur);
      }
      const left = m.kind === 'entry' && m.partial ? m.replyCount - m.replies.length : 0;
      this.more.hidden = left <= 0;
      this.more.textContent = `Pokaż pozostałe odpowiedzi (${left})`;
      this.label();
      this.tick();
    }
    tick() {
      this.time.textContent = L.ageLabel(this.m.date);
      this.kids.forEach((k) => k.tick());
    }
    async toggleVote() {
      const m = this.m;
      const path = m.kind === 'comment' ? `/entries/${m.entryId}/comments/${m.id}/votes` : `/entries/${m.id}/votes`;
      const on = !m.voted;
      this.vote.disabled = true;
      try {
        await api(path, on ? 'POST' : 'DELETE');
        m.voted = on;
        m.score += on ? 1 : -1;
        this.update(m);
      } catch (e) { this.vote.disabled = false; this.vote.title = e.message; this.chat.status('err', e.message); }
    }
    openReply() {
      if (this.slot.firstChild) { this.slot.querySelector('textarea').focus(); return; }
      const close = () => this.slot.replaceChildren();
      const c = composer({
        placeholder: `Odpowiedz: ${this.m.author.name}`, button: 'Odpowiedz',
        initial: `@${this.m.author.name}: `, oncancel: close,
        onsend: async (text) => {
          await api(`/entries/${this.m.entryId}/comments`, 'POST', { content: text });
          close();
          this.chat.reloadReplies(this.m.entryId).catch(() => this.chat.refresh());
        },
      });
      this.slot.append(c.el);
      c.area.focus();
    }
    async loadAll() {
      this.more.disabled = true;
      try { await this.chat.reloadReplies(this.m.entryId); }
      catch (e) { this.more.textContent = `${e.message} Spróbuj ponownie.`; }
      finally { this.more.disabled = false; }
    }
  }

  // ---------- czat ----------
  class Chat {
    constructor() {
      this.items = new Map();
      this.views = new Map();
      this.rank = new Map();   // punkty z chwili pokazania: kolejność „Najlepszych” nie skacze podczas czytania
      this.sort = 'newest';
      this.seen = new Set();   // także ukryte, bo liczą się do stronicowania
      this.cycle = 0;
      this.fails = 0;
      this.pace = FAST;
      this.on = localStorage.getItem(PREF) !== '0';
      const saved = localStorage.getItem(LAYOUT);
      this.look = Object.hasOwn(LAYOUTS, saved) ? saved : 'top';

      this.host = h('div', { id: 'wgc' });
      const root = this.host.attachShadow({ mode: 'open' });
      this.title = h('h1');
      this.stat = h('div', { class: 'stat' });
      this.sortBtns = ['newest', 'best'].map((s) => h('button', { class: 'ghost', onclick: () => this.setSort(s) }, s === 'newest' ? 'Najnowsze' : 'Najlepsze'));
      this.layBtns = Object.entries(LAYOUTS).map(([k, [name, ...boxes]]) => h('button', { title: name, 'aria-label': `Układ: ${name}`, 'data-look': k, onclick: () => this.setLook(k) }, schema(boxes)));
      this.lay = h('div', { class: 'lay', role: 'group', 'aria-label': 'Układ strony' }, this.layBtns);
      this.list = h('div', { class: 'list' }, h('div', { class: 'empty' }, 'Wczytuję dzisiejszą dyskusję…'));
      this.older = h('button', { class: 'ghost', onclick: () => this.loadOlder() }, 'Wczytaj starsze');
      const main = composer({
        placeholder: 'Co tam na giełdzie?', button: 'Wyślij',
        onsend: async (text) => {
          const j = await api('/entries', 'POST', { content: L.withTag(text, TAG) });
          if (j && j.data && j.data.id && j.data.created_at) this.absorb([{ resource: 'entry', ...j.data }]);
          else this.refresh();
        },
      });
      this.chatBox = h('div', {},
        h('div', { class: 'head' },
          h('div', { class: 'row first' }, this.title, this.lay),
          h('div', { class: 'row' }, this.stat, this.sortBtns, h('button', { class: 'ghost', onclick: () => this.setOn(false) }, 'Widok Wykopu')),
          main.el),
        this.list, h('div', { class: 'foot' }, this.older));
      this.offBar = h('div', { class: 'bar' }, h('button', { class: 'ghost', onclick: () => this.setOn(true) }, 'Włącz dyskusję dnia'));
      this.app = h('div', { class: 'app' }, this.chatBox, this.offBar);
      root.append(h('style', {}, globalThis.WGC_CSS), this.app);
      this.onVis = () => { if (!document.hidden && this.on) this.refresh(); };
      document.addEventListener('visibilitychange', this.onVis);
      this.status('off', 'łączę…');
      this.setOn(this.on);
    }

    setOn(on) {
      this.on = on;
      localStorage.setItem(PREF, on ? '1' : '0');
      this.chatBox.hidden = !on;
      this.offBar.hidden = on;
      document.documentElement.classList.toggle('wgc-on', on);
      this.applyLook();
      clearTimeout(this.timer);
      if (on) (this.loaded ? this.refresh() : this.load());
    }
    setLook(look) {
      this.look = look;
      localStorage.setItem(LAYOUT, look);
      this.applyLook();
    }
    // W widoku Wykopu strona i kursy mają zwykły układ.
    applyLook() {
      document.documentElement.dataset.wgc = this.look;
      quotes.look(this.on ? this.look : 'top');
      this.layBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.look === this.look)));
    }
    destroy() {
      this.dead = true;
      clearTimeout(this.timer);
      this.eye?.disconnect();
      document.removeEventListener('visibilitychange', this.onVis);
      document.documentElement.classList.remove('wgc-on');
      delete document.documentElement.dataset.wgc;
      quotes.look('top');
      this.host.remove();
    }

    status(kind, text) { this.state = { kind, text }; this.header(); }
    header() {
      const today = L.dayKey(new Date());
      const now = new Date();
      this.title.textContent = `Dyskusja dnia #${TAG} – ${now.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })}`;
      let n = 0;
      const people = new Set();
      const walk = (m) => { if (L.dayKey(m.date) === today) { n++; people.add(m.author.name); } m.replies.forEach(walk); };
      this.items.forEach(walk);
      this.stat.replaceChildren(h('span', { class: `dot ${this.state.kind}` }), `${this.state.text} · ${n}${this.dayDone ? '' : '+'} ${L.plural(n, 'wiadomość', 'wiadomości', 'wiadomości')} dziś · ${people.size}${this.dayDone ? '' : '+'} ${L.plural(people.size, 'osoba', 'osoby', 'osób')}`);
      this.sortBtns.forEach((b, i) => b.classList.toggle('on', (i ? 'best' : 'newest') === this.sort));
    }

    // Pobiera stronę; zwraca liczbę wpisów, których jeszcze nie było.
    async page(p, fresh) {
      const raw = await streamPage(p);
      if (this.dead) return 0;
      const before = this.seen.size;
      raw.forEach((r) => this.seen.add(`${r.resource}${r.id}`));
      const last = raw[raw.length - 1];
      if (raw.length < PAGE) this.end = true;
      if (this.end || L.dayKey(L.parseDate(last.created_at)) < L.dayKey(new Date())) this.dayDone = true;
      this.absorb(raw, fresh);
      return this.seen.size - before;
    }
    async load() {
      if (this.busy) return;
      this.busy = true;
      try {
        for (let p = 1; p <= START_PAGES && !this.dayDone && !this.dead; p++) await this.page(p, false);
        this.loaded = true;
        this.ok();
        this.watchEnd();
      } catch (e) { this.fail(e); } finally { this.busy = false; this.schedule(); }
    }
    async refresh() {
      if (this.busy || this.dead || !this.on) return;
      if (!this.loaded) { this.load(); return; }
      this.busy = true;
      clearTimeout(this.timer);
      try {
        const min = this.cycle++ % DEEP_EVERY === DEEP_EVERY - 1 ? 3 : 1;
        // Cała strona nieznanych wpisów oznacza lukę (karta była w tle), więc idziemy dalej.
        for (let p = 1; p <= MAX_PAGES && !this.dead; p++) {
          const added = await this.page(p, true);
          if (p >= min && added < PAGE) break;
        }
        this.ok();
      } catch (e) { this.fail(e); } finally { this.busy = false; this.schedule(); }
    }
    schedule() {
      clearTimeout(this.timer);
      if (this.dead || !this.on) return;
      const wait = Math.min(this.pace * 2 ** this.fails, 300000);
      this.timer = setTimeout(() => (document.hidden ? this.schedule() : this.refresh()), wait);
    }
    ok() { this.fails = 0; this.status('', 'na żywo'); }
    fail(e) { this.fails++; if (e.status === 429) this.pace = Math.min(this.pace * 1.5, SLOWEST); this.status('err', e.message || 'Brak połączenia'); }

    // Nowe wpisy przesuwają strony, dlatego numer liczymy z liczby już widzianych.
    async loadOlder() {
      if (this.olderBusy || this.end || this.dead) return;
      this.olderBusy = true;
      this.older.disabled = true;
      try {
        const p = Math.max(1, Math.floor(this.seen.size / PAGE));
        for (let i = 0; i < 4 && !this.end; i++) if (await this.page(p + i, false)) break;
        this.older.textContent = 'Wczytaj starsze';
        this.watchEnd();
      } catch (e) { this.older.textContent = `${e.message} Spróbuj ponownie.`; } finally {
        this.olderBusy = false;
        this.older.disabled = false;
        this.older.hidden = !!this.end;
      }
    }
    // „Najlepsze” ma sens dopiero przy całym dniu.
    async loadDay() {
      for (let i = 0; i < MAX_PAGES && !this.dayDone && !this.dead && this.sort === 'best'; i++) {
        const n = this.seen.size;
        await this.loadOlder();
        if (this.seen.size === n) break;
      }
    }
    watchEnd() {
      this.eye ||= new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting) && this.on && this.sort === 'newest') this.loadOlder(); }, { rootMargin: '800px' });
      this.eye.unobserve(this.older);
      if (!this.end && !this.dead) this.eye.observe(this.older);
    }
    async reloadReplies(entryId) {
      const key = `e${entryId}`;
      const all = [];
      for (let p = 1; p <= 20; p++) {
        const j = await api(`/entries/${entryId}/comments?page=${p}&limit=50`);
        all.push(...((j && j.data) || []));
        if (!j || !j.data || j.data.length < 50) break;
      }
      const old = this.items.get(key);
      if (!old) return;
      const root = { id: entryId, slug: old.url.split('/')[3] || '' };
      const replies = all.map((c) => L.normalize(c, TAG, root)).filter((c) => !c.hidden);
      const m = { ...old, replies, replyCount: Math.max(all.length, 0), partial: false };
      this.items.set(key, m);
      this.views.get(key)?.update(m);
      this.header();
    }

    // Wiadomość, która ma stać w miejscu: ta z otwartym polem pisania albo pierwsza widoczna.
    // Gdy widać początek listy, nic nie trzymamy – nowe wpisy mają wjeżdżać na oczach.
    anchor() {
      const focused = this.host.shadowRoot.activeElement;
      if (focused && this.list.contains(focused)) return focused;
      if (this.list.getBoundingClientRect().top >= 0) return null;
      const visible = (els) => [...els].find((el) => el.classList.contains('msg') && el.getBoundingClientRect().bottom > 70);
      let hit = visible(this.list.children);
      while (hit && hit.getBoundingClientRect().top < 0) {
        const kid = visible(hit.querySelector(':scope > .main > .kids').children);
        if (!kid || kid.getBoundingClientRect().top > innerHeight) break;
        hit = kid;
      }
      return hit || null;
    }
    hold(change) {
      const el = this.anchor();
      const top = el && el.getBoundingClientRect().top;
      change();
      if (!el || !el.isConnected) return;
      const moved = el.getBoundingClientRect().top - top;
      if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: 'instant' });
    }
    // Nowe wpisy wchodzą od razu, bez klikania.
    absorb(raws, fresh = true) { this.hold(() => this.insert(raws, fresh)); }
    insert(raws, fresh) {
      for (const raw of raws) {
        const m0 = L.normalize(raw, TAG);
        if (m0.hidden) continue;
        const m = L.merge(this.items.get(m0.key), m0);
        this.items.set(m.key, m);
        const view = this.views.get(m.key);
        if (view) view.update(m, fresh);
        else { this.rank.set(m.key, m.score); this.views.set(m.key, new Message(this, m, fresh)); }
      }
      this.layout();
    }
    setSort(s) {
      this.sort = s;
      this.items.forEach((m, k) => this.rank.set(k, m.score));
      this.layout();
      if (!this.loaded) return;
      if (s === 'best') this.loadDay(); else this.watchEnd();
    }

    layout() {
      this.list.querySelector('.empty')?.remove();
      this.list.querySelectorAll('.day').forEach((d) => d.remove());
      const shown = L.sortItems([...this.views.keys()].map((k) => ({ ...this.items.get(k), score: this.rank.get(k) })), this.sort);
      let cur = this.list.firstChild;
      let day = L.dayKey(new Date());
      for (const m of shown) {
        const d = L.dayKey(m.date);
        if (this.sort === 'newest' && d !== day) {
          day = d;
          this.list.insertBefore(h('div', { class: 'day' }, m.date.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })), cur);
        }
        const el = this.views.get(m.key).el;
        if (el === cur) cur = cur.nextSibling;
        else this.list.insertBefore(el, cur);
      }
      if (!shown.length) this.list.append(h('div', { class: 'empty' }, 'Jeszcze nic tu nie ma.'));
      this.header();
    }
    tick() {
      this.app.classList.toggle('light', isLight());
      if (this.on) this.views.forEach((v) => v.tick());
    }
  }

  // ---------- osadzenie; Wykop to aplikacja jednostronicowa, więc adres i DOM zmieniają się bez przeładowania ----------
  document.head.append(h('style', {}, `
#wgc { display: block; }
html.wgc-on section.tag-page > :not(#wgc) { display: none !important; }
html.wgc-on, #wgc { overflow-anchor: none; }
/* Dyskusja dnia: bez paska z nazwą tagu i prawej kolumny. */
html.wgc-on aside.tag-top > .content, html.wgc-on section.sidebar { display: none !important; }
html.wgc-on aside.tag-top { margin-bottom: 12px !important; }
html.wgc-on .content:has(> section.tag-page) { flex: 1 1 100% !important; width: 100% !important; max-width: none !important; } /* Wykop rezerwuje tu miejsce na prawą kolumnę */
html.wgc-on section.tag-page { width: 75% !important; margin-left: auto !important; margin-right: auto !important; }
html.wgc-on[data-wgc=wide] section.tag-page { width: 100% !important; }
/* Pasek: przyklejony pod nagłówkiem strony */
html.wgc-on[data-wgc=tape] aside.tag-top { position: sticky !important; top: 52px; z-index: 20; }
html.wgc-on[data-wgc=tape] aside.tag-top figure > img { display: none !important; }
@media (max-width: 1000px) { html.wgc-on section.tag-page { width: 100% !important; } }
/* Dwie kolumny: wykresy stoją, czat się przewija */
@media (min-width: 1001px) {
  html.wgc-on:is([data-wgc=left], [data-wgc=right]) main.main { display: grid !important; column-gap: 14px; align-items: start; align-content: start; padding-left: max(20px, (100% - 1640px) / 2) !important; padding-right: max(20px, (100% - 1640px) / 2) !important; }
  html.wgc-on[data-wgc=left] main.main { grid-template-columns: minmax(0, 5fr) minmax(0, 8fr); }
  html.wgc-on[data-wgc=right] main.main { grid-template-columns: minmax(0, 8fr) minmax(0, 5fr); }
  html.wgc-on:is([data-wgc=left], [data-wgc=right]) main.main > * { grid-column: 1 / -1; }
  html.wgc-on:is([data-wgc=left], [data-wgc=right]) main.main > :is(aside.tag-top, section:has(section.tag-page)) { grid-row: 10; width: auto !important; max-width: none !important; min-width: 0; margin: 0 !important; }
  html.wgc-on:is([data-wgc=left], [data-wgc=right]) main.main > aside.tag-top { position: sticky !important; top: 54px; max-height: calc(100vh - 60px); overflow-y: auto; scrollbar-width: thin; }
  html.wgc-on[data-wgc=left] main.main > aside.tag-top, html.wgc-on[data-wgc=right] main.main > section:has(section.tag-page) { grid-column: 1; }
  html.wgc-on[data-wgc=right] main.main > aside.tag-top, html.wgc-on[data-wgc=left] main.main > section:has(section.tag-page) { grid-column: 2; }
  html.wgc-on:is([data-wgc=left], [data-wgc=right]) section.tag-page { width: 100% !important; }
}
`));
  let chat = null;
  let beats = 0;
  function watch() {
    const page = ROUTE.test(location.pathname) && document.querySelector('main section.tag-page');
    if (!ROUTE.test(location.pathname)) {
      if (chat) { chat.destroy(); chat = null; }
      quotes.unmount();
      return;
    }
    quotes.mount();
    if (!page) return;
    if (!chat) chat = new Chat();
    if (chat.host.parentElement !== page) { page.prepend(chat.host); chat.tick(); }
    if (beats++ % 40 === 0) { chat.tick(); quotes.theme(); }
  }
  setInterval(watch, 500);
  watch();
})();
