(function (global) {
  'use strict';

  // Offline mode, simulated (bible S04 item 7). The presenter's Offline switch (or the drawer on a phone) takes this phone
  // "off the network":
  //   - driver actions still work on the phone, but they go to an outbox, localStorage['fdms11_app_outbox:<slot>'], with the
  //     time of the tap; the shared demo data is NOT written, so the admin panel doesn't see them yet;
  //   - the phone shows them at once: StorageService runs in "shadow" mode (writes stay in this tab's memory) and every fresh
  //     load re-applies the outbox on top of the shared data;
  //   - going online replays the outbox in order with the original tap times (opts.at), as one save, then "3 updates sent".
  // Actions that only make sense online (login, password changes, vehicle requests, not travelling) answer "You are offline".
  // The offline switch is per phone (sessionStorage, by slot), so two phones in one browser can differ.

  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const U = () => global.UI;
  const esc = (v) => global.UI.esc(v);

  const SLOT = (global.AppAuth && global.AppAuth.slot) || 'main';
  const OUTBOX_KEY = 'fdms11_app_outbox:' + SLOT;
  const FLAG_KEY = 'fdms11_app_offline:' + SLOT;

  // FieldService writes that go to the outbox, with the position of their opts argument ({at}); -1: no time (read receipts).
  const QUEUED = {
    startRun: 1, reachStop: 2, reportRunDelay: 2, startTrip: 1, reachPoint: 1, reachTask: 2, completeTask: 2, startBreak: 1, endBreak: 1, answerBringBack: 3, bringBackDone: 1, setDestinationPhase: 2, addPod: 2,
    finishTrip: 2, reportTripDelay: 2, flagProblem: 3, logOdometer: 3, reportIssue: 2, setOnCallAvailability: 3,
    markRead: -1, markAllRead: -1
  };
  const REFUSED = ['login', 'changePassword', 'resetPassword', 'createRequest', 'editRequest', 'cancelRequest', 'decideChange', 'askChange', 'recordBooking', 'markOutsideDone', 'cancelOutside', 'savePlace', 'markNotTravelling', 'cancelNotTravelling',
    'createTrip', 'reassignTrip', 'cancelTrip', 'approveRequest', 'rejectRequest', 'releaseDriver',
    'planRequests', 'addRequestToTrip', 'approveOutside', 'approveHeadArrangement', 'keepPlan', 'planAgain', 'applyStopOrder', 'addStopsToTrip', 'askBringBack'];
  const OFFLINE_ERROR = 'You are offline. Try again when your phone is back online.';

  const orig = {};
  let replaying = false;
  let failedLast = [];

  function isOffline() { return global.sessionStorage.getItem(FLAG_KEY) === '1'; }
  function readOutbox() { try { return JSON.parse(global.localStorage.getItem(OUTBOX_KEY) || '[]') || []; } catch (e) { return []; } }
  function writeOutbox(list) {
    if (list.length) global.localStorage.setItem(OUTBOX_KEY, JSON.stringify(list));
    else global.localStorage.removeItem(OUTBOX_KEY);
  }

  // Run fn as the user who tapped (the persona may have changed on this phone while offline).
  function asUser(userId, fn) {
    const cur = global.AppAuth.read();
    if (!userId || (cur && cur.user_id === userId)) return fn();
    global.AppAuth.write({ user_id: userId, via: 'outbox', at: S().nowTimestamp() });
    try { return fn(); } finally { if (cur) global.AppAuth.write(cur); else global.AppAuth.clear(); }
  }

  // ------------------------------------------------------------------ What a queued item is about (for the "Waiting to send" chips)
  function tripRef(jobId) { const j = S().getById('jobs', jobId); return j ? (j.trip_number || j.id) : jobId; }
  function runRef(runId) { const r = S().getById('dailyTransportRuns', runId); return r ? String(r.name || r.run_number).split(' – ')[0] : runId; }

  function describe(name, args, res) {
    const r = res || {};
    switch (name) {
      case 'startRun': return { label: `${runRef(args[0])}: started at ${r.time}`, ref: { kind: 'run', id: args[0], stop: r.stop && r.stop.id } };
      case 'reachStop': return { label: `${runRef(args[0])}: reached ${r.stop ? r.stop.name : ''} at ${r.time}`, ref: { kind: 'run', id: args[0], stop: r.stop && r.stop.id } };
      case 'reportRunDelay': return { label: `${runRef(args[0])}: delay ~${r.delay ? r.delay.estimated_minutes : ''} min`, ref: { kind: 'run', id: args[0] } };
      case 'startTrip': return { label: `${tripRef(args[0])}: started at ${r.time}`, ref: { kind: 'trip', id: args[0] } };
      case 'reachPoint': return { label: `${tripRef(r.point && r.point.job_id)}: reached ${r.name} at ${r.time}`, ref: { kind: 'trip', id: r.point && r.point.job_id, point: args[0] } };
      case 'reachTask': return { label: `${tripRef(r.task && r.task.job_id)}: reached ${r.name} at ${r.time}`, ref: { kind: 'trip', id: r.task && r.task.job_id, point: args[0] } };
      case 'startBreak': return { label: `${r.break ? r.break.break_type : 'Break'} started at ${U().time(r.break && r.break.started_at)}`, ref: { kind: 'break', id: 'break' } };
      case 'endBreak': return { label: `Break ended at ${U().time(r.break && r.break.ended_at)}`, ref: { kind: 'break', id: 'break' } };
      case 'answerBringBack': return { label: `Bring back: ${args[1]}`, ref: { kind: 'bringback', id: args[0] } };
      case 'bringBackDone': return { label: 'The vehicle is back', ref: { kind: 'bringback', id: args[0] } };
      case 'completeTask': return { label: `${tripRef(r.task && r.task.job_id)}: Job Done, ${r.label}`, ref: { kind: 'trip', id: r.task && r.task.job_id, point: args[0] } };
      case 'setDestinationPhase': return { label: `${tripRef(args[0])}: ${args[1] === 'Waiting' ? 'waiting at' : 'returning to'} ${r.place}`, ref: { kind: 'trip', id: args[0] } };
      case 'addPod': return { label: `${tripRef(args[0])}: proof of delivery`, ref: { kind: 'trip', id: args[0] } };
      case 'finishTrip': return { label: `${tripRef(args[0])}: finished at ${r.time}`, ref: { kind: 'trip', id: args[0] } };
      case 'reportTripDelay': return { label: `${tripRef(args[0])}: delay, new end ${r.revisedEnd}`, ref: { kind: 'trip', id: args[0] } };
      case 'flagProblem': return { label: `${args[0] === 'run' ? runRef(args[1]) : tripRef(args[1])}: problem flagged`, ref: { kind: args[0] === 'run' ? 'run' : 'trip', id: args[1] } };
      case 'logOdometer': { const v = S().getById('vehicles', args[0]); return { label: `${v ? v.registration_number : ''}: ${args[1] === 'end' ? 'end' : 'start'} reading ${Number(r.km).toLocaleString('en-GB')} km`, ref: { kind: 'vehicle', id: args[0], odo: args[1] } }; }
      case 'reportIssue': { const v = S().getById('vehicles', args[0]); return { label: `${v ? v.registration_number : ''}: issue "${r.issue ? r.issue.title : ''}"`, ref: { kind: 'vehicle', id: args[0], issue: r.issue && r.issue.issue_number } }; }
      case 'setOnCallAvailability': return { label: `On call: ${r.available ? 'available again' : 'not available'}`, ref: { kind: 'oncall', id: args[0] } };
      default: return { label: null, ref: null };
    }
  }

  // ------------------------------------------------------------------ Wrapping FieldService
  function wrapQueued(name) {
    const fn = F()[name];
    if (typeof fn !== 'function') return;
    orig[name] = fn;
    F()[name] = function (...args) {
      if (!isOffline() || replaying) return fn.apply(F(), args);
      const idx = QUEUED[name];
      const at = S().nowTimestamp();
      if (idx >= 0) {
        while (args.length < idx) args.push(null);
        args[idx] = { ...(args[idx] || {}), at };
      }
      const res = fn.apply(F(), args);
      if (res && (res.ok === undefined || res.ok) && !res.already && !(typeof res === 'number' && res === 0)) {
        const d = describe(name, args, res);
        const user = global.AppAuth.read();
        const list = readOutbox();
        list.push({ id: `OBX-${Date.now()}-${list.length + 1}`, fn: name, args, at, user_id: user ? user.user_id : null, label: d.label, ref: d.ref });
        writeOutbox(list);
        refreshChrome();
      }
      return res;
    };
  }

  function wrapRefused(name) {
    const fn = F()[name];
    if (typeof fn !== 'function') return;
    orig[name] = fn;
    F()[name] = function (...args) {
      if (isOffline() && !replaying) return { ok: false, error: OFFLINE_ERROR, field: 'form', offline: true };
      return fn.apply(F(), args);
    };
  }

  // Shadow replay: the shared data + this phone's outbox, re-applied on every fresh load while offline.
  function replayShadow() {
    replaying = true;
    try {
      readOutbox().forEach(it => {
        try { asUser(it.user_id, () => orig[it.fn].apply(F(), it.args)); } catch (e) { console.warn('Queued action could not be shown', it.fn, e); }
      });
    } finally { replaying = false; }
  }

  // ------------------------------------------------------------------ Going offline / online
  function goOffline() {
    if (isOffline()) return;
    global.sessionStorage.setItem(FLAG_KEY, '1');
    S().setShadow({ replay: replayShadow });
    after();
    U().toast('Offline. Your taps are saved on the phone.', { icon: 'airplane' });
  }

  // Replay the outbox in order with the original tap times, as one save (one update for the admin panel).
  function goOnline() {
    if (!isOffline()) return;
    const items = readOutbox();
    global.sessionStorage.removeItem(FLAG_KEY);
    S().setShadow(null);
    const failed = [];
    let sent = 0;
    replaying = true;
    try {
      S().batch(() => items.forEach(it => {
        let r;
        try { r = asUser(it.user_id, () => orig[it.fn].apply(F(), it.args)); } catch (e) { r = { ok: false, error: e.message }; }
        if (r && r.ok === false) failed.push({ ...it, error: r.error });
        else if (it.label) sent++;
      }));
    } finally { replaying = false; }
    writeOutbox([]);
    failedLast = failed;
    after();
    if (failed.length) showFailed(failed, sent);
    else U().toast(sent ? `${sent} update${sent === 1 ? '' : 's'} sent` : 'Back online', { icon: 'wifi' });
  }

  function toggle() { if (isOffline()) goOnline(); else goOffline(); }

  // Reset to the sample data: forget the outbox and come back online without sending anything.
  function discard() {
    global.sessionStorage.removeItem(FLAG_KEY);
    writeOutbox([]);
    if (S().isShadow()) S().setShadow(null);
    failedLast = [];
  }

  function after() {
    if (global.AppShell) global.AppShell.refreshStatusBar();
    if (global.Presenter) global.Presenter.refresh();
    if (global.App && global.App.current) global.App.rerender();
  }

  function refreshChrome() {
    renderBar();
    if (global.Presenter) global.Presenter.refresh();
  }

  function showFailed(failed, sent) {
    const body = `<p class="sh-msg">${sent ? `${sent} update${sent === 1 ? ' was' : 's were'} sent. ` : ''}${failed.length === 1 ? 'This one' : 'These'} could not be sent, because the office changed something while you were offline:</p>
      <div class="card flush">${failed.map(f => `<div class="outbox-row"><div class="ob-main"><div class="ob-label">${esc(f.label || f.fn)}</div><div class="ob-err">${esc(f.error || '')}</div></div><span class="ob-time num">${esc(U().time(f.at))}</span></div>`).join('')}</div>
      <p class="t-caption" style="margin:12px 0 0">Call the office if this needs to be fixed.</p>`;
    const s = U().sheet({ title: `${failed.length} update${failed.length === 1 ? '' : 's'} not sent`, body, actions: U().btnPrimary('OK', { attrs: { 'data-ok': true } }) });
    s.el.querySelector('[data-ok]').addEventListener('click', () => s.close());
  }

  // ------------------------------------------------------------------ Bar, outbox sheet, chips
  function pending() { return readOutbox().filter(it => it.label); }

  function renderBar() {
    const host = document.getElementById('offlineHost');
    if (!host) return;
    if (!isOffline() || !global.AppSession.user()) { host.innerHTML = ''; return; }
    const n = pending().length;
    host.innerHTML = `<button type="button" class="offline-bar" data-outbox role="status">${U().icon('airplane-fill')}<span>Offline · your taps are saved on the phone${n ? ` · <b>${n} waiting to send</b>` : ''}</span></button>`;
  }

  function openOutbox() {
    const list = pending();
    const body = list.length
      ? `<p class="sh-msg">These are sent to the office as soon as your phone is back online, with the times you tapped.</p>
         <div class="card flush">${list.map(it => `<div class="outbox-row"><div class="ob-main"><div class="ob-label">${esc(it.label)}</div>${U().chip('Waiting to send', { tone: 'warning' })}</div><span class="ob-time num">${esc(U().time(it.at))}</span></div>`).join('')}</div>`
      : '<p class="sh-msg">Nothing is waiting. Your taps are saved on the phone and sent when it is back online.</p>';
    const s = U().sheet({ title: 'Waiting to send', body, actions: U().btnSecondary('Close', { attrs: { 'data-close': true } }) });
    s.el.querySelector('[data-close]').addEventListener('click', () => s.close());
  }

  // Queued items about a run / trip / vehicle / on-call slot (optionally one stop or point of it).
  function pendingFor(kind, id) { return pending().filter(it => it.ref && it.ref.kind === kind && it.ref.id === id); }
  function pendingStop(stopId) { return pending().some(it => it.ref && it.ref.stop === stopId); }
  function pendingPoint(pointId) { return pending().some(it => it.ref && it.ref.point === pointId); }
  function pendingOdo(vehicleId, which) { return pending().some(it => it.ref && it.ref.kind === 'vehicle' && it.ref.id === vehicleId && it.ref.odo === which); }
  function pendingIssue(issueNumber) { return pending().some(it => it.ref && it.ref.issue === issueNumber); }
  const chip = () => U().chip('Waiting to send', { tone: 'warning' });

  function install() {
    QUEUED && Object.keys(QUEUED).forEach(wrapQueued);
    REFUSED.forEach(wrapRefused);
    // A phone that was offline before a reload stays offline, with its outbox.
    if (isOffline()) S().setShadow({ replay: replayShadow });
    document.addEventListener('click', e => {
      if (e.target.closest('[data-outbox]')) openOutbox();
    });
  }

  global.AppOffline = {
    install, isOffline, goOffline, goOnline, toggle, discard, renderBar, openOutbox,
    pending, pendingFor, pendingStop, pendingPoint, pendingOdo, pendingIssue, chip,
    get failedLast() { return failedLast; }, OUTBOX_KEY, FLAG_KEY
  };
})(window);
