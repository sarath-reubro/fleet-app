(function (global) {
  'use strict';

  const TABS = ['To arrange', 'Booked', 'Completed', 'Cancelled'];
  const esc = (v) => global.UI.esc(v);

  function rows() {
    return global.StorageService.peek('outsideBookings').map(b => {
      const job = global.StorageService.getById('jobs', b.job_id);
      return { booking: b, job };
    }).filter(x => x.job);
  }

  function requestLabels(job) {
    return global.RequestService.requestIdsOfTrip(job).map(id => {
      const r = global.StorageService.getById('vehicleRequests', id);
      return r ? (r.request_number || r.id) : id;
    });
  }

  global.Router.register('/outside-vehicles', ({ container }) => {
    let state = { tab: 'To arrange', department: 'All', arranger: 'All' };

    function render() {
      const all = rows();
      const deps = global.RequestService.departments({ includeGeneral: true, includeInactive: true });
      const arrangers = global.StorageService.peek('users').filter(u => all.some(x => x.booking.arranger_user_id === u.id));
      const waiting = global.StorageService.peek('vehicleRequests').filter(r => r.outside_self_arrange && r.status === 'Pending');
      const counts = {};
      TABS.forEach(t => { counts[t] = all.filter(x => x.booking.status === t).length; });
      const list = all.filter(x => {
        if (x.booking.status !== state.tab) return false;
        if (state.department !== 'All' && x.job.department_id !== state.department) return false;
        if (state.arranger !== 'All' && x.booking.arranger_user_id !== state.arranger) return false;
        return true;
      }).sort((a, b) => String(a.job.planned_start || '').localeCompare(String(b.job.planned_start || '')));

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Outside vehicles',
          subtitle: 'Hired vehicles. There is no tracking and no driver app.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Outside vehicles' }]
        })}
        ${waiting.length ? `
          <div class="alert alert-warning" id="outWaiting">
            <div class="fw-semibold mb-1">Waiting for approval of a head's own arrangement</div>
            ${waiting.map(r => `<div><a href="#/vehicle-requests/detail/${r.id}">${esc(r.request_number || r.id)}</a> · ${esc(global.UI.departmentName(r.department_id))} · ${esc(global.StorageService.getUserFullName(r.requester_id))}</div>`).join('')}
          </div>` : ''}
        <ul class="nav nav-tabs mb-3 r7-status-tabs">
          ${TABS.map(t => `<li class="nav-item"><button type="button" class="nav-link ${state.tab === t ? 'active fw-bold' : ''}" data-out-tab="${t}">${t} <span class="badge bg-secondary-subtle text-dark ms-1">${counts[t]}</span></button></li>`).join('')}
        </ul>
        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3">
              <label class="form-label small fw-semibold" for="outDepF">Department</label>
              <select id="outDepF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${deps.map(d => `<option value="${d.id}" ${state.department === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-md-3">
              <label class="form-label small fw-semibold" for="outArrF">Arranger</label>
              <select id="outArrF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${arrangers.map(u => `<option value="${u.id}" ${state.arranger === u.id ? 'selected' : ''}>${esc(u.first_name + ' ' + u.last_name)}</option>`).join('')}
              </select>
            </div>
          </div>
        </div>
        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise align-middle">
              <thead><tr><th>Trip</th><th>Requests</th><th>Department</th><th>Type</th><th>From → to</th><th>Date and time</th><th>Arranger</th><th>Supplier</th><th>Vehicle</th><th>State</th></tr></thead>
              <tbody>
                ${list.length ? list.map(({ booking: b, job }) => {
                  const type = global.StorageService.getById('vehicleTypes', b.vehicle_type_id || job.vehicle_type_id);
                  const reqs = requestLabels(job);
                  return `<tr>
                    <td><a href="#/outside-vehicles/detail/${b.id}" class="fw-semibold text-decoration-none">${esc(job.trip_number || job.job_number)}</a></td>
                    <td class="small">${reqs.length ? reqs.map(n => esc(n)).join(', ') : '—'}</td>
                    <td class="small">${esc(global.UI.departmentName(job.department_id))}</td>
                    <td class="small">${esc(type ? type.name : '—')}</td>
                    <td class="small">${esc(global.StorageService.getLocationName(job.start_location_id))} → ${esc(global.StorageService.getLocationName(job.end_location_id))}</td>
                    <td class="small">${global.ValidationService.formatDayShort(job.date)} ${esc((job.planned_start || '').slice(11, 16))}</td>
                    <td class="small">${esc(global.StorageService.getUserFullName(b.arranger_user_id))}</td>
                    <td class="small">${esc(b.supplier || '—')}</td>
                    <td class="small">${esc(b.vehicle_number || '—')}</td>
                    <td>${global.UI.statusBadge(b.status)}</td>
                  </tr>`;
                }).join('') : `<tr><td colspan="10">${global.UI.emptyState('Nothing in ' + state.tab + '.')}</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>`;

      container.querySelectorAll('[data-out-tab]').forEach(b => b.addEventListener('click', () => { state.tab = b.getAttribute('data-out-tab'); render(); }));
      container.querySelector('#outDepF').addEventListener('change', e => { state.department = e.target.value; render(); });
      container.querySelector('#outArrF').addEventListener('change', e => { state.arranger = e.target.value; render(); });
    }
    render();
  });

  global.Router.register('/outside-vehicles/detail/:id', ({ container, params }) => {
    function render() {
      let b = global.StorageService.getById('outsideBookings', params.id);
      if (!b) b = global.StorageService.peek('outsideBookings').find(x => x.job_id === params.id);
      const job = b ? global.StorageService.getById('jobs', b.job_id) : null;
      if (!b || !job) {
        global.UI.toast('This outside vehicle was not found.', 'danger');
        global.Router.navigate('/outside-vehicles');
        return;
      }
      const type = global.StorageService.getById('vehicleTypes', b.vehicle_type_id || job.vehicle_type_id);
      const reqs = global.RequestService.requestIdsOfTrip(job).map(id => global.StorageService.getById('vehicleRequests', id)).filter(Boolean);
      const logs = global.StorageService.getAll('jobStatusLogs').filter(l => l.job_id === job.id).sort((a, c) => String(a.time).localeCompare(String(c.time)));
      const canBook = b.status === 'To arrange' || b.status === 'Booked';

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: `${job.trip_number || job.job_number} · outside ${type ? type.name : 'vehicle'}`,
          subtitle: 'No tracking and no driver app. The arranger records the booking.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Outside vehicles', hash: '#/outside-vehicles' }, { label: job.trip_number || job.job_number }],
          actionsHtml: `<a href="#/outside-vehicles" class="btn btn-outline-secondary btn-sm">Back to list</a><a href="#/trip-sheets/detail/${job.id}" class="btn btn-outline-primary btn-sm">Open trip</a>`
        })}
        <div class="row g-3">
          <div class="col-lg-7">
            <div class="enterprise-card p-3 mb-3">
              <div class="fw-bold mb-2">Route</div>
              <div>${esc(global.StorageService.getLocationName(job.start_location_id))} → ${esc(global.StorageService.getLocationName(job.end_location_id))}</div>
              <div class="small text-muted">${global.ValidationService.formatDayShort(job.date)} ${esc((job.planned_start || '').slice(11, 16))}–${esc((job.expected_end || '').slice(11, 16))}</div>
              <div class="small mt-2">${esc(global.UI.departmentName(job.department_id))} · ${global.UI.statusBadge(b.status)}</div>
            </div>
            <div class="enterprise-card p-3 mb-3">
              <div class="fw-bold mb-2">Requests</div>
              ${reqs.length ? reqs.map(r => `<div><a href="#/vehicle-requests/detail/${r.id}">${esc(r.request_number || r.id)}</a> · ${esc(global.StorageService.getUserFullName(r.requester_id))} · ${esc(r.purpose || '')}</div>`).join('') : '<div class="text-muted small">No request on this trip.</div>'}
            </div>
            <div class="enterprise-card p-3 mb-3">
              <div class="fw-bold mb-2">Booking</div>
              <div class="row g-2 small">
                <div class="col-md-6"><div class="text-muted">Arranger</div><div class="fw-semibold">${esc(global.StorageService.getUserFullName(b.arranger_user_id))}</div></div>
                <div class="col-md-6"><div class="text-muted">Supplier</div><div class="fw-semibold">${esc(b.supplier || '—')}</div></div>
                <div class="col-md-4"><div class="text-muted">Vehicle</div><div>${esc(b.vehicle_number || '—')}</div></div>
                <div class="col-md-4"><div class="text-muted">Driver</div><div>${esc(b.driver_name || '—')}</div></div>
                <div class="col-md-4"><div class="text-muted">Phone</div><div>${esc(b.driver_phone || '—')}</div></div>
                <div class="col-md-4"><div class="text-muted">Cost</div><div>${b.cost == null || b.cost === '' ? '—' : esc(b.cost)}</div></div>
                <div class="col-md-8"><div class="text-muted">Note</div><div>${esc(b.note || job.instructions || '—')}</div></div>
              </div>
            </div>
            ${canBook ? `
              <div class="enterprise-card p-3 mb-3" id="outBookForm">
                <div class="fw-bold mb-2">${b.status === 'Booked' ? 'Change booking' : 'Record booking'}</div>
                <div class="row g-2">
                  <div class="col-md-6"><label class="form-label fw-semibold" for="outSupplier">Supplier*</label><input id="outSupplier" class="form-control" value="${esc(b.supplier || '')}"></div>
                  <div class="col-md-6"><label class="form-label fw-semibold" for="outVehNo">Vehicle number*</label><input id="outVehNo" class="form-control" value="${esc(b.vehicle_number || '')}"></div>
                  <div class="col-md-4"><label class="form-label fw-semibold" for="outDrvName">Driver name*</label><input id="outDrvName" class="form-control" value="${esc(b.driver_name || '')}"></div>
                  <div class="col-md-4"><label class="form-label fw-semibold" for="outDrvPhone">Driver phone*</label><input id="outDrvPhone" class="form-control" value="${esc(b.driver_phone || '')}"></div>
                  <div class="col-md-4"><label class="form-label fw-semibold" for="outCost">Cost</label><input id="outCost" class="form-control" inputmode="decimal" value="${b.cost == null ? '' : esc(b.cost)}"></div>
                </div>
                <div id="outBookErr" class="text-danger small mt-2 d-none"></div>
                <button type="button" class="btn btn-primary btn-sm mt-2" id="outSaveBooking">${b.status === 'Booked' ? 'Change booking' : 'Record booking'}</button>
              </div>` : ''}
            <div class="d-flex gap-2">
              ${b.status === 'Booked' ? '<button type="button" class="btn btn-success btn-sm" id="outDone">Mark done</button>' : ''}
              ${canBook ? '<button type="button" class="btn btn-outline-danger btn-sm" id="outCancel">Cancel</button>' : ''}
            </div>
          </div>
          <div class="col-lg-5">
            <div class="enterprise-card p-3 small">
              <div class="fw-bold mb-2">Timeline</div>
              <ul class="list-unstyled mb-0">${logs.map(l => `<li class="py-1 border-bottom"><span class="text-muted me-2">${global.ValidationService.formatDateTimeDisplay(l.time)}</span>${esc(l.event)}</li>`).join('') || '<li class="text-muted">No events yet.</li>'}</ul>
            </div>
          </div>
        </div>`;

      ['#outSupplier', '#outVehNo', '#outDrvName', '#outDrvPhone', '#outCost'].forEach(sel => {
        const el = container.querySelector(sel);
        if (!el) return;
        const clear = () => {
          const err = container.querySelector('#outBookErr');
          if (err) { err.textContent = ''; err.classList.add('d-none'); }
        };
        el.addEventListener('input', clear);
        el.addEventListener('change', clear);
      });
      container.querySelector('#outSaveBooking')?.addEventListener('click', () => {
        const res = global.RequestService.recordBooking(b.id, {
          supplier: container.querySelector('#outSupplier').value,
          vehicle_number: container.querySelector('#outVehNo').value,
          driver_name: container.querySelector('#outDrvName').value,
          driver_phone: container.querySelector('#outDrvPhone').value,
          cost: container.querySelector('#outCost').value
        }, global.RequestService.actorAdmin());
        const err = container.querySelector('#outBookErr');
        if (!res.ok) { err.textContent = res.error; err.classList.remove('d-none'); return; }
        global.UI.toast('Booking recorded.');
        render();
      });
      container.querySelector('#outDone')?.addEventListener('click', () => {
        const { modalEl, modal } = global.UI.showModal({
          title: 'Mark done',
          bodyHtml: `
            <label class="form-label fw-semibold" for="outOutcome">Outcome*</label>
            <select id="outOutcome" class="form-select mb-2"><option value="done">Done</option><option value="partly_done">Partly done</option><option value="not_done">Not done</option></select>
            <label class="form-label fw-semibold" for="outRemark">Remark</label>
            <textarea id="outRemark" class="form-control" rows="2" placeholder="Needed when it is partly done or not done"></textarea>
            <div id="outDoneErr" class="text-danger small mt-1 d-none"></div>`,
          footerHtml: `<button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button type="button" class="btn btn-primary" id="outDoneSave">Mark done</button>`
        });
        const clearDoneErr = () => {
          const err = modalEl.querySelector('#outDoneErr');
          if (err) { err.textContent = ''; err.classList.add('d-none'); }
        };
        modalEl.querySelector('#outRemark').addEventListener('input', clearDoneErr);
        modalEl.querySelector('#outRemark').addEventListener('change', clearDoneErr);
        modalEl.querySelector('#outDoneSave').addEventListener('click', () => {
          const outcome = modalEl.querySelector('#outOutcome').value;
          const remark = modalEl.querySelector('#outRemark').value.trim();
          const res = global.RequestService.markOutsideDone(b.id, { outcome, remark }, global.RequestService.actorAdmin());
          if (!res.ok) {
            const err = modalEl.querySelector('#outDoneErr');
            err.textContent = res.error;
            err.classList.remove('d-none');
            return;
          }
          modal.hide();
          global.UI.toast('Marked done.');
          render();
        });
      });
      container.querySelector('#outCancel')?.addEventListener('click', () => {
        global.UI.confirmDialog({
          title: 'Cancel this outside vehicle?',
          message: 'The request goes back to Pending.',
          confirmLabel: 'Cancel',
          confirmClass: 'btn-danger',
          requireReason: true,
          onConfirm: reason => {
            const res = global.RequestService.cancelOutside(b.id, reason, global.RequestService.actorAdmin());
            if (!res.ok) { global.UI.toast(res.error, 'danger'); return; }
            global.UI.toast('Cancelled. The request is back with the planners.');
            render();
          }
        });
      });
    }
    render();
  });
})(window);
