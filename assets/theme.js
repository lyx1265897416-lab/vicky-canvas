/* 深色 / 浅色：放在 <head> 里同步执行，页面画出来之前就定好主题，不闪。
   模式存在 localStorage「vcanvas:theme」：auto（跟随系统，默认）/ light / dark。所有页面共用。 */
(function () {
  var KEY = 'vcanvas:theme', fns = [];
  var mq = window.matchMedia ? matchMedia('(prefers-color-scheme: light)') : null;
  function mode() { var m; try { m = localStorage.getItem(KEY); } catch (e) {} return m === 'light' || m === 'dark' ? m : 'auto'; }
  function eff() { var m = mode(); return m === 'auto' ? (mq && mq.matches ? 'light' : 'dark') : m; }
  function apply() {
    var t = eff(), r = document.documentElement;
    r.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', t === 'light' ? '#ffffff' : '#141417');
    for (var i = 0; i < fns.length; i++) try { fns[i](t); } catch (e) {}
  }
  function set(m) { try { if (m === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, m); } catch (e) {} apply(); }
  if (mq) { var on = function () { if (mode() === 'auto') apply(); }; mq.addEventListener ? mq.addEventListener('change', on) : mq.addListener(on); }
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(); });   // 别的标签页改了也跟着变
  window.VCTheme = { mode: mode, current: eff, set: set, onChange: function (f) { fns.push(f); },
    label: function (m) { return { auto: '跟随系统', light: '浅色', dark: '深色' }[m || mode()]; } };
  apply();
})();
