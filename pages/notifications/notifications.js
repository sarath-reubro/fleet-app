(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const esc = (v) => global.UI.esc(v);

  const KINDS = [
    ['all', 'All kinds'],
    ['emergency_request', 'Emergency request'],
    ['emergency_trip', 'Emergency trip'],
    ['request_changed', 'Request changed'],
    ['request_cancelled', 'Request cancelled'],
    ['task_cancelled_by_requester', 'Task cancelled by requester'],
    ['driver_change_asked', 'Driver change asked'],
    ['driver_change_escalated', 'Escalated'],
    ['driver_change_decided', 'Decided'],
    ['outside_to_arrange', 'Outside vehicle to arrange'],
    ['outside_booked', 'Outside vehicle booked'],
    ['bring_back', 'Bring the vehicle back'],
    ['bring_back_answer', 'Bring back answered'],
    ['task_partly_done', 'Task partly done'],
    ['other', 'Other']
  ];
  const KIND_LABEL = Object.fromEntries(KINDS);
  const URGENT = new Set(['emergency_request', 'emergency_trip', 'task_cancelled_by_requester', 'driver_change_escalated', 'bring_back']);
  const ORDER = KINDS.map(([k]) => k).filter(k => k !== 'all');

  function kindOf(item) {
    if (item.event && KIND_LABEL[item.event]) return item.event;
    const t = `${item.title || ''} ${item.message || ''}`.toLowerCase();
    if (/emergency request/.test(t)) return 'emergency_request';
    if (/^emergency|emergency trip/.test(t)) return 'emergency_trip';
    if (/request changed/.test(t)) return 'request_changed';
    if (/task cancelled/.test(t)) return 'task_cancelled_by_requester';
    if (/request cancelled|cancelled by/.test(t)) return 'request_cancelled';
    if (/not answered|escalat/.test(t)) return 'driver_change_escalated';
    if (/asks for a change|driver change asked/.test(t)) return 'driver_change_asked';
    if (/change approved|change rejected|driver change/.test(t)) return 'driver_change_decided';
    if (/outside/.test(t) && /arrange/.test(t)) return 'outside_to_arrange';
    if (/outside/.test(t) && /booked/.test(t)) return 'outside_booked';
    if (/bring/.test(t) && /answer/.test(t)) return 'bring_back_answer';
    if (/bring/.test(t) && /back/.test(t)) return 'bring_back';
    if (/partly done/.test(t)) return 'task_partly_done';
    return 'other';
  }

  function openHref(item) {
    const kind = kindOf(item);
    const type = item.related_type;
    const id = item.related_id;
    if (kind === 'outside_to_arrange' || kind === 'outside_booked' || type === 'outsideBooking') {
      const booking = type === 'outsideBooking' ? S().getById('outsideBookings', id) : S().peek('outsideBookings').find(b => b.job_id === id || b.id === id);
      if (booking) return `#/outside-vehicles/detail/${booking.id}`;
    }
    if (kind === 'bring_back' || kind === 'bring_back_answer' || type === 'bringBackRequest') return '#/fleet-board/vehicles';
    if (type === 'tripChangeRequest') {
      const c = S().getById('tripChangeRequests', id);
      return c && c.job_id ? `#/trip-sheets/detail/${c.job_id}` : '#/trip-sheets';
    }
    if (type === 'vehicleRequest') return `#/vehicle-requests/detail/${id}`;
    if (type === 'job' || type === 'Trip') return `#/trip-sheets/detail/${id}`;
    if (type === 'run' || type === 'Run') return `#/daily-transport/detail/${id}`;
    const known = {
      vehicleIssue: '#/vehicle-issues/detail/',
      leave: '#/leave/detail/',
      driver: '#/drivers/detail/',
      timetable: '#/timetables/detail/',
      driverAssignment: '#/driver-assignments/edit/',
      vehicle: '#/vehicles/detail/'
    };
    return known[type] && id ? known[type] + id : '';
  }

  global.Router.register('/notifications', ({ container, query }) => {
    let tab = (query && query.get('tab')) === 'log' ? 'log' : 'alerts';
    let kind = 'all';
    // Newest first. Two messages of the same second: the one made last comes first.
    const newest = (field) => (a, b) => String(b[field]).localeCompare(String(a[field])) || (b._created_seq || 0) - (a._created_seq || 0);
    function render() {
      const alerts = S().getAll('notifications').map(n => ({ ...n, kind: kindOf(n) })).sort(newest('timestamp'));
      const sent = S().getAll('notificationDeliveries').map(d => ({ ...d, kind: kindOf(d) })).sort(newest('time'));
      const shownAlerts = alerts.filter(n => kind === 'all' || n.kind === kind);
      const shownSent = sent.filter(d => kind === 'all' || d.kind === kind);
      const unread = alerts.filter(n => !n.read).length;
      const groups = ORDER.map(k => ({ k, items: shownAlerts.filter(n => n.kind === k) })).filter(g => g.items.length);
      const row = (n) => {
        const href = openHref(n);
        const urgent = URGENT.has(n.kind);
        return `<li class="d-flex justify-content-between gap-3 px-3 py-2 border-bottom ${n.read ? '' : 'bg-primary-subtle bg-opacity-25'} ${urgent ? 'r7-urgent' : ''}">
          <div><div class="fw-semibold">${urgent ? '<span class="badge bg-danger me-1">Urgent</span>' : ''}${esc(n.title)}</div><div class="small">${esc(n.message)}</div><div class="small text-muted">${esc(KIND_LABEL[n.kind] || 'Other')} · ${V().formatDateTimeDisplay(n.timestamp)}</div></div>
          <div class="d-flex gap-1 align-items-start">${href ? `<a href="${href}" class="btn btn-sm btn-outline-primary open-n" data-id="${n.id}">Open</a>` : ''}${n.read ? '' : `<button type="button" class="btn btn-sm btn-outline-secondary read-n" data-id="${n.id}">Mark read</button>`}</div>
        </li>`;
      };
      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Notifications',
          subtitle: 'Alerts for administrators, and the push and email messages sent to drivers, employees and managers.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Notifications' }],
          actionsHtml: `${tab === 'alerts' && unread ? '<button type="button" id="markAll" class="btn btn-outline-secondary btn-sm">Mark all as read</button>' : ''}<a href="#/settings/notifications" class="btn btn-outline-secondary btn-sm">Templates</a>`
        })}
        <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
          <ul class="nav nav-tabs mb-0">
            <li class="nav-item"><button type="button" class="nav-link ${tab === 'alerts' ? 'active fw-semibold' : ''}" data-tab="alerts">For admins${unread ? ` <span class="badge bg-danger">${unread}</span>` : ''}</button></li>
            <li class="nav-item"><button type="button" class="nav-link ${tab === 'log' ? 'active fw-semibold' : ''}" data-tab="log">Sent to app users (${sent.length})</button></li>
          </ul>
          <div><label class="form-label small fw-semibold mb-1" for="nKind">Kind</label><select id="nKind" class="form-select form-select-sm">${KINDS.map(([k, l]) => `<option value="${k}" ${kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        </div>
        ${tab === 'alerts' ? `
          <div class="enterprise-card"><ul class="list-unstyled mb-0">
            ${groups.length ? groups.map(g => `<li class="px-3 pt-3 pb-1 small fw-bold text-uppercase text-muted r7-group-label">${esc(KIND_LABEL[g.k])}</li>${g.items.map(row).join('')}`).join('') : `<li>${global.UI.emptyState(kind === 'all' ? 'No notifications.' : 'Nothing of this kind.')}</li>`}
          </ul></div>` : `
          <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise mb-0">
            <thead><tr><th>Sent</th><th>To</th><th>Kind</th><th>How</th><th>Message</th><th>Status</th><th></th></tr></thead>
            <tbody>${shownSent.length ? shownSent.map(d => {
              const href = openHref(d);
              return `<tr class="${URGENT.has(d.kind) ? 'r7-urgent' : ''}"><td class="small text-nowrap">${V().formatDateTimeDisplay(d.time)}</td><td>${esc(d.to)}</td><td class="small">${URGENT.has(d.kind) ? '<span class="badge bg-danger me-1">Urgent</span>' : ''}${esc(KIND_LABEL[d.kind] || d.event || 'Other')}</td><td>${(d.channels || []).map(c => global.UI.toneBadge(c, c === 'Email' ? 'secondary' : 'info')).join(' ')}</td><td><div class="fw-semibold small">${esc(d.title)}</div><div class="small">${esc(d.message)}</div></td><td>${global.UI.statusBadge(d.status)}</td><td>${href ? `<a href="${href}" class="btn btn-sm btn-outline-primary">Open</a>` : '—'}</td></tr>`;
            }).join('') : `<tr><td colspan="7">${global.UI.emptyState('Nothing sent yet.')}</td></tr>`}</tbody>
          </table></div><div class="small text-muted p-2">In the prototype, messages are recorded here instead of being sent to phones.</div></div>`}`;
      container.querySelector('#nKind')?.addEventListener('change', e => { kind = e.target.value; render(); });
      container.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
      container.querySelector('#markAll')?.addEventListener('click', () => { global.NotificationService.markAllRead(); render(); });
      container.querySelectorAll('.read-n').forEach(b => b.addEventListener('click', () => { global.NotificationService.markRead(b.dataset.id); render(); }));
      container.querySelectorAll('.open-n').forEach(b => b.addEventListener('click', () => global.NotificationService.markRead(b.dataset.id)));
    }
    render();
  });
})(window);
