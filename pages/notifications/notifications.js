(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const esc = (v) => global.UI.esc(v);
  const LINKS = { job: '#/trip-sheets/detail/', run: '#/daily-transport/detail/', vehicleRequest: '#/vehicle-requests/detail/', vehicleIssue: '#/vehicle-issues/detail/', leave: '#/leave/detail/', driver: '#/drivers/detail/', timetable: '#/timetables/detail/', driverAssignment: '#/driver-assignments/edit/', vehicle: '#/vehicles/detail/' };

  global.Router.register('/notifications', ({ container, query }) => {
    let tab = (query && query.get('tab')) === 'log' ? 'log' : 'alerts';
    function render() {
      const alerts = S().getAll('notifications').sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
      const sent = S().getAll('notificationDeliveries').sort((a, b) => String(b.time).localeCompare(String(a.time)));
      const unread = alerts.filter(n => !n.read).length;
      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Notifications',
          subtitle: 'Alerts for administrators, and the push and email messages sent to drivers, employees and managers.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Notifications' }],
          actionsHtml: `${tab === 'alerts' && unread ? '<button type="button" id="markAll" class="btn btn-outline-secondary btn-sm">Mark all as read</button>' : ''}<a href="#/settings/notifications" class="btn btn-outline-secondary btn-sm">Templates</a>`
        })}
        <ul class="nav nav-tabs mb-3">
          <li class="nav-item"><button type="button" class="nav-link ${tab === 'alerts' ? 'active fw-semibold' : ''}" data-tab="alerts">For admins${unread ? ` <span class="badge bg-danger">${unread}</span>` : ''}</button></li>
          <li class="nav-item"><button type="button" class="nav-link ${tab === 'log' ? 'active fw-semibold' : ''}" data-tab="log">Sent to app users (${sent.length})</button></li>
        </ul>
        ${tab === 'alerts' ? `
          <div class="enterprise-card"><ul class="list-unstyled mb-0">
            ${alerts.length ? alerts.map(n => `<li class="d-flex justify-content-between gap-3 px-3 py-2 border-bottom ${n.read ? '' : 'bg-primary-subtle bg-opacity-25'}">
              <div><div class="fw-semibold">${esc(n.title)}</div><div class="small">${esc(n.message)}</div><div class="small text-muted">${V().formatDateTimeDisplay(n.timestamp)}</div></div>
              <div class="d-flex gap-1 align-items-start">${LINKS[n.related_type] && n.related_id ? `<a href="${LINKS[n.related_type]}${n.related_id}" class="btn btn-sm btn-outline-primary open-n" data-id="${n.id}">Open</a>` : ''}${n.read ? '' : `<button type="button" class="btn btn-sm btn-outline-secondary read-n" data-id="${n.id}">Mark read</button>`}</div>
            </li>`).join('') : `<li>${global.UI.emptyState('No notifications.')}</li>`}
          </ul></div>` : `
          <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise mb-0">
            <thead><tr><th>Sent</th><th>To</th><th>How</th><th>Message</th><th>Status</th></tr></thead>
            <tbody>${sent.length ? sent.map(d => `<tr><td class="small text-nowrap">${V().formatDateTimeDisplay(d.time)}</td><td>${esc(d.to)}</td><td>${(d.channels || []).map(c => global.UI.toneBadge(c, c === 'Email' ? 'secondary' : 'info')).join(' ')}</td><td><div class="fw-semibold small">${esc(d.title)}</div><div class="small">${esc(d.message)}</div></td><td>${global.UI.statusBadge(d.status)}</td></tr>`).join('') : `<tr><td colspan="5">${global.UI.emptyState('Nothing sent yet.')}</td></tr>`}</tbody>
          </table></div><div class="small text-muted p-2">In the prototype, messages are recorded here instead of being sent to phones.</div></div>`}`;
      container.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
      container.querySelector('#markAll')?.addEventListener('click', () => { global.NotificationService.markAllRead(); render(); });
      container.querySelectorAll('.read-n').forEach(b => b.addEventListener('click', () => { global.NotificationService.markRead(b.dataset.id); render(); }));
      container.querySelectorAll('.open-n').forEach(b => b.addEventListener('click', () => global.NotificationService.markRead(b.dataset.id)));
    }
    render();
  });
})(window);
