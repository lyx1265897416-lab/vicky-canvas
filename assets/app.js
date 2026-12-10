/* Vicky 调图工具 · 编辑页（edit.html?p=<项目 id>）
   读 projects/<id>/config.json；坐标一律按「该尺寸全分辨率画框」的像素记（x, y = 层左上角，s = 相对原大小的缩放）。
   结构：配置 → 状态（pos / 历史 / 视图）→ 绘制（单张 canvas，视图变换）→ 交互（指针 / 双指 / 滚轮 / 键盘）→ 面板 → 确认保存。 */
'use strict';
(async () => {
const $ = s => document.querySelector(s);
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const k in attrs) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e[k] = attrs[k]; else if (k === 'html') e.innerHTML = attrs[k]; else e.setAttribute(k, attrs[k]); } for (const c of kids) if (c != null) e.append(c); return e; };
const clone = o => JSON.parse(JSON.stringify(o));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r3 = v => Math.round(v * 1000) / 1000;
const Q = new URLSearchParams(location.search);
const PID = Q.get('p') || '';
const SELFTEST = Q.get('selftest') === '1';
const ICON = {
  eye: '<svg class="i" viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>',
  eyeoff: '<svg class="i" viewBox="0 0 24 24"><path d="M4 4l16 16"/><path d="M9.6 6A9.6 9.6 0 0112 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 01-2.6 3.3M6.4 7.6A16 16 0 002.5 12S6 18.5 12 18.5a9 9 0 004-.9"/></svg>',
  lock: '<svg class="i" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>',
  unlock: '<svg class="i" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 017.6-1.7"/></svg>',
  img: '<svg class="i" viewBox="0 0 24 24" style="width:15px;height:15px"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 16l5-5 4 4 2-2 5 5"/></svg>',
  txt: '<svg class="i" viewBox="0 0 24 24" style="width:15px;height:15px"><path d="M5 6h14M12 6v13"/></svg>',
  base: '<svg class="i" viewBox="0 0 24 24" style="width:15px;height:15px"><rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M3.5 15l5-4 4 3 3-2 5 4"/></svg>',
  link: '<svg class="i" viewBox="0 0 24 24" style="width:15px;height:15px"><path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/></svg>',
  up: '<svg class="i" viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>', down: '<svg class="i" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  left: '<svg class="i" viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>', right: '<svg class="i" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  check: '✓',
  trash: '<svg class="i" viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>',
  cut: '<svg class="i" viewBox="0 0 24 24"><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/><path d="M8.3 15.7L17 4M15.7 15.7L7 4"/></svg>',
  sun: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>',
  moon: '<svg class="i" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/></svg>',
};
// 画布上的颜色随深浅主题换（选中框、标签、参考框在浅色背景上也要看得清）
const PALS = {
  dark: { frame: 'rgba(255,255,255,.14)', label: 'rgba(236,235,232,.55)', sel: '#e7b45a', base: '#5fcfe3', hover: 'rgba(231,180,90,.55)', halo: 'rgba(0,0,0,.5)', snap: '#ff4fd8', knob: '#141210', empty: 'rgba(255,255,255,.04)' },
  light: { frame: 'rgba(0,0,0,.2)', label: 'rgba(28,28,30,.62)', sel: '#c98a12', base: '#0a93ad', hover: 'rgba(201,138,18,.65)', halo: 'rgba(255,255,255,.9)', snap: '#e0169f', knob: '#ffffff', empty: 'rgba(0,0,0,.05)' },
};
const TH = window.VCTheme || { current: () => 'dark', mode: () => 'auto', set() {}, onChange() {}, label: () => '' };
let PAL = PALS[TH.current()] || PALS.dark;
const OWNER = window.VCOwner || { is: () => false, headers: h => h || {} };   // 本人 / 访客（assets/owner.js）

// ───────── 配置 ─────────
if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(PID)) { location.replace('./'); return; }
const ROOT = `projects/${PID}/`;
let C, SITE = {};
try {
  const r = await fetch(ROOT + 'config.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  C = await r.json();
} catch (e) { $('#loading').textContent = `打不开项目「${PID}」：${e.message}`; return; }
fetch('site.json', { cache: 'no-cache' }).then(r => r.json()).then(j => { SITE = j; lastConfirm(); }).catch(() => {});
const SZ = Object.fromEntries(C.sizes.map(s => [s.id, s]));
const IT = Object.fromEntries(C.items.map(it => [it.id, it]));
const ITEMS = C.items.map(it => it.id);
for (const it of C.items) {
  it.L = Object.fromEntries(it.layers.map(l => [l.id, l]));
  it.baseId = (it.layers.find(l => l.type === 'base') || {}).id;
  it.sizes = C.sizes.map(s => s.id).filter(z => it.defaults[z]);
}
const itemLabel = C.itemLabel || '条目';
document.title = (C.name || PID) + ' · 调图';
$('#pname').textContent = C.name || PID;
$('#items-h').textContent = itemLabel;
if (SELFTEST) $('#stbadge').append(h('span', { class: 'badge' }, '自测模式'));
const DEF = Object.fromEntries(C.items.map(it => [it.id, clone(it.defaults)]));
function hashStr(s) { let a = 5381; for (let i = 0; i < s.length; i++) a = (a * 33 ^ s.charCodeAt(i)) >>> 0; return a.toString(36); }
const REV = C.rev || hashStr(JSON.stringify(DEF));
const LSK = `vcanvas:${PID}:${REV}`;

// ───────── 抠图加进来的图层：图片存在这台设备的 IndexedDB（vcanvas/layers），位置跟别的层一样存 localStorage；确认时图片先传到电脑 ─────────
let udbP = null;
const idb = () => udbP || (udbP = new Promise((ok, no) => { const r = indexedDB.open('vcanvas', 1); r.onupgradeneeded = () => r.result.createObjectStore('layers', { keyPath: 'key' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const udbReq = (mode, fn) => idb().then(db => new Promise((ok, no) => { const t = db.transaction('layers', mode), rq = fn(t.objectStore('layers')); t.oncomplete = () => ok(rq && rq.result); t.onerror = () => no(t.error || new Error('存不进浏览器（空间不够？）')); }));
const udbAll = () => udbReq('readonly', o => o.getAll()).then(a => (a || []).filter(r => r.pid === PID)).catch(() => []);
async function shaHex(blob) { const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join(''); }
function placeFor(z, w, hh) {   // 新加的抠图层：放在画框中间，宽不超过 80%、高不超过 70%
  const S = SZ[z], s = Math.min(1, S.w * 0.8 / w, S.h * 0.7 / hh);
  return { x: Math.round((S.w - w * s) / 2), y: Math.round((S.h - hh * s) / 2), s: r3(s), r: 0, o: 1 };
}
function mountUser(rec) {
  const I = IT[rec.item]; if (!I || I.L[rec.id]) return false;
  const l = { id: rec.id, type: 'image', label: rec.label, src: URL.createObjectURL(rec.blob), w: rec.w, h: rec.h, gb: rec.gb || [0, 0, rec.w, rec.h], adjust: ['x', 'y', 's', 'r', 'o'], scale: [0.05, 8], user: rec };
  I.layers.push(l); I.L[l.id] = l;
  for (const z of I.sizes) { const q = rec.place[z] || placeFor(z, rec.w, rec.h); I.defaults[z][l.id] = clone(q); DEF[I.id][z][l.id] = clone(q); }
  return true;
}
for (const rec of await udbAll()) mountUser(rec);
const userLayers = () => C.items.flatMap(I => I.layers.filter(l => l.user));

// ───────── 状态 ─────────
let pos = clone(DEF);
const ui = { item: ITEMS[0], size: null, variant: null, sel: null, hidden: {}, locked: {}, freeX: {}, cmp: 'off', cmpT: null,
  guides: true, snap: true, outside: true, strip: true };
function restore() {
  try {
    const sv = JSON.parse(localStorage.getItem(LSK) || 'null');
    if (!sv) return;
    mergePos(sv.pos || {});
    for (const k of ['hidden', 'locked', 'freeX']) if (sv[k]) ui[k] = sv[k];
    for (const k of ['guides', 'snap', 'outside', 'strip']) if (typeof sv[k] === 'boolean') ui[k] = sv[k];
    if (sv.item && IT[sv.item]) ui.item = sv.item;
    if (sv.size) ui.size = sv.size;
  } catch (e) {}
}
function mergePos(p) {
  let n = 0;
  for (const i in p) for (const z in p[i]) for (const l in p[i][z]) {
    const cur = pos[i] && pos[i][z] && pos[i][z][l], q = p[i][z][l];
    if (!cur || !q || typeof q !== 'object') continue;
    for (const k of ['x', 'y', 's', 'r', 'o']) if (typeof q[k] === 'number' && isFinite(q[k])) cur[k] = q[k];
    if (typeof q.t === 'string') cur.t = q.t;
    n++;
  }
  return n;
}
let saveT = 0;
function persist() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { localStorage.setItem(LSK, JSON.stringify({ pos, hidden: ui.hidden, locked: ui.locked, freeX: ui.freeX, guides: ui.guides, snap: ui.snap, outside: ui.outside, strip: ui.strip, item: ui.item, size: ui.size })); } catch (e) {} }, 150);
}
restore();
const it = () => IT[ui.item];
function fixCtx() {
  const I = it();
  if (!I.sizes.includes(ui.size)) ui.size = I.sizes.includes('c11') ? 'c11' : I.sizes[0];
  const vs = normals(I, ui.size);
  if (!vs.find(v => v.id === ui.variant)) ui.variant = vs[0] && vs[0].id;
  const ct = cmpTargets(I, ui.size);
  if (!ct.find(t => t.id === ui.cmpT)) ui.cmpT = ct[0] && ct[0].id;
  if (ui.sel && !(I.L[ui.sel] && has(I, ui.size, I.L[ui.sel]))) ui.sel = null;
}
const normals = (I, z) => (I.bases[z] ? I.bases[z].variants : []).filter(v => !v.compare);
function cmpTargets(I, z) {
  const t = (I.bases[z] ? I.bases[z].variants : []).filter(v => v.compare).map(v => ({ id: 'v:' + v.id, label: v.label }));
  t.push({ id: 'default', label: '默认位置' });
  return t;
}
const lkey = (I, l) => I.id + '/' + l.id;
const has = (I, z, l) => l.follow ? !!(l.srcBySize || {})[z] && !!I.defaults[z] : !!(I.defaults[z] && I.defaults[z][l.id]);
const isHidden = (I, l) => !!ui.hidden[lkey(I, l)];
const isLocked = (I, l) => !!l.follow || !!ui.locked[lkey(I, l)];
const adj = l => l.type === 'base' ? ['x', 'y', 's'] : (l.adjust || ['x', 'y', 's']);
const getQ = (I, z, l, P = pos) => P[I.id][z][l.follow ? I.baseId : l.id];
const changed = (i, z, l) => JSON.stringify(l ? pos[i][z][l] : pos[i][z]) !== JSON.stringify(l ? DEF[i][z][l] : DEF[i][z]);
const changedItem = i => IT[i].sizes.some(z => changed(i, z));

// 历史（撤销 / 重做）：整份 pos 快照，带改动发生的位置，撤销时跳回那里
const HS = { st: [{ s: JSON.stringify(pos), at: null }], i: 0, tag: null, t: 0 };
function commit(tag) {
  const s = JSON.stringify(pos);
  if (s === HS.st[HS.i].s) return;
  const at = { item: ui.item, size: ui.size, sel: ui.sel };
  if (tag && tag === HS.tag && Date.now() - HS.t < 900 && HS.i > 0 && HS.i === HS.st.length - 1) HS.st[HS.i] = { s, at };
  else { HS.st.splice(HS.i + 1); HS.st.push({ s, at }); if (HS.st.length > 300) HS.st.shift(); HS.i = HS.st.length - 1; }
  HS.tag = tag; HS.t = Date.now();
  persist(); refresh();
}
function travel(d) {
  const j = HS.i + d;
  if (j < 0 || j >= HS.st.length) return;
  const at = (d < 0 ? HS.st[HS.i] : HS.st[j]).at;
  HS.i = j; HS.tag = null; pos = JSON.parse(HS.st[j].s);
  if (at) { const moved = at.item !== ui.item || at.size !== ui.size; ui.item = at.item; ui.size = at.size; ui.sel = at.sel; fixCtx(); if (moved) fit(); }
  toast(d < 0 ? '已撤销' : '已重做');
  persist(); refresh();
}

async function addUserLayer(blob, meta) {
  const I = it(), sha = await shaHex(blob), id = 'u-' + sha.slice(0, 8) + Date.now().toString(36).slice(-4);
  const rec = { key: PID + '/' + id, pid: PID, id, item: I.id, label: meta.label || '抠图', w: meta.w, h: meta.h, gb: [0, 0, meta.w, meta.h], blob, sha: sha.slice(0, 16), place: {}, created: Date.now() };
  for (const z of I.sizes) rec.place[z] = placeFor(z, rec.w, rec.h);
  await udbReq('readwrite', o => o.put(rec));
  mountUser(rec);
  for (const z of I.sizes) pos[I.id][z][id] = clone(rec.place[z]);
  for (const st of HS.st) { const P = JSON.parse(st.s); for (const z of I.sizes) if (P[I.id] && P[I.id][z]) P[I.id][z][id] = clone(rec.place[z]); st.s = JSON.stringify(P); }   // 撤销不会把新层弄丢
  ui.sel = id; persist(); refresh(); ovDirty(true);
  toast(`已加到「${I.name || I.id}」的所有尺寸 · 拖动调位置`, 'ok');
  return id;
}
function removeUserLayer(l) {
  ask('删掉这张抠图？', '从这个项目的画布里拿掉（图片只存在这台设备上，删了找不回；已经确认存给 Claude 的版本不受影响）。', '删除', async () => {
    const I = IT[l.user.item];
    I.layers = I.layers.filter(x => x !== l); delete I.L[l.id];
    for (const z of I.sizes) { delete I.defaults[z][l.id]; delete DEF[I.id][z][l.id]; delete pos[I.id][z][l.id]; }
    for (const st of HS.st) { const P = JSON.parse(st.s); for (const z of I.sizes) if (P[I.id] && P[I.id][z]) delete P[I.id][z][l.id]; st.s = JSON.stringify(P); }
    if (ui.sel === l.id) ui.sel = null;
    try { await udbReq('readwrite', o => o.delete(l.user.key)); } catch (e) {}
    URL.revokeObjectURL(l.src); persist(); refresh(); ovDirty(true); toast('已删掉');
  });
}
const imgURL = src => /^(blob|data):/.test(src) ? src : new URL(ROOT + src, location.href).href;
let cutMod = null;
async function openCut() {
  try { cutMod = cutMod || await import(($('#cutjs') || {}).href || './assets/cutout.js'); }
  catch (e) { toast('抠图模块没加载上，刷新再试', 'warn'); return; }
  const I = it(), z = ui.size, l = ui.sel && I.L[ui.sel], srcs = [];
  if (l && l.type === 'image' && !l.follow) srcs.push({ url: imgURL(l.src), label: '用选中的层', name: `${I.id}-${l.label || l.id}` });
  const v = curOpts(I, z).variant; if (v && v.src) srcs.push({ url: imgURL(v.src), label: '用当前底图', name: `${I.id}-底图` });
  closeMenu(); closeSheets();
  cutMod.openCutout({ toast, gateway, sources: srcs, addLayer: addUserLayer });
}

// ───────── 图片 / 文字 ─────────
const IM = {};
function img(src) {
  if (!src) return null;
  let e = IM[src];
  if (!e) { e = IM[src] = new Image(); e.decoding = 'async'; e.onload = () => { req(); ovDirty(); }; e.src = /^(blob|data):/.test(src) ? src : ROOT + src; }
  return e.complete && e.naturalWidth ? e : null;
}
function preload(I) { for (const z of I.sizes) { for (const v of I.bases[z].variants) img(v.src); } for (const l of I.layers) { img(l.src); for (const s of Object.values(l.srcBySize || {})) img(s); } }
const mctx = document.createElement('canvas').getContext('2d');
const tfont = l => `${l.italic ? 'italic ' : ''}${l.weight || 600} ${l.size || 72}px ${l.font || '-apple-system, "PingFang SC", sans-serif'}`;
const ttext = (l, q) => (q && typeof q.t === 'string') ? q.t : (l.text || '');
function tdims(l, q) {
  const t = ttext(l, q), lines = t.split('\n'), sz = l.size || 72;
  mctx.font = tfont(l); if ('letterSpacing' in mctx) mctx.letterSpacing = (l.letterSpacing || 0) + 'px';
  const w = Math.max(1, ...lines.map(s => mctx.measureText(s).width));
  return [Math.ceil(w), Math.ceil(lines.length * sz * (l.lineHeight || 1.2))];
}
function dims(I, z, l, q) {
  if (l.type === 'base' || l.follow) return [I.bases[z].w, I.bases[z].h];
  if (l.type === 'text') return tdims(l, q);
  return [l.w, l.h];
}
// 层的可见轮廓（字形框）在画框里的四个角
function corners(I, z, l, q) {
  const [w, hh] = dims(I, z, l, q), s = q.s == null ? 1 : q.s, g = (l.type === 'image' && l.gb) || [0, 0, w, hh];
  const pts = [[g[0], g[1]], [g[2], g[1]], [g[2], g[3]], [g[0], g[3]]].map(([a, b]) => [a * s, b * s]);
  const r = (q.r || 0) * Math.PI / 180;
  if (!r) return pts.map(([a, b]) => [q.x + a, q.y + b]);
  const cx = w * s / 2, cy = hh * s / 2, c = Math.cos(r), sn = Math.sin(r);
  return pts.map(([a, b]) => [q.x + cx + (a - cx) * c - (b - cy) * sn, q.y + cy + (a - cx) * sn + (b - cy) * c]);
}
function bbox(pts) { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
function center(I, z, l, q) { const b = bbox(corners(I, z, l, q)); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; }
function inside(I, z, l, q, x, y, pad) {   // 点是否在层的字形框里（考虑旋转）
  const [w, hh] = dims(I, z, l, q), s = q.s == null ? 1 : q.s, g = (l.type === 'image' && l.gb) || [0, 0, w, hh];
  let lx = x - q.x, ly = y - q.y;
  const r = (q.r || 0) * Math.PI / 180;
  if (r) { const cx = w * s / 2, cy = hh * s / 2, c = Math.cos(-r), sn = Math.sin(-r), dx = lx - cx, dy = ly - cy; lx = cx + dx * c - dy * sn; ly = cy + dx * sn + dy * c; }
  return lx >= g[0] * s - pad && lx <= g[2] * s + pad && ly >= g[1] * s - pad && ly <= g[3] * s + pad;
}

// ───────── 绘制 ─────────
function drawLayer(x, I, z, l, q, src) {
  const [w, hh] = dims(I, z, l, q), s = q.s == null ? 1 : q.s, r = q.r || 0, o = q.o == null ? 1 : q.o;
  x.save(); x.globalAlpha *= o;
  if (r) { x.translate(q.x + w * s / 2, q.y + hh * s / 2); x.rotate(r * Math.PI / 180); x.translate(-w * s / 2, -hh * s / 2); } else x.translate(q.x, q.y);
  if (l.type === 'text') {
    x.scale(s, s); x.font = tfont(l); if ('letterSpacing' in x) x.letterSpacing = (l.letterSpacing || 0) + 'px';
    x.textBaseline = 'top'; x.fillStyle = l.color || '#fff'; x.textAlign = l.align || 'left';
    if (l.shadow) { x.shadowColor = l.shadow.color || 'rgba(0,0,0,.5)'; x.shadowBlur = l.shadow.blur || 12; x.shadowOffsetY = l.shadow.y || 2; }
    const ax = l.align === 'center' ? w / 2 : l.align === 'right' ? w : 0, lh = (l.size || 72) * (l.lineHeight || 1.2);
    ttext(l, q).split('\n').forEach((t, k) => x.fillText(t, ax, k * lh + (lh - (l.size || 72)) / 2));
  } else {
    const im = img(src);
    if (im) x.drawImage(im, 0, 0, w * s, hh * s);
    else { pending++; x.fillStyle = PAL.empty; x.fillRect(0, 0, w * s, hh * s); }
  }
  x.restore();
}
// o: {P 位置, variant 底图, baseOnly 只画底图, hide 遵守隐藏}
function drawScene(x, I, z, o) {
  for (const l of I.layers) {
    if (!has(I, z, l)) continue;
    if (o.hide !== false && isHidden(I, l)) continue;
    if (o.baseOnly && l.type !== 'base') continue;
    const src = l.type === 'base' ? (o.variant && o.variant.src) : l.follow ? l.srcBySize[z] : l.src;
    drawLayer(x, I, z, l, getQ(I, z, l, o.P || pos), src);
  }
}
function curOpts(I, z) { return { P: pos, variant: normals(I, z).find(v => v.id === ui.variant) || normals(I, z)[0] }; }
function cmpOpts(I, z) {
  const t = ui.cmpT || 'default';
  if (t.startsWith('v:')) { const v = I.bases[z].variants.find(v => v.id === t.slice(2)); if (v) return { P: pos, variant: v, baseOnly: v.hideLayers !== false }; }
  return { P: DEF[I.id], variant: curOpts(I, z).variant };
}
const cmpLabel = () => (cmpTargets(it(), ui.size).find(t => t.id === ui.cmpT) || {}).label || '对照';
// 渲染一个尺寸的缩略图（总览、裁切预览用）
function renderThumb(c, I, z, k, o) {
  const S = SZ[z], dpr = Math.min(2, devicePixelRatio || 1);
  c.width = Math.round(S.w * k * dpr); c.height = Math.round(S.h * k * dpr);
  const x = c.getContext('2d'); x.setTransform(k * dpr, 0, 0, k * dpr, 0, 0); x.imageSmoothingQuality = 'high';
  x.fillStyle = '#000'; x.fillRect(0, 0, S.w, S.h); drawScene(x, I, z, o || curOpts(I, z));
}

const stage = $('#stage'), cv = $('#cv'), ctx = cv.getContext('2d');
const view = { z: 1, x: 0, y: 0, fit: true };
let snapLines = [], hover = null, rafId = 0, pending = 0;
function req() { if (!rafId) rafId = requestAnimationFrame(() => { rafId = 0; draw(); }); }
function framesNow() {
  const S = SZ[ui.size], gap = Math.round(S.w * 0.08);
  return ui.cmp === 'side' ? [{ ox: 0, kind: 'cur', label: '当前' }, { ox: S.w + gap, kind: 'cmp', label: '对照 · ' + cmpLabel() }]
    : [{ ox: 0, kind: ui.cmp === 'swap' ? 'cmp' : 'cur', label: ui.cmp === 'swap' ? '对照 · ' + cmpLabel() : '' }];
}
function sceneW() { const f = framesNow(), S = SZ[ui.size]; return f[f.length - 1].ox + S.w; }
function fit() {
  const S = SZ[ui.size], cw = stage.clientWidth, ch = stage.clientHeight, m = cw < 500 ? 14 : 36, top = ui.cmp === 'side' ? 22 : 0;
  const z = Math.max(0.02, Math.min((cw - 2 * m) / sceneW(), (ch - 2 * m - top) / S.h));
  view.z = z; view.x = (cw - sceneW() * z) / 2; view.y = (ch - S.h * z) / 2 + top / 2; view.fit = true; req(); zoomUI();
}
function zoomAt(px, py, f) {
  const z = clamp(view.z * f, 0.03, 8), cx = (px - view.x) / view.z, cy = (py - view.y) / view.z;
  view.z = z; view.x = px - cx * z; view.y = py - cy * z; view.fit = false; req(); zoomUI();
}
function zoomTo(z) { const cw = stage.clientWidth, ch = stage.clientHeight; zoomAt(cw / 2, ch / 2, z / view.z); }
function zoomUI() { $('#zval').textContent = Math.round(view.z * 100) + '%'; }
const TONE = { safe: 'rgba(120,255,200,.85)', danger: 'rgba(255,90,80,.9)', ref: 'rgba(160,200,255,.6)', guide: 'rgba(255,255,255,.45)' };
function drawGuides(x, S, z) {
  const px = 1 / view.z, fs = 11 * px;
  x.save(); x.font = `${fs}px -apple-system, sans-serif`; x.lineWidth = 1.25 * px;
  for (const g of S.guides || []) {
    const col = TONE[g.tone || (g.type === 'rect' ? 'danger' : 'guide')] || TONE.guide;
    x.strokeStyle = col; x.fillStyle = col; x.setLineDash([]);
    if (g.type === 'hline' || g.type === 'vline') {
      x.setLineDash([7 * px, 5 * px]); x.beginPath();
      if (g.type === 'hline') { x.moveTo(0, g.at * S.h); x.lineTo(S.w, g.at * S.h); } else { x.moveTo(g.at * S.w, 0); x.lineTo(g.at * S.w, S.h); }
      x.stroke(); x.setLineDash([]);
      if (g.label) x.fillText(g.label, g.type === 'hline' ? 4 * px : g.at * S.w + 4 * px, g.type === 'hline' ? g.at * S.h - 4 * px : 14 * px);
    } else if (g.type === 'rect') {
      const [a, b, w, hh] = [g.x * S.w, g.y * S.h, g.w * S.w, g.h * S.h];
      if ((g.tone || 'danger') === 'danger') { x.save(); x.globalAlpha = .22; x.fillRect(a, b, w, hh); x.restore(); x.strokeRect(a, b, w, hh); }
      else { x.setLineDash([7 * px, 5 * px]); x.strokeRect(a, b, w, hh); x.setLineDash([]); }
      if (g.label) x.fillText(g.label, a + 5 * px, b + 15 * px);
    } else if (g.type === 'frame') {
      const [a, b, w, hh] = [g.x * S.w, g.y * S.h, g.w * S.w, g.h * S.h], rr = (g.r || 0) * w;
      x.lineWidth = 1 * px; x.beginPath(); x.roundRect ? x.roundRect(a + px, b + px, w - 2 * px, hh - 2 * px, rr) : x.rect(a, b, w, hh); x.stroke();
    }
  }
  if (z && (S.guides || []).some(g => g.type === 'frame')) { x.fillStyle = TONE.ref; x.fillText('细框 = ' + (S.framesLabel || '参考裁切框'), 4 * px, S.h - 6 * px); }
  x.restore();
}
function draw() {
  const dpr = devicePixelRatio || 1, cw = stage.clientWidth, ch = stage.clientHeight;
  if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cw, ch);
  if (!ui.size) return;
  pending = 0;
  const I = it(), z = ui.size, S = SZ[z];
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  for (const f of framesNow()) {
    const o = f.kind === 'cmp' ? cmpOpts(I, z) : curOpts(I, z);
    ctx.save(); ctx.translate(view.x + f.ox * view.z, view.y); ctx.scale(view.z, view.z);
    if (ui.outside && ui.cmp !== 'side') { ctx.save(); ctx.globalAlpha = .17; drawScene(ctx, I, z, o); ctx.restore(); }
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, S.w, S.h); ctx.clip(); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S.w, S.h); drawScene(ctx, I, z, o);
    if (ui.guides) drawGuides(ctx, S, f.ox === 0);
    ctx.restore(); ctx.restore();
    const fx = view.x + f.ox * view.z, fy = view.y, fw = S.w * view.z, fh = S.h * view.z;
    ctx.save(); ctx.strokeStyle = PAL.frame; ctx.lineWidth = 1; ctx.strokeRect(Math.round(fx) - .5, Math.round(fy) - .5, Math.round(fw) + 1, Math.round(fh) + 1);
    ctx.font = '500 11.5px -apple-system, "PingFang SC", sans-serif'; ctx.fillStyle = PAL.label;
    let lab = ui.cmp === 'side' ? f.label : `${S.label}  ${S.w}×${S.h}${f.label ? '  ·  ' + f.label : ''}`;
    while (lab.length > 2 && ctx.measureText(lab).width > fw) lab = lab.slice(0, -2) + '…';
    ctx.fillText(lab, fx, fy - 8); ctx.restore();
  }
  overlay(I, z, S);
  chip();
}
const toS = (x, y) => [view.x + x * view.z, view.y + y * view.z];
const poly = pts => { ctx.beginPath(); pts.forEach((p, k) => k ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.closePath(); };
function tag(x, y, text, bg) {
  ctx.save(); ctx.font = '600 12px -apple-system, "PingFang SC", sans-serif';
  const w = ctx.measureText(text).width + 14, cw = stage.clientWidth, ch = stage.clientHeight;
  x = clamp(x, 4, cw - w - 4); y = clamp(y, 4, ch - 26);
  ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, 21, 5) : ctx.rect(x, y, w, 21); ctx.fill();
  ctx.fillStyle = '#141210'; ctx.fillText(text, x + 7, y + 15); ctx.restore();
}
function handles(I, z, l, q) {   // 选中层的缩放角点 / 旋转钮（屏幕坐标）
  if (!l || l.type === 'base' || isLocked(I, l) || !editable(l)) return [];
  const pts = corners(I, z, l, q).map(p => toS(...p)), out = [];
  if (adj(l).includes('s')) pts.forEach((p, k) => out.push({ kind: 'scale', x: p[0], y: p[1], k }));
  if (adj(l).includes('r')) {
    const mx = (pts[0][0] + pts[1][0]) / 2, my = (pts[0][1] + pts[1][1]) / 2, cx = (pts[0][0] + pts[2][0]) / 2, cy = (pts[0][1] + pts[2][1]) / 2;
    const d = Math.hypot(mx - cx, my - cy) || 1; out.push({ kind: 'rot', x: mx + (mx - cx) / d * 26, y: my + (my - cy) / d * 26, ax: mx, ay: my });
  }
  return out;
}
const editable = l => !(ui.cmp === 'swap' && cmpOpts(it(), ui.size).baseOnly && l.type !== 'base');
function overlay(I, z, S) {
  if (hover && hover !== ui.sel && I.L[hover] && I.L[hover].type !== 'base' && !drag) {
    const l = I.L[hover], pts = corners(I, z, l, getQ(I, z, l)).map(p => toS(...p));
    ctx.save(); poly(pts); ctx.strokeStyle = PAL.halo; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = PAL.hover; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
  }
  const l = ui.sel && I.L[ui.sel];
  if (l && editable(l)) {
    const q = getQ(I, z, l);
    if (l.type === 'base') {
      const [a, b] = toS(0, 0);
      ctx.save(); ctx.strokeStyle = PAL.halo; ctx.lineWidth = 4; ctx.strokeRect(a + 1, b + 1, S.w * view.z - 2, S.h * view.z - 2);
      ctx.strokeStyle = PAL.base; ctx.lineWidth = 2; ctx.strokeRect(a + 1, b + 1, S.w * view.z - 2, S.h * view.z - 2);
      const p = corners(I, z, l, q).map(p => toS(...p)); ctx.setLineDash([5, 4]); poly(p);
      ctx.lineWidth = 3; ctx.strokeStyle = PAL.halo; ctx.stroke(); ctx.lineWidth = 1; ctx.strokeStyle = PAL.base; ctx.stroke(); ctx.restore();
      tag(a + 8, b + 8, `${l.label || '底图'}${isLocked(I, l) ? '（已锁定）' : '  拖动 = 换裁切位置'}`, PAL.base);
    } else {
      const p = corners(I, z, l, q).map(p => toS(...p));
      ctx.save(); ctx.setLineDash([6, 4]); poly(p); ctx.strokeStyle = PAL.halo; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.strokeStyle = PAL.sel; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
      for (const hd of handles(I, z, l, q)) {
        if (hd.kind === 'rot') { ctx.beginPath(); ctx.moveTo(hd.ax, hd.ay); ctx.lineTo(hd.x, hd.y); ctx.stroke(); ctx.beginPath(); ctx.arc(hd.x, hd.y, 5, 0, 7); ctx.fillStyle = PAL.knob; ctx.fill(); ctx.stroke(); }
        else { ctx.fillStyle = '#fff'; ctx.fillRect(hd.x - 4, hd.y - 4, 8, 8); ctx.strokeRect(hd.x - 4, hd.y - 4, 8, 8); }
      }
      ctx.restore();
      const b = bbox(p); tag(b[0], b[1] - 28, (l.label || l.id) + (isLocked(I, l) ? '（已锁定）' : ''), PAL.sel);
    }
  }
  if (snapLines.length) {
    ctx.save();
    for (const s of snapLines) {
      ctx.beginPath();
      if (s.a === 'x') { const [X] = toS(s.v, 0); ctx.moveTo(Math.round(X) + .5, view.y - 20); ctx.lineTo(Math.round(X) + .5, view.y + S.h * view.z + 20); }
      else { const [, Y] = toS(0, s.v); ctx.moveTo(view.x - 20, Math.round(Y) + .5); ctx.lineTo(view.x + S.w * view.z + 20, Math.round(Y) + .5); }
      ctx.strokeStyle = PAL.halo; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = PAL.snap; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.restore();
  }
}
function chip() {
  const I = it(), l = ui.sel && I.L[ui.sel];
  let t = `<span class="num">${Math.round(view.z * 100)}%</span>`;
  if (l) { const q = getQ(I, ui.size, l); t = `<b>${esc(l.label || l.id)}</b> · <span class="num">x ${Math.round(q.x)} · y ${Math.round(q.y)} · ${Math.round((q.s ?? 1) * 1000) / 10}%${q.r ? ' · ' + r3(q.r) + '°' : ''}</span> · ` + t; }
  else t = '点画面选一层；空白处拖动 = 平移 · ' + t;
  if (pending) t = '<b>图片加载中…</b> · ' + t;
  $('#chip').innerHTML = t;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ───────── 约束 / 吸附 ─────────
function clampBase(I, z, q) {
  const S = SZ[z], b = I.bases[z], mn = Math.max(S.w / b.w, S.h / b.h);
  q.s = Math.max(q.s, mn);
  q.x = Math.min(0, Math.max(S.w - b.w * q.s, q.x)); q.y = Math.min(0, Math.max(S.h - b.h * q.s, q.y));
  q.x = Math.round(q.x); q.y = Math.round(q.y);
  if (q.x + b.w * q.s < S.w) q.x = Math.ceil(S.w - b.w * q.s);
  if (q.y + b.h * q.s < S.h) q.y = Math.ceil(S.h - b.h * q.s);
}
const coverOf = (I, l) => l.type === 'base' && l.cover !== false;
function snapTargets(S) {
  const X = [[0, '左边'], [S.w / 2, '中线'], [S.w, '右边']], Y = [[0, '顶边'], [S.h / 2, '中线'], [S.h, '底边']];
  for (const g of S.guides || []) {
    if (g.snap === false) continue;
    if (g.type === 'hline') Y.push([g.at * S.h, g.label]);
    else if (g.type === 'vline') X.push([g.at * S.w, g.label]);
    else if (g.type === 'rect' && g.snap) { X.push([g.x * S.w], [(g.x + g.w) * S.w]); Y.push([g.y * S.h], [(g.y + g.h) * S.h]); }
  }
  return { X, Y };
}
function snap(I, z, l, q, mx, my) {
  snapLines = [];
  const S = SZ[z], T = snapTargets(S), thr = 7 / view.z, b = bbox(corners(I, z, l, q));
  const cand = (pts, tg) => { let best = null; for (const p of pts) for (const [t] of tg) { const d = t - p; if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t }; } return best; };
  if (mx) { const bx = cand([b[0], (b[0] + b[2]) / 2, b[2]], T.X); if (bx) { q.x += bx.d; snapLines.push({ a: 'x', v: bx.t }); } }
  if (my) { const by = cand([b[1], (b[1] + b[3]) / 2, b[3]], T.Y); if (by) { q.y += by.d; snapLines.push({ a: 'y', v: by.t }); } }
}

// ───────── 交互：指针 / 双指 / 滚轮 / 键盘 ─────────
const ptrs = new Map();
let act = null, drag = null, spaceDown = false;
function local(e) { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
const toC = (sx, sy) => [(sx - view.x) / view.z, (sy - view.y) / view.z];
function inFrame(cx, cy) { const S = SZ[ui.size]; return cx >= 0 && cy >= 0 && cx <= S.w && cy <= S.h; }
function hitAt(cx, cy) {
  const I = it(), z = ui.size, pad = 14 / view.z;
  if (!inFrame(cx, cy) && !(ui.sel && I.L[ui.sel] && I.L[ui.sel].type !== 'base' && inside(I, z, I.L[ui.sel], getQ(I, z, I.L[ui.sel]), cx, cy, pad))) {
    const l = [...I.layers].reverse().find(l => l.type !== 'base' && !l.follow && has(I, z, l) && !isHidden(I, l) && !isLocked(I, l) && editable(l) && inside(I, z, l, getQ(I, z, l), cx, cy, pad));
    return l ? l.id : null;
  }
  const l = [...I.layers].reverse().find(l => !l.follow && has(I, z, l) && !isHidden(I, l) && !isLocked(I, l) && editable(l) && (l.type === 'base' || inside(I, z, l, getQ(I, z, l), cx, cy, pad)));
  return l ? l.id : null;
}
function handleAt(sx, sy) {
  const I = it(), l = ui.sel && I.L[ui.sel]; if (!l) return null;
  return handles(I, ui.size, l, getQ(I, ui.size, l)).find(hd => Math.hypot(hd.x - sx, hd.y - sy) <= 12) || null;
}
function select(id) { ui.sel = id; refresh(); }
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  const p = local(e); ptrs.set(e.pointerId, p);
  if (ptrs.size === 2) {   // 双指：缩放 + 平移画布（正在拖的层先收尾）
    if (drag) { if (drag.moved) commit('move'); drag = null; snapLines = []; }
    const [a, b] = [...ptrs.values()];
    act = { type: 'pinch', d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m0: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v0: { ...view } }; return;
  }
  if (ptrs.size > 2) return;
  if (e.button === 1 || spaceDown || (e.button === 0 && e.pointerType === 'mouse' && e.altKey && e.shiftKey)) { act = { type: 'pan', p0: p, v0: { ...view } }; cv.className = 'grabbing'; e.preventDefault(); return; }
  if (e.button !== 0) return;
  const hd = handleAt(...p);
  if (hd) { const I = it(), l = I.L[ui.sel], q = getQ(I, ui.size, l); act = { type: hd.kind, p0: p, q0: { ...q }, c: center(I, ui.size, l, q) }; return; }
  act = { type: 'press', p0: p, c0: toC(...p), hit: hitAt(...toC(...p)), t: Date.now() };
  e.preventDefault();
});
cv.addEventListener('pointermove', e => {
  const p = local(e);
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, p);
  if (!act) { hoverAt(p); return; }
  if (act.type === 'pinch') {
    if (ptrs.size < 2) return;
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v0 = act.v0;
    const z = clamp(v0.z * d / act.d0, 0.03, 8), cx = (act.m0[0] - v0.x) / v0.z, cy = (act.m0[1] - v0.y) / v0.z;
    view.z = z; view.x = m[0] - cx * z; view.y = m[1] - cy * z; view.fit = false; req(); zoomUI(); return;
  }
  if (act.type === 'pan') { view.x = act.v0.x + p[0] - act.p0[0]; view.y = act.v0.y + p[1] - act.p0[1]; view.fit = false; req(); return; }
  const I = it(), z = ui.size;
  if (act.type === 'scale' || act.type === 'rot') {
    const l = I.L[ui.sel], q = getQ(I, z, l), [cx, cy] = toS(...act.c);
    if (act.type === 'scale') {
      const f = Math.hypot(p[0] - cx, p[1] - cy) / (Math.hypot(act.p0[0] - cx, act.p0[1] - cy) || 1);
      setScale(I, z, l, q, act.q0.s * f, act.q0, act.c);
    } else {
      let r = act.q0.r || 0; r += (Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(act.p0[1] - cy, act.p0[0] - cx)) * 180 / Math.PI;
      r = ((r + 540) % 360) - 180; if (e.shiftKey) r = Math.round(r / 15) * 15; q.r = Math.round(r * 10) / 10;
    }
    act.moved = true; req(); propsLive(); return;
  }
  if (act.type === 'press') {
    if (Math.hypot(p[0] - act.p0[0], p[1] - act.p0[1]) < 4) return;
    const sel = ui.sel && I.L[ui.sel];
    const startDrag = id => { const l = I.L[id]; if (isLocked(I, l)) { toast('这一层已锁定'); act = null; return; } ui.sel = id; drag = { id, q0: { ...getQ(I, z, l) }, c0: act.c0, moved: true }; act = { type: 'drag' }; cv.className = 'grabbing'; refresh(); };
    if (sel && editable(sel) && (inFrame(...act.c0) || act.hit === ui.sel)) { startDrag(ui.sel); }
    else if (!sel && act.hit && I.L[act.hit].type !== 'base') { startDrag(act.hit); }
    else { act = { type: 'pan', p0: act.p0, v0: { ...view } }; cv.className = 'grabbing'; }
    if (!act) return;
  }
  if (act.type === 'drag' && drag) {
    const l = I.L[drag.id], q = getQ(I, z, l), c = toC(...p), A = adj(l);
    let dx = c[0] - drag.c0[0], dy = c[1] - drag.c0[1];
    let ax = A.includes('x') && !(l.dragAxis === 'y' && !ui.freeX[lkey(I, l)]), ay = A.includes('y') && l.dragAxis !== 'x';
    if (e.shiftKey && ax && ay) { if (Math.abs(dx) > Math.abs(dy)) ay = false; else ax = false; }
    if (!ax) dx = 0; if (!ay) dy = 0;
    q.x = drag.q0.x + dx; q.y = drag.q0.y + dy;
    if (ui.snap && !(e.altKey || e.metaKey || e.ctrlKey)) snap(I, z, l, q, ax, ay); else snapLines = [];
    if (coverOf(I, l)) clampBase(I, z, q);
    q.x = Math.round(q.x); q.y = Math.round(q.y);
    req(); propsLive(); ovDirty();
  }
});
function endPtr(e) {
  ptrs.delete(e.pointerId);
  if (!act) return;
  if (act.type === 'pinch') { if (ptrs.size < 2) act = null; return; }
  if (act.type === 'press') {   // 轻点：换选；点画框外空白 = 取消选中
    ui.sel = act.hit || null;
    refresh();
  } else if (act.type === 'drag') { drag = null; snapLines = []; commit('move'); }
  else if (act.type === 'scale' || act.type === 'rot') { commit(act.type); }
  act = null; cv.className = spaceDown ? 'grab' : ''; req();
}
cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr);
cv.addEventListener('lostpointercapture', e => { if (ptrs.has(e.pointerId)) endPtr(e); });
function hoverAt(p) {
  if (spaceDown) return;
  const hd = handleAt(...p);
  const c = toC(...p), id = hitAt(...c);
  if (id !== hover) { hover = id; req(); }
  cv.className = hd ? (hd.kind === 'rot' ? 'rot' : 'nwse') : (ui.sel && inFrame(...c)) || (id && id !== it().baseId) ? 'move' : '';
}
cv.addEventListener('pointerleave', () => { if (hover) { hover = null; req(); } });
cv.addEventListener('wheel', e => {
  e.preventDefault(); const p = local(e);
  if (e.ctrlKey || e.metaKey) zoomAt(p[0], p[1], Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0105)));
  else { view.x -= e.deltaX; view.y -= e.deltaY; view.fit = false; req(); }
}, { passive: false });
let gz = null;   // Safari 触控板捏合
stage.addEventListener('gesturestart', e => { e.preventDefault(); gz = view.z; });
stage.addEventListener('gesturechange', e => { e.preventDefault(); if (gz == null) return; const p = local(e); zoomAt(p[0], p[1], gz * e.scale / view.z); });
stage.addEventListener('gestureend', e => { e.preventDefault(); gz = null; });
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => { if (e.target === cv) e.preventDefault(); });

function setScale(I, z, l, q, s, q0, c) {   // 以字形中心（底图以画框中心）缩放
  const [lo, hi] = l.type === 'base' ? [0, 6] : (l.scale || [0.2, 4]);
  s = clamp(s, lo, hi);
  if (l.type === 'base') {
    const S = SZ[z], cx = (S.w / 2 - q.x) / q.s, cy = (S.h / 2 - q.y) / q.s;
    q.s = r3(s); q.x = S.w / 2 - cx * q.s; q.y = S.h / 2 - cy * q.s; clampBase(I, z, q); return;
  }
  const base = q0 || { ...q }, cc = c || center(I, z, l, q);
  const tmp = { ...base, s: r3(s) }, nc = center(I, z, l, tmp);
  q.s = r3(s); q.x = Math.round(base.x + cc[0] - nc[0]); q.y = Math.round(base.y + cc[1] - nc[1]);
}
function nudge(dx, dy) {
  const I = it(), l = ui.sel && I.L[ui.sel];
  if (!l) { toast('先选一层'); return; }
  if (isLocked(I, l)) { toast('这一层已锁定'); return; }
  const q = getQ(I, ui.size, l), A = adj(l);
  if (A.includes('x')) q.x += dx; if (A.includes('y')) q.y += dy;
  if (coverOf(I, l)) clampBase(I, ui.size, q);
  commit('nudge');
}
const typing = e => e.target.closest && e.target.closest('input,textarea,select,[contenteditable]');
window.addEventListener('keydown', e => {
  if (document.getElementById('cut')) return;   // 抠图界面开着时不动画布
  const mod = e.metaKey || e.ctrlKey, k = e.key;
  if (mod && (k === 'z' || k === 'Z')) { if (typing(e)) return; e.preventDefault(); travel(e.shiftKey ? 1 : -1); return; }
  if (mod && (k === 'y' || k === 'Y')) { if (typing(e)) return; e.preventDefault(); travel(1); return; }
  if (typing(e)) { if (k === 'Escape') e.target.blur(); return; }
  if ($('#modal').classList.contains('open')) { if (k === 'Escape') closeModal(); return; }
  if (k === ' ' && !spaceDown) { spaceDown = true; cv.className = 'grab'; e.preventDefault(); return; }
  if (k.startsWith('Arrow')) { e.preventDefault(); const st = e.shiftKey ? 10 : 1; nudge(k === 'ArrowLeft' ? -st : k === 'ArrowRight' ? st : 0, k === 'ArrowUp' ? -st : k === 'ArrowDown' ? st : 0); return; }
  if (k === 'Escape') { closeMenu(); closeSheets(); select(null); return; }
  if (e.shiftKey && (e.code === 'Digit1')) { e.preventDefault(); fit(); return; }
  if (e.shiftKey && (e.code === 'Digit0')) { e.preventDefault(); zoomTo(1); return; }
  if (mod && (k === '=' || k === '+')) { e.preventDefault(); zoomTo(view.z * 1.25); return; }
  if (mod && k === '-') { e.preventDefault(); zoomTo(view.z / 1.25); return; }
  if (mod && k === '0') { e.preventDefault(); fit(); return; }
  if (mod) return;
  if (k === '+' || k === '=') zoomTo(view.z * 1.25);
  else if (k === '-') zoomTo(view.z / 1.25);
  else if (k === 'c' || k === 'C') setCmp(ui.cmp === 'swap' ? 'off' : 'swap');
  else if (k === 'g' || k === 'G') { ui.guides = !ui.guides; persist(); req(); toast(ui.guides ? '参考线：开' : '参考线：关'); }
  else if (k === '[' || k === ']') { const L = it().sizes, j = L.indexOf(ui.size); setSize(L[(j + (k === ']' ? 1 : L.length - 1)) % L.length]); }
  else if (k === 'Tab') { e.preventDefault(); const L = it().layers.filter(l => !l.follow && has(it(), ui.size, l)).map(l => l.id).reverse(), j = L.indexOf(ui.sel); select(L[(j + (e.shiftKey ? L.length - 1 : 1)) % L.length]); }
  else if (k === '?') openHelp();
});
window.addEventListener('keyup', e => { if (e.key === ' ') { spaceDown = false; cv.className = ''; } });
window.addEventListener('blur', () => { spaceDown = false; });

// ───────── 面板 ─────────
function setItem(id) { if (id === ui.item) return; ui.item = id; ui.sel = null; fixCtx(); preload(it()); persist(); refresh(); fit(); ovBuild(); }
function setSize(z) { if (!z || z === ui.size) return; ui.size = z; fixCtx(); persist(); refresh(); fit(); }
function setCmp(m) { ui.cmp = m; if (m !== 'off' && ui.cmpT == null) fixCtx(); refresh(); fit(); if (m === 'swap') toast('对照：' + cmpLabel() + '（C 键切回）'); }
function seg(el, items, cur, fn) {
  el.innerHTML = '';
  for (const [k, t, dot, title] of items) { const b = h('button', { class: k === cur ? 'on' : '', onclick: () => fn(k) }, t); if (title) b.title = title; if (dot) b.append(h('span', { class: 'dot' })); el.append(b); }
}
function refresh() {
  const I = it(), z = ui.size;
  seg($('#sizes'), I.sizes.map(s => [s, SZ[s].label, changed(I.id, s)]), z, setSize);
  const vs = normals(I, z);
  $('#variants').style.display = vs.length > 1 ? '' : 'none';
  if (vs.length > 1) seg($('#variants'), vs.map(v => [v.id, v.label]), ui.variant, k => { ui.variant = k; refresh(); });
  seg($('#cmp-seg'), [['off', '当前'], ['swap', '对照'], ['side', '并排']], ui.cmp, setCmp);
  $('#cmp-m').textContent = ui.cmp === 'off' ? '对照' : ui.cmp === 'swap' ? '对照中' : '并排中';
  $('#cmp-m').style.color = ui.cmp === 'off' ? '' : 'var(--acc)';
  // 条目
  const items = $('#items'); items.innerHTML = '';
  for (const id of ITEMS) items.append(h('div', { class: 'row' + (id === ui.item ? ' on' : ''), onclick: () => setItem(id) }, h('span', { class: 'nm' }, IT[id].name || id), changedItem(id) ? h('span', { class: 'dot', title: '已改' }) : null));
  const isel = $('#item-sel'); isel.innerHTML = '';
  for (const id of ITEMS) isel.append(h('option', { value: id }, (IT[id].name || id) + (changedItem(id) ? ' ·已改' : '')));
  isel.value = ui.item; isel.onchange = () => setItem(isel.value);
  $('#items-sec').style.display = ITEMS.length > 1 ? '' : 'none';
  if (ITEMS.length < 2) isel.style.visibility = 'hidden';
  layersPanel(); props(); msgs(); previews(); histUI(); ovMark(); req();
}
function layersPanel() {
  const I = it(), z = ui.size, box = $('#layers'); box.innerHTML = '';
  for (const l of [...I.layers].reverse()) {
    if (!has(I, z, l)) continue;
    const k = lkey(I, l), hid = isHidden(I, l), lk = isLocked(I, l);
    const row = h('div', { class: 'row' + (l.type === 'base' ? ' base' : '') + (ui.sel === l.id ? ' on' : '') + (hid ? ' off' : '') + (l.follow ? ' fixed' : '') });
    row.append(h('span', { class: 't', html: l.type === 'base' ? ICON.base : l.follow ? ICON.link : l.type === 'text' ? ICON.txt : ICON.img }));
    row.append(h('span', { class: 'nm' }, l.label || l.id));
    if (l.follow) row.append(h('span', { class: 'sub' }, '跟随底图'));
    else if (changed(I.id, z, l.id)) row.append(h('span', { class: 'dot', title: '本尺寸已改' }));
    const eye = h('button', { class: 'b' + (hid ? ' act' : ''), title: hid ? '显示' : '隐藏（只影响预览，不影响确认）', html: hid ? ICON.eyeoff : ICON.eye });
    eye.onclick = ev => { ev.stopPropagation(); if (hid) delete ui.hidden[k]; else { ui.hidden[k] = true; if (ui.sel === l.id) ui.sel = null; } persist(); refresh(); ovDirty(); };
    const lock = h('button', { class: 'b' + (lk ? ' act' : ''), title: l.follow ? '跟随底图，不能单独动' : lk ? '解锁' : '锁定（锁住就拖不动）', html: lk ? ICON.lock : ICON.unlock });
    lock.onclick = ev => { ev.stopPropagation(); if (l.follow) return; if (lk) delete ui.locked[k]; else ui.locked[k] = true; persist(); refresh(); };
    row.append(eye, lock);
    if (l.user) { const del = h('button', { class: 'b', title: '删掉这张抠图', html: ICON.trash }); del.onclick = ev => { ev.stopPropagation(); removeUserLayer(l); }; row.append(del); }
    if (!l.follow) row.onclick = () => { if (hid) { toast('这一层隐藏着，先点眼睛显示'); return; } select(l.id); };
    box.append(row);
  }
}
function fld(label, key, val, unit, { step = 1, dis = false } = {}) {
  const inp = h('input', { type: 'number', inputmode: 'decimal', step: String(step), value: String(val) }); inp.dataset.k = key;
  if (dis) inp.disabled = true;
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
  inp.addEventListener('change', () => applyField(key, parseFloat(inp.value)));
  return h('label', { class: 'fld' + (dis ? ' dis' : '') }, h('i', {}, label), inp, unit ? h('em', {}, unit) : null);
}
function applyField(k, v) {
  const I = it(), l = I.L[ui.sel]; if (!l || !isFinite(v)) { props(); return; }
  if (isLocked(I, l)) { toast('这一层已锁定'); props(); return; }
  const q = getQ(I, ui.size, l);
  if (k === 'x' || k === 'y') { q[k] = Math.round(v); if (coverOf(I, l)) clampBase(I, ui.size, q); }
  else if (k === 's') setScale(I, ui.size, l, q, v / 100);
  else if (k === 'r') q.r = Math.round(clamp(v, -180, 180) * 10) / 10;
  else if (k === 'o') q.o = Math.round(clamp(v, 0, 100)) / 100;
  commit('field:' + k);
}
function props() {
  const I = it(), box = $('#props'), l = ui.sel && I.L[ui.sel];
  box.innerHTML = '';
  if (!l) { box.append(h('div', { class: 'empty' }, '没有选中。点画面里的文字或底图，或者在左边图层里点一层。')); return; }
  const q = getQ(I, ui.size, l), A = adj(l), lk = isLocked(I, l);
  box.append(h('div', { class: 'selname' + (l.type === 'base' ? ' base' : '') }, h('span', { class: 'chipc' }), h('span', {}, l.label || l.id), lk ? h('span', { class: 'sub', style: 'color:var(--mut2);font-weight:400' }, '已锁定') : null));
  const g = h('div', { class: 'props' });
  g.append(fld('X', 'x', Math.round(q.x), 'px', { dis: lk || !A.includes('x') }), fld('Y', 'y', Math.round(q.y), 'px', { dis: lk || !A.includes('y') }));
  if (A.includes('s')) g.append(fld('缩', 's', Math.round(q.s * 1000) / 10, '%', { step: 0.5, dis: lk }));
  if (A.includes('r')) g.append(fld('转', 'r', q.r || 0, '°', { step: 0.5, dis: lk }));
  if (A.includes('o')) g.append(fld('透', 'o', Math.round((q.o == null ? 1 : q.o) * 100), '%', { dis: lk }));
  box.append(g);
  if (A.includes('s') && !lk) {
    const [lo, hi] = l.type === 'base' ? [Math.max(SZ[ui.size].w / I.bases[ui.size].w, SZ[ui.size].h / I.bases[ui.size].h), 2.5] : (l.scale || [0.2, 4]);
    const rg = h('input', { type: 'range', min: String(Math.ceil(lo * 1000) / 10), max: String(Math.floor(hi * 1000) / 10), step: '0.5', value: String(Math.round(q.s * 1000) / 10) });
    rg.oninput = () => { setScale(I, ui.size, l, q, rg.value / 100); propsLive(); req(); ovDirty(); };
    rg.onchange = () => commit('slider');
    box.append(h('div', { class: 'slider' }, h('span', {}, '缩放'), rg));
  }
  if (A.includes('t') && l.type === 'text') {
    const ta = h('textarea', { rows: '2', style: 'width:100%;margin-top:10px;background:#0e0e11;border:1px solid var(--line);border-radius:8px;padding:6px 8px;-webkit-user-select:text;user-select:text' });
    ta.value = ttext(l, q); ta.oninput = () => { q.t = ta.value; req(); }; ta.onchange = () => commit('text');
    box.append(ta);
  }
  const pad = h('div', { class: 'pad' });
  const mk = (ic, dx, dy, col, row) => { const b = h('button', { html: ICON[ic], title: '微调（键盘方向键 1px，⇧ 10px）', style: `grid-column:${col};grid-row:${row}` }); b.onclick = () => nudge(dx * stepv(), dy * stepv()); return b; };
  pad.append(mk('up', 0, -1, 2, 1), mk('left', -1, 0, 1, 2), mk('right', 1, 0, 3, 2), mk('down', 0, 1, 2, 3));
  const stp = h('button', { class: 'c', style: 'grid-column:2;grid-row:2', title: '每次移动的像素' }, stepv() + 'px'); stp.onclick = () => { ui.step = stepv() === 1 ? 10 : 1; props(); };
  pad.append(stp);
  const opts = h('div', { class: 'opts' });
  if (l.dragAxis === 'y' && A.includes('x')) {
    const cb = h('input', { type: 'checkbox' }); cb.checked = !!ui.freeX[lkey(I, l)];
    cb.onchange = () => { if (cb.checked) ui.freeX[lkey(I, l)] = true; else delete ui.freeX[lkey(I, l)]; persist(); };
    opts.append(h('label', { class: 'sw' }, h('span', {}, '拖动时允许左右'), cb, h('span', { class: 'tk' })));
  }
  opts.append(h('div', {}, l.type === 'base' ? '底图要盖满画框，缩小到刚好盖满就停。' : '⇧ 拖动锁定方向；⌥ / ⌘ 拖动临时不吸附。'));
  box.append(h('div', { class: 'padrow' }, pad, opts));
}
const stepv = () => ui.step || 1;
function propsLive() {   // 拖动时只改数值，不重建面板
  const I = it(), l = ui.sel && I.L[ui.sel]; if (!l) return;
  const q = getQ(I, ui.size, l);
  for (const inp of document.querySelectorAll('#props input[data-k]')) {
    if (document.activeElement === inp) continue;
    const k = inp.dataset.k;
    inp.value = k === 's' ? Math.round(q.s * 1000) / 10 : k === 'o' ? Math.round((q.o == null ? 1 : q.o) * 100) : k === 'r' ? (q.r || 0) : Math.round(q[k]);
  }
  chip();
}
function msgs() {
  const I = it(), z = ui.size, S = SZ[z], out = [];
  if (ui.cmp !== 'off') out.push(['infoc', `对照中：${cmpLabel()}${ui.cmp === 'swap' && cmpOpts(I, z).baseOnly ? '（只显示底图，底图照样能拖）' : ''}`]);
  for (const l of I.layers) {
    if (l.type === 'base' || l.follow || !has(I, z, l)) continue;
    const b = bbox(corners(I, z, l, getQ(I, z, l))), o = Math.round(Math.max(0, -b[0], -b[1], b[2] - S.w, b[3] - S.h)), nm = l.label || l.id;
    if (o > 0) out.push(l.bleedOk ? ['infoc', `${nm}：出血 ${o}px（允许）`] : ['warnc', `${nm}：出画 ${o}px，会被裁掉`]);
    else out.push(['okc', `${nm}：完整在画面里`]);
    for (const g of S.guides || []) if (g.type === 'rect' && g.warn) {
      const r = [g.x * S.w, g.y * S.h, (g.x + g.w) * S.w, (g.y + g.h) * S.h];
      if (!l.bleedOk && b[0] < r[2] && b[2] > r[0] && b[1] < r[3] && b[3] > r[1]) out.push(['infoc', `${nm}：压到${g.label || '标记区'}（只作参考）`]);
    }
  }
  const bl = I.L[I.baseId];
  if (bl && has(I, z, bl)) out.push(['infoc', `${bl.label || '底图'}：${changed(I.id, z, bl.id) ? '已调整' : '默认裁法'}（盖满画框）`]);
  $('#msgs').innerHTML = out.map(([c, t]) => `<div class="${c}">${esc(t)}</div>`).join('') || '<div class="empty">—</div>';
}
let pvT = 0;
function previews() {
  const S = SZ[ui.size], P = S.previews, sec = $('#pv-sec');
  if (!P || !P.crops || !SZ[P.of] || !it().defaults[P.of]) { sec.style.display = 'none'; return; }
  sec.style.display = ''; $('#pv-h').textContent = P.label || '裁切预览';
  clearTimeout(pvT);
  pvT = setTimeout(() => {
    const I = it(), F = SZ[P.of], k = Math.min(1, 520 / F.w), src = document.createElement('canvas');
    renderThumb(src, I, P.of, k, curOpts(I, P.of));
    const box = $('#previews'); box.innerHTML = '';
    for (const c of P.crops) {
      const cw = Math.round(c.w * src.width), ch = Math.round(c.h * src.height), cvs = h('canvas'); cvs.width = cw; cvs.height = ch;
      const x = cvs.getContext('2d'); x.beginPath(); x.roundRect ? x.roundRect(0, 0, cw, ch, (c.r || 0) * cw) : x.rect(0, 0, cw, ch); x.clip();
      x.drawImage(src, Math.round(c.x * src.width), Math.round(c.y * src.height), cw, ch, 0, 0, cw, ch);
      box.append(h('figure', {}, cvs, h('figcaption', {}, c.label || '')));
    }
  }, 90);
}
// 尺寸总览：一边看所有尺寸，一边编辑其中一个
let ovT = 0;
function ovBuild() {
  const I = it(), box = $('#overview'); box.innerHTML = '';
  const mob = matchMedia('(max-width:860px)').matches, H0 = mob ? 58 : 104;
  for (const z of I.sizes) {
    const S = SZ[z], c = h('canvas'), k = H0 / S.h;
    c.style.width = Math.round(S.w * k) + 'px'; c.style.height = H0 + 'px';
    const card = h('div', { class: 'ov' + (z === ui.size ? ' on' : ''), title: S.label, onclick: () => setSize(z) }, c, h('span', {}, S.label));
    card.dataset.z = z; card._c = c; card._k = k; box.append(card);
  }
  ovDirty(true);
}
function ovDirty(now) {
  clearTimeout(ovT);
  ovT = setTimeout(() => { const I = it(); for (const card of document.querySelectorAll('#overview .ov')) renderThumb(card._c, I, card.dataset.z, card._k); }, now ? 0 : 140);
}
function ovMark() {
  for (const card of document.querySelectorAll('#overview .ov')) {
    card.classList.toggle('on', card.dataset.z === ui.size);
    const sp = card.querySelector('span'); sp.innerHTML = esc(SZ[card.dataset.z].label) + (changed(ui.item, card.dataset.z) ? '<span class="dot"></span>' : '');
  }
}
function histUI() { for (const id of ['#undo', '#m-undo']) $(id).disabled = HS.i <= 0; for (const id of ['#redo', '#m-redo']) $(id).disabled = HS.i >= HS.st.length - 1; }

// 重置三个级别
function resetLayer() { const I = it(); if (!ui.sel) { toast('先选一层'); return; } pos[I.id][ui.size][ui.sel] = clone(DEF[I.id][ui.size][ui.sel]); commit(); toast('本层已重置'); }
function resetSize() { const I = it(); pos[I.id][ui.size] = clone(DEF[I.id][ui.size]); commit(); toast(`${I.name || I.id} · ${SZ[ui.size].label} 已重置`); }
function resetAll() { ask('全部重置？', `所有${itemLabel}、所有尺寸都回到默认位置。可以撤销。`, '全部重置', () => { pos = clone(DEF); commit(); toast('已全部重置'); }); }
$('#rs-layer').onclick = resetLayer; $('#rs-size').onclick = resetSize; $('#rs-all').onclick = resetAll;

// ───────── 菜单 / 弹窗 / 提示 ─────────
let toastT = 0;
function toast(t, cls = '') { const e = $('#toast'); e.textContent = t; e.className = 'show ' + cls; clearTimeout(toastT); toastT = setTimeout(() => e.className = '', 2200); }
function openMenu(anchor, items) {
  const m = $('#menu'); m.innerHTML = '';
  for (const x of items) {
    if (x === '-') { m.append(h('hr')); continue; }
    if (x.head) { m.append(h('div', { class: 'mh' }, x.head)); continue; }
    const b = h('button', { class: 'mi' }, h('span', { class: 'ck' }, x.on ? '✓' : ''), h('span', {}, x.t), x.k ? h('span', { class: 'k' }, x.k) : null);
    b.onclick = () => { closeMenu(); x.fn(); }; m.append(b);
  }
  m.classList.add('open'); $('#scrim').classList.add('open');
  const r = anchor.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  let x = Math.min(window.innerWidth - mw - 8, Math.max(8, r.right - mw)), y = r.bottom + 6;
  if (y + mh > window.innerHeight - 8) y = Math.max(8, r.top - mh - 6);
  m.style.left = x + 'px'; m.style.top = y + 'px';
}
function closeMenu() { $('#menu').classList.remove('open'); if (!document.querySelector('.sheet.open')) $('#scrim').classList.remove('open'); }
$('#scrim').onclick = () => { closeMenu(); closeSheets(); };
function closeSheets() { document.querySelectorAll('.sheet.open').forEach(s => s.classList.remove('open')); $('#scrim').classList.remove('open'); $('#m-layers').classList.remove('on'); $('#m-props').classList.remove('on'); }
function openSheet(id) {
  const s = $(id), was = s.classList.contains('open'); closeSheets();
  if (!was) { s.classList.add('open'); (id === '#left' ? $('#m-layers') : $('#m-props')).classList.add('on'); setTimeout(() => keepVisible(s), 240); }
}
function keepVisible(sheet) {   // 手机抽屉打开后，把选中的层挪到抽屉上方看得见的地方（抽屉不挡画布操作）
  const I = it(), l = ui.sel && I.L[ui.sel]; if (!l) return;
  const sr = stage.getBoundingClientRect(), top = sheet.getBoundingClientRect().top, visH = top - sr.top;
  if (visH < 80) return;
  const b = bbox(corners(I, ui.size, l, getQ(I, ui.size, l))), cy = view.y + (b[1] + b[3]) / 2 * view.z;
  if (cy > visH - 40 || cy < 40) { view.y += visH / 2 - cy; view.fit = false; req(); }
}
document.querySelectorAll('[data-close]').forEach(b => b.onclick = closeSheets);
function modal(html) { $('#mbox').innerHTML = html; $('#modal').classList.add('open'); }
function closeModal() { $('#modal').classList.remove('open'); }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
function ask(title, text, okText, fn) {
  modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="acts"><button class="btn" id="m-no">取消</button><button class="primary" id="m-ok">${esc(okText)}</button></div>`);
  $('#m-no').onclick = closeModal; $('#m-ok').onclick = () => { closeModal(); fn(); };
}
function moreMenu(anchor) {
  const I = it(), ct = cmpTargets(I, ui.size);
  openMenu(anchor, [
    { t: '抠图（去背景）…', fn: openCut },
    '-', { head: '外观' },
    ...['auto', 'light', 'dark'].map(m => ({ t: TH.label(m), on: TH.mode() === m, fn: () => TH.set(m) })),
    '-', { head: '视图' },
    { t: '参考线 / 安全区', k: 'G', on: ui.guides, fn: () => { ui.guides = !ui.guides; persist(); req(); } },
    { t: '拖动时吸附', on: ui.snap, fn: () => { ui.snap = !ui.snap; persist(); toast(ui.snap ? '吸附：开（按住 ⌥ 或 ⌘ 临时关）' : '吸附：关'); } },
    { t: '半透明显示画框外', on: ui.outside, fn: () => { ui.outside = !ui.outside; persist(); req(); } },
    { t: '适应屏幕', k: '⇧1', fn: fit }, { t: '100%', k: '⇧0', fn: () => zoomTo(1) },
    '-', { head: '对照内容' },
    ...ct.map(t => ({ t: t.label, on: ui.cmpT === t.id, fn: () => { ui.cmpT = t.id; if (ui.cmp === 'off') setCmp('swap'); else refresh(); } })),
    { t: '并排对比', on: ui.cmp === 'side', fn: () => setCmp(ui.cmp === 'side' ? 'off' : 'side') },
    '-', { head: '数据' },
    { t: '复制 JSON', fn: async () => { const p = await payload(); toast(await copyText(JSON.stringify(p, null, 1)) ? `已复制 · 确认码 ${p.code}` : '没能复制，用「导出 / 导入」手动复制', 'ok'); } },
    { t: '下载 JSON', fn: async () => { const p = await payload(); const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(p, null, 1)], { type: 'application/json' })), download: `${PID}-${p.code}.json` }); document.body.append(a); a.click(); a.remove(); } },
    { t: '导出 / 导入 JSON…', fn: ioDialog },
    '-', { t: '帮助', k: '?', fn: openHelp }, { t: '所有项目', fn: () => location.href = './' },
  ]);
}
$('#more').onclick = e => moreMenu(e.currentTarget);
$('#theme-btn').onclick = e => openMenu(e.currentTarget, [{ head: '外观' }, ...['auto', 'light', 'dark'].map(m => ({ t: TH.label(m), on: TH.mode() === m, fn: () => TH.set(m) }))]);
$('#cut-btn').onclick = openCut;
const themeIcon = () => { $('#theme-btn').innerHTML = TH.current() === 'light' ? ICON.sun : ICON.moon; $('#theme-btn').title = '外观：' + TH.label(); };
themeIcon();
TH.onChange(t => { PAL = PALS[t] || PALS.dark; themeIcon(); req(); ovDirty(true); previews(); });
function ioDialog() {
  payload().then(p => {
    modal(`<h2>导出 / 导入</h2><p>当前位置（确认码 <b class="num">${p.code}</b>）：</p><textarea id="io-out" readonly></textarea>
      <p style="margin-top:12px">导入：粘贴之前导出 / 确认过的 JSON，点导入（只覆盖里面有的位置，可以撤销）。</p><textarea id="io-in" placeholder="粘贴 JSON"></textarea>
      <div class="acts"><button class="btn" id="io-copy">复制上面</button><button class="btn" id="io-close">关闭</button><button class="primary" id="io-imp">导入</button></div>`);
    $('#io-out').value = JSON.stringify(p, null, 1);
    $('#io-copy').onclick = async () => toast(await copyText($('#io-out').value) ? '已复制' : '没能复制，请手动全选复制');
    $('#io-close').onclick = closeModal;
    $('#io-imp').onclick = () => { try { const j = JSON.parse($('#io-in').value); const n = mergePos(j.pos || j); if (!n) throw new Error('里面没有这个项目的位置'); commit(); closeModal(); toast(`已导入 ${n} 层`, 'ok'); } catch (e) { toast('导入失败：' + e.message, 'warn'); } };
  });
}
function openHelp() {
  modal(`<h2>怎么用</h2>
  <ul>
   <li><b>选层再拖</b>：先点一下要动的文字或底图（左边图层里点也行），选中后在画面上拖就只动这一层。点画框外空白处取消选中。</li>
   <li><b>底图</b>：拖动 = 换裁切位置，可以放大；不会缩到露出空白。</li>
   <li><b>看画面</b>：双指捏合 / ⌘ + 滚轮缩放，空白处拖动或按住空格拖动平移；「适应」回到整张。</li>
   <li><b>对齐</b>：拖动时会吸到中线、边缘和安全线（粉色线）；按住 ⌥ 或 ⌘ 临时不吸。⇧ 拖动只走一个方向。</li>
   <li><b>精确调</b>：属性里直接输 X / Y / 缩放；方向键微调 1px，⇧ + 方向键 10px。</li>
   <li><b>对照</b>：顶部「对照」看原版，「并排」左右对比；C 键一键切换。</li>
   <li><b>撤销</b>：⌘Z 撤销，⇧⌘Z 重做；手机用底部按钮。重置分本层 / 本尺寸 / 全部。</li>
   <li><b>多尺寸</b>：左下（手机在底部）是所有尺寸的缩略图，改哪个都实时更新，点一下切过去。</li>
   <li><b>确认</b>：调好点「确认」，所有尺寸一起存给 Claude，会显示第几版和确认码。存不上时会自动复制 JSON，把它和确认码发给 Claude 就行。</li>
   <li><b>抠图</b>：顶栏「抠图」（手机在 ⋯ 菜单里）。上传一张图，或用选中的层 / 当前底图，点「开始抠图」。
     「高质量」在 Vicky 电脑上算，头发和复杂背景最干净，一张十几秒；「快速」在浏览器里算，不到 1 秒，第一次要下载约 110MB 模型（有进度条，之后不用再下）。
     边缘不干净就拖「收缩」去掉一圈杂边，「羽化」让边缘更柔。可以下载透明 PNG、白底 PNG，或点「加到画布」变成一个能拖的图层（图层里的垃圾桶可以删掉）。
     加进来的抠图会跟着「确认」一起存给 Claude。</li>
   <li><b>深色 / 浅色</b>：顶栏太阳 / 月亮按钮（手机在 ⋯ 菜单的「外观」），默认跟随系统，手动选过就记住。</li>
  </ul>
  <p style="color:var(--mut)">调的过程会自动记在这台设备上，关掉再开还在。</p>
  <p style="color:var(--mut)">快捷键：<kbd>⌘Z</kbd> 撤销 · <kbd>⇧⌘Z</kbd> 重做 · <kbd>⇧1</kbd> 适应 · <kbd>⇧0</kbd> 100% · <kbd>+</kbd><kbd>−</kbd> 缩放 · <kbd>C</kbd> 对照 · <kbd>G</kbd> 参考线 · <kbd>[</kbd><kbd>]</kbd> 换尺寸 · <kbd>Tab</kbd> 换层 · <kbd>Esc</kbd> 取消选中</p>
  <div class="acts"><button class="primary" id="h-ok">知道了</button></div>`);
  $('#h-ok').onclick = closeModal;
}
$('#help-btn').onclick = openHelp;

// 顶栏 / 底栏按钮
$('#undo').onclick = () => travel(-1); $('#redo').onclick = () => travel(1);
$('#m-undo').onclick = () => travel(-1); $('#m-redo').onclick = () => travel(1);
$('#zin').onclick = () => zoomTo(view.z * 1.25); $('#zout').onclick = () => zoomTo(view.z / 1.25);
$('#zval').onclick = () => zoomTo(1); $('#zfit').onclick = fit; $('#m-fit').onclick = fit;
$('#m-layers').onclick = () => openSheet('#left'); $('#m-props').onclick = () => openSheet('#right');
$('#m-ov').onclick = () => { ui.strip = !ui.strip; persist(); layout(); };
$('#cmp-m').onclick = () => setCmp(ui.cmp === 'off' ? 'swap' : ui.cmp === 'swap' ? 'side' : 'off');
$('#m-reset').onclick = e => openMenu(e.currentTarget, [{ head: '重置' }, { t: '重置本层', fn: resetLayer }, { t: '重置本尺寸', fn: resetSize }, { t: '全部重置…', fn: resetAll }]);

// ───────── 确认保存 ─────────
function outPos() {
  const p = {};
  for (const I of C.items) {
    p[I.id] = {};
    for (const z of I.sizes) {
      p[I.id][z] = {};
      for (const lid in I.defaults[z]) {
        const l = I.L[lid]; if (!l || l.follow) continue;
        const q = pos[I.id][z][lid], A = adj(l), o = { x: Math.round(q.x), y: Math.round(q.y), s: r3(q.s == null ? 1 : q.s) };
        if (A.includes('r') && l.type !== 'base') o.r = Math.round((q.r || 0) * 10) / 10;
        if (A.includes('o') && l.type !== 'base') o.o = Math.round((q.o == null ? 1 : q.o) * 100) / 100;
        if (A.includes('t') && l.type === 'text') o.t = ttext(l, q);
        p[I.id][z][lid] = o;
      }
    }
  }
  return p;
}
async function codeOf(p) {
  const b = new TextEncoder().encode(JSON.stringify(p));
  const d = await crypto.subtle.digest('SHA-256', b);
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 6).toUpperCase();
}
async function payload() {
  const out = C.output || {}, p = { project: PID, v: out.v || 'canvas1', ...(out.extra || {}), exported: new Date().toISOString(), pos: outPos() };
  if (SELFTEST) p.selftest = true;
  const U = userLayers();
  if (U.length) p.added = U.map(l => ({ id: l.id, item: l.user.item, label: l.label, w: l.w, h: l.h, gb: l.gb, asset: l.user.sha }));
  p.code = await codeOf(p.pos);
  return p;
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) {
    const ta = h('textarea', { style: 'position:fixed;left:-9999px;top:0' }); ta.value = t; document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e2) {} ta.remove(); return ok;
  }
}
async function gateway() {
  if (Q.get('gw')) return Q.get('gw').replace(/\/$/, '');
  const u = SITE.relays || 'https://lyx1265897416-lab.github.io/realtime-drama-app/relays.json';
  const r = await fetch(u + (u.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
  const j = await r.json(); if (!j.gateway) throw new Error('找不到保存服务地址'); return j.gateway.replace(/\/$/, '');
}
async function lastConfirm() {
  if (!OWNER.is()) return;   // 访客不查（gateway 也不给）
  try {
    const g = await gateway(), ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(`${g}/canvas-confirm/latest?p=${encodeURIComponent(PID)}${SELFTEST ? '&selftest=1' : ''}`, { headers: OWNER.headers(), signal: ctl.signal }); clearTimeout(tm);
    const j = await r.json();
    $('#last').textContent = j.ok && !j.none ? `上次确认：第 ${j.n} 版 · ${j.saved_at} · 确认码 ${j.code}` : j.ok ? '还没有确认过' : '';
  } catch (e) { $('#last').textContent = ''; }
}
let saving = false;
async function doConfirm() {
  if (saving || !OWNER.is()) return; saving = true;
  const bs = [$('#confirm'), $('#confirm2'), $('#m-confirm')]; bs.forEach(b => b.disabled = true);
  const c = $('#cfm'); c.className = 'cfm'; c.textContent = '正在保存…'; toast('正在保存…');
  const p = await payload();
  try {
    const g = await gateway();
    for (const l of userLayers()) {   // 抠图层的图片先传到电脑（同一张只存一份）
      c.textContent = `正在上传抠图「${l.label}」…`;
      const c2 = new AbortController(), t2 = setTimeout(() => c2.abort(), 60000);
      const ra = await fetch(`${g}/canvas-confirm/asset?p=${encodeURIComponent(PID)}${SELFTEST ? '&selftest=1' : ''}`, { method: 'POST', headers: OWNER.headers({ 'Content-Type': 'image/png' }), body: l.user.blob, signal: c2.signal });
      clearTimeout(t2);
      const ja = await ra.json().catch(() => ({}));
      if (!ra.ok || !ja.ok) throw new Error('抠图上传失败：' + (ja.err || 'HTTP ' + ra.status));
      if (ja.asset !== l.user.sha) { const a = p.added.find(x => x.id === l.id); if (a) a.asset = ja.asset; }
    }
    c.textContent = '正在保存…';
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000);
    const r = await fetch(g + '/canvas-confirm/save', { method: 'POST', headers: OWNER.headers({ 'Content-Type': 'application/json' }), body: JSON.stringify(p), signal: ctl.signal });
    clearTimeout(tm);
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.err || ('HTTP ' + r.status));
    c.className = 'cfm okc'; c.textContent = `已保存 ✓ 第 ${j.n} 版 · ${j.saved_at} · 确认码 ${j.code}${j.selftest ? '（自测，不算确认）' : '（Claude 那边已经能读到）'}`;
    $('#last').textContent = `上次确认：第 ${j.n} 版 · ${j.saved_at} · 确认码 ${j.code}`;
    modal(`<h2>已保存 ✓</h2><p>第 <b>${j.n}</b> 版 · ${esc(j.saved_at)}${j.selftest ? ' · 自测，不算确认' : ''}</p><p>确认码</p><div class="code">${esc(j.code)}</div><p style="color:var(--mut)">Claude 那边已经能读到。之后再改再确认，会存成新的一版，旧版都留着。</p><div class="acts"><button class="primary" id="ok1">好</button></div>`);
    $('#ok1').onclick = closeModal;
  } catch (e) {
    const t = JSON.stringify(p, null, 1), ok = await copyText(t);
    const why = e.name === 'AbortError' ? '保存服务超时' : /fetch|network|load/i.test(e.message || '') ? '连不上保存服务（网络不通，或电脑上的保存服务没开）' : (e.message || String(e));
    c.className = 'cfm warnc'; c.textContent = `没存上（${why}）。` + (ok ? `JSON 已复制，发给 Claude 即可 · 确认码 ${p.code}` : `请在弹窗里复制 JSON 发给 Claude · 确认码 ${p.code}`);
    modal(`<h2>没存上</h2><p>原因：${esc(why)}</p><p>${ok ? 'JSON 已经复制好了，' : ''}把下面的 JSON 和确认码一起发给 Claude 就行${p.added ? '（里面有抠图层：图片要另外发，在抠图里「下载透明 PNG」）' : ''}：</p><div class="code">${p.code}</div><textarea id="fb" readonly></textarea><div class="acts"><button class="btn" id="fb-copy">复制 JSON</button><button class="primary" id="fb-ok">好</button></div>`);
    $('#fb').value = t; $('#fb-copy').onclick = async () => toast(await copyText(t) ? '已复制' : '没能复制，请长按全选复制');
    $('#fb-ok').onclick = closeModal;
  } finally { bs.forEach(b => b.disabled = false); saving = false; }
}
$('#confirm').onclick = doConfirm; $('#confirm2').onclick = doConfirm; $('#m-confirm').onclick = doConfirm;
$('#export-btn').onclick = ioDialog; $('#export2').onclick = ioDialog; $('#m-export').onclick = ioDialog;   // 访客（没开本人模式）用导出代替确认

// ───────── 布局（手机 / 电脑）─────────
let mobile = null;
function layout() {
  const m = matchMedia('(max-width:860px)').matches;
  if (m !== mobile) { mobile = m; (m ? $('#strip') : $('#ov-home')).append($('#overview')); closeSheets(); ovBuild(); }
  $('#strip').classList.toggle('hide', !ui.strip); $('#m-ov').classList.toggle('on', ui.strip);
  requestAnimationFrame(() => { if (view.fit) fit(); else req(); });
}
new ResizeObserver(() => { if (view.fit) fit(); else req(); }).observe(stage);
window.addEventListener('resize', layout);

fixCtx(); preload(it());
layout(); refresh(); ovBuild(); fit();
setTimeout(() => $('#loading').remove(), 50);
setTimeout(() => C.items.forEach(preload), 2500);   // 其余条目的图后台预载，切换时不用等
window.__vc = { get pending() { return pending; }, get pos() { return pos; }, ui, view, payload, outPos, fit, travel, select, setSize, setItem, setCmp, nudge, addUserLayer, openCut, userLayers, doConfirm };   // 自测脚本用
})();
