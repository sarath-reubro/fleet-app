(function (global) {
  'use strict';

  // Boot: phone frame + status bar (X01), then the router. Loaded last, after every screen file.
  const S = () => global.StorageService;

  const AppShell = {
    els: null,
    refreshStatusBar() {
      const sb = this.els && this.els.statusBar;
      if (!sb) return;
      // Offline (S04): an airplane instead of the signal and Wi-Fi icons.
      const off = global.AppOffline && global.AppOffline.isOffline();
      sb.innerHTML = `<span class="num" data-sb-time>${S().getNowTime()}</span><span class="sb-camera" aria-hidden="true"></span>
        <span class="sb-icons" aria-hidden="true">${off ? '<i class="bi bi-airplane-fill" data-sb-offline></i>' : '<i class="bi bi-reception-4"></i><i class="bi bi-wifi"></i>'}<i class="bi bi-battery-full" style="font-size:20px"></i></span>`;
    },
    // Fit the device and presenter into the demo window.
    fitFrame() {
      const wrap = document.querySelector('.device-wrap');
      if (!wrap) return;
      if (global.matchMedia('(max-width: 700px)').matches) { wrap.style.removeProperty('--frame-scale'); return; }
      const device = document.getElementById('device');
      const folded = !device.classList.contains('foldable');
      const presenter = document.getElementById('presenter');
      const availableWidth = global.innerWidth - 64 - (presenter.classList.contains('collapsed') ? 56 : 340);
      const scale = Math.min(1, (global.innerHeight - 24) / device.offsetHeight,
        folded ? 1 : availableWidth / device.offsetWidth);
      wrap.style.setProperty('--frame-scale', String(Math.max(folded ? 0.5 : 0.35, scale).toFixed(3)));
    }
  };
  global.AppShell = AppShell;

  function boot() {
    const $ = (id) => document.getElementById(id);
    const els = {
      app: $('app'), header: $('appHeader'), screen: $('screen'), tabBar: $('tabBar'), fixedAction: $('fixedAction'),
      pillHost: $('pillHost'), statusBar: $('statusBar'), screenWrap: $('deviceScreen')
    };
    AppShell.els = els;

    S().init();
    if (global.AppOffline) global.AppOffline.install();
    global.UI.install(els.app, els.screenWrap);
    global.Presenter.install($('presenter'), $('presenterFab'));
    global.App.install(els);
    AppShell.refreshStatusBar();
    AppShell.fitFrame();
    // On a phone the black presenter button stands just above the big action and the tabs, whatever their height is.
    const bars = new ResizeObserver(() => els.screenWrap.style.setProperty('--fab-bottom', `${els.fixedAction.offsetHeight + els.tabBar.offsetHeight}px`));
    bars.observe(els.fixedAction); bars.observe(els.tabBar);
    global.addEventListener('resize', () => AppShell.fitFrame());
    // The demo clock can run in "real" mode (admin → Prototype tools): keep the status bar current.
    setInterval(() => {
      const t = els.statusBar.querySelector('[data-sb-time]');
      if (t && t.textContent !== S().getNowTime()) t.textContent = S().getNowTime();
    }, 15000);
    global.App.start();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
