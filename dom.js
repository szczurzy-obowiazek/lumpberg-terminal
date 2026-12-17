// Wspólne drobiazgi DOM dla czatu i kursów.
globalThis.WGC_DOM = (() => {
  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
    return el;
  }
  const ext = (href, cls, ...kids) => h('a', { href, class: cls, target: '_blank', rel: 'noopener noreferrer' }, ...kids);
  // Jasny czy nocny Wykop – po tle strony.
  function isLight() {
    const c = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g);
    return !!c && c[3] !== '0' && (+c[0] + +c[1] + +c[2]) / 3 > 128;
  }
  return { h, ext, isLight };
})();
