(function (global) {
  'use strict';

  // Menu grouped around the administrator's day: what is happening today, planning, fleet, people, set-up, records.
  const MENU = [
    { section: 'Today', items: [
      { id: 'dashboard', label: 'Dashboard', icon: 'bi-speedometer2', hash: '#/dashboard', match: ['/dashboard'], badge: 'attention' },
      { id: 'chart', label: 'Daily Transport Chart', icon: 'bi-table', hash: '#/daily-transport/chart', match: ['/daily-transport/chart'] },
      { id: 'runs', label: 'Staff Runs', icon: 'bi-bus-front', hash: '#/daily-transport', match: ['/daily-transport', '/daily-transport/detail'], badge: 'transport' },
      { id: 'trips', label: 'Trip Sheets', icon: 'bi-file-earmark-text', hash: '#/trip-sheets', match: ['/trip-sheets', '/jobs'] },
      { id: 'outside', label: 'Outside Vehicles', icon: 'bi-truck-flatbed', hash: '#/outside-vehicles', match: ['/outside-vehicles'] },
      { id: 'fleet', label: 'Fleet Board', icon: 'bi-kanban', hash: '#/fleet-board/vehicles', match: ['/fleet-board/vehicles', '/fleet-board/drivers', '/fleet-board/map', '/fleet-board/progress'] },
      { id: 'calendar', label: 'Dispatch Calendar', icon: 'bi-calendar3-range', hash: '#/fleet-board/calendar', match: ['/fleet-board/calendar'] },
      { id: 'requests', label: 'Trip Requests', icon: 'bi-clipboard-check', hash: '#/vehicle-requests', match: ['/vehicle-requests'], badge: 'requests' }
    ] },
    { section: 'Plan', items: [
      { id: 'timetables', label: 'Timetables', icon: 'bi-clock', hash: '#/timetables', match: ['/timetables'] },
      { id: 'assignments', label: 'Driver Assignment', icon: 'bi-person-check', hash: '#/driver-assignments', match: ['/driver-assignments'] },
      { id: 'rosters', label: 'On-call Roster', icon: 'bi-telephone-forward', hash: '#/rosters', match: ['/rosters'] },
      { id: 'leave', label: 'Leave & Cover', icon: 'bi-calendar2-x', hash: '#/leave', match: ['/leave'] }
    ] },
    { section: 'Fleet', items: [
      { id: 'vehicles', label: 'Vehicles', icon: 'bi-truck-front', hash: '#/vehicles', match: ['/vehicles'] },
      { id: 'issues', label: 'Issues & Service', icon: 'bi-wrench-adjustable-circle', hash: '#/vehicle-issues', match: ['/vehicle-issues', '/vehicle-service'] },
      { id: 'documents', label: 'Documents & Expiry', icon: 'bi-file-earmark-medical', hash: '#/documents', match: ['/documents'] }
    ] },
    { section: 'People', items: [
      { id: 'users', label: 'App Users', icon: 'bi-person-workspace', hash: '#/users', match: ['/users'] },
      { id: 'employees', label: 'Employees', icon: 'bi-people', hash: '#/employees', match: ['/employees'] },
      { id: 'groups', label: 'Employee Groups', icon: 'bi-diagram-3', hash: '#/employee-groups', match: ['/employee-groups'] },
      { id: 'mapping', label: 'Who Travels Where', icon: 'bi-signpost-split', hash: '#/employee-route-mapping', match: ['/employee-route-mapping'] },
      { id: 'drivers', label: 'Drivers', icon: 'bi-person-badge', hash: '#/drivers', match: ['/drivers'] },
      { id: 'admins', label: 'Admin Users', icon: 'bi-shield-lock', hash: '#/admins', match: ['/admins'] }
    ] },
    { section: 'Setup', items: [
      { id: 'locations', label: 'Locations', icon: 'bi-geo-alt', hash: '#/locations', match: ['/locations'] },
      { id: 'routes', label: 'Routes', icon: 'bi-signpost-2', hash: '#/routes', match: ['/routes'] },
      { id: 'settings', label: 'Settings', icon: 'bi-gear', children: [
        { label: 'Company & rules', hash: '#/settings/company' },
        { label: 'Departments', hash: '#/settings/departments' },
        { label: 'Trip categories', hash: '#/settings/trip-categories' },
        { label: 'Lists & types', hash: '#/settings/masters' },
        { label: 'Roles & permissions', hash: '#/settings/roles' },
        { label: 'Notification templates', hash: '#/settings/notifications' },
        { label: 'Scheduled reports', hash: '#/settings/scheduled-reports' },
        { label: 'My profile', hash: '#/settings/profile' },
        { label: 'Change password', hash: '#/settings/password' }
      ] }
    ] },
    { section: 'Records', items: [
      { id: 'reports', label: 'Reports', icon: 'bi-bar-chart-line', children: [
        { label: 'Vehicle utilisation', hash: '#/reports/utilisation' },
        { label: 'Punctuality', hash: '#/reports/punctuality' },
        { label: 'Trips by category', hash: '#/reports/trip-types' },
        { label: 'Driver hours', hash: '#/reports/driver-activity' },
        { label: 'Trip register', hash: '#/reports/register' },
        { label: 'On-call call-outs', hash: '#/reports/callouts' },
        { label: 'Outside vehicles', hash: '#/reports/outside' }
      ] },
      { id: 'activity', label: 'Activity Log', icon: 'bi-clock-history', hash: '#/activity-log', match: ['/activity-log'] },
      { id: 'notifications', label: 'Notifications', icon: 'bi-bell', hash: '#/notifications', match: ['/notifications'], badge: 'unread' }
    ] }
  ];

  const expanded = new Set();

  function matches(item, route) {
    if (item.children) return item.children.some(c => route === c.hash.slice(1) || route.startsWith(c.hash.slice(1) + '/'));
    return (item.match || []).some(m => {
      if (m === '/daily-transport') return route === '/daily-transport';
      return route === m || route.startsWith(m + '/');
    });
  }

  function badgeHtml(kind) {
    try {
      if (kind === 'unread') {
        const n = global.NotificationService.getUnreadCount();
        return n ? `<span class="badge rounded-pill bg-danger ms-auto">${n}</span>` : '';
      }
      const c = global.OpsService.getAttentionCounts();
      if (kind === 'attention' && c.critical) return `<span class="badge rounded-pill bg-danger ms-auto" title="${c.critical} urgent item(s) need attention">${c.critical}</span>`;
      if (kind === 'attention' && c.total) return `<span class="badge rounded-pill bg-warning text-dark ms-auto" title="${c.total} item(s) need attention">${c.total}</span>`;
      if (kind === 'transport' && c.transport) return `<span class="badge rounded-pill bg-warning text-dark ms-auto" title="${c.transport} run(s) need a driver or vehicle">${c.transport}</span>`;
      if (kind === 'requests' && c.requests) return `<span class="badge rounded-pill bg-info text-dark ms-auto" title="${c.requests} request(s) to review">${c.requests}</span>`;
    } catch (e) { /* badges are optional */ }
    return '';
  }

  function renderBrand() {
    const el = document.getElementById('sidebarBrand');
    if (!el) return;
    const st = global.StorageService.peekSettings();
    const c = st.company || {};
    el.innerHTML = `
      ${c.logo ? `<img src="${global.UI.esc(c.logo)}" alt="" class="sidebar-brand-logo">` : `<div class="sidebar-brand-icon"><i class="bi bi-truck"></i></div>`}
      <div>
        <div class="fw-bold text-white lh-sm">${global.UI.esc(c.name || 'MSPV')} Transport</div>
        <div class="small text-secondary" style="font-size:0.75rem;">${global.UI.esc(c.tagline || 'Fleet & Driver Management')}</div>
      </div>`;
  }

  function render(currentRoute) {
    renderBrand();
    const container = document.getElementById('sidebarNav');
    if (!container) return;
    const html = MENU.map(sec => {
      const items = sec.items.map(item => {
        if (item.children) {
          const active = matches(item, currentRoute);
          const open = expanded.has(item.id) || active;
          return `
            <div class="nav-group">
              <button type="button" class="nav-group-btn ${active ? 'active-parent' : ''}" data-nav-group="${item.id}" aria-expanded="${open}">
                <span class="d-flex align-items-center gap-2"><i class="bi ${item.icon}"></i><span>${item.label}</span></span>
                <i class="bi ${open ? 'bi-chevron-down' : 'bi-chevron-right'} small opacity-75"></i>
              </button>
              <ul class="nav-submenu ${open ? '' : 'd-none'}" data-nav-submenu="${item.id}">
                ${item.children.map(c => {
                  const r = c.hash.slice(1);
                  const a = currentRoute === r || currentRoute.startsWith(r + '/');
                  return `<li><a href="${c.hash}" class="nav-sub-link ${a ? 'active' : ''}">${c.label}</a></li>`;
                }).join('')}
              </ul>
            </div>`;
        }
        const active = matches(item, currentRoute);
        return `
          <a href="${item.hash}" class="nav-direct-link ${active ? 'active' : ''}">
            <span class="d-flex align-items-center gap-2"><i class="bi ${item.icon}"></i><span>${item.label}</span></span>
            ${item.badge ? badgeHtml(item.badge) : ''}
          </a>`;
      }).join('');
      return `<div class="nav-section"><div class="nav-section-title">${sec.section}</div>${items}</div>`;
    }).join('');
    container.innerHTML = html;

    container.querySelectorAll('[data-nav-group]').forEach(btn => {
      btn.addEventListener('click', () => {
        const gid = btn.getAttribute('data-nav-group');
        if (expanded.has(gid)) expanded.delete(gid); else expanded.add(gid);
        render(currentRoute);
      });
    });
    container.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
      document.getElementById('appSidebar')?.classList.remove('open');
      document.getElementById('sidebarBackdrop')?.classList.remove('show');
    }));
  }

  global.SidebarComponent = { render };
})(window);
