(function (global) {
  'use strict';

  const routes = [];

  function register(pattern, handler, options = {}) {
    const keys = [];
    const regexStr = '^' + pattern
      .replace(/\//g, '\\/')
      .replace(/:([A-Za-z0-9_]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$';
    routes.push({ pattern, regex: new RegExp(regexStr), keys, handler, public: !!options.public });
  }

  function getCurrentHashPath() {
    const raw = window.location.hash || '#/dashboard';
    const path = raw.replace(/^#/, '');
    return path.startsWith('/') ? path : '/' + path;
  }

  function navigate(path) {
    const target = path.startsWith('#') ? path : '#' + path;
    if (window.location.hash === target) {
      dispatch();
    } else {
      window.location.hash = target;
    }
  }

  function reload() {
    dispatch();
  }

  function renderAuthShell(contentHtml) {
    document.getElementById('appRoot').innerHTML = `
      <div class="auth-wrapper">
        <div class="auth-card">${contentHtml}</div>
      </div>
    `;
  }

  function ensureAppShell() {
    if (document.getElementById('mainContent')) return;
    document.getElementById('appRoot').innerHTML = `
      <div class="app-shell">
        <div class="sidebar-backdrop" id="sidebarBackdrop"></div>
        <aside class="app-sidebar no-print" id="appSidebar">
          <div class="sidebar-brand" id="sidebarBrand"></div>
          <nav class="sidebar-nav" id="sidebarNav"></nav>
        </aside>
        <div class="app-main">
          <header class="app-topbar no-print" id="appTopbar"></header>
          <main class="app-content" id="mainContent"></main>
          <footer class="app-footer no-print">
            <div>Fleet &amp; Driver Management &middot; Admin panel prototype for client review</div>
            <div><a href="#/dashboard" class="text-decoration-none">Dashboard</a> &middot; <button type="button" class="btn btn-link btn-sm p-0 text-decoration-none" id="footerProtoToolsBtn">Prototype Tools</button></div>
          </footer>
        </div>
      </div>
    `;
    document.getElementById('sidebarBackdrop')?.addEventListener('click', () => {
      document.getElementById('appSidebar')?.classList.remove('open');
      document.getElementById('sidebarBackdrop')?.classList.remove('show');
    });
    document.getElementById('footerProtoToolsBtn')?.addEventListener('click', () => {
      global.HeaderComponent.openPrototypeToolsModal();
    });
  }

  function dispatch(opts) {
    formTouchedSinceRender = false;
    const fullPath = getCurrentHashPath();
    const [pathOnly, queryStr] = fullPath.split('?');
    const query = new URLSearchParams(queryStr || '');

    const isAuth = global.AuthService.isAuthenticated();
    const currentAdmin = global.AuthService.getCurrentAdmin();

    // Find matching route
    let matched = null;
    let params = {};
    for (const r of routes) {
      const m = pathOnly.match(r.regex);
      if (m) {
        matched = r;
        r.keys.forEach((k, idx) => { params[k] = decodeURIComponent(m[idx + 1]); });
        break;
      }
    }

    if (!matched) {
      matched = routes.find(r => r.pattern === (isAuth ? '/dashboard' : '/login'));
    }

    if (!matched.public && !isAuth) {
      navigate('/login');
      return;
    }

    if (matched.public && isAuth && ['/login', '/forgot-password', '/verify-otp', '/reset-password'].includes(pathOnly)) {
      navigate('/dashboard');
      return;
    }

    // Force password change on first login before dashboard access
    if (!matched.public && isAuth && currentAdmin && currentAdmin.must_change_password && pathOnly !== '/settings/password') {
      global.UI.toast('First login requires changing your temporary password.', 'warning');
      navigate('/settings/password');
      return;
    }

    if (matched.public) {
      matched.handler({ params, query, renderAuthShell });
    } else {
      // Keep generated runs in line with timetables, assignments, leave and replacements before every screen.
      try { global.DailyTransportEngine.syncFutureRuns(); } catch (e) { console.error('Run sync failed', e); }
      // Not on a live refresh: a save from this tab then could undo what the phone saves at the same moment.
      try { if (global.RequestService && !(opts && opts.live)) global.RequestService.escalateDueChanges(); } catch (e) { console.error('Change escalation failed', e); }
      ensureAppShell();
      global.SidebarComponent.render(pathOnly);
      global.HeaderComponent.render();
      const container = document.getElementById('mainContent');
      matched.handler({ container, params, query, path: pathOnly });
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  // Mobile app (Dec 2026): live refresh. When another tab or frame (the mobile app) changes the shared
  // demo data, re-render the open screen after 400 ms. Skipped while a modal is open or after the user
  // has typed or changed a field on this screen since it was rendered (only the top-bar badges refresh then).
  const SHARED_DB_KEY = 'fdms11_prototype_db';
  let formTouchedSinceRender = false;
  let liveRefreshTimer = null;
  function markFormTouched(e) {
    const root = document.getElementById('appRoot');
    if (root && e.target && root.contains(e.target)) formTouchedSinceRender = true;
  }
  function liveRefresh() {
    if (!global.AuthService.isAuthenticated() || !document.getElementById('mainContent')) return;
    if (document.querySelector('.modal.show, .offcanvas.show')) return;
    if (formTouchedSinceRender) {
      try { global.AppUI.refreshTopbarBadges(); } catch (e) { console.warn('Badge refresh failed', e); }
      return;
    }
    const y = window.scrollY;
    dispatch({ live: true });
    window.scrollTo({ top: y, behavior: 'instant' });
  }

  function start() {
    global.StorageService.init();
    document.addEventListener('input', markFormTouched, true);
    document.addEventListener('change', markFormTouched, true);
    window.addEventListener('storage', e => {
      if (e.key !== SHARED_DB_KEY && e.key !== null) return;
      clearTimeout(liveRefreshTimer);
      liveRefreshTimer = setTimeout(liveRefresh, 400);
    });
    window.addEventListener('hashchange', dispatch);
    if (!window.location.hash) {
      window.location.hash = global.AuthService.isAuthenticated() ? '#/dashboard' : '#/login';
    } else {
      dispatch();
    }
  }

  global.Router = { register, navigate, reload, start };
  global.AppUI = {
    refreshTopbarBadges: () => {
      if (global.AuthService.isAuthenticated()) {
        global.HeaderComponent.render();
        global.SidebarComponent.render(getCurrentHashPath().split('?')[0]);
      }
    }
  };
})(window);
