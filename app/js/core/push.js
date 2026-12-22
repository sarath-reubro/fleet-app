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
  // Another person on this phone, or nobody: the messages on the screen were for the person before.
  function reset() {
    global.sessionStorage.removeItem(KEY());
    document.querySelectorAll('.push, .emergency').forEach(e => e.remove());
  }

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

  function driverProfile(user) {
    return user ? S().peek('driverProfiles').find(d => d.user_id === user.id) || null : null;
  }
  function planner(user) {
    return !!user && (user.role === 'Production Manager' || (F() && F().can('approve_requests', user.id)));
  }
  function openable(hash) { return global.App.canOpen(hash) ? hash : null; }
  function seesRequest(r, user) {
    if (!r || !user) return false;
    if (r.requester_id === user.id || r.created_by_user_id === user.id) return true;
    if (user.role === 'Department Head' && r.department_id === user.department_id) return true;
    return planner(user);
  }
  function requestHash(r, user) {
    if (!seesRequest(r, user)) return null;
    if (user.role === 'Production Manager') return openable(`#/pm/request/${r.id}`) || openable(`#/requests/${r.id}`);
    return openable(`#/requests/${r.id}`) || openable(`#/pm/request/${r.id}`);
  }
  function bookingOf(id) {
    return S().peek('outsideBookings').find(b => b.id === id) || null;
  }
  function outsideForJob(job) {
    return job ? S().peek('outsideBookings').find(b => b.job_id === job.id) || null : null;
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
    const drv = driverProfile(user);
    if (type === 'vehicleRequest') return requestHash(findRequest(id), user) || '#/alerts';
    if (type === 'tripChangeRequest') {
      const c = S().peek('tripChangeRequests').find(x => x.id === id);
      if (!c) return '#/alerts';
      const job = findJob(c.job_id);
      if (drv && job && job.driver_id === drv.id) return openable(`#/driver/trip/${job.id}`) || '#/alerts';
      const req = c.request_id ? findRequest(c.request_id) : null;
      const RS = global.RequestService;
      const actor = RS && RS.actorUser ? RS.actorUser(user.id) : null;
      const forThem = !!(req && actor && RS.actsForRequester(actor, req));
      if (forThem || planner(user)) return openable(`#/changes/${c.id}`) || '#/alerts';
      return '#/alerts';
    }
    if (type === 'bringBackRequest') {
      const b = S().peek('bringBackRequests').find(x => x.id === id);
      if (drv && b && b.driver_id === drv.id) return openable('#/driver/today') || '#/alerts';
      return openable('#/fleet/vehicles') || '#/alerts';
    }
    if (type === 'outsideBooking') {
      const b = bookingOf(id);
      if (b && (planner(user) || b.arranger_user_id === user.id)) return openable(`#/outside/${b.id}`) || '#/alerts';
      const req = b && b.request_id ? findRequest(b.request_id) : null;
      return requestHash(req, user) || '#/alerts';
    }
    if (type === 'job') {
      const j = findJob(id);
      if (!j) return '#/alerts';
      if (drv && j.driver_id === drv.id) return openable(`#/driver/trip/${j.id}`) || '#/alerts';
      const booking = outsideForJob(j);
      if (j.vehicle_mode === 'outside' && booking && (planner(user) || booking.arranger_user_id === user.id)) return openable(`#/outside/${booking.id}`) || '#/alerts';
      if (planner(user)) return openable(`#/pm/trip/${j.id}`) || '#/alerts';
      const RS = global.RequestService;
      if (RS) {
        const mine = RS.requestIdsOfTrip(j).map(rid => findRequest(rid)).find(r => requestHash(r, user));
        if (mine) return requestHash(mine, user);
      }
      return '#/alerts';
    }
    if (type === 'run') {
      const r = findRun(id);
      if (r && user.role === 'Driver') return openable(`#/driver/run/${r.id}`) || '#/alerts';
      return openable('#/my-transport') || '#/alerts';
    }
    if (type === 'user') return openable('#/my-transport') || '#/alerts';
    return '#/alerts';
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
