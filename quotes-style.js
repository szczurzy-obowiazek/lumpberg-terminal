globalThis.WGC_QUOTES_CSS = `
:host { all: initial; display: block; container-type: inline-size; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.q { --bg:#222225; --tile:#2b2b2f; --line:#3d3d43; --fg:#e4e4e6; --mut:#9a9aa2; --up:#3ecf6a; --down:#ff6b64; --acc:#ff6a3d;
  display: flex; flex-direction: column; gap: 4px; min-height: 146px; padding: 5px 5px 3px;
  background: var(--bg); color: var(--fg); font: 13px/1.25 "Open Sans", system-ui, sans-serif; font-variant-numeric: tabular-nums; }
.q.banner { aspect-ratio: 1260 / 199; }
.q.light { --bg:#fff; --tile:#f2f3f5; --line:#d5d6db; --fg:#222226; --mut:#64646c; --up:#157a33; --down:#c4281f; --acc:#d9481c; }
button, input { font: inherit; color: inherit; }
button { background: none; border: 0; padding: 0; cursor: pointer; }
button:disabled { opacity: .35; cursor: default; }
:focus-visible { outline: 2px solid #6aa9ff; outline-offset: -1px; }
.grid { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(var(--cols, 6), minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 4px; }
.q:not(.banner) .grid { flex: none; grid-auto-rows: 62px; }
.tile { position: relative; min-width: 0; min-height: 0; background: var(--tile); border-radius: 4px; }
.tile:hover { box-shadow: inset 0 0 0 1px var(--mut); } .tile.open { box-shadow: inset 0 0 0 2px var(--acc); }
.in { position: absolute; inset: 0; display: flex; flex-direction: column; padding: 4px 8px 4px; }
.hit { position: absolute; inset: 0; width: 100%; border-radius: 4px; }
.tools { position: absolute; inset: auto 2px 2px; display: none; justify-content: center; gap: 4px; padding: 3px; background: var(--tile); border-radius: 0 0 4px 4px; }
.edit .tools { display: flex; }
.tools button { width: 28px; height: 22px; border: 1px solid var(--line); border-radius: 4px; background: var(--bg); line-height: 1; }
.tools button:hover:not(:disabled) { border-color: var(--mut); }
.r { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; white-space: nowrap; }
.r b { font-size: 14px; overflow: hidden; text-overflow: ellipsis; } .p { font-weight: 600; }
.sub { font-size: 12px; color: var(--mut); }
.fl { animation: fl 1s ease-in; } .flu { --f: var(--up); } .fld { --f: var(--down); }
@keyframes fl { from { color: var(--f); } }
@media (prefers-reduced-motion: reduce) { .fl { animation: none; } }
.u { color: var(--up); } .d { color: var(--down); }
svg { display: block; overflow: visible; }
.mini { flex: 1; min-height: 0; width: 100%; margin-top: 2px; }
.ln { fill: none; stroke-width: 1.5; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.su { stroke: var(--up); } .sd { stroke: var(--down); } .sn { stroke: var(--mut); }
.wick { fill: none; stroke-width: 1; vector-effect: non-scaling-stroke; }
.fu { fill: var(--up); } .fd { fill: var(--down); }
.prev { stroke: var(--mut); stroke-dasharray: 2 3; opacity: .7; vector-effect: non-scaling-stroke; }
.folio { min-height: 0; margin-top: 8px; padding-bottom: 5px; }
.fh { display: flex; align-items: center; gap: 6px; font-size: 11px; line-height: 16px; color: var(--mut); padding: 1px 3px; } .fh span { flex: 1; font-size: 13px; font-weight: 600; color: var(--fg); }
.tog[aria-pressed=true] { background: var(--line); color: var(--fg); }
.q.tape.folio { margin-top: 2px; } .q.tape .fh { order: 1; padding-top: 6px; } .q.tape .fh span { display: none; } .q.tape.folio .editor { order: 2; }
.pf { background: var(--tile); border-radius: 4px; padding: 8px 10px 4px; }
.sum { display: flex; align-items: baseline; gap: 4px 14px; flex-wrap: wrap; } .tot { font-size: 22px; font-weight: 700; } .sum .gap { flex: 1; } .sum .btn, .sum .seg button { font-size: 12px; line-height: 20px; } .sum .more { display: none; }
.note { color: var(--mut); margin: 6px 0; }
.pf table { width: 100%; border-collapse: collapse; margin-top: 6px; } .pf th { font-size: 11px; font-weight: 400; color: var(--mut); text-align: right; padding: 2px 6px; } .pf th:first-child, .pf td:first-child { text-align: left; padding-left: 4px; }
.pf td { text-align: right; padding: 5px 6px; border-top: 1px solid var(--line); vertical-align: top; white-space: nowrap; } .pf td:first-child { white-space: normal; }
.pf .sub { font-size: 11px; } .pf .sub.u { color: var(--up); } .pf .sub.d { color: var(--down); } .pf td.u .sub { color: var(--up); } .pf td.d .sub { color: var(--down); }
.nmb { font-weight: 700; } .nmb:hover { text-decoration: underline; } .pf tr.open td:first-child { box-shadow: inset 3px 0 0 var(--acc); }
.form { display: flex; gap: 5px; margin: 4px 0 2px; } .form input { width: 92px; min-width: 0; padding: 3px 6px; background: var(--bg); border: 1px solid var(--line); border-radius: 4px; } .form input[aria-invalid=true] { border-color: var(--down); } .form input::placeholder { color: var(--mut); }
.q.tape .pf { flex: 1 1 0; min-width: 0; padding: 3px 8px; } .q.tape .tot { font-size: 16px; } .q.tape .sum .more { display: inline-block; } .q.tape .pf:not(.show):not(.editing) table { display: none; }
@container (max-width: 560px) { .pf td, .pf th { padding-left: 3px; padding-right: 3px; font-size: 12px; } .pf .tot { font-size: 19px; } .form { flex-wrap: wrap; } .form input { width: 78px; } }
.foot { display: flex; align-items: center; gap: 6px; font-size: 11px; line-height: 16px; color: var(--mut); padding: 0 3px; }
.foot .st { flex: 1; text-align: right; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.seg { display: inline-flex; border: 1px solid var(--line); border-radius: 4px; overflow: hidden; }
.seg button, .btn { padding: 0 8px; color: var(--mut); } .seg button:hover, .btn:hover { color: var(--fg); }
.seg button[aria-pressed=true] { background: var(--line); color: var(--fg); }
.btn { border: 1px solid var(--line); border-radius: 4px; }
.panel, .editor { background: var(--tile); border-radius: 4px; padding: 8px 10px; }
.ph { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ph h2 { font-size: 16px; line-height: 1.3; margin: 0; } .ph .nm { color: var(--mut); flex: 1; min-width: 80px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ph .big { font-size: 16px; font-weight: 600; } .ph .aft { font-size: 12px; font-weight: 400; } .ph .seg button { padding: 2px 9px; } .ph .btn { padding: 2px 9px; text-decoration: none; }
.ri { display: flex; align-items: center; justify-content: space-between; gap: 4px 12px; flex-wrap: wrap; margin: 5px 0 4px; }
.steps { display: flex; align-items: center; gap: 7px; margin-left: auto; color: var(--mut); font-size: 12px; }
.read { color: var(--mut); font-size: 12px; min-height: 16px; } .read strong { color: var(--fg); font-weight: 600; }
.plot { position: relative; height: 290px; touch-action: pan-y; } .plot.wait { opacity: .45; }
.plot svg { width: 100%; height: 100%; cursor: crosshair; user-select: none; } .plot.zoomed { touch-action: none; } .plot.drag svg { cursor: grabbing; }
.zr { font-size: 12px; line-height: 16px; margin-left: auto; } .zr:not([hidden]) + .steps { margin-left: 0; }
.plot text { fill: var(--mut); font-size: 11px; } .gr { stroke: var(--line); stroke-width: 1; }
.cross { stroke: var(--fg); stroke-width: 1; opacity: .6; }
.tag text { fill: var(--bg); font-weight: 600; }
.msg { position: absolute; inset: 0; display: grid; place-items: center; color: var(--mut); pointer-events: none; }
.editor .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.editor input { flex: 1; min-width: 180px; padding: 6px 9px; background: var(--bg); border: 1px solid var(--line); border-radius: 4px; }
.editor input::placeholder { color: var(--mut); }
.editor .btn { padding: 5px 11px; } .found { margin-top: 6px; color: var(--mut); }
.found button { display: flex; gap: 10px; width: 100%; padding: 5px 8px; text-align: left; border-radius: 4px; color: var(--fg); }
.found button:hover:not(:disabled) { background: var(--bg); } .found b { min-width: 90px; } .found span { color: var(--mut); } .found .nm { flex: 1; color: var(--fg); }
.q.side { min-height: 0; } .q.side .grid { grid-template-columns: repeat(var(--side, 3), minmax(0, 1fr)); grid-auto-rows: 66px; }
.q.side .lt { display: none; } .q.side .ph { gap: 8px; } .q.side .ph .nm { min-width: 0; }
/* Kolumna z portfelem: wykres zawsze widoczny, długa lista pozycji przewija się w swoim oknie. */
.q.side.slim .grid { grid-auto-rows: 54px; } .q.side.slim .plot { height: clamp(190px, 27vh, 290px); }
.wrap.side { display: flex; flex-direction: column; max-height: calc(100vh - 60px); } .wrap.side > .q { flex: none; }
.wrap.side > .folio { flex: 0 1 auto; min-height: 150px; overflow-y: auto; scrollbar-width: thin; }
.q.tape { min-height: 0; flex-direction: row; flex-wrap: wrap; align-items: start; box-shadow: 0 3px 8px rgba(0,0,0,.35); }
.q.tape .grid { flex: 1 1 0; min-width: 0; grid-template-columns: repeat(auto-fill, minmax(158px, 1fr)); grid-auto-rows: 26px; gap: 3px; }
.q.tape .in { flex-direction: row; align-items: center; justify-content: space-between; gap: 5px; padding: 0 7px; font-size: 12px; }
.q.tape .in .r { display: contents; } .q.tape .in b { font-size: 12px; } .q.tape .in .sub span { order: 1; flex: none; } .q.tape .in .p { order: 2; flex: none; } .q.tape .in .sub span + span, .q.tape .mini, .q.tape .ar { display: none; }
.q.tape.edit .grid { grid-auto-rows: 54px; } .q.tape.edit .in { bottom: 28px; }
.q.tape .foot { flex: none; width: 196px; flex-wrap: wrap; gap: 4px 6px; padding: 3px 2px; } .q.tape .st { display: none; }
.q.tape .panel, .q.tape .editor { order: 1; flex: 1 0 100%; }
@container (max-width: 700px) { .q.banner { aspect-ratio: auto; } .q:not(.tape) .grid { flex: none; grid-template-columns: repeat(var(--side, 3), minmax(0, 1fr)); grid-auto-rows: 62px; } }
`;
