(function (global) {
  'use strict';

  if (global.parent === global || new URLSearchParams(location.search).get('embed') !== '1') return;
  document.body.classList.add('demo-embedded');
  const origin = location.protocol === 'file:' ? '*' : location.origin;
  function report() {
    global.parent.postMessage({
      demo: 'state',
      userId: global.AppSession.user()?.id,
      offline: global.AppOffline.isOffline()
    }, origin);
  }
  global.addEventListener('message', event => {
    if (event.source !== global.parent || (origin !== '*' && event.origin !== origin)) return;
    if (event.data?.demo === 'persona') {
      if (event.data.userId) global.Presenter.loginAs(event.data.userId);
      else {
        global.AppSession.logout();
        global.App.go('#/login');
      }
    } else if (event.data?.demo === 'offline') global.AppOffline.toggle();
    else return;
    report();
  });
  global.addEventListener('storage', event => {
    if (event.key === global.StorageService.RESET_KEY) report();
  });
  global.addEventListener('hashchange', report);
  global.addEventListener('load', report);
})(window);
