(function (global) {
  'use strict';

  // Screens shared by every role: login (placeholder until S02), alerts, me, and the component catalog (X02).
  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const U = () => global.UI;
  const esc = (v) => global.UI.esc(v);

  const APP_VERSION = 'Prototype S01 · 04 Dec 2026';

  function greeting() {
    const m = S().getNowMinutes();
    return m < 12 * 60 ? 'Good morning' : m < 17 * 60 ? 'Good afternoon' : 'Good evening';
  }
  function firstName(u) { return (u && (u.first_name || '')) || ''; }

  // Header for home screens: greeting, first name, the demo date and role.
  function homeHeaderFor(ctx) {
    return { hello: greeting(), name: firstName(ctx.user), sub: `${U().dayLabel(S().getRefDate())}, ${U().fullDate(S().getRefDate())} · ${ctx.user.role}` };
  }

  // Placeholder for a tab or screen that a later session builds. All of these must be gone by S07.
  function placeholder({ code, title, session, items = [] }) {
    return `<div class="screen-pad"><div class="ph">
      <span class="ph-code">${esc(code)}</span>
      <h2 class="ph-title">${esc(title)}</h2>
      <p class="ph-when">Coming in ${esc(session)}</p>
      ${items.length ? `<ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}
    </div></div>`;
  }

  global.Screens = { placeholder, homeHeaderFor, greeting, APP_VERSION };

  // ------------------------------------------------------------------ Login (placeholder; the real A01 is built in S02)
  global.App.route('/login', {
    title: 'Log in', screen: 'A01', public: true, guestOnly: true, header: 'login', white: true,
    render: () => `<div class="fill" style="display:flex;flex-direction:column">
      <div class="login-top"><div class="lt-mark"><span class="app-mark"><i class="bi bi-truck-front-fill"></i></span>
        <div><div class="lt-name">MSPV Transport</div><div class="lt-tag">Fleet &amp; Driver Management</div></div></div></div>
      ${U().CURVE_BIG}
      <div class="screen-pad t-center" style="padding-top:8px">
        <h1 class="t-title">Welcome back</h1>
        <p class="t-body" style="margin:8px 0 20px">The login screen arrives in S02.<br>For now, choose a demo user.</p>
        ${U().btnPrimary('Choose a demo user', { icon: 'people', attrs: { 'data-open-presenter': true } })}
        <p class="t-caption" style="margin-top:14px">Accounts are created by your <b style="color:var(--primary)">administrator</b></p>
      </div>
      <div class="login-illus"><img src="assets/img/login-truck.png" alt=""></div>
    </div>`,
    mount: (root) => {
      const b = root.querySelector('[data-open-presenter]');
      if (b) b.addEventListener('click', () => global.Presenter.open());
    }
  });

  // ------------------------------------------------------------------ Alerts (A06, S02)
  global.App.route('/alerts', {
    title: 'Alerts', screen: 'A06', header: 'inner',
    render: (ctx) => placeholder({
      code: 'A06', title: 'Alerts', session: 'S02',
      items: [`Your inbox: ${F().inbox(ctx.user.id).length} message(s), ${F().unreadCount(ctx.user.id)} unread`, 'Tap a message to open the trip, run or request', 'Mark all as read']
    })
  });

  // ------------------------------------------------------------------ Me (A07, S02). Log out works already.
  global.App.route('/me', {
    title: 'Me', screen: 'A07', tab: 'me', header: 'tab',
    render: (ctx) => {
      const u = ctx.user;
      const items = ['Profile'];
      if (F().can('own_transport', u.id) && u.role !== 'Employee') items.push('My transport');
      // Employees have a Requests tab and production managers request from their Requests tab.
      if (F().can('request_vehicle', u.id) && !['Employee', 'Production Manager'].includes(u.role)) items.push('Request a vehicle');
      if (u.role === 'Driver') items.push('My hours');
      items.push('Change password', 'Help: call or WhatsApp the administrator');
      return `${placeholder({ code: 'A07', title: 'Me', session: 'S02', items })}
        <div class="screen-pad" style="padding-top:0">
          ${U().card(`<div style="display:flex;align-items:center;gap:12px">${U().avatar([u.first_name, u.last_name].filter(Boolean).join(' '))}
            <div style="min-width:0"><div class="t-label" style="color:#000">${esc([u.first_name, u.last_name].filter(Boolean).join(' '))}</div>
            <div class="t-caption">${esc(u.role)} · ${esc(u.designation || '')}</div></div></div>`)}
          <div style="margin-top:16px">${U().btnSecondary('Log out', { icon: 'box-arrow-right', attrs: { 'data-logout': true } })}</div>
          <p class="t-caption t-center" style="margin-top:16px">${esc(APP_VERSION)}</p>
        </div>`;
    },
    mount: (root) => {
      root.querySelector('[data-logout]').addEventListener('click', async () => {
        const ok = await U().confirmSheet({ title: 'Log out?', message: 'You will need your email and password to log in again.', confirmLabel: 'Log out', icon: 'box-arrow-right' });
        if (!ok) return;
        global.AppSession.logout();
        global.App.go('#/login');
      });
    }
  });

  // ------------------------------------------------------------------ Component catalog (X02, presenter only)
  global.App.route('/catalog', {
    title: 'Component catalog', screen: 'X02', public: true, hidden: true, header: 'inner',
    render: () => global.Catalog.render(),
    mount: (root) => global.Catalog.mount(root)
  });
})(window);
