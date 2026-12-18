(function (global) {
  'use strict';

  // Simulated push (bible Part 2.7). When a new delivery for the logged-in user appears (own write or a change from
  // another tab or frame), a banner slides in at the top of the phone. An emergency trip shows the full-screen red alert.
  // Deliveries already in the inbox at login are not announced. "Seen" is kept per phone slot in sessionStorage.

  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const KEY = () => 'fdms11_app_seen:' + ((global.AppAuth && global.AppAuth.slot) || 'main');

  function load() { try { return JSON.parse(global.sessionStorage.getItem(KEY()) || 'null'); } catch (e) { return null; } }
  function save(v) { global.sessionStorage.setItem(KEY(), JSON.stringify(v)); }
  function reset() { global.sessionStorage.removeItem(KEY()); }

  // Where a message leads: its related record, else a TRP-/REQ-/RUN- number in the text, else Alerts.
  function findRequest(ref) {
    return S().peek('vehicleRequests').find(r => r.id === ref || r.request_number === ref) || null;
  }
  function findJob(ref) {
    return S().peek('jobs').find(j => j.id === ref || j.trip_number === ref || j.job_number === ref) || null;
  }
  function findRun(ref) {
    return S().peek('dailyTransportRuns').find(r => r.id === ref || r.run_number === ref) || null;
  }

  function hashFor(d, user) {
    if (!d || !user) return '#/alerts';
    let type = d.related_type || null;
    let id = d.related_id || null;
    if (!type) {
      const text = `${d.title || ''} ${d.message || ''}`;
      const m = text.match(/\b(REQ-\d+|TRP-\d+|RUN-\d{8}-\d+|RUN-\d+)\b/);
      if (m) { id = m[1]; type = id.startsWith('REQ') ? 'vehicleRequest' : id.startsWith('TRP') ? 'job' : 'run'; }
    }
    const candidates = [];
    if (type === 'vehicleRequest') {
      const r = findRequest(id);
      if (r && r.requester_id === user.id) candidates.push(`#/requests/${r.id}`);
      if (r) candidates.push(`#/pm/request/${r.id}`);
    } else if (type === 'job') {
      const j = findJob(id);
      if (j) {
        if (user.role === 'Driver') candidates.push(`#/driver/trip/${j.id}`);
        const req = j.vehicle_request_id ? findRequest(j.vehicle_request_id) : null;
        if (req && req.requester_id === user.id) candidates.push(`#/requests/${req.id}`);
        candidates.push(`#/pm/trip/${j.id}`);
      }
    } else if (type === 'run') {
      const r = findRun(id);
      if (r) {
        if (user.role === 'Driver') candidates.push(`#/driver/run/${r.id}`);
        candidates.push('#/my-transport');
      }
    } else if (type === 'user') {
      candidates.push('#/my-transport');
    }
    return candidates.find(h => global.App.canOpen(h)) || '#/alerts';
  }

  function open(d) {
    const user = global.AppSession.user();
    if (!user || !d) return;
    F().markRead(d.id);
    global.App.go(hashFor(d, user));
  }

  function check() {
    const user = global.AppSession.user();
    if (!user) return;
    // An offline phone gets no pushes (S04); the messages arrive when it is back online.
    if (global.AppOffline && global.AppOffline.isOffline()) return;
    const inbox = F().inbox(user.id);
    const seen = load();
    if (!seen || seen.user !== user.id) { save({ user: user.id, ids: inbox.map(d => d.id) }); return; }
    const known = new Set(seen.ids);
    const fresh = inbox.filter(d => !known.has(d.id));
    if (!fresh.length) return;
    save({ user: user.id, ids: [...seen.ids, ...fresh.map(d => d.id)].slice(-500) });
    const emergency = fresh.find(d => d.event === 'emergency_trip');
    if (emergency) {
      global.UI.emergencyAlert({ title: emergency.title, message: emergency.message, openLabel: 'Open trip', onOpen: () => open(emergency), onClose: () => {} });
      if (global.Presenter && global.Presenter.notePush) global.Presenter.notePush(emergency.title);
      return;
    }
    const d = fresh[0];
    const more = fresh.length - 1;
    global.UI.pushBanner({ title: d.title + (more ? ` (+${more} more)` : ''), message: d.message, when: 'now', onTap: () => (more ? global.App.go('#/alerts') : open(d)) });
  }

  global.AppPush = { check, reset, hashFor, open };
})(window);
