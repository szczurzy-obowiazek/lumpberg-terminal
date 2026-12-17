globalThis.WGC_CSS = `
:host { all: initial; display: block; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.app { --bg:#222225; --bg2:#2b2b2f; --line:#3a3a40; --fg:#dcdcde; --mut:#8d8d95; --acc:#ff6a3d; --up:#46d160; --link:#6aa9ff; --new:#33302a;
  font: 14px/1.45 "Open Sans", system-ui, sans-serif; color: var(--fg); background: var(--bg); border-radius: 4px; margin-bottom: 16px; }
.app.light { --bg:#fff; --bg2:#f2f3f5; --line:#dcdde1; --fg:#222226; --mut:#74747c; --acc:#d9481c; --up:#1f9d3d; --link:#1c62c4; --new:#fff6e0; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
button:disabled { opacity: .45; cursor: default; }
button:focus-visible, a:focus-visible, textarea:focus-visible { outline: 2px solid var(--link); outline-offset: 1px; }
a { color: var(--link); text-decoration: none; overflow-wrap: anywhere; }
a:hover { text-decoration: underline; }
.bar { display: flex; justify-content: flex-end; padding: 6px 12px; }
.ghost { border: 1px solid var(--line); border-radius: 14px; padding: 3px 11px; font-size: 12px; color: var(--mut); }
.ghost:hover, .ghost.on { color: var(--fg); border-color: var(--mut); }
.head { padding: 14px 14px 10px; border-bottom: 1px solid var(--line); }
.row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
h1 { font-size: 18px; line-height: 1.3; margin: 0; }
.row.first { margin: 0; } .row.first h1 { flex: 1; min-width: 200px; }
.lay { display: flex; gap: 2px; color: var(--mut); }
.lay button { display: block; padding: 4px; border: 1px solid transparent; border-radius: 4px; line-height: 0; }
.lay button:hover { color: var(--fg); background: var(--bg2); } .lay button[aria-pressed=true] { border-color: var(--acc); color: var(--fg); }
.sq { fill: currentColor; } .sc { fill: currentColor; opacity: .4; }
.stat { color: var(--mut); font-size: 12px; flex: 1; min-width: 200px; }
.head .row:not(.first) { margin: 6px 0 10px; }
.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--up); margin-right: 5px; }
.dot.off { background: var(--mut); } .dot.err { background: #e5484d; }
textarea { display: block; width: 100%; min-height: 42px; max-height: 260px; resize: vertical; padding: 9px 11px; font: inherit; color: var(--fg);
  background: var(--bg2); border: 1px solid var(--line); border-radius: 4px; }
textarea::placeholder { color: var(--mut); }
.send { display: flex; align-items: center; gap: 10px; margin-top: 7px; }
.hint { color: var(--mut); font-size: 12px; flex: 1; }
.hint.bad { color: #e5484d; }
.go { background: var(--acc); color: #fff; font-weight: 600; border-radius: 14px; padding: 4px 15px; }
.list { padding: 4px 14px 8px; }
.day { text-align: center; color: var(--mut); font-size: 12px; margin: 12px 0 4px; }
.msg { display: grid; grid-template-columns: 24px 1fr; column-gap: 9px; padding: 8px 0 2px; }
.msg.fresh > .main > .body, .msg.fresh > .main > .meta { animation: fresh 4s ease-out; }
@keyframes fresh { from { background: var(--new); } to { background: transparent; } }
@media (prefers-reduced-motion: reduce) { .msg.fresh > .main > * { animation: none; } }
.side { display: flex; flex-direction: column; align-items: center; }
.ava { width: 24px; height: 24px; border-radius: 50%; background: var(--bg2); object-fit: cover; }
.fold { flex: 1; width: 100%; min-height: 10px; margin-top: 4px; background: linear-gradient(var(--line), var(--line)) center / 2px 100% no-repeat; }
.fold:hover { background-image: linear-gradient(var(--acc), var(--acc)); }
.main { min-width: 0; }
.meta { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; font-size: 12px; color: var(--mut); }
.meta a { color: var(--mut); }
.meta a.nick { font-weight: 600; font-size: 13px; color: var(--nick, var(--fg)); }
.nick.orange { --nick: #ff7043; } .nick.burgundy { --nick: #d0506f; } .nick.green { --nick: #4caf50; }
.flair { background: var(--bg2); border: 1px solid var(--line); border-radius: 9px; padding: 0 7px; font-size: 11px; }
.body { overflow-wrap: anywhere; }
.body p { margin: 0 0 3px; min-height: 1em; }
.body .quote { border-left: 3px solid var(--line); padding-left: 8px; color: var(--mut); }
.spoiler { background: var(--mut); color: transparent; border-radius: 3px; cursor: pointer; }
.spoiler > * { visibility: hidden; } .spoiler.open > * { visibility: visible; }
.spoiler.open { background: var(--bg2); color: inherit; }
code { background: var(--bg2); padding: 0 4px; border-radius: 3px; }
.title { font-weight: 600; }
.media { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0; }
.media img { display: block; max-height: 150px; max-width: 100%; border-radius: 4px; border: 1px solid var(--line); cursor: zoom-in; }
.media img.sized { width: var(--small); height: auto; max-height: none; }
.media img.big { max-height: none; cursor: zoom-out; }
.media img.sized.big { width: var(--full); }
.acts { display: flex; gap: 14px; align-items: center; font-size: 12px; color: var(--mut); padding: 1px 0 3px; }
.acts button:hover:not(:disabled) { color: var(--fg); }
.vote { font-weight: 600; } .vote.on { color: var(--up); }
.folded > .main > .body, .folded > .main > .acts, .folded > .main > .reply, .folded > .main > .kids, .folded > .main > .more { display: none; }
.folded .ava { opacity: .4; }
.more { color: var(--link); font-size: 12px; padding: 3px 0; }
.reply { margin: 5px 0; }
.foot { text-align: center; padding: 8px 14px 14px; }
.empty { color: var(--mut); text-align: center; padding: 24px 0; }
`;
