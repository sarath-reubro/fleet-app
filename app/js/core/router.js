(function (global) {
  'use strict';

  // Hash router for the app (bible Part 2.5). It owns the header, the bottom tab bar, the back button and scroll restore.
  //   App.route(pattern, { title, tab, roles, perm, header, screen, public, render(ctx), mount(root, ctx) })
  //   header: 'home' (curved blue) | 'tab' (white title bar) | 'inner' (back chevron) | 'none'
  //   ctx: { params, query, path, user, role, driver }

  const S = () => global.StorageService;
  const F = () => global.FieldService;

  // Tabs per role (Part 3.3). perm: any-of list from Settings → Roles & permissions (Part 2.9).
  // Department heads: Home (H01), Requests, Fleet (view only), Me.
  const ROLE_TABS = {
    'Department Head': [
      { key: 'home', label: 'Home', icon: 'house-door', iconActive: 'house-door-fill', href: '#/home' },
      { key: 'requests', label: 'Requests', icon: 'card-checklist', iconActive: 'card-checklist', href: '#/requests', perm: ['request_vehicle'] },
      { key: 'fleet', label: 'Fleet', icon: 'grid', iconActive: 'grid-fill', href: '#/fleet/vehicles', perm: ['view_fleet_board'] },
      { key: 'me', label: 'Me', icon: 'person-circle', iconActive: 'person-circle', href: '#/me' }
    ],
    'Driver': [
      { key: 'today', label: 'Today', icon: 'calendar-event', iconActive: 'calendar-event-fill', href: '#/driver/today', perm: ['driver_functions'] },
      { key: 'trips', label: 'Trips', icon: 'signpost-split', iconActive: 'signpost-split-fill', href: '#/driver/trips', perm: ['driver_functions'] },
      { key: 'vehicle', label: 'Vehicle', icon: 'truck-front', iconActive: 'truck-front-fill', href: '#/driver/vehicle', perm: ['driver_functions'] },
      { key: 'me', label: 'Me', icon: 'person-circle', iconActive: 'person-circle', href: '#/me' }
    ],
    'Production Manager': [
      { key: 'home', label: 'Home', icon: 'house-door', iconActive: 'house-door-fill', href: '#/pm/home' },
      { key: 'trips', label: 'Trips', icon: 'signpost-split', iconActive: 'signpost-split-fill', href: '#/pm/trips' },
      { key: 'requests', label: 'Requests', icon: 'inbox', iconActive: 'inbox-fill', href: '#/pm/requests', perm: ['approve_requests', 'request_vehicle'] },
      { key: 'fleet', label: 'Fleet', icon: 'grid', iconActive: 'grid-fill', href: '#/fleet/vehicles', perm: ['view_fleet_board'] },
      { key: 'me', label: 'Me', icon: 'person-circle', iconActive: 'person-circle', href: '#/me' }
    ],
    'Management': [
      { key: 'home', label: 'Home', icon: 'house-door', iconActive: 'house-door-fill', href: '#/mgmt/home' },
      { key: 'fleet', label: 'Fleet', icon: 'grid', iconActive: 'grid-fill', href: '#/fleet/vehicles', perm: ['view_fleet_board'] },
      { key: 'reports', label: 'Reports', icon: 'bar-chart', iconActive: 'bar-chart-fill', href: '#/reports', perm: ['view_reports'] },
      { key: 'me', label: 'Me', icon: 'person-circle', iconActive: 'person-circle', href: '#/me' }
    ]
  };

  const routes = [];
  let els = {};
  let current = null;            // { route, params, query, path, hash }
  let renderCount = 0;
  let formDirty = false;
  const scrollByHash = {};
  const navStack = [];           // in-app history, for the back button
  let goingBack = false;
  const splitSelections = new Map();

  function allowedByPerm(perm, user) {
    if (!perm || !perm.length) return true;
    return perm.some(p => F().can(p, user.id));
  }

  function tabsFor(user) {
    if (!user) return [];
    return (ROLE_TABS[user.role] || []).filter(t => allowedByPerm(t.perm, user));
  }

  function homeFor(user) {
    const tabs = tabsFor(user);
    return tabs.length ? tabs[0].href : '#/me';
  }

  function route(pattern, opts) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/\//g, '\\/').replace(/:([A-Za-z0-9_]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ pattern, re, keys, header: 'inner', ...opts });
  }

  function parseHash() {
    const raw = (global.location.hash || '').replace(/^#/, '') || '/';
    const [p, q] = raw.split('?');
    return { path: p.startsWith('/') ? p : '/' + p, query: new URLSearchParams(q || ''), hash: '#' + raw };
  }

  function match(path) {
    for (const r of routes) {
      const m = path.match(r.re);
      if (m) {
        const params = {};
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        return { route: r, params };
      }
    }
    return null;
  }

  function go(hash, { replace = false } = {}) {
    const target = hash.startsWith('#') ? hash : '#' + hash;
    // Replacing the same hash reloads the page in Chrome and drops an open sheet. Draw it again instead.
    if (global.location.hash === target) { dispatch(); return; }
    if (replace) { global.location.replace(target); return; }
    global.location.hash = target;
  }

  function back() {
    const user = global.AppSession.user();
    if (navStack.length > 1) {
      navStack.pop();
      const prev = navStack[navStack.length - 1];
      goingBack = true;
      go(prev);
      return;
    }
    const parent = current && current.route.parent;
    const dest = typeof parent === 'function'
      ? parent({ params: current.params, query: current.query, user, role: user ? user.role : null })
      : parent;
    go(dest || (user ? homeFor(user) : '#/login'));
  }

  function bellCount(user) { return user ? F().unreadCount(user.id) : 0; }

  function renderHeader(r, ctx) {
    const user = ctx.user;
    const title = typeof r.title === 'function' ? r.title(ctx) : r.title;
    const statusOnBlue = r.header === 'home' || r.header === 'login';
    if (els.statusBar) els.statusBar.classList.toggle('on-blue', statusOnBlue);
    if (els.screenWrap) els.screenWrap.classList.toggle('on-blue-top', statusOnBlue);
    if (r.header === 'none' || r.header === 'login') return '';
    if (r.header === 'home') {
      const h = typeof r.homeHeader === 'function' ? r.homeHeader(ctx) : {};
      return global.UI.homeHeader({ hello: h.hello, name: h.name || title, sub: h.sub, bellCount: user ? bellCount(user) : null });
    }
    if (r.header === 'tab') return global.UI.appHeader({ title, bellCount: user ? bellCount(user) : null });
    return global.UI.appHeader({ title, back: true });
  }

  function renderTabs(r, ctx) {
    if (!ctx.user || !r.tab) return '';
    const tabs = tabsFor(ctx.user).map(t => ({ ...t, active: t.key === r.tab }));
    return global.UI.tabBar(tabs);
  }

  function dispatch(opts = {}) {
    const { path, query, hash } = parseHash();
    const user = global.AppSession.user();
    let m = match(path);

    if (!m) { go(user ? homeFor(user) : '#/login', { replace: true }); return; }
    const base = m.route;
    if (!base.public && !user) { go('#/login', { replace: true }); return; }
    if (base.guestOnly && user) { go(homeFor(user), { replace: true }); return; }
    // A first login with a temporary password (users.must_change_password) goes to the change screen first (A05).
    if (user && user.must_change_password && base.pattern !== '/change-password' && base.pattern !== '/catalog') { go('#/change-password?forced=1', { replace: true }); return; }
    if (user && !base.public) {
      const roleOk = !base.roles || base.roles.includes(user.role);
      if (!roleOk || !allowedByPerm(base.perm, user)) { go(homeFor(user), { replace: true }); return; }
    }

    // Dispatch generates today's and tomorrow's runs, and escalates a driver change whose answer time has passed.
    // Management uses the read-only projections. A live re-render does not write.
    if (!opts.rerender && user?.role !== 'Management') {
      try { global.FieldService.syncTransportRuns(); } catch (e) { console.error('Run sync failed', e); }
      try { if (global.RequestService) global.RequestService.escalateDueChanges(); } catch (e) { console.error('Change escalation failed', e); }
    }

    const ctx = { params: m.params, query, path, hash, user, role: user ? user.role : null, driver: user ? global.FieldService.myDriver(user.id) : null };
    // tab and header may depend on the role (e.g. #/requests is a tab for a department head, an inner screen for others).
    const r = { ...base, tab: typeof base.tab === 'function' ? base.tab(ctx) : base.tab, header: typeof base.header === 'function' ? base.header(ctx) : base.header };
    const sameScreen = current && current.hash === hash;
    if (current && !sameScreen) scrollByHash[current.hash] = els.screen.scrollTop;
    if (!sameScreen && !opts.rerender) {
      if (goingBack) { goingBack = false; }
      else if (navStack[navStack.length - 1] !== hash) {
        if (r.tab) navStack.length = 0; // a tab is a fresh start
        navStack.push(hash);
      }
    }

    const keepScroll = sameScreen || opts.rerender ? els.screen.scrollTop : ((opts.restore && scrollByHash[hash]) || 0);

    global.UI.closeAllSheets();
    els.app.classList.toggle('white', !!r.white);
    els.header.innerHTML = renderHeader(r, ctx);
    if (global.AppOffline) global.AppOffline.renderBar();
    let html = '';
    try { html = r.render(ctx) || ''; } catch (e) { console.error('Screen failed to render', e); html = global.UI.emptyState({ icon: 'exclamation-triangle', text: 'This screen could not be shown. Go back and try again.' }); }
    // A fresh root per render, so screens can attach listeners in mount() without piling them up.
    els.screen.innerHTML = `<div class="screen-root">${html}</div>`;
    const root = els.screen.firstElementChild;
    els.screen.setAttribute('data-screen', r.screen || r.pattern);
    els.screen.setAttribute('data-route', r.pattern);
    els.screen.dataset.renders = String(++renderCount);
    els.tabBar.innerHTML = renderTabs(r, ctx);
    // The driver's big action is placed between the screen and the tab bar.
    const big = root.querySelector(':scope > [data-big-action]');
    els.fixedAction.innerHTML = '';
    if (big) els.fixedAction.appendChild(big);
    formDirty = false;
    current = { route: r, params: m.params, query, path, hash, ctx };
    if (r.mount) { try { r.mount(root, ctx); } catch (e) { console.error('Screen wiring failed', e); } }
    els.screen.scrollTop = keepScroll;
    document.title = `${(typeof r.title === 'function' ? r.title(ctx) : r.title) || 'MSPV Transport'} · MSPV Transport`;
    if (global.Presenter) global.Presenter.refresh();
    if (global.AppShell) global.AppShell.refreshStatusBar();
    if (global.AppPush) global.AppPush.check();
  }

  // Data changed in another tab or frame (Part 2.8): re-render, unless a sheet is open or a form has unsaved input.
  function onDataChange() {
    if (global.AppShell) global.AppShell.refreshStatusBar();
    const user = global.AppSession.user();
    if (current && !current.route.public && !user) { go('#/login', { replace: true }); return; }
    if (global.UI.isSheetOpen() || formDirty) { showUpdatedPill(); refreshChrome(); if (global.AppPush) global.AppPush.check(); return; }
    dispatch({ rerender: true });
  }

  // Header bell and tab bar only (used while the screen itself must not re-render).
  function refreshChrome() {
    if (!current) return;
    const ctx = { ...current.ctx, user: global.AppSession.user() };
    if (!ctx.user) return;
    const bellEl = els.header.querySelector('[data-bell]');
    if (bellEl) bellEl.outerHTML = global.UI.bell(bellCount(ctx.user));
    els.tabBar.innerHTML = renderTabs(current.route, ctx);
    if (global.AppOffline) global.AppOffline.renderBar();
    if (global.Presenter) global.Presenter.refresh();
  }

  function showUpdatedPill() {
    if (els.app.querySelector('[data-updated-pill]')) return;
    els.pillHost.innerHTML = global.UI.updatedPillHtml();
  }

  function install(elements) {
    els = elements;
    global.addEventListener('hashchange', () => dispatch({ restore: true }));
    els.app.addEventListener('click', e => {
      if (e.target.closest('[data-back]')) { e.preventDefault(); back(); return; }
      if (e.target.closest('[data-updated-pill]')) { els.pillHost.innerHTML = ''; global.UI.closeAllSheets(); dispatch({ rerender: true }); return; }
      const goEl = e.target.closest('[data-go]');
      if (goEl) { e.preventDefault(); go(goEl.getAttribute('data-go')); }
    });
    const markDirty = e => { if (els.screen.contains(e.target) && e.target.matches('input, select, textarea')) formDirty = true; };
    els.screen.addEventListener('input', markDirty, true);
    els.screen.addEventListener('change', markDirty, true);
    global.FieldService.onDataChange(() => { els.pillHost.innerHTML = ''; onDataChange(); });
  }

  function start() {
    if (!global.location.hash || global.location.hash === '#' || global.location.hash === '#/') {
      const user = global.AppSession.user();
      global.location.replace(user ? homeFor(user) : '#/login');
    }
    dispatch();
  }

  // Can the logged-in user open this hash? (route exists, role and permission allow it). Used by alerts and the push banner.
  function canOpen(hash) {
    const raw = String(hash || '').replace(/^#/, '');
    const path = raw.split('?')[0];
    const m = match(path.startsWith('/') ? path : '/' + path);
    if (!m) return false;
    const user = global.AppSession.user();
    if (m.route.public) return true;
    if (!user) return false;
    return (!m.route.roles || m.route.roles.includes(user.role)) && allowedByPerm(m.route.perm, user);
  }

  function mountDetails(root, ctx, selector) {
    const list = root.querySelector('.split-list');
    const pane = root.querySelector('.split-detail');
    const detail = pane.querySelector('[data-split-detail]');
    const key = ctx.user.id + ctx.path;
    const links = [...list.querySelectorAll(selector)];

    function open(link) {
      const hash = link.getAttribute('href');
      if (!canOpen(hash)) return;
      const [path, query] = hash.slice(1).split('?');
      const { route, params } = match(path);
      const detailCtx = { ...ctx, path, hash, params, query: new URLSearchParams(query || '') };
      detail.innerHTML = route.render(detailCtx) || '';
      detail.dataset.selection = hash;
      route.mount?.(detail, detailCtx);
      pane.classList.add('has-selection');
      links.forEach(item => item.toggleAttribute('data-selected', item === link));
      splitSelections.set(key, hash);
    }

    links.forEach(link => link.addEventListener('click', e => {
      if (getComputedStyle(pane).display === 'none' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      open(link);
    }));
    const selected = links.find(link => link.getAttribute('href') === splitSelections.get(key));
    if (selected && getComputedStyle(pane).display !== 'none') open(selected);
  }

  function rerender() { els.pillHost.innerHTML = ''; dispatch({ rerender: true }); }

  // Route list for the test tools: patterns without parameters that this user may open.
  function routesFor(user) {
    return routes.filter(r => !r.keys.length && !r.public && !r.hidden && (!r.roles || r.roles.includes(user.role)) && allowedByPerm(r.perm, user)).map(r => '#' + r.pattern);
  }

  global.App = {
    route, go, back, start, install, rerender, dataChanged: onDataChange, routesFor, tabsFor, homeFor, canOpen, mountDetails, ROLE_TABS,
    get routes() { return routes.map(r => r.pattern); },
    get current() { return current; },
    markFormDirty(v = true) { formDirty = v; }
  };
})(window);
