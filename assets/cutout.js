/* 抠图（去背景）：上传或选中一张图 → 透明 PNG / 白底 PNG，也能直接加到当前项目画布当图片层。
   快速模式 = 浏览器里跑 ISNet（插画 / 照片两个模型，Apache-2.0，onnxruntime-web，WebGPU 优先、不行退回 WASM），完全免费、不传图；
   高质量模式 = 图片发到 Vicky 电脑上的 gateway，本机 BiRefNet-general（MIT）算遮罩，十几秒一张。
   模型分片放在本仓库 models/，第一次下载有进度条，之后存在浏览器 Cache Storage 里不再下载。
   用法：import('./cutout.js').then(m => m.openCutout({ toast, gateway, sources, addLayer }))  —— 见 edit.html / cutout.html */
const ROOT = new URL('../', import.meta.url);
const CACHE = 'vcanvas-models-v1';
const MAXPX = 2560;                 // 处理分辨率上限（长边），更大的图先缩（手机内存）
const HQ_SEND = 1600;               // 高质量模式发给电脑的长边
const MODE_KEY = 'vcanvas:cutmode';
const OPT_KEY = 'vcanvas:cutopt';
const $ = (s, r = document) => r.querySelector(s);
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const k in attrs) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e[k] = attrs[k]; else if (k === 'html') e.innerHTML = attrs[k]; else e.setAttribute(k, attrs[k]); } for (const c of kids) if (c != null) e.append(c); return e; };
const mb = b => (b / 1048576).toFixed(b > 10485760 ? 0 : 1) + 'MB';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ───────── 下载（带进度，存 Cache Storage）─────────
let manifestP = null;
const manifest = () => manifestP || (manifestP = fetch(new URL('models/models.json', ROOT), { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('读不到模型清单'); return r.json(); }));
async function openCache() { try { return await caches.open(CACHE); } catch (e) { return null; } }
async function cachedHas(url) { const c = await openCache(); return !!(c && await c.match(url)); }
async function fetchCached(url, onp) {
  const c = await openCache();
  if (c) { const hit = await c.match(url); if (hit) { const b = await hit.arrayBuffer(); onp(b.byteLength); return b; } }
  const r = await fetch(url);
  if (!r.ok) throw new Error('下载失败 HTTP ' + r.status);
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onp(n); }
  const blob = new Blob(parts);
  if (c) {
    try {   // 同一个文件的旧版本（?h= 不同）删掉，不占空间
      const base = url.split('?')[0];
      for (const k of await c.keys()) if (k.url.split('?')[0] === base && k.url !== url) await c.delete(k);
      await c.put(url, new Response(blob));
    } catch (e) {}
  }
  return blob.arrayBuffer();
}

// ───────── 模型 ─────────
let ortP = null;
const sessions = {};
async function getOrt(M, onp) {
  if (!ortP) ortP = (async () => {
    const ort = await import(new URL('assets/vendor/ort/ort.webgpu.min.mjs', ROOT).href);
    const wasmUrl = new URL(M.ort.wasm, ROOT).href + '?v=1311';
    ort.env.wasm.wasmBinary = await fetchCached(wasmUrl, onp);
    ort.env.wasm.wasmPaths = { mjs: new URL(M.ort.mjs, ROOT).href };
    ort.env.wasm.numThreads = 1;    // Pages 没有跨域隔离头，不能多线程
    ort.env.logLevel = 'error';
    return ort;
  })().catch(e => { ortP = null; throw e; });
  return ortP;
}
async function modelCached(id) {
  const M = await manifest(), m = M.models[id];
  const urls = [new URL(M.ort.wasm, ROOT).href + '?v=1311', ...m.parts.map(p => new URL('models/' + p[0], ROOT).href + '?h=' + p[2])];
  for (const u of urls) if (!(await cachedHas(u))) return false;
  return true;
}
async function getSession(id, onp) {
  if (sessions[id]) return sessions[id];
  const M = await manifest(), m = M.models[id];
  const total = (ortP ? 0 : M.ort.wasmBytes) + m.parts.reduce((a, p) => a + p[1], 0), got = {};
  const tick = (k, n) => { got[k] = n; onp(Object.values(got).reduce((a, b) => a + b, 0), total); };
  const [ort, ...bufs] = await Promise.all([getOrt(M, n => tick('ort', n)), ...m.parts.map((p, i) => fetchCached(new URL('models/' + p[0], ROOT).href + '?h=' + p[2], n => tick(i, n)))]);
  const all = new Uint8Array(bufs.reduce((a, b) => a + b.byteLength, 0)); let o = 0;
  for (const b of bufs) { all.set(new Uint8Array(b), o); o += b.byteLength; }
  onp(total, total, 'init');
  const eps = [];
  if (navigator.gpu) { try { if (await navigator.gpu.requestAdapter()) eps.push('webgpu'); } catch (e) {} }
  eps.push('wasm');
  let s = null, ep = null, err = null;
  for (const e of eps) {
    try { s = await ort.InferenceSession.create(all, { executionProviders: [e], graphOptimizationLevel: 'all' }); ep = e; break; } catch (x) { err = x; }
  }
  if (!s) throw err || new Error('模型起不来');
  return (sessions[id] = { s, ep, m, ort });
}
async function runModel(id, src, onp) {
  const { s, ep, m, ort } = await getSession(id, onp);
  onp(1, 1, ep === 'wasm' ? 'run-wasm' : 'run');
  await sleep(30);   // 让「识别中」先画出来（WASM 会占住主线程几秒）
  const S = m.size, c = new OffscreenCanvasOr(S, S), x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, S, S);
  const d = x.getImageData(0, 0, S, S).data, N = S * S, f = new Float32Array(3 * N);
  for (let k = 0; k < 3; k++) { const mu = m.mean[k], sd = m.std[k]; for (let i = 0; i < N; i++) f[k * N + i] = (d[i * 4 + k] / 255 - mu) / sd; }
  const t0 = performance.now();
  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, S, S]) });
  const o = out[s.outputNames[0]].data;
  let mn = Infinity, mx = -Infinity; for (let i = 0; i < N; i++) { const v = o[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
  const g = new Uint8ClampedArray(N), k = m.post === 'minmax' ? 255 / ((mx - mn) || 1) : 255;
  for (let i = 0; i < N; i++) g[i] = m.post === 'minmax' ? (o[i] - mn) * k : (m.post === 'sigmoid' ? 255 / (1 + Math.exp(-o[i])) : o[i] * 255);
  return { gray: g, gs: S, ms: Math.round(performance.now() - t0), ep };
}
function OffscreenCanvasOr(w, hh) { if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, hh); const c = document.createElement('canvas'); c.width = w; c.height = hh; return c; }

// ───────── 高质量（电脑）─────────
// 只对 Vicky 本人开放（assets/owner.js 存的钥匙；gateway 按请求头 X-Canvas-Key 校验）
const OWNER = () => window.VCOwner || { is: () => false, headers: h => h || {} };
async function hqStatus(gateway) {
  if (!OWNER().is()) return 'visitor';
  try {
    const g = await gateway(), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(g + '/canvas-confirm/hq', { headers: OWNER().headers(), signal: ctl.signal }); clearTimeout(t);
    const j = await r.json(); return !j.ok ? 'offline' : j.owner === false ? 'badkey' : j.ready ? 'ready' : 'missing';
  } catch (e) { return 'offline'; }
}
async function runHQ(gateway, src) {
  const k = Math.min(1, HQ_SEND / Math.max(src.width, src.height)), c = OffscreenCanvasOr(Math.round(src.width * k), Math.round(src.height * k));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
  const blob = c.convertToBlob ? await c.convertToBlob({ type: 'image/jpeg', quality: 0.93 }) : await new Promise(r => c.toBlob(r, 'image/jpeg', 0.93));
  const g = await gateway(), ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 160000);
  const t0 = performance.now();
  let r;
  try { r = await fetch(g + '/canvas-confirm/cutout', { method: 'POST', headers: OWNER().headers({ 'Content-Type': 'image/jpeg' }), body: blob, signal: ctl.signal }); }
  catch (e) { throw new Error(e.name === 'AbortError' ? '电脑算太久了（超时）' : '连不上电脑（保存服务没开或网络不通）'); }
  finally { clearTimeout(t); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.err || ('HTTP ' + r.status));
  const im = await loadImage(j.mask), S = im.naturalWidth, mc = OffscreenCanvasOr(S, S), mx = mc.getContext('2d', { willReadFrequently: true });
  mx.drawImage(im, 0, 0);
  const d = mx.getImageData(0, 0, S, S).data, g8 = new Uint8ClampedArray(S * S);
  for (let i = 0; i < S * S; i++) g8[i] = d[i * 4];
  return { gray: g8, gs: S, ms: Math.round(performance.now() - t0), ep: 'hq' };
}
function loadImage(url) { return new Promise((ok, no) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = () => no(new Error('图片打不开')); im.src = url; }); }

// ───────── 遮罩后处理：缩放到原图 → 收缩 → 羽化 → 去边缘杂色 ─────────
function upMask(gray, gs, W, H) {
  const c = OffscreenCanvasOr(gs, gs), x = c.getContext('2d'), id = x.createImageData(gs, gs);
  for (let i = 0; i < gs * gs; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = gray[i]; id.data[i * 4 + 3] = 255; }
  x.putImageData(id, 0, 0);
  const c2 = OffscreenCanvasOr(W, H), x2 = c2.getContext('2d', { willReadFrequently: true });
  x2.imageSmoothingEnabled = true; x2.imageSmoothingQuality = 'high'; x2.drawImage(c, 0, 0, W, H);
  const d = x2.getImageData(0, 0, W, H).data, a = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) a[i] = d[i * 4] / 255;
  return a;
}
function minFilter(a, W, H, r) {   // 灰度腐蚀（收缩），横竖各一遍
  if (r < 1) return a;
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < H; y++) { const b = y * W; for (let x = 0; x < W; x++) { let m = 1; const x0 = Math.max(0, x - r), x1 = Math.min(W - 1, x + r); for (let k = x0; k <= x1; k++) { const v = a[b + k]; if (v < m) m = v; } t[b + x] = m; } }
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) { let m = 1; const y0 = Math.max(0, y - r), y1 = Math.min(H - 1, y + r); for (let k = y0; k <= y1; k++) { const v = t[k * W + x]; if (v < m) m = v; } o[y * W + x] = m; }
  return o;
}
function boxBlur(a, W, H, r, out) {   // 盒式模糊（滑动窗口，O(n)），边缘按实际覆盖的像素数平均
  out = out || new Float32Array(a.length);
  if (r < 1) { out.set(a); return out; }
  const t = new Float32Array(a.length);
  for (let y = 0; y < H; y++) {
    const b = y * W; let s = 0, n = 0;
    for (let k = 0; k <= Math.min(r, W - 1); k++) { s += a[b + k]; n++; }
    for (let x = 0; x < W; x++) {
      t[b + x] = s / n;
      const add = x + r + 1, rem = x - r;
      if (add < W) { s += a[b + add]; n++; }
      if (rem >= 0) { s -= a[b + rem]; n--; }
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0, n = 0;
    for (let k = 0; k <= Math.min(r, H - 1); k++) { s += t[k * W + x]; n++; }
    for (let y = 0; y < H; y++) {
      out[y * W + x] = s / n;
      const add = y + r + 1, rem = y - r;
      if (add < H) { s += t[add * W + x]; n++; }
      if (rem >= 0) { s -= t[rem * W + x]; n--; }
    }
  }
  return out;
}
function feather(a, W, H, r) { if (r < 1) return a; const p = Math.max(1, Math.round(r / 1.7)); return boxBlur(boxBlur(boxBlur(a, W, H, p), W, H, p), W, H, p); }
// 前景色估计（Forte & Pitié 2021「blur fusion」）：半透明的头发边缘去掉原背景的颜色，放到白底 / 别的底上不发灰不带边
function foreground(rgb, a, W, H) {
  const N = W * H, sc = Math.max(0.5, Math.min(2, Math.max(W, H) / 1500));
  let F = [new Float32Array(N), new Float32Array(N), new Float32Array(N)], B = F.map(c => c.slice());
  for (let k = 0; k < 3; k++) for (let i = 0; i < N; i++) F[k][i] = B[k][i] = rgb[i * 4 + k] / 255;
  const tmp = new Float32Array(N), ba = new Float32Array(N), b1 = new Float32Array(N), b2 = new Float32Array(N);
  for (const r0 of [90, 6]) {
    const r = Math.max(1, Math.round(r0 * sc));
    boxBlur(a, W, H, r, ba);
    for (let k = 0; k < 3; k++) {
      const f = F[k], b = B[k];
      for (let i = 0; i < N; i++) tmp[i] = f[i] * a[i]; boxBlur(tmp, W, H, r, b1);
      for (let i = 0; i < N; i++) tmp[i] = b[i] * (1 - a[i]); boxBlur(tmp, W, H, r, b2);
      for (let i = 0; i < N; i++) {
        const fb = b1[i] / (ba[i] + 1e-5), bb = b2[i] / (1 - ba[i] + 1e-5), al = a[i], I = rgb[i * 4 + k] / 255;
        let v = fb + al * (I - al * fb - (1 - al) * bb); f[i] = v < 0 ? 0 : v > 1 ? 1 : v; b[i] = bb;
      }
    }
  }
  return F;
}

// ───────── 界面 ─────────
let root = null;
export async function openCutout(opt = {}) {
  if (root) root.remove();
  const st = { src: null, srcName: '', W: 0, H: 0, rgb: null, masks: {}, alpha: null, F: null, out: null, bg: 'checker', view: 'res',
    mode: null, hq: 'checking', busy: false, opt: Object.assign({ shrink: 0, feather: 1, decon: true }, (() => { try { return JSON.parse(localStorage.getItem(OPT_KEY) || '{}'); } catch (e) { return {}; } })()) };
  const toast = opt.toast || (t => console.log(t));
  const gateway = opt.gateway;
  const M = await manifest().catch(() => null);
  root = h('div', { id: 'cut', role: 'dialog', 'aria-label': '抠图' });
  const close = () => { root.remove(); root = null; window.removeEventListener('keydown', onKey); window.removeEventListener('paste', onPaste); opt.onClose && opt.onClose(); };
  const onKey = e => { if (e.key === 'Escape' && !e.target.closest('input')) close(); };
  window.addEventListener('keydown', onKey);
  root.innerHTML = `
  <div class="cut-top">${opt.standalone ? '<a class="ibtn" href="./" title="所有项目" aria-label="所有项目"><svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></a>' : ''}<b>抠图</b><span class="cut-sub">去背景 → 透明 PNG / 白底 PNG${opt.addLayer ? '，或直接加到画布' : ''}</span><span class="sp"></span>
    ${opt.standalone && window.VCTheme ? '<button class="ibtn" id="cut-theme" title="外观"></button>' : ''}
    ${opt.standalone ? '' : '<button class="ibtn" id="cut-x" title="关闭 Esc" aria-label="关闭"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'}</div>
  <div class="cut-body">
    <div class="cut-view" id="cut-view">
      <div class="cut-stage bg-checker" id="cut-stage"><div class="cut-drop" id="cut-drop"><svg class="i" viewBox="0 0 24 24" style="width:34px;height:34px"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3"/></svg><div>点这里选图，或把图片拖进来 / 粘贴</div><div class="cut-mut">JPG / PNG / WebP，人物、商品、立绘都行</div></div><canvas id="cut-cv"></canvas></div>
      <div class="cut-bar">
        <div class="seg" id="cut-bg"></div><span class="sp"></span><div class="seg" id="cut-vw"></div>
      </div>
    </div>
    <div class="cut-side">
      <section><h4>图片</h4><div class="btns" id="cut-srcs"><button class="btn" id="cut-up">上传图片…</button></div><div class="cut-mut" id="cut-srcname"></div>
        <input type="file" id="cut-file" accept="image/*" hidden></section>
      <section><h4>方式</h4><div class="cut-modes" id="cut-modes"></div><div class="cut-mut" id="cut-modehint"></div></section>
      <section><button class="primary cut-go" id="cut-go" disabled>开始抠图</button>
        <div class="cut-prog" id="cut-prog" hidden><div class="cut-pbar"><i id="cut-pfill"></i></div><div class="cut-ptext" id="cut-ptext"></div></div></section>
      <section><h4>边缘</h4>
        <div class="slider"><span>收缩</span><input type="range" id="cut-shrink" min="0" max="12" step="1"><em id="cut-shrink-v"></em></div>
        <div class="slider"><span>羽化</span><input type="range" id="cut-feather" min="0" max="12" step="1"><em id="cut-feather-v"></em></div>
        <label class="sw" style="margin-top:10px"><span>去掉边缘杂色<span class="cut-mut" style="display:block;font-size:11.5px">头发边缘不带原背景的颜色</span></span><input type="checkbox" id="cut-decon"><span class="tk"></span></label></section>
      <section><h4>导出</h4><div class="cut-acts">
        <button class="btn" id="cut-dl" disabled>下载透明 PNG</button><button class="btn" id="cut-dlw" disabled>下载白底 PNG</button>
        ${opt.addLayer ? '<button class="primary" id="cut-add" disabled>加到画布</button>' : ''}</div>
        <div class="cut-mut" id="cut-info"></div></section>
    </div>
  </div>`;
  document.body.append(root);
  const cv = $('#cut-cv', root), stage = $('#cut-stage', root);
  if ($('#cut-x', root)) $('#cut-x', root).onclick = close;
  if ($('#cut-theme', root)) {   // 独立页的外观切换：跟随系统 → 浅色 → 深色
    const T = window.VCTheme, b = $('#cut-theme', root), order = ['auto', 'light', 'dark'];
    const ui = () => { b.innerHTML = (T.current() === 'light' ? '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>' : '<svg class="i" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/></svg>') + T.label(); };
    b.onclick = () => { T.set(order[(order.indexOf(T.mode()) + 1) % 3]); ui(); };
    T.onChange(ui); ui();
  }

  // 底色 / 原图结果
  const seg = (el, items, cur, fn) => { el.innerHTML = ''; for (const [k, t] of items) { const b = h('button', { class: k === cur ? 'on' : '' }, t); b.onclick = () => fn(k); el.append(b); } };
  const setBg = k => { st.bg = k; stage.className = 'cut-stage bg-' + k; seg($('#cut-bg', root), [['checker', '棋盘格'], ['white', '白'], ['black', '黑']], k, setBg); };
  const setVw = k => { st.view = k; seg($('#cut-vw', root), [['src', '原图'], ['res', '结果']], k, setVw); paint(); };
  setBg('checker'); setVw('res');

  // 方式
  const modes = () => [
    ...(M ? Object.entries(M.models).map(([id, m]) => ({ id, t: '快速 · ' + m.label, d: `${m.hint}；在浏览器里算，不上传图片。第一次要下载约 ${mb(m.parts.reduce((a, p) => a + p[1], 0) + M.ort.wasmBytes)}，之后秒开` })) : []),
    ...(gateway ? [{ id: 'hq', t: '高质量 · 电脑', d: st.hq === 'ready' ? '图片发到 Vicky 电脑上用 BiRefNet 算，头发、复杂背景更干净；一张十几秒' : st.hq === 'checking' ? '正在看电脑在不在线…' : st.hq === 'missing' ? '电脑上还没装高质量模型' : st.hq === 'visitor' ? '只对 Vicky 本人开放（在她的电脑上算）；可以用上面的快速抠图' : st.hq === 'badkey' ? '这台设备的本人钥匙不对，重新打开一次 Vicky 的本人链接' : '连不上电脑（保存服务没开或网络不通）', off: st.hq !== 'ready' }] : []),
  ];
  const drawModes = () => {
    const box = $('#cut-modes', root); box.innerHTML = '';
    for (const m of modes()) {
      const b = h('button', { class: 'cut-mode' + (st.mode === m.id ? ' on' : '') + (m.off ? ' off' : '') }, h('b', {}, m.t), st.masks[m.id] ? h('span', { class: 'cut-tick' }, '已算') : null);
      b.onclick = () => { if (m.off) { toast(m.d); return; } st.mode = m.id; try { localStorage.setItem(MODE_KEY, m.id); } catch (e) {} drawModes(); if (st.masks[m.id]) rebuild(); };
      box.append(b);
    }
    const cur = modes().find(m => m.id === st.mode);
    $('#cut-modehint', root).textContent = cur ? cur.d : '';
    $('#cut-go', root).disabled = !st.src || st.busy || !cur || cur.off;
    $('#cut-go', root).textContent = st.masks[st.mode] ? '重新抠' : '开始抠图';
  };
  const pickDefault = () => {
    let m = null; try { m = localStorage.getItem(MODE_KEY); } catch (e) {}
    const ok = id => modes().some(x => x.id === id && !x.off);
    st.mode = ok(m) ? m : ok('hq') ? 'hq' : ok('isnet-anime') ? 'isnet-anime' : (modes()[0] || {}).id;
  };
  pickDefault(); drawModes();
  if (gateway) hqStatus(gateway).then(s => { st.hq = s; let m = null; try { m = localStorage.getItem(MODE_KEY); } catch (e) {} if (!m || m === 'hq' || !st.mode) pickDefault(); drawModes(); });
  else st.hq = 'offline';

  // 图片来源
  const srcBox = $('#cut-srcs', root);
  for (const s of (opt.sources || [])) {
    const b = h('button', { class: 'btn' }, s.label);
    b.onclick = async () => { try { setSource(await loadImage(s.url), s.name || s.label); } catch (e) { toast('图片打不开', 'warn'); } };
    srcBox.append(b);
  }
  const file = $('#cut-file', root);
  $('#cut-up', root).onclick = () => file.click();
  $('#cut-drop', root).onclick = () => file.click();
  file.onchange = () => { if (file.files[0]) fromFile(file.files[0]); file.value = ''; };
  root.addEventListener('dragover', e => { e.preventDefault(); stage.classList.add('drag'); });
  root.addEventListener('dragleave', () => stage.classList.remove('drag'));
  root.addEventListener('drop', e => { e.preventDefault(); stage.classList.remove('drag'); const f = [...(e.dataTransfer.files || [])].find(f => f.type.startsWith('image/')); if (f) fromFile(f); });
  const onPaste = e => { const f = [...(e.clipboardData && e.clipboardData.files || [])].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); fromFile(f); } };
  window.addEventListener('paste', onPaste);
  async function fromFile(f) {
    try { const bm = await createImageBitmap(f, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(f)); setSource(bm, f.name); }
    catch (e) { toast('这张图打不开（换成 JPG / PNG 试试）', 'warn'); }
  }
  function setSource(im, name) {
    const w0 = im.naturalWidth || im.width, h0 = im.naturalHeight || im.height, k = Math.min(1, MAXPX / Math.max(w0, h0));
    const W = Math.max(1, Math.round(w0 * k)), H = Math.max(1, Math.round(h0 * k));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, W, H);
    Object.assign(st, { src: c, srcName: name || '图片', W, H, rgb: x.getImageData(0, 0, W, H).data, masks: {}, alpha: null, F: null, out: null });
    $('#cut-srcname', root).textContent = `${st.srcName} · ${W}×${H}${k < 1 ? `（原图 ${w0}×${h0}，已缩小处理）` : ''}`;
    $('#cut-drop', root).hidden = true; setVw('src'); drawModes(); acts();
    $('#cut-info', root).textContent = '';
  }

  // 边缘参数
  const sh = $('#cut-shrink', root), fe = $('#cut-feather', root), dc = $('#cut-decon', root);
  sh.value = st.opt.shrink; fe.value = st.opt.feather; dc.checked = !!st.opt.decon;
  const optUI = () => { $('#cut-shrink-v', root).textContent = sh.value + 'px'; $('#cut-feather-v', root).textContent = fe.value + 'px'; };
  optUI();
  let rbT = 0;
  const onOpt = () => { st.opt = { shrink: +sh.value, feather: +fe.value, decon: dc.checked }; try { localStorage.setItem(OPT_KEY, JSON.stringify(st.opt)); } catch (e) {} optUI(); clearTimeout(rbT); rbT = setTimeout(rebuild, 140); };
  sh.oninput = onOpt; fe.oninput = onOpt; dc.onchange = onOpt;

  // 进度
  const prog = (p, text) => { const P = $('#cut-prog', root); P.hidden = p == null; if (p == null) return; $('#cut-pfill', root).style.width = (p < 0 ? 100 : Math.round(p * 100)) + '%'; $('#cut-pfill', root).classList.toggle('ind', p < 0); $('#cut-ptext', root).textContent = text; };

  $('#cut-go', root).onclick = async () => {
    if (!st.src || st.busy) return;
    st.busy = true; drawModes();
    const mode = st.mode, t0 = performance.now();
    let tick = 0;
    try {
      let r;
      if (mode === 'hq') {
        tick = setInterval(() => prog(-1, `电脑在算… ${Math.round((performance.now() - t0) / 1000)} 秒（一般 12–20 秒）`), 500);
        prog(-1, '发送图片…');
        r = await runHQ(gateway, st.src);
      } else {
        const cached = await modelCached(mode);
        prog(0, cached ? '读取模型…' : '下载模型…');
        r = await runModel(mode, st.src, (n, total, phase) => {
          if (phase === 'init') prog(-1, '准备模型…');
          else if (phase === 'run') prog(-1, '识别中…');
          else if (phase === 'run-wasm') prog(-1, '识别中…（这台设备没有 WebGPU，要 5–15 秒，页面会卡一下）');
          else prog(n / total, `${cached ? '读取模型' : '下载模型（只有第一次）'} ${mb(n)} / ${mb(total)}`);
        });
      }
      clearInterval(tick);
      st.masks[mode] = r;
      st.lastRun = { mode, ms: Math.round(performance.now() - t0), run: r.ms, ep: r.ep };
      prog(null); setVw('res'); await rebuild();
      if (matchMedia('(max-width:860px)').matches) $('.cut-body', root).scrollTo({ top: 0, behavior: 'smooth' });   // 手机：滚回去看结果
      toast(`抠好了 · ${(st.lastRun.ms / 1000).toFixed(1)} 秒`, 'ok');
    } catch (e) {
      clearInterval(tick); prog(null);
      toast('没抠成：' + (e.message || e), 'warn');
      console.error(e);
    } finally { st.busy = false; drawModes(); acts(); }
  };

  async function rebuild() {
    const r = st.masks[st.mode]; if (!r || !st.src) return;
    const { W, H } = st;
    let a = upMask(r.gray, r.gs, W, H);
    a = minFilter(a, W, H, st.opt.shrink);
    a = feather(a, W, H, st.opt.feather);
    st.alpha = a;
    const N = W * H, o = new ImageData(W, H), d = o.data, rgb = st.rgb;
    if (st.opt.decon) {
      const F = foreground(rgb, a, W, H);
      for (let i = 0; i < N; i++) { d[i * 4] = F[0][i] * 255; d[i * 4 + 1] = F[1][i] * 255; d[i * 4 + 2] = F[2][i] * 255; d[i * 4 + 3] = a[i] * 255; }
    } else for (let i = 0; i < N; i++) { d[i * 4] = rgb[i * 4]; d[i * 4 + 1] = rgb[i * 4 + 1]; d[i * 4 + 2] = rgb[i * 4 + 2]; d[i * 4 + 3] = a[i] * 255; }
    const c = st.out || document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(o, 0, 0); st.out = c;
    // 有内容的范围（加到画布时裁到这里）
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 6) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    st.box = x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
    const lr = st.lastRun || {}, eng = { webgpu: '浏览器 · WebGPU', wasm: '浏览器 · WASM', hq: '电脑 · BiRefNet' }[(st.masks[st.mode] || {}).ep] || '';
    $('#cut-info', root).textContent = `${W}×${H} · ${eng}${lr.mode === st.mode ? ` · 用时 ${(lr.ms / 1000).toFixed(1)} 秒` : ''}${st.box ? '' : ' · 没找到主体'}`;
    acts(); drawModes(); paint();
  }
  function acts() {
    const ok = !!(st.out && st.box);
    for (const id of ['#cut-dl', '#cut-dlw', '#cut-add']) { const b = $(id, root); if (b) b.disabled = !ok || st.busy; }
  }
  function paint() {
    const c = st.view === 'res' && st.out ? st.out : st.src; if (!c) { cv.width = cv.height = 0; return; }
    cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0);
    cv.dataset.view = st.view === 'res' && st.out ? 'res' : 'src';
  }
  const base = () => (st.srcName || 'cutout').replace(/\.[a-z0-9]+$/i, '').replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40) || 'cutout';
  const pngOf = c => new Promise(r => c.toBlob(r, 'image/png'));
  const save = (blob, name) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  $('#cut-dl', root).onclick = async () => save(await pngOf(st.out), base() + '-透明.png');
  $('#cut-dlw', root).onclick = async () => {
    const c = document.createElement('canvas'); c.width = st.W; c.height = st.H; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(st.out, 0, 0);
    save(await pngOf(c), base() + '-白底.png');
  };
  if (opt.addLayer) $('#cut-add', root).onclick = async () => {
    const [x0, y0, x1, y1] = st.box, p = 2, X0 = Math.max(0, x0 - p), Y0 = Math.max(0, y0 - p), X1 = Math.min(st.W, x1 + p), Y1 = Math.min(st.H, y1 + p);
    const c = document.createElement('canvas'); c.width = X1 - X0; c.height = Y1 - Y0; c.getContext('2d').drawImage(st.out, -X0, -Y0);
    const blob = await pngOf(c);
    try { await opt.addLayer(blob, { w: c.width, h: c.height, label: '抠图 · ' + base().slice(0, 16) }); close(); }
    catch (e) { toast('没加上：' + (e.message || e), 'warn'); }
  };
  window.__cut = { st, rebuild, setSource, fromFile };   // 自测脚本用
  return { close };
}
