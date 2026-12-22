(function (global) {
  'use strict';

  // Presenter panel (bible Part 3.5, X01): personas, demo clock, reset, admin link, toggles, simulated-push caption.
  // On a desktop it sits right of the phone frame; on a real phone it is a drawer behind the black button, which is always there (v1.1).

  const S = () => global.StorageService;
  const U = () => global.UI;
  const esc = (v) => global.UI.esc(v);

  // Part 4 personas, in the order the demo uses them. Every note on screen is computed from the live data.
  const PERSONAS = [
    { group: 'Drivers', ids: ['USR-125', 'USR-126', 'USR-123', 'USR-122', 'USR-124'] },
    // v1.1: employees no longer log in; the department heads do (Shaji and Liju share Store).
    { group: 'Department heads', ids: ['USR-128', 'USR-129', 'USR-130', 'USR-136', 'USR-131', 'USR-132', 'USR-133', 'USR-134', 'USR-135'] },
    { group: 'Production managers', ids: ['USR-118', 'USR-119'] },
    { group: 'Management', ids: ['USR-120', 'USR-121'] }
  ];
  const PERSONA_IDS = PERSONAS.flatMap(g => g.ids);
  const FOLDABLE_KEY = 'fdms11_app_foldable:' + global.AppAuth.slot;
  const COLLAPSE_KEY = 'fdms11_app_presenter_collapsed';

  let el = null; let scrim = null; let armedReset = null; let lastPush = null;

  function name(u) { return [u.first_name, u.last_name].filter(Boolean).join(' '); }

  function driverNote(u) {
    const d = S().peek('driverProfiles').find(x => x.user_id === u.id);
    if (!d) return u.designation || 'Driver';
    const type = /part-time/i.test(d.driver_type || '') ? 'Part-time' : (d.driver_type || 'Driver');
    let live = '';
    try { live = global.OpsService.getDriverStatusAt(d.id, S().getRefDate(), S().getNowTime()).label; } catch (e) { live = ''; }
    return `${type} · ${d.duty_start}–${d.duty_end}${live ? ' · ' + live + ' now' : ''}`;
  }

  function pendingRequests() { return S().peek('vehicleRequests').filter(r => r.status === 'Pending'); }

  function note(u) {
    if (u.role === 'Driver') return driverNote(u);
    if (u.role === 'Department Head') {
      const mine = pendingRequests().filter(r => r.department_id && r.department_id === u.department_id).map(r => r.request_number || r.id);
      const dep = global.RequestService.departmentName(u.department_id);
      const title = u.designation || 'Department head';
      return `${title.toLowerCase().includes(dep.toLowerCase()) ? title : `${dep} · ${title}`}${mine.length ? ' · ' + mine.join(', ') + ' pending' : ''}`;
    }
    if (u.role === 'Production Manager') {
      const toApprove = pendingRequests().filter(r => r.requester_id !== u.id).length;
      const mine = pendingRequests().filter(r => r.requester_id === u.id).map(r => r.request_number || r.id);
      return [`${toApprove} request${toApprove === 1 ? '' : 's'} to approve`, mine.length ? `own ${mine.join(', ')} pending` : ''].filter(Boolean).join(' · ');
    }
    return u.designation || u.role;
  }

  function personaBtn(u, currentId) {
    return `<button type="button" class="pp-persona${u.id === currentId ? ' current' : ''}" data-persona="${esc(u.id)}" title="Log in as ${esc(name(u))} (${esc(u.id)})">
      ${U().avatar(name(u), { size: 'sm' })}
      <span style="min-width:0"><span class="pp-name" style="display:block">${esc(name(u))}</span><span class="pp-note" style="display:block">${esc(note(u))}</span></span>
    </button>`;
  }

  function skeleton() {
    return `<div class="pp-head">
        <div class="pp-title">Presenter <span class="pp-version" data-proto-version title="Prototype v1.1 (seed 3.2.2), after the 15 Dec client review">v1.1</span><small>Demo controls · not part of the app</small></div>
        <div style="display:flex;gap:6px">
          <button type="button" class="pp-iconbtn pp-collapse" data-pp="collapse" title="Collapse or expand the panel" aria-label="Collapse panel"><i class="bi bi-layout-sidebar-inset-reverse"></i></button>
          <button type="button" class="pp-iconbtn pp-close" data-pp="close" aria-label="Close panel"><i class="bi bi-x-lg"></i></button>
        </div>
      </div>
      <div class="pp-body">
        <div data-pp-who></div>
        <div class="pp-section"><div class="pp-label">Demo stories</div>
          <div class="pp-quick" role="group" aria-label="Quick switch">${global.DemoTools.QUICK.map(([id, n]) => `<button type="button" class="pp-btn" data-persona="${esc(id)}" data-quick>${esc(n)}</button>`).join('')}</div>
          <div class="pp-btns">
            <button type="button" class="pp-btn block" data-pp="near"><i class="bi bi-geo-alt"></i>Move Joshy near the next stop</button>
            <button type="button" class="pp-btn block" data-pp="pass"><i class="bi bi-clock-history"></i>Pass 10 minutes</button>
          </div>
          <div class="pp-hint" data-pp-said role="status"></div>
        </div>
        <div class="pp-section"><div class="pp-label">Log in as</div><div data-pp-personas></div>
          <div class="pp-group">All users…</div>
          <input class="pp-search" type="search" placeholder="Search by name, role or ID" data-pp-search aria-label="Search all users">
          <div class="pp-all" data-pp-all></div>
        </div>
        <div class="pp-section"><div class="pp-label">Demo clock</div><div class="pp-clock" data-pp-clock></div>
          <div class="pp-hint">Set another time in the admin panel, Prototype tools.</div></div>
        <div class="pp-section"><div class="pp-label">Prototype</div>
          <div class="pp-btns">
            <a class="pp-btn block" href="../index.html" target="_blank" rel="noopener" data-pp="admin"><i class="bi bi-box-arrow-up-right"></i>Open admin panel</a>
            <a class="pp-btn block" href="#/catalog" data-pp="catalog"><i class="bi bi-palette"></i>Component catalog</a>
            <button type="button" class="pp-btn danger block" data-pp="reset"><i class="bi bi-arrow-counterclockwise"></i><span>Reset to the sample data</span></button>
          </div>
          <button type="button" class="pp-toggle" data-pp="offline" role="switch" aria-checked="false" title="Take this phone off the network: taps wait in an outbox"><span><i class="bi bi-airplane"></i> Offline <span class="t-caption" data-pp-outbox></span></span><span class="pp-switch"></span></button>
          <button type="button" class="pp-toggle" data-pp="foldable" role="switch" aria-checked="false"><span><i class="bi bi-phone-flip"></i> Foldable</span><span class="pp-switch"></span></button>
          <div class="pp-push-note" data-pp-push hidden></div>
        </div>
      </div>`;
  }

  function renderWho(user) {
    const box = el.querySelector('[data-pp-who]');
    if (!user) { box.innerHTML = `<div class="pp-hint" style="margin:0">Nobody is logged in on this phone. Pick a person below.</div>`; return; }
    box.innerHTML = `<div class="pp-who">${U().avatar(name(user))}<div style="flex:1;min-width:0"><div class="pp-name" style="font-weight:700;color:#000">${esc(name(user))}</div>
      <div class="pp-note" style="font-size:12px;color:var(--muted)">${esc(user.role)} · ${esc(user.id)}</div></div>
      <button type="button" class="pp-btn" data-pp="logout">Log out</button></div>`;
  }

  function renderPersonas(user) {
    el.querySelectorAll('[data-quick]').forEach(b => { b.classList.toggle('current', !!user && b.dataset.persona === user.id); b.setAttribute('aria-pressed', String(!!user && b.dataset.persona === user.id)); });
    const users = S().peek('users');
    el.querySelector('[data-pp-personas]').innerHTML = PERSONAS.map(g => {
      const list = g.ids.map(id => users.find(u => u.id === id)).filter(u => u && u.status === 'Active');
      if (!list.length) return '';
      return `<div class="pp-group">${esc(g.group)}</div>${list.map(u => personaBtn(u, user && user.id)).join('')}`;
    }).join('');
  }

  function renderAll(user) {
    const q = (el.querySelector('[data-pp-search]').value || '').trim().toLowerCase();
    const roles = global.AppSession.APP_ROLES;
    const list = S().peek('users').filter(u => u.status === 'Active' && roles.includes(u.role) && !PERSONA_IDS.includes(u.id))
      .filter(u => !q || `${name(u)} ${u.role} ${u.id} ${u.designation || ''}`.toLowerCase().includes(q))
      .sort((a, b) => roles.indexOf(a.role) - roles.indexOf(b.role) || name(a).localeCompare(name(b)));
    el.querySelector('[data-pp-all]').innerHTML = list.length
      ? list.slice(0, 200).map(u => `<button type="button" class="pp-persona${user && u.id === user.id ? ' current' : ''}" data-persona="${esc(u.id)}">
          ${U().avatar(name(u), { size: 'sm' })}<span style="min-width:0"><span class="pp-name" style="display:block">${esc(name(u))}</span>
          <span class="pp-note" style="display:block">${esc(u.role)} · ${esc(u.designation || u.id)}</span></span></button>`).join('')
      : `<div class="pp-hint">No user matches.</div>`;
  }

  function renderClock() {
    const mode = (S().getDb().meta || {}).clock_mode === 'real' ? ' (real time)' : '';
    el.querySelector('[data-pp-clock]').textContent = `${U().fullDate(S().getRefDate())} · ${S().getNowTime()}${mode}`;
  }

  function renderOffline() {
    const b = el.querySelector('[data-pp="offline"]');
    if (!b || !global.AppOffline) return;
    const on = global.AppOffline.isOffline();
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
    const n = global.AppOffline.pending().length;
    b.querySelector('[data-pp-outbox]').textContent = on ? (n ? `· ${n} waiting` : '· on') : '';
  }

  function refresh() {
    if (!el) return;
    const user = global.AppSession.user();
    renderWho(user); renderPersonas(user); renderAll(user); renderClock(); renderOffline();
  }

  function loginAs(id) {
    if (!global.AppSession.loginAs(id)) { U().toast('This user cannot use the app.', { error: true }); return; }
    const u = global.AppSession.user();
    global.App.go(global.App.homeFor(u));
    close();
  }

  function disarmReset() {
    const b = el.querySelector('[data-pp="reset"]');
    b.classList.remove('armed'); b.querySelector('span').textContent = 'Reset to the sample data';
    armedReset = null;
  }

  // Two taps instead of a browser dialog (dialogs block the demo and the test tools).
  function onReset(b) {
    if (!armedReset) {
      b.classList.add('armed'); b.querySelector('span').textContent = 'Tap again to reset everything';
      armedReset = setTimeout(disarmReset, 4000);
      return;
    }
    clearTimeout(armedReset); disarmReset();
    global.FieldService.resetDemo();
  }

  function clearAfterReset() {
    if (global.AppOffline) global.AppOffline.discard();
    global.AppAuth.clearAll();
    Object.keys(global.sessionStorage).filter(k => k.startsWith('fdms11_app_seen:') || k.startsWith('fdms11_app_otp:')).forEach(k => global.sessionStorage.removeItem(k));
    U().closeAllSheets();
    document.querySelectorAll('.push, .emergency').forEach(node => node.remove());
    global.App.go('#/login', { replace: true });
    global.App.rerender();
    close();
    const note = el.querySelector('[data-pp-push]');
    note.hidden = true;
    note.textContent = '';
    el.querySelector('[data-pp-said]').textContent = '';
    U().toast('Sample data restored. Everyone is logged out.');
    refresh();
  }

  function notePush(title) {
    if (!el) return;
    lastPush = title;
    const n = el.querySelector('[data-pp-push]');
    n.hidden = false;
    n.innerHTML = `<i class="bi bi-broadcast"></i> Simulated push at ${esc(S().getNowTime())} (demo time): <b>${esc(lastPush)}</b>. A real phone gets this as a push notification.`;
  }

  function open() {
    if (!el) return;
    el.classList.add('open');
    if (!scrim && global.matchMedia('(max-width: 700px)').matches) {
      scrim = document.createElement('div'); scrim.className = 'presenter-scrim';
      scrim.addEventListener('click', close);
      document.body.appendChild(scrim);
    }
  }
  function close() {
    if (!el) return;
    el.classList.remove('open');
    if (scrim) { scrim.remove(); scrim = null; }
  }

  function setFoldable(on) {
    document.getElementById('device').classList.toggle('foldable', on);
    const switchButton = el.querySelector('[data-pp="foldable"]');
    switchButton.classList.toggle('on', on);
    switchButton.setAttribute('aria-checked', String(on));
    global.AppShell.fitFrame();
  }

  function install(panelEl, fabEl) {
    el = panelEl;
    el.innerHTML = skeleton();
    setFoldable(global.sessionStorage.getItem(FOLDABLE_KEY) === '1');
    if (global.sessionStorage.getItem(COLLAPSE_KEY) === '1') el.classList.add('collapsed');
    el.addEventListener('click', e => {
      const p = e.target.closest('[data-persona]');
      if (p) { loginAs(p.dataset.persona); return; }
      const a = e.target.closest('[data-pp]');
      if (!a) return;
      const act = a.dataset.pp;
      if (act === 'collapse') { const c = el.classList.toggle('collapsed'); global.sessionStorage.setItem(COLLAPSE_KEY, c ? '1' : '0'); global.dispatchEvent(new Event('resize')); }
      else if (act === 'close') close();
      else if (act === 'reset') onReset(a);
      else if (act === 'near' || act === 'pass') {
        const r = act === 'near' ? global.DemoTools.moveNear() : global.DemoTools.passTime(10);
        const said = el.querySelector('[data-pp-said]');
        said.textContent = r.text; said.classList.toggle('bad', !r.ok);
        if (r.ok) global.App.dataChanged(); // this phone; the others follow by themselves
      }
      else if (act === 'logout') { global.AppSession.logout(); global.App.go('#/login'); close(); }
      else if (act === 'catalog') close();
      else if (act === 'foldable') {
        const on = a.getAttribute('aria-checked') !== 'true';
        if (on) global.sessionStorage.setItem(FOLDABLE_KEY, '1');
        else global.sessionStorage.removeItem(FOLDABLE_KEY);
        setFoldable(on);
      }
      else if (act === 'offline' && global.AppOffline) { global.AppOffline.toggle(); renderOffline(); }
    });
    el.querySelector('[data-pp-search]').addEventListener('input', () => renderAll(global.AppSession.user()));
    global.addEventListener(S().RESET_KEY, clearAfterReset);
    global.addEventListener('storage', e => {
      if (e.key === S().RESET_KEY) clearAfterReset();
    });
    if (fabEl) fabEl.addEventListener('click', open);
    refresh();
  }

  global.Presenter = { install, refresh, open, close, loginAs, notePush, PERSONAS };
})(window);
