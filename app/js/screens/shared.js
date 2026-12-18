(function (global) {
  'use strict';

  // Screens shared by every role (S02): login A01, forgot password A02–A04, change password A05/A08, alerts A06, me A07,
  // and the component catalog X02. My transport (A09/A10) is in transport.js, requests (A11–A13) in requests.js.
  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const U = () => global.UI;
  const V = () => global.ValidationService;
  const esc = (v) => global.UI.esc(v);

  const APP_VERSION = 'Prototype S07 · 04 Dec 2026';

  function greeting() {
    const m = S().getNowMinutes();
    return m < 12 * 60 ? 'Good morning' : m < 17 * 60 ? 'Good afternoon' : 'Good evening';
  }
  function firstName(u) { return (u && (u.first_name || '')) || ''; }
  const fullName = (u) => (u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : '');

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

  // "10:32" today, "Wed 02 Dec · 17:05" on other days.
  function whenText(ts) {
    if (!ts) return '';
    const d = String(ts).slice(0, 10);
    const t = V().formatTimeOnly(ts);
    return d === S().getRefDate() ? t : `${U().dayLabel(d)} · ${t}`;
  }

  // Phone numbers: tel: links; WhatsApp needs digits only.
  const telHref = (phone) => `tel:${String(phone || '').replace(/[^\d+]/g, '')}`;
  const waHref = (phone, text) => `https://wa.me/${String(phone || '').replace(/\D/g, '')}${text ? '?text=' + encodeURIComponent(text) : ''}`;

  // ------------------------------------------------------------------ Password strength hints (A04, A05, A08)
  const PW_RULES = [
    ['len', 'At least 8 characters', (s) => s.length >= 8],
    ['upper', 'A capital letter (A–Z)', (s) => /[A-Z]/.test(s)],
    ['lower', 'A small letter (a–z)', (s) => /[a-z]/.test(s)],
    ['num', 'A number (0–9)', (s) => /[0-9]/.test(s)],
    ['sym', 'A symbol, like @ # ! or *', (s) => /[^A-Za-z0-9]/.test(s)]
  ];
  function pwHints() {
    return `<ul class="pw-hints" data-pw-hints aria-live="polite">${PW_RULES.map(([k, label]) => `<li data-rule="${k}"><i class="bi bi-circle" aria-hidden="true"></i><span>${esc(label)}</span></li>`).join('')}</ul>`;
  }
  function wirePwHints(root, inputName) {
    const input = root.querySelector(`[name="${inputName}"]`);
    const box = root.querySelector('[data-pw-hints]');
    if (!input || !box) return;
    const update = () => {
      PW_RULES.forEach(([k, , test]) => {
        const li = box.querySelector(`[data-rule="${k}"]`);
        const ok = test(input.value || '');
        li.classList.toggle('ok', ok);
        li.querySelector('i').className = `bi ${ok ? 'bi-check-circle-fill' : 'bi-circle'}`;
      });
    };
    input.addEventListener('input', update);
    update();
  }

  // Show {field: message} errors from a FieldService result under the matching fields.
  function showErrors(root, res, map = {}) {
    root.querySelectorAll('.field.has-error').forEach(f => U().setFieldError(root, f.dataset.field, ''));
    const box = root.querySelector('[data-form-alert]');
    if (box) box.innerHTML = '';
    if (!res || res.ok) return;
    if (res.errors) {
      Object.entries(res.errors).forEach(([k, msg]) => {
        const name = map[k] || k;
        if (root.querySelector(`[data-field="${name}"]`)) U().setFieldError(root, name, msg);
        else if (box) box.innerHTML = formAlert(msg);
      });
      return;
    }
    const name = res.field && (map[res.field] || res.field);
    if (name && name !== 'form' && root.querySelector(`[data-field="${name}"]`)) U().setFieldError(root, name, res.error);
    else if (box) box.innerHTML = formAlert(res.error, res.locked ? 'lock-fill' : 'exclamation-circle-fill');
  }
  function formAlert(msg, ic = 'exclamation-circle-fill') {
    return `<div class="form-alert" role="alert"><i class="bi bi-${esc(ic)}" aria-hidden="true"></i><span>${esc(msg)}</span></div>`;
  }

  // Help (Me → Help): call or WhatsApp the administrator.
  function openHelp() {
    const c = F().helpContact();
    const body = c.phone
      ? `<p class="sh-msg">Questions about your transport, a trip or your account? Call or message the transport administrator${c.company ? ' at ' + esc(c.company) : ''}.</p>
         <div class="help-contact">${U().avatar(c.name || 'Administrator')}<div><div class="t-label" style="color:#000">${esc(c.name || 'Administrator')}</div><div class="t-caption num">${esc(c.phone)}</div></div></div>`
      : `<p class="sh-msg">Ask the transport administrator at the office. Their phone number is not set up yet.</p>`;
    const actions = c.phone
      ? `<a class="btn btn-primary btn-block" href="${esc(telHref(c.phone))}"><i class="bi bi-telephone-fill" aria-hidden="true"></i><span>Call the administrator</span></a>
         <a class="btn btn-secondary btn-block" href="${esc(waHref(c.phone, 'Hello, I need help with the MSPV Transport app.'))}" target="_blank" rel="noopener"><i class="bi bi-whatsapp" aria-hidden="true"></i><span>WhatsApp</span></a>`
      : U().btnSecondary('Close', { attrs: { 'data-sheet-close': true } });
    const s = U().sheet({ title: 'Help', body, actions });
    const close = s.el.querySelector('.sh-actions [data-sheet-close]');
    if (close) close.addEventListener('click', () => s.close());
  }

  global.Screens = { placeholder, homeHeaderFor, greeting, whenText, telHref, waHref, showErrors, formAlert, pwHints, wirePwHints, openHelp, fullName, APP_VERSION };

  // ================================================================== A01 Login (designer's v0 PNG)
  // The blue shape is traced from the PNG (393 px wide, below the 44 px status bar).
  const LOGIN_CURVE = `<svg class="login-shape" viewBox="0 0 393 142" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" d="M0 0H393V75.3C392.2 76.3 394.8 74.9 388 81.3C381.2 87.7 364 105.5 352 113.5C340 121.5 328 125.5 316 129.5C304 133.5 292 135.5 280 137.3C268 139.1 256 139.9 244 140.5C232 141.1 220 140.9 208 140.7C196 140.5 184 139.8 172 139.1C160 138.3 148 137.3 136 136.2C124 135.1 112 133.8 100 132.5C88 131.2 76 129.7 64 128.2C52 126.7 38.7 124.9 28 123.5C17.3 122.1 4.7 120.2 0 119.6Z"/></svg>`;

  function authHero() {
    return `<div class="login-hero">${LOGIN_CURVE}
      <div class="lt-mark"><span class="app-mark"><i class="bi bi-truck-front-fill" aria-hidden="true"></i></span>
        <div><div class="lt-name">MSPV Transport</div><div class="lt-tag">Fleet &amp; Driver Management</div></div></div>
    </div>`;
  }

  global.App.route('/login', {
    title: 'Log in', screen: 'A01', public: true, guestOnly: true, header: 'login', white: true,
    render: (ctx) => `<div class="login">
      ${authHero()}
      <form class="login-form" novalidate data-login>
        <h1 class="login-title">Welcome back</h1>
        <p class="login-sub">Log in with the email from your administrator</p>
        <div data-form-alert></div>
        ${U().field({ label: 'Email', name: 'email', type: 'email', placeholder: 'name@company.com', autocomplete: 'username', inputmode: 'email', value: ctx.query.get('email') || '' })}
        ${U().field({ label: 'Password', name: 'password', type: 'password', placeholder: '••••••••', autocomplete: 'current-password' })}
        <div class="login-forgot"><a href="#/forgot" data-forgot>Forgot password?</a></div>
        ${U().btnPrimary('Log in', { type: 'submit', attrs: { 'data-login-btn': true } })}
        <p class="login-note">Accounts are created by your <b>administrator</b></p>
      </form>
      <div class="login-illus"><img src="assets/img/login-truck.png" alt=""></div>
    </div>`,
    mount: (root) => {
      const form = root.querySelector('[data-login]');
      const email = form.querySelector('[name=email]');
      root.querySelector('[data-forgot]').addEventListener('click', (e) => {
        e.preventDefault();
        global.App.go('#/forgot' + (email.value.trim() ? '?email=' + encodeURIComponent(email.value.trim()) : ''));
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = U().formValues(form);
        const res = global.AppSession.loginWithPassword(v.email, v.password);
        showErrors(form, res);
        if (!res.ok) { if (res.field === 'password') form.querySelector('[name=password]').select(); return; }
        global.App.markFormDirty(false);
        if (res.mustChangePassword) global.App.go('#/change-password?forced=1');
        else global.App.go(global.App.homeFor(res.user));
        U().toast(`Welcome, ${firstName(res.user)}`);
      });
    }
  });

  // ================================================================== A02–A04 Forgot password
  const authPage = (inner) => `<div class="auth-page">${inner}</div>`;

  global.App.route('/forgot', {
    title: 'Forgot password', screen: 'A02', public: true, guestOnly: true, header: 'inner', white: true,
    render: (ctx) => authPage(`
      <div class="auth-icon"><i class="bi bi-envelope-open" aria-hidden="true"></i></div>
      <h1 class="auth-title">Forgot your password?</h1>
      <p class="auth-sub">Enter the email your administrator gave you. We will send you a 6-digit code.</p>
      <form novalidate data-forgot-form>
        <div data-form-alert></div>
        ${U().field({ label: 'Email', name: 'email', type: 'email', placeholder: 'name@company.com', autocomplete: 'username', inputmode: 'email', value: ctx.query.get('email') || '' })}
        ${U().btnPrimary('Send code', { type: 'submit' })}
      </form>`),
    mount: (root) => {
      const form = root.querySelector('[data-forgot-form]');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const res = F().requestCode(form.querySelector('[name=email]').value);
        showErrors(form, res);
        if (!res.ok) return;
        global.App.markFormDirty(false);
        global.App.go('#/forgot/code');
      });
    }
  });

  global.App.route('/forgot/code', {
    title: 'Enter the code', screen: 'A03', public: true, guestOnly: true, hidden: true, header: 'inner', white: true, parent: '#/forgot',
    render: () => {
      const ch = F().getChallenge();
      if (!ch) return authPage(U().emptyState({ icon: 'envelope-exclamation', text: 'Ask for a code first.', action: 'Forgot password', href: '#/forgot' }));
      return authPage(`
        <div class="auth-icon"><i class="bi bi-shield-lock" aria-hidden="true"></i></div>
        <h1 class="auth-title">Enter the code</h1>
        <p class="auth-sub">We sent a 6-digit code to <b>${esc(ch.email)}</b>. It works for 5 minutes.</p>
        <div class="demo-note" role="note"><i class="bi bi-info-circle-fill" aria-hidden="true"></i><span>Demo code: <b class="num" data-demo-code>${esc(ch.code)}</b><br><small>A real phone gets this code by email. No email is sent in the demo.</small></span></div>
        <form novalidate data-code-form>
          <div data-form-alert></div>
          ${U().field({ label: '6-digit code', name: 'code', type: 'text', placeholder: '123456', inputmode: 'numeric', autocomplete: 'one-time-code' })}
          ${U().btnPrimary('Check code', { type: 'submit' })}
          <div class="t-center" style="margin-top:8px">${U().btnText('Send a new code', { attrs: { 'data-resend': true } })}</div>
        </form>`);
    },
    mount: (root) => {
      const form = root.querySelector('[data-code-form]');
      if (!form) return;
      const input = form.querySelector('[name=code]');
      input.setAttribute('maxlength', '6');
      input.classList.add('code-input');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const res = F().verifyCode(input.value);
        showErrors(form, res);
        if (!res.ok) return;
        global.App.markFormDirty(false);
        global.App.go('#/forgot/new');
      });
      form.querySelector('[data-resend]').addEventListener('click', () => {
        const ch = F().getChallenge();
        const res = F().requestCode(ch ? ch.email : '');
        if (res.ok) { global.App.rerender(); U().toast('A new code was sent.'); }
      });
    }
  });

  global.App.route('/forgot/new', {
    title: 'New password', screen: 'A04', public: true, guestOnly: true, hidden: true, header: 'inner', white: true, parent: '#/forgot',
    render: () => {
      const ch = F().getChallenge();
      if (!ch || !ch.verified) return authPage(U().emptyState({ icon: 'shield-exclamation', text: 'Check the code from your email first.', action: 'Forgot password', href: '#/forgot' }));
      return authPage(`
        <div class="auth-icon"><i class="bi bi-key" aria-hidden="true"></i></div>
        <h1 class="auth-title">Choose a new password</h1>
        <p class="auth-sub">For <b>${esc(ch.email)}</b>.</p>
        <form novalidate data-new-form>
          <div data-form-alert></div>
          ${U().field({ label: 'New password', name: 'next', type: 'password', autocomplete: 'new-password' })}
          ${pwHints()}
          ${U().field({ label: 'Type it again', name: 'confirm', type: 'password', autocomplete: 'new-password' })}
          ${U().btnPrimary('Save password', { type: 'submit' })}
        </form>`);
    },
    mount: (root) => {
      const form = root.querySelector('[data-new-form]');
      if (!form) return;
      wirePwHints(form, 'next');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = U().formValues(form);
        if (v.next && v.confirm !== v.next) { showErrors(form, { ok: false, field: 'confirm', error: 'The two passwords are not the same.' }); return; }
        const res = F().resetPassword(v.next);
        showErrors(form, res);
        if (!res.ok) return;
        global.App.markFormDirty(false);
        global.App.go('#/login?email=' + encodeURIComponent(res.email));
        U().toast('Password changed. Log in with your new password.');
      });
    }
  });

  // ================================================================== A05 / A08 Change password
  global.App.route('/change-password', {
    title: (ctx) => (ctx.query.get('forced') === '1' && ctx.user && ctx.user.must_change_password ? 'Choose your password' : 'Change password'),
    screen: 'A08', white: true,
    header: (ctx) => (ctx.query.get('forced') === '1' && ctx.user && ctx.user.must_change_password ? 'none' : 'inner'),
    parent: '#/me',
    render: (ctx) => {
      const forced = ctx.query.get('forced') === '1' && !!ctx.user.must_change_password;
      return authPage(`
        ${forced ? `<div class="auth-icon"><i class="bi bi-shield-lock" aria-hidden="true"></i></div>
          <h1 class="auth-title">Choose your own password</h1>
          <p class="auth-sub">Hello ${esc(firstName(ctx.user))}. Your administrator gave you a temporary password. Choose a new one that only you know.</p>` : ''}
        <form novalidate data-pw-form>
          <div data-form-alert></div>
          ${forced ? '' : U().field({ label: 'Current password', name: 'current', type: 'password', autocomplete: 'current-password' })}
          ${U().field({ label: 'New password', name: 'next', type: 'password', autocomplete: 'new-password' })}
          ${pwHints()}
          ${U().field({ label: 'Type it again', name: 'confirm', type: 'password', autocomplete: 'new-password' })}
          ${U().btnPrimary('Save password', { type: 'submit' })}
          ${forced ? `<div class="t-center" style="margin-top:8px">${U().btnText('Log out', { attrs: { 'data-logout': true } })}</div>` : ''}
        </form>`);
    },
    mount: (root, ctx) => {
      const form = root.querySelector('[data-pw-form]');
      const forced = ctx.query.get('forced') === '1' && !!ctx.user.must_change_password;
      wirePwHints(form, 'next');
      const lo = form.querySelector('[data-logout]');
      if (lo) lo.addEventListener('click', () => { global.AppSession.logout(); global.App.go('#/login'); });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = U().formValues(form);
        if (v.next && v.confirm !== v.next) { showErrors(form, { ok: false, field: 'confirm', error: 'The two passwords are not the same.' }); return; }
        const res = F().changePassword(v.current, v.next, { forced });
        showErrors(form, res);
        if (!res.ok) return;
        global.App.markFormDirty(false);
        if (forced) global.App.go(global.App.homeFor(global.AppSession.user()));
        else global.App.back();
        U().toast('Password changed.');
      });
    }
  });

  // ================================================================== A06 Alerts
  const EVENT_ICON = {
    trip_assigned: 'signpost-split', trip_changed: 'pencil-square', trip_cancelled: 'x-circle', cover_assigned: 'person-check',
    run_changed: 'bus-front', run_delay: 'clock-history', trip_delay: 'clock-history', request_approved: 'check-circle', request_rejected: 'x-circle',
    request_submitted: 'inbox', request_cancelled: 'x-circle', emergency_trip: 'exclamation-triangle-fill', production_release: 'box-arrow-right',
    trip_started: 'play-circle', trip_completed: 'flag', driver_flag: 'flag-fill', oncall_unavailable: 'telephone-x', issue_reported: 'wrench',
    document_expiry: 'file-earmark-text'
  };
  const EVENT_TONE = { request_approved: 'success', trip_completed: 'success', request_rejected: 'danger', trip_cancelled: 'danger', request_cancelled: 'danger', emergency_trip: 'danger', driver_flag: 'danger', run_delay: 'warning', trip_delay: 'warning' };

  function alertRow(d) {
    const tone = EVENT_TONE[d.event] || '';
    return `<button type="button" class="alert-row${d.read_at ? '' : ' unread'}" data-delivery="${esc(d.id)}">
      <span class="ar-icon ${tone}">${U().icon(EVENT_ICON[d.event] || 'bell')}</span>
      <span class="ar-main"><span class="ar-top"><span class="ar-title">${esc(d.title)}</span><span class="ar-time num">${esc(whenText(d.time))}</span></span>
        <span class="ar-msg">${esc(d.message)}</span></span>
      ${d.read_at ? '' : '<span class="ar-dot" aria-label="Unread"></span>'}
    </button>`;
  }

  const alertSelections = new Map();

  global.App.route('/alerts', {
    title: 'Alerts', screen: 'A06', header: 'inner',
    render: (ctx) => {
      const list = F().inbox(ctx.user.id);
      if (!list.length) return `<div class="screen-pad">${U().emptyState({ icon: 'bell', text: 'No messages yet. Trip changes, approvals and delays show up here.' })}</div>`;
      const ref = S().getRefDate();
      const today = list.filter(d => String(d.time || '').slice(0, 10) >= ref);
      const earlier = list.filter(d => String(d.time || '').slice(0, 10) < ref);
      const unread = list.filter(d => !d.read_at).length;
      const group = (label, items) => (items.length ? `${U().sectionTitle(label)}<div class="card flush">${items.map(alertRow).join('')}</div>` : '');
      return `<div class="screen-pad">
        <div class="alerts-bar"><span class="t-label">${unread ? `${unread} unread` : 'All read'}</span>${unread ? U().btnText('Mark all read', { icon: 'check2-all', attrs: { 'data-mark-all': true } }) : ''}</div>
        ${U().splitView(group('Today', today) + group('Earlier', earlier), 'Alert details', 'Select an alert.')}
      </div>`;
    },
    mount: (root, ctx) => {
      const pane = root.querySelector('.split-detail');
      const selected = alertSelections.get(ctx.user.id);
      const delivery = selected && F().inbox(ctx.user.id).find(d => d.id === selected);
      if (pane && delivery) {
        const target = global.AppPush.hashFor(delivery, ctx.user);
        const detail = pane.querySelector('[data-split-detail]');
        detail.innerHTML = U().card(`<h2>${esc(delivery.title)}</h2>
          <div class="t-caption">${esc(whenText(delivery.time))}</div><p>${esc(delivery.message)}</p>
          ${target !== '#/alerts' ? U().listRow({ title: 'Open related item', href: target }) : ''}`);
        detail.dataset.selection = delivery.id;
        pane.classList.add('has-selection');
        root.querySelectorAll('[data-delivery]').forEach(row => row.toggleAttribute('data-selected', row.dataset.delivery === selected));
      }
      root.addEventListener('click', (e) => {
        if (e.target.closest('[data-mark-all]')) { F().markAllRead(ctx.user.id); global.App.rerender(); return; }
        const row = e.target.closest('[data-delivery]');
        if (!row) return;
        const d = F().inbox(ctx.user.id).find(x => x.id === row.dataset.delivery);
        if (!d) return;
        const target = global.AppPush.hashFor(d, ctx.user);
        F().markRead(d.id);
        if (getComputedStyle(pane).display !== 'none') {
          alertSelections.set(ctx.user.id, d.id);
          global.App.rerender();
          return;
        }
        if (target === '#/alerts') global.App.rerender(); else global.App.go(target);
      });
    }
  });

  // ================================================================== A07 Me
  function profileFields(u) {
    if (u.role === 'Department Head') return [['Employee ID', u.employee_id], ['Department', u.department || '—'], ['Designation', u.designation]];
    if (u.role === 'Employee') {
      const grp = S().getUserGroup(u.id);
      const pairs = [['Employee ID', u.employee_id], ['Department', u.department], ['Designation', u.designation]];
      if (u.transport_required) {
        pairs.push(['Accommodation', u.accommodation_id ? S().getLocationName(u.accommodation_id) : '—'], ['Work site', u.worksite_id ? S().getLocationName(u.worksite_id) : '—'], ['Shift', u.shift], ['Group', grp ? grp.name : 'Not in a group yet']);
      }
      return pairs;
    }
    if (u.role === 'Driver') {
      const d = F().myDriver(u.id);
      if (!d) return [['Employee ID', u.employee_id], ['Designation', u.designation]];
      const days = S().daysBetween(S().getRefDate(), d.licence_expiry_date);
      const warn = Number(S().peekSettings().expiry_reminder_days) || 30;
      const exp = { html: `${esc(U().fullDate(d.licence_expiry_date))}${days < 0 ? ' ' + U().chip('Expired') : days <= warn ? ' ' + U().chip('Expiring soon') : ''}` };
      const off = (d.weekly_off_days || []).map(n => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][n - 1]).filter(Boolean).join(', ');
      return [['Employee ID', u.employee_id], ['Licence number', d.licence_number], ['Categories', (d.licence_categories || []).join(', ')], ['Licence expiry', exp],
        ['Duty hours', `${d.duty_start}–${d.duty_end}`], ['Weekly off', off || 'None'], ['Driver type', d.driver_type]];
    }
    return [['Employee ID', u.employee_id], ['Department', u.department], ['Designation', u.designation]];
  }

  global.App.route('/me', {
    title: 'Me', screen: 'A07', tab: 'me', header: 'tab',
    render: (ctx) => {
      const u = ctx.user;
      const items = [];
      if (F().can('own_transport', u.id) && u.role !== 'Department Head') items.push({ icon: 'bus-front', title: 'My transport', sub: 'Your bus or van, pick-up stop and times', href: '#/my-transport' });
      // Employees have a Requests tab; production managers request from their Requests tab (S05).
      if (F().can('request_vehicle', u.id) && !['Department Head', 'Production Manager'].includes(u.role)) items.push({ icon: 'car-front', title: 'Request a vehicle', sub: 'Your requests and their status', href: '#/requests' });
      if (u.role === 'Driver' && global.App.canOpen('#/driver/hours')) items.push({ icon: 'clock-history', title: 'My hours', sub: 'Driving and production hours', href: '#/driver/hours' });
      if (u.role === 'Driver' && global.App.canOpen('#/driver/sheet')) items.push({ icon: 'file-earmark-text', title: 'Daily trip sheet', sub: 'Your day on one page: print or share', href: '#/driver/sheet' });
      if (u.role === 'Driver' && F().can('view_daily_chart', u.id)) items.push({ icon: 'table', title: 'Daily chart', href: '#/fleet/chart' });
      if (u.role === 'Production Manager' && F().can('report_issues', u.id)) items.push({ icon: 'exclamation-triangle', title: 'Report a vehicle issue', href: '#/issue/new' });
      items.push({ icon: 'key', title: 'Change password', href: '#/change-password' });
      items.push({ icon: 'question-circle', title: 'Help', sub: 'Call or WhatsApp the administrator', attrs: { 'data-help': true } });
      return `<div class="screen-pad me-grid">
        <section>${U().card(`<div class="me-head">${U().avatar(fullName(u), { size: 'lg' })}
          <div style="min-width:0"><div class="me-name">${esc(fullName(u))}</div><div class="t-caption">${esc(u.role)}${u.designation && u.designation !== u.role ? ' · ' + esc(u.designation) : ''}</div></div></div>
          <div class="me-contact">${u.email ? `<div><i class="bi bi-envelope" aria-hidden="true"></i><span>${esc(u.email)}</span></div>` : ''}${u.phone ? `<div><i class="bi bi-telephone" aria-hidden="true"></i><span class="num">${esc(u.phone)}</span></div>` : ''}</div>
          ${U().keyValue(profileFields(u))}`, { attrs: { 'data-profile': true } })}</section>
        <section><div class="card flush me-menu">${items.map(it => U().listRow({ icon: it.icon, title: it.title, sub: it.sub, href: it.href, attrs: it.attrs })).join('')}</div>
        <div style="margin-top:16px">${U().btnSecondary('Log out', { icon: 'box-arrow-right', attrs: { 'data-logout': true } })}</div>
        <p class="t-caption t-center" style="margin-top:16px">MSPV Transport · ${esc(APP_VERSION)}</p></section>
      </div>`;
    },
    mount: (root) => {
      const help = root.querySelector('[data-help]');
      if (help) help.addEventListener('click', openHelp);
      root.querySelector('[data-logout]').addEventListener('click', async () => {
        const waiting = global.AppOffline ? global.AppOffline.pending().length : 0;
        const ok = await U().confirmSheet({ title: 'Log out?', message: `You will need your email and password to log in again.${waiting ? ` ${waiting} update${waiting === 1 ? ' is' : 's are'} still waiting to send: ${waiting === 1 ? 'it is' : 'they are'} sent when the phone is back online.` : ''}`, confirmLabel: 'Log out', icon: 'box-arrow-right' });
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
