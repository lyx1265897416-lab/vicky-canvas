/* 本人 / 访客：放在 <head> 里同步执行（在 theme.js 后面）。
   作品集是公开的，访客也能打开调图工具。「确认保存」「高质量抠图」会写到 / 跑在 Vicky 的电脑上，只对她本人开放：
   - 她的设备打开一次 …/vicky-canvas/#owner=<钥匙> → 钥匙存进 localStorage「vcanvas:owner」，地址栏里的钥匙马上抹掉；#owner=off 清掉。
   - 钥匙原件在电脑 ~/.vicky-canvas/owner_key（不进仓库）；gateway（canvas_confirm.py）按请求头 X-Canvas-Key 校验，对不上回 401。
   - 没钥匙 = 访客：<html data-visitor>，.owner-only 藏起来、.visitor-only 显示；照样能调、导出 / 复制 JSON、用浏览器里的快速抠图。 */
(function () {
  var KEY = 'vcanvas:owner', m = /(?:^#|&)owner=([^&]*)/.exec(location.hash || '');
  if (m) {
    try {
      var v = decodeURIComponent(m[1]);
      if (v === 'off' || !v) localStorage.removeItem(KEY);
      else if (/^[A-Za-z0-9_-]{16,128}$/.test(v)) localStorage.setItem(KEY, v);
    } catch (e) {}
    var rest = location.hash.replace(/(^#|&)owner=[^&]*/, '$1').replace(/^#&/, '#').replace(/&$/, '');
    try { history.replaceState(null, '', location.pathname + location.search + (rest === '#' ? '' : rest)); } catch (e) {}
  }
  function key() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function apply() { if (key()) document.documentElement.removeAttribute('data-visitor'); else document.documentElement.setAttribute('data-visitor', ''); }
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
  window.VCOwner = {
    key: key,
    is: function () { return !!key(); },
    headers: function (h) { h = h || {}; var k = key(); if (k) h['X-Canvas-Key'] = k; return h; },
  };
  apply();
})();
