(function (global) {
  'use strict';

  const ISSUE_TYPES = ['Service Required', 'Damage', 'Breakdown', 'Other'];
  const SEVERITIES = ['Minor', 'Major'];
  const MOTORABILITIES = ['Motorable', 'Not Motorable'];

  function repairedSentence(iss) {
    const res = (iss && iss.resolution) || {};
    const action = String(res.action || '—').replace(/\.+$/, '');
    const who = res.closed_by || '—';
    const day = String(res.resolved_at || '').slice(0, 10);
    let when = '—';
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      const d = new Date(day + 'T00:00:00');
      const wd = d.toLocaleDateString('en-GB', { weekday: 'short' });
      const rest = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      when = `${wd} ${rest}`;
    }
    return `Repaired: ${action}, ${who}, ${when}`;
  }

  function getVehiclePlaceholderSvg(vClass) {
    const color = vClass === 'Goods' ? '#0ea5e9' : '#1d4ed8';
    return `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='72' viewBox='0 0 120 72'><rect width='120' height='72' rx='8' fill='%23f1f5f9'/><rect x='18' y='24' width='84' height='26' rx='6' fill='${encodeURIComponent(color)}' opacity='0.18' stroke='${encodeURIComponent(color)}' stroke-width='2'/><circle cx='36' cy='52' r='7' fill='%23334155'/><circle cx='84' cy='52' r='7' fill='%23334155'/></svg>`;
  }

  function getAffectedAssignments(vehicleId) {
    const ref = global.StorageService.getRefDate();
    const span = global.StorageService.peekSettings().planning_days || 7;
    const rows = global.OpsService.getVehicleAffectedDuties(vehicleId, ref, global.ValidationService.addDaysToDate(ref, span)).filter(r => !r.covered_by && !r.locked);
    return {
      runs: rows.filter(r => r.kind === 'run').map(r => ({ id: r.id, run_number: `${r.title} ${global.ValidationService.minutesToTime(r.start)}`, date: global.ValidationService.formatDayShort(r.date) })),
      trips: rows.filter(r => r.kind === 'trip').map(r => r.job),
      rosters: rows.filter(r => r.kind === 'oncall').map(r => r.roster)
    };
  }

  function openSimulateDriverIssueModal(onDone, presetVehicle) {
    const vehicles = global.StorageService.getAll('vehicles');
    const drivers = global.StorageService.getAllDriversWithUsers();
    const trips = global.StorageService.getAll('jobs').filter(j => !['Cancelled'].includes(j.status));
    const runs = global.StorageService.getAll('dailyTransportRuns').filter(r => !['Cancelled'].includes(r.status));

    const { modalEl, modal } = global.UI.showModal({
      title: 'Report a vehicle issue',
      size: 'modal-lg',
      bodyHtml: `
        <div class="small text-muted mb-3">Drivers report issues from the app with a photo. Use this form when an issue is reported by phone or found by the admin.</div>
        <div id="simIssErr" class="alert alert-danger py-2 small d-none"></div>
        <div class="row g-3">
          <div class="col-md-6">
            <label class="form-label fw-semibold">Affected Vehicle*</label>
            <select id="simIssVeh" class="form-select">
              ${vehicles.map(v => `<option value="${v.id}" ${presetVehicle === v.id ? 'selected' : ''}>${global.UI.esc(v.registration_number + ' · ' + v.make + ' ' + v.model)}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold">Reported by*</label>
            <select id="simIssDrv" class="form-select">
              ${drivers.map(d => `<option value="${d.id}">${global.UI.esc(d.full_name)}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold">Issue Type*</label>
            <select id="simIssType" class="form-select">
              ${ISSUE_TYPES.map(t => `<option value="${t}">${t}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold">Severity*</label>
            <select id="simIssSev" class="form-select">
              ${SEVERITIES.map(s => `<option value="${s}">${s}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold">Motorability*</label>
            <select id="simIssMot" class="form-select">
              ${MOTORABILITIES.map(m => `<option value="${m}">${m}</option>`).join('')}
            </select>
          </div>
          <div class="col-12 d-none" id="simIssOtherWrap">
            <label class="form-label fw-semibold">Other Issue Type Description*</label>
            <input type="text" id="simIssOther" class="form-control" placeholder="Specify issue type...">
          </div>
          <div class="col-md-8">
            <label class="form-label fw-semibold">Issue Title*</label>
            <input type="text" id="simIssTitle" class="form-control" placeholder="Short summary (e.g. Rear tyre puncture)">
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold">Odometer (km)</label>
            <input type="number" min="0" id="simIssOdo" class="form-control" placeholder="Optional">
          </div>
          <div class="col-12">
            <label class="form-label fw-semibold">Detailed Description*</label>
            <textarea id="simIssDesc" class="form-control" rows="2" placeholder="Describe the issue..."></textarea>
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold">Related Trip / Run (optional)</label>
            <select id="simIssRel" class="form-select">
              <option value="">None</option>
              ${runs.map(r => `<option value="Run:${r.id}">Run: ${global.UI.esc(r.run_number + ' · ' + r.name)}</option>`).join('')}
              ${trips.map(j => `<option value="Trip:${j.id}">Trip: ${global.UI.esc((j.trip_number || j.job_number) + ' · ' + global.StorageService.getTripTypeName(j.trip_type_id))}</option>`).join('')}
            </select>
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold">Supporting Photo (optional)</label>
            <input type="file" id="simIssPhoto" class="form-control" accept="image/*">
          </div>
        </div>
      `,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="simIssSubmit" class="btn btn-primary">Submit Reported Issue</button>`
    });

    modalEl.querySelector('#simIssType').addEventListener('change', e => {
      modalEl.querySelector('#simIssOtherWrap').classList.toggle('d-none', e.target.value !== 'Other');
    });

    let photoName = '';
    modalEl.querySelector('#simIssPhoto').addEventListener('change', e => {
      if (e.target.files[0]) photoName = e.target.files[0].name;
    });

    modalEl.querySelector('#simIssSubmit').addEventListener('click', () => {
      const vid = modalEl.querySelector('#simIssVeh').value;
      const did = modalEl.querySelector('#simIssDrv').value;
      const itype = modalEl.querySelector('#simIssType').value;
      const otherDesc = modalEl.querySelector('#simIssOther').value.trim();
      const sev = modalEl.querySelector('#simIssSev').value;
      const mot = modalEl.querySelector('#simIssMot').value;
      const title = modalEl.querySelector('#simIssTitle').value.trim();
      const desc = modalEl.querySelector('#simIssDesc').value.trim();
      const odo = modalEl.querySelector('#simIssOdo').value;
      const rel = modalEl.querySelector('#simIssRel').value;
      const errEl = modalEl.querySelector('#simIssErr');

      if (!vid || !did || !title || !desc || (itype === 'Other' && !otherDesc)) {
        errEl.textContent = 'Please complete all required fields (*).';
        errEl.classList.remove('d-none');
        return;
      }

      const issNum = global.StorageService.nextId('vehicleIssues', 'ISS');
      const drv = global.StorageService.getDriverWithUser(did);
      const [relType, relId] = rel ? rel.split(':') : [null, null];

      const created = global.StorageService.create('vehicleIssues', {
        issue_number: issNum,
        vehicle_id: vid,
        issue_type: itype,
        other_type_desc: itype === 'Other' ? otherDesc : '',
        title,
        description: desc,
        severity: sev,
        motorability: mot,
        reported_by_id: did,
        reported_by_name: drv ? drv.full_name : 'Driver',
        reported_at: global.StorageService.nowTimestamp(),
        odometer_km: odo ? Number(odo) : null,
        photos: photoName ? [photoName] : [],
        related_type: relType,
        related_id: relId,
        status: 'Open',
        corrective_notes: [],
        assessment_history: [],
        resolution: null
      }, 'ISS');

      const vehLbl = global.StorageService.getVehicleFullLabel(vid);
      global.NotificationService.notify(
        mot === 'Not Motorable' ? 'Urgent: Vehicle Not Motorable' : 'Vehicle Issue Reported',
        `${issNum} reported on ${vehLbl} (${sev}, ${mot}): ${title}`,
        'vehicleIssue',
        created.id
      );
      global.ActivityLogService.log('Vehicle Issues', 'Create', `Reported ${issNum} on ${vehLbl} (${sev}, ${mot})`, 'vehicleIssue', created.id, []);
      modal.hide();
      global.AppUI.refreshTopbarBadges();
      if (mot === 'Not Motorable') {
        global.UI.toast(`${issNum} saved. ${vehLbl} cannot be used: choose replacements for its runs and trips.`, 'warning');
        global.Router.navigate(`/vehicles/replace/${vid}?issue=${created.id}`);
        return;
      }
      global.UI.toast(`Issue ${issNum} reported.`);
      if (onDone) onDone();
    });
  }

  // Vehicle Issue List
  global.Router.register('/vehicle-issues', ({ container, query }) => {
    let state = {
      query: '',
      vehicle: (query && (query.get('vehicleId') || query.get('vehicle'))) || 'All',
      issueType: 'All',
      severity: 'All',
      motorability: (query && query.get('motorability')) || 'All',
      status: (query && query.get('status')) || 'All',
      reportedBy: 'All',
      dateFrom: '',
      dateTo: '',
      page: 1
    };

    function renderList() {
      const all = global.StorageService.withNewestFirst(global.StorageService.getAll('vehicleIssues'));
      const vehicles = global.StorageService.getAll('vehicles');
      const drivers = global.StorageService.getAllDriversWithUsers();

      const openCount = all.filter(i => i.status === 'Open').length;
      const closedCount = all.filter(i => i.status === 'Closed').length;
      const minorCount = all.filter(i => i.severity === 'Minor').length;
      const majorCount = all.filter(i => i.severity === 'Major').length;
      const nonMotorableVehIds = new Set(vehicles.filter(v => !global.StorageService.getVehicleMotorability(v.id).motorable).map(v => v.id));

      const filtered = all.filter(i => {
        if (state.vehicle !== 'All' && i.vehicle_id !== state.vehicle) return false;
        if (state.issueType !== 'All' && i.issue_type !== state.issueType) return false;
        if (state.severity !== 'All' && i.severity !== state.severity) return false;
        if (state.motorability !== 'All' && i.motorability !== state.motorability) return false;
        if (state.status !== 'All' && i.status !== state.status) return false;
        if (state.reportedBy !== 'All' && i.reported_by_id !== state.reportedBy) return false;
        const rDate = (i.reported_at || '').slice(0, 10);
        if (state.dateFrom && rDate < state.dateFrom) return false;
        if (state.dateTo && rDate > state.dateTo) return false;
        if (state.query) {
          const q = state.query.toLowerCase();
          const vLbl = global.StorageService.getVehicleFullLabel(i.vehicle_id).toLowerCase();
          if (!`${i.issue_number} ${i.title} ${i.description} ${vLbl}`.toLowerCase().includes(q)) return false;
        }
        return true;
      });
      const paged = global.StorageService.paginate(filtered, state.page, 10);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Issues & service',
          subtitle: 'Defects and breakdowns reported by drivers. A vehicle marked "not motorable" is taken out of every picker until the issue is closed, and its runs and trips get a replacement.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Vehicle Issue Management' }, { label: 'Issue List' }],
          actionsHtml: `
            <button type="button" id="exportIssuesBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>
            <button type="button" id="simDriverIssueBtn" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Report an issue</button>
          `
        })}

        <div class="row g-2 mb-3">
          <div class="col-6 col-md-2"><div class="enterprise-card p-3"><div class="small text-muted">Total Issues</div><div class="fs-4 fw-bold">${all.length}</div></div></div>
          <div class="col-6 col-md-2"><div class="enterprise-card p-3"><div class="small text-muted">Open Issues</div><div class="fs-4 fw-bold text-warning-emphasis">${openCount}</div></div></div>
          <div class="col-6 col-md-2"><div class="enterprise-card p-3"><div class="small text-muted">Closed Issues</div><div class="fs-4 fw-bold text-success">${closedCount}</div></div></div>
          <div class="col-6 col-md-2"><div class="enterprise-card p-3"><div class="small text-muted">Minor Issues</div><div class="fs-4 fw-bold">${minorCount}</div></div></div>
          <div class="col-6 col-md-2"><div class="enterprise-card p-3"><div class="small text-muted">Major Issues</div><div class="fs-4 fw-bold text-danger">${majorCount}</div></div></div>
          <div class="col-6 col-md-2"><div class="enterprise-card p-3"><div class="small text-muted">Vehicles Not Motorable</div><div class="fs-4 fw-bold text-danger">${nonMotorableVehIds.size}</div></div></div>
        </div>

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Search</label>
              <input type="text" id="issSearch" class="form-control form-control-sm" placeholder="Issue no., title, vehicle" value="${global.UI.esc(state.query)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Vehicle</label>
              <select id="issVehF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${vehicles.map(v => `<option value="${v.id}" ${state.vehicle === v.id ? 'selected' : ''}>${global.UI.esc(v.registration_number + ' · ' + v.make + ' ' + v.model)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Issue Type</label>
              <select id="issTypeF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${ISSUE_TYPES.map(t => `<option value="${t}" ${state.issueType === t ? 'selected' : ''}>${t}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-1">
              <label class="form-label small fw-semibold">Severity</label>
              <select id="issSevF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${SEVERITIES.map(s => `<option value="${s}" ${state.severity === s ? 'selected' : ''}>${s}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Motorability</label>
              <select id="issMotF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${MOTORABILITIES.map(m => `<option value="${m}" ${state.motorability === m ? 'selected' : ''}>${m}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-1">
              <label class="form-label small fw-semibold">Status</label>
              <select id="issStatusF" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Open" ${state.status === 'Open' ? 'selected' : ''}>Open</option>
                <option value="Closed" ${state.status === 'Closed' ? 'selected' : ''}>Closed</option>
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Reported By</label>
              <select id="issRepByF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${drivers.map(d => `<option value="${d.id}" ${state.reportedBy === d.id ? 'selected' : ''}>${global.UI.esc(d.full_name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">From Date</label>
              <input type="date" id="issFromF" class="form-control form-control-sm" value="${global.UI.esc(state.dateFrom)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">To Date</label>
              <input type="date" id="issToF" class="form-control form-control-sm" value="${global.UI.esc(state.dateTo)}">
            </div>
            <div class="col-md-1 ms-auto">
              <button type="button" id="issResetBtn" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead>
                <tr>
                  <th>Issue No.</th>
                  <th>Vehicle</th>
                  <th>Issue Type &amp; Title</th>
                  <th>Severity</th>
                  <th>Motorability</th>
                  <th>Reported By</th>
                  <th>Reported Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(i => `
                  <tr>
                    <td><a href="#/vehicle-issues/detail/${i.id}" class="fw-semibold text-decoration-none"><code>${global.UI.esc(i.issue_number)}</code></a></td>
                    <td class="small fw-semibold">${global.UI.esc(global.StorageService.getVehicleFullLabel(i.vehicle_id))}</td>
                    <td>
                      <div class="fw-semibold">${global.UI.esc(i.title)}</div>
                      <div class="small text-muted">${global.UI.esc(i.issue_type)}${i.other_type_desc ? ' (' + global.UI.esc(i.other_type_desc) + ')' : ''}</div>
                    </td>
                    <td>${global.UI.statusBadge(i.severity)}</td>
                    <td>${global.UI.statusBadge(i.motorability)}</td>
                    <td class="small">${global.UI.esc(i.reported_by_name)}</td>
                    <td class="small">${global.ValidationService.formatDateTimeDisplay(i.reported_at)}</td>
                    <td>${global.UI.statusBadge(i.status)}</td>
                    <td><a href="#/vehicle-issues/detail/${i.id}" class="btn btn-sm btn-outline-primary">View</a></td>
                  </tr>
                `).join('') : `<tr><td colspan="9">${global.UI.emptyState('No vehicle issues match the current filters.')}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>
      `;

      container.querySelector('#issSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#issVehF').addEventListener('change', e => { state.vehicle = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#issTypeF').addEventListener('change', e => { state.issueType = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#issSevF').addEventListener('change', e => { state.severity = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#issMotF').addEventListener('change', e => { state.motorability = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#issStatusF').addEventListener('change', e => { state.status = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#issRepByF').addEventListener('change', e => { state.reportedBy = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#issFromF').addEventListener('change', e => { state.dateFrom = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#issToF').addEventListener('change', e => { state.dateTo = e.target.value; state.page = 1; renderList(); });
      container.querySelector('#issResetBtn').addEventListener('click', () => {
        state = { query: '', vehicle: 'All', issueType: 'All', severity: 'All', motorability: 'All', status: 'All', reportedBy: 'All', dateFrom: '', dateTo: '', page: 1 };
        renderList();
      });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); renderList(); }));

      container.querySelector('#simDriverIssueBtn').addEventListener('click', () => openSimulateDriverIssueModal(renderList));
      if (query && query.get('report') === '1' && !renderList.opened) { renderList.opened = true; openSimulateDriverIssueModal(renderList, query.get('vehicle')); }
      container.querySelector('#exportIssuesBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('fdms_vehicle_issues.xlsx', 'VehicleIssues', filtered, [
          { label: 'Issue No', key: 'issue_number' },
          { label: 'Vehicle', value: i => global.StorageService.getVehicleFullLabel(i.vehicle_id) },
          { label: 'Type', key: 'issue_type' },
          { label: 'Title', key: 'title' },
          { label: 'Severity', key: 'severity' },
          { label: 'Motorability', key: 'motorability' },
          { label: 'Reported By', key: 'reported_by_name' },
          { label: 'Reported At', key: 'reported_at' },
          { label: 'Status', key: 'status' }
        ]);
      });
    }

    renderList();
  });

  // Vehicle Issue Detail
  global.Router.register('/vehicle-issues/detail/:id', ({ container, params }) => {
    function renderDetail() {
      const iss = global.StorageService.getById('vehicleIssues', params.id);
      if (!iss) {
        global.UI.toast('Vehicle issue not found.', 'danger');
        global.Router.navigate('/vehicle-issues');
        return;
      }

      const v = global.StorageService.getById('vehicles', iss.vehicle_id);
      const mot = v ? global.StorageService.getVehicleMotorability(v.id) : { motorable: true, blockingIssues: [], openIssues: [] };
      const elig = v ? global.StorageService.getVehicleEligibility(v.id) : { eligible: false, reasons: [] };
      const otherOpen = mot.openIssues.filter(o => o.id !== iss.id);
      const affected = (v && !mot.motorable) ? getAffectedAssignments(v.id) : { runs: [], trips: [], rosters: [] };
      const isClosed = iss.status === 'Closed';
      const imgSrc = (v && v.photo && String(v.photo).startsWith('data:')) ? v.photo : getVehiclePlaceholderSvg(v?.vehicle_class || 'Passenger');

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: `${iss.issue_number} · ${iss.title}`,
          subtitle: `${v ? v.registration_number + ' (' + v.make + ' ' + v.model + ')' : iss.vehicle_id} · Reported ${global.ValidationService.formatDateTimeDisplay(iss.reported_at)}`,
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Vehicle Issue Management', hash: '#/vehicle-issues' }, { label: iss.issue_number }],
          actionsHtml: `
            <a href="#/vehicle-issues" class="btn btn-outline-secondary btn-sm">Back to Issue List</a>
            ${!isClosed ? `<button type="button" id="closeIssueBtn" class="btn btn-success btn-sm"><i class="bi bi-check-circle me-1"></i>Close Issue</button>` : ''}
          `
        })}

        <div class="row g-3 mb-3">
          <div class="col-md-5">
            <div class="enterprise-card p-3 h-100">
              <h6 class="fw-bold mb-3">Vehicle Information</h6>
              <div class="d-flex gap-3 mb-3">
                <img src="${imgSrc}" alt="Vehicle" style="width:100px;height:64px;object-fit:cover;border-radius:8px;flex-shrink:0;">
                <div>
                  <div class="fw-bold"><a href="#/vehicles/detail/${v?.id || ''}" class="text-decoration-none">${global.UI.esc(v ? v.registration_number : '—')}</a></div>
                  <div>${global.UI.esc(v ? `${v.make} ${v.model}` : '—')}</div>
                  <div class="small text-muted">${global.UI.esc(v ? `${v.vehicle_class || 'Passenger'} · ${v.vehicle_type}` : '')}</div>
                </div>
              </div>
              <dl class="row small mb-0">
                <dt class="col-5">Vehicle Status</dt><dd class="col-7">${global.UI.statusBadge(v?.status || '—')}</dd>
                <dt class="col-5">Current Motorability</dt><dd class="col-7">${global.UI.statusBadge(mot.motorable ? 'Motorable' : 'Not Motorable')}</dd>
                <dt class="col-5">Assignment Eligibility</dt><dd class="col-7">${elig.eligible ? '<span class="text-success fw-semibold">Eligible</span>' : `<span class="text-danger fw-semibold">${global.UI.esc(elig.reasons.join(', '))}</span>`}</dd>
                <dt class="col-5">Other Open Issues</dt><dd class="col-7">${otherOpen.length ? otherOpen.map(o => `<a href="#/vehicle-issues/detail/${o.id}" class="badge bg-warning-subtle text-dark text-decoration-none me-1">${global.UI.esc(o.issue_number)} (${o.motorability})</a>`).join('') : 'None'}</dd>
              </dl>
            </div>
          </div>

          <div class="col-md-7">
            <div class="enterprise-card p-3 h-100">
              <div class="d-flex justify-content-between align-items-center mb-3">
                <h6 class="fw-bold mb-0">Reported Issue Details</h6>
                <div class="d-flex gap-1">
                  ${global.UI.statusBadge(iss.severity)}
                  ${global.UI.statusBadge(iss.motorability)}
                  ${global.UI.statusBadge(iss.status)}
                </div>
              </div>
              <dl class="row small mb-0">
                <dt class="col-4">Issue Type</dt><dd class="col-8">${global.UI.esc(iss.issue_type)}${iss.other_type_desc ? ' — ' + global.UI.esc(iss.other_type_desc) : ''}</dd>
                <dt class="col-4">Description</dt><dd class="col-8">${global.UI.esc(iss.description)}</dd>
                <dt class="col-4">Reported By</dt><dd class="col-8">${global.UI.esc(iss.reported_by_name)}</dd>
                <dt class="col-4">Reported Date &amp; Time</dt><dd class="col-8">${global.ValidationService.formatDateTimeDisplay(iss.reported_at)}</dd>
                <dt class="col-4">Odometer Reading</dt><dd class="col-8">${iss.odometer_km ? iss.odometer_km.toLocaleString() + ' km' : '—'}</dd>
                <dt class="col-4">Related Trip / Run</dt><dd class="col-8">${iss.related_id ? `<a href="#/${iss.related_type === 'Run' ? 'daily-transport' : 'trip-sheets'}/detail/${iss.related_id}" class="text-decoration-none fw-semibold">${global.UI.esc(iss.related_type + ': ' + iss.related_id)}</a>` : '—'}</dd>
                <dt class="col-4">Photos</dt><dd class="col-8">${(iss.photos || []).length ? iss.photos.map(p => `<span class="badge bg-light text-dark border me-1">${global.UI.esc(p)}</span>`).join('') : 'None'}</dd>
              </dl>
            </div>
          </div>
        </div>

        ${(affected.runs.length || affected.trips.length || affected.rosters.length) ? `
          <div class="alert alert-danger small mb-3">
            <div class="d-flex justify-content-between align-items-center"><div class="fw-bold mb-1"><i class="bi bi-exclamation-octagon-fill me-1"></i>These runs and trips need another vehicle:</div><a class="btn btn-sm btn-danger" href="#/vehicles/replace/${iss.vehicle_id}?issue=${iss.id}">Plan replacement</a></div>
            <ul class="mb-0">
              ${affected.runs.map(r => `<li>Staff run <a href="#/daily-transport/detail/${r.id}" class="fw-semibold">${global.UI.esc(r.run_number)}</a> (${r.date})</li>`).join('')}
              ${affected.trips.map(t => `<li>Trip <a href="#/trip-sheets/detail/${t.id}" class="fw-semibold">${global.UI.esc(t.trip_number || t.job_number)}</a> (${t.date})</li>`).join('')}
              ${affected.rosters.map(o => `<li>On-call (${o.date}, ${o.shift})</li>`).join('')}
            </ul>
          </div>
        ` : ''}

        ${!isClosed ? `
          <div class="enterprise-card p-3 mb-3">
            <h6 class="fw-bold mb-3">Admin Assessment &amp; Corrective Actions</h6>
            <div class="row g-3">
              <div class="col-md-4">
                <label class="form-label small fw-semibold">Update Severity</label>
                <div class="input-group input-group-sm">
                  <select id="updSevSel" class="form-select">
                    ${SEVERITIES.map(s => `<option value="${s}" ${iss.severity === s ? 'selected' : ''}>${s}</option>`).join('')}
                  </select>
                  <button type="button" id="updSevBtn" class="btn btn-outline-primary">Update</button>
                </div>
              </div>
              <div class="col-md-8">
                <label class="form-label small fw-semibold">Update Motorability (Reason required)</label>
                <div class="input-group input-group-sm">
                  <select id="updMotSel" class="form-select" style="max-width:170px;">
                    ${MOTORABILITIES.map(m => `<option value="${m}" ${iss.motorability === m ? 'selected' : ''}>${m}</option>`).join('')}
                  </select>
                  <input type="text" id="updMotReason" class="form-control" placeholder="Mandatory reason for changing motorability...">
                  <button type="button" id="updMotBtn" class="btn btn-outline-warning">Update Motorability</button>
                </div>
              </div>
              <div class="col-12">
                <label class="form-label small fw-semibold">Add Corrective Action Note</label>
                <div class="input-group input-group-sm">
                  <input type="text" id="corrNoteInp" class="form-control" placeholder="Enter corrective action or inspection note...">
                  <button type="button" id="addCorrNoteBtn" class="btn btn-outline-dark">Add Note</button>
                </div>
              </div>
            </div>
          </div>
        ` : `
          <div class="enterprise-card p-3 mb-3 border-success">
            <h6 class="fw-bold text-success mb-2"><i class="bi bi-check-circle me-1"></i>Resolution Details</h6>
            <p class="fw-semibold mb-2">${global.UI.esc(repairedSentence(iss))}</p>
            <dl class="row small mb-0">
              <dt class="col-3">Remarks</dt><dd class="col-9">${global.UI.esc(iss.resolution?.remarks || '—')}</dd>
            </dl>
          </div>
        `}

        <div class="row g-3">
          <div class="col-md-6">
            <div class="enterprise-card p-3 h-100">
              <h6 class="fw-bold mb-2">Corrective Action Notes (${(iss.corrective_notes || []).length})</h6>
              <ul class="list-unstyled small mb-0">
                ${(iss.corrective_notes || []).length ? iss.corrective_notes.map(n => `
                  <li class="py-1 border-bottom">
                    <div class="fw-semibold">${global.UI.esc(n.note)}</div>
                    <div class="text-muted">${global.UI.esc(n.by)} &middot; ${global.ValidationService.formatDateTimeDisplay(n.at)}</div>
                  </li>
                `).join('') : '<li class="text-muted">No corrective notes recorded.</li>'}
              </ul>
            </div>
          </div>
          <div class="col-md-6">
            <div class="enterprise-card p-3 h-100">
              <h6 class="fw-bold mb-2">Assessment History (${(iss.assessment_history || []).length})</h6>
              <ul class="list-unstyled small mb-0">
                ${(iss.assessment_history || []).length ? iss.assessment_history.map(h => `
                  <li class="py-1 border-bottom">
                    <div><strong>${global.UI.esc(h.field)}:</strong> ${global.UI.esc(h.from)} &rarr; <strong>${global.UI.esc(h.to)}</strong></div>
                    ${h.reason ? `<div class="text-muted">Reason: ${global.UI.esc(h.reason)}</div>` : ''}
                    <div class="text-muted">${global.UI.esc(h.by)} &middot; ${global.ValidationService.formatDateTimeDisplay(h.at)}</div>
                  </li>
                `).join('') : '<li class="text-muted">No assessment changes recorded.</li>'}
              </ul>
            </div>
          </div>
        </div>
      `;

      const admin = global.AuthService.getCurrentAdmin();
      const adminName = admin ? `${admin.first_name} ${admin.last_name}` : 'Admin';

      container.querySelector('#updSevBtn')?.addEventListener('click', () => {
        const newSev = container.querySelector('#updSevSel').value;
        if (newSev === iss.severity) return;
        const hist = [...(iss.assessment_history || []), { field: 'Severity', from: iss.severity, to: newSev, reason: '', by: adminName, at: global.StorageService.nowTimestamp() }];
        global.StorageService.update('vehicleIssues', iss.id, { severity: newSev, assessment_history: hist });
        global.ActivityLogService.log('Vehicle Issues', 'Update', `Updated ${iss.issue_number} severity to ${newSev}`, 'vehicleIssue', iss.id, []);
        global.UI.toast(`Severity updated to ${newSev}.`);
        renderDetail();
      });

      container.querySelector('#updMotBtn')?.addEventListener('click', () => {
        const newMot = container.querySelector('#updMotSel').value;
        const reason = container.querySelector('#updMotReason').value.trim();
        if (newMot === iss.motorability) { global.UI.toast('Select a different motorability status to update.', 'warning'); return; }
        if (!reason) { global.UI.toast('Reason is mandatory when changing motorability.', 'danger'); return; }

        const hist = [...(iss.assessment_history || []), { field: 'Motorability', from: iss.motorability, to: newMot, reason, by: adminName, at: global.StorageService.nowTimestamp() }];
        global.StorageService.update('vehicleIssues', iss.id, { motorability: newMot, assessment_history: hist });
        global.ActivityLogService.log('Vehicle Issues', 'Update', `Changed ${iss.issue_number} motorability to ${newMot}: ${reason}`, 'vehicleIssue', iss.id, []);
        global.NotificationService.notify(
          newMot === 'Not Motorable' ? 'Vehicle Marked Not Motorable' : 'Vehicle Motorability Updated',
          `${iss.issue_number} (${v?.registration_number || ''}): ${newMot}. Reason: ${reason}`,
          'vehicleIssue',
          iss.id
        );
        global.AppUI.refreshTopbarBadges();
        if (newMot === 'Not Motorable') { global.UI.toast('Marked not motorable. Choose replacements for its runs and trips.', 'warning'); global.Router.navigate(`/vehicles/replace/${iss.vehicle_id}?issue=${iss.id}`); return; }
        global.UI.toast(`Motorability updated to ${newMot}.`);
        renderDetail();
      });

      container.querySelector('#addCorrNoteBtn')?.addEventListener('click', () => {
        const note = container.querySelector('#corrNoteInp').value.trim();
        if (!note) return;
        const notes = [...(iss.corrective_notes || []), { note, by: adminName, at: global.StorageService.nowTimestamp() }];
        global.StorageService.update('vehicleIssues', iss.id, { corrective_notes: notes });
        global.ActivityLogService.log('Vehicle Issues', 'Update', `Added corrective note to ${iss.issue_number}`, 'vehicleIssue', iss.id, []);
        global.UI.toast('Corrective note added.');
        renderDetail();
      });

      container.querySelector('#closeIssueBtn')?.addEventListener('click', () => {
        const wasNonMotorable = iss.motorability === 'Not Motorable';
        const { modalEl, modal } = global.UI.showModal({
          title: `Close Issue — ${iss.issue_number}`,
          bodyHtml: `
            <div id="clsErr" class="alert alert-danger py-2 small d-none"></div>
            <div class="mb-3">
              <label class="form-label fw-semibold" for="clsAction">Closing comment*</label>
              <textarea id="clsAction" class="form-control" rows="2" placeholder="What was repaired"></textarea>
              <div id="clsActionErr" class="text-danger small mt-1 d-none"></div>
            </div>
            <div class="mb-3">
              <label class="form-label fw-semibold">Resolved Date &amp; Time*</label>
              <input type="datetime-local" id="clsAt" class="form-control" value="${global.StorageService.nowTimestamp().slice(0, 16)}">
            </div>
            ${wasNonMotorable ? `
              <div class="mb-3 p-2 border rounded bg-warning-subtle">
                <div class="form-check">
                  <input class="form-check-input" type="checkbox" id="clsConfirmMot">
                  <label class="form-check-label fw-semibold small" for="clsConfirmMot">
                    Confirm Vehicle Is Motorable*: I confirm this issue is resolved and the vehicle is safe to return to service.
                  </label>
                </div>
              </div>
            ` : ''}
            <div class="mb-3">
              <label class="form-label fw-semibold">Supporting Attachment (optional)</label>
              <input type="file" id="clsAttach" class="form-control">
            </div>
            <div>
              <label class="form-label fw-semibold">Remarks (optional)</label>
              <input type="text" id="clsRemarks" class="form-control">
            </div>
          `,
          footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="clsSubmitBtn" class="btn btn-success">Confirm &amp; Close Issue</button>`
        });

        let attachName = '';
        modalEl.querySelector('#clsAttach').addEventListener('change', e => { if (e.target.files[0]) attachName = e.target.files[0].name; });

        modalEl.querySelector('#clsSubmitBtn').addEventListener('click', () => {
          const action = modalEl.querySelector('#clsAction').value.trim();
          const resolvedAt = modalEl.querySelector('#clsAt').value;
          const confirmMot = wasNonMotorable ? modalEl.querySelector('#clsConfirmMot').checked : true;
          const remarks = modalEl.querySelector('#clsRemarks').value.trim();
          const errEl = modalEl.querySelector('#clsErr');
          const actionErr = modalEl.querySelector('#clsActionErr');
          actionErr.classList.add('d-none');
          errEl.classList.add('d-none');

          if (!action) {
            actionErr.textContent = 'A closing comment is required.';
            actionErr.classList.remove('d-none');
            return;
          }
          if (!resolvedAt) {
            errEl.textContent = 'Resolved date and time are required.';
            errEl.classList.remove('d-none');
            return;
          }
          if (wasNonMotorable && !confirmMot) {
            errEl.textContent = 'You must confirm the vehicle is motorable before closing a non-motorable issue.';
            errEl.classList.remove('d-none');
            return;
          }

          global.StorageService.update('vehicleIssues', iss.id, {
            status: 'Closed',
            resolution: {
              action,
              resolved_at: resolvedAt,
              closed_by: adminName,
              confirm_motorable: confirmMot,
              attachment: attachName,
              remarks
            }
          });

          const newElig = v ? global.StorageService.getVehicleEligibility(v.id) : { eligible: false, reasons: [] };
          if (v && newElig.eligible) global.OpsService.endVehicleReplacements(v.id);
          global.AppUI.refreshTopbarBadges();
          global.ActivityLogService.log('Vehicle Issues', 'Close', `Closed ${iss.issue_number}: ${action}`, 'vehicleIssue', iss.id, [
            { field: 'Status', previous: 'Open', updated: 'Closed' },
            { field: 'Vehicle Eligibility', previous: '—', updated: newElig.eligible ? 'Eligible' : newElig.reasons.join(', ') }
          ]);
          global.NotificationService.notify(
            newElig.eligible ? 'Vehicle Availability Restored' : 'Vehicle Issue Closed',
            `${iss.issue_number} closed by ${adminName}. ${v ? v.registration_number : ''} eligibility: ${newElig.eligible ? 'Eligible' : newElig.reasons.join(', ')}`,
            'vehicleIssue',
            iss.id
          );
          modal.hide();
          global.UI.toast(newElig.eligible ? `${iss.issue_number} closed. ${v ? v.registration_number : 'The vehicle'} is back in service; staff runs go back to it.` : `${iss.issue_number} closed. The vehicle still cannot be used: ${newElig.reasons.join(', ')}`);
          renderDetail();
        });
      });
    }

    renderDetail();
  });
})(window);
