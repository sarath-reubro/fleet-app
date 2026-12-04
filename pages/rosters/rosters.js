(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const O = () => global.OpsService;
  const esc = (v) => global.UI.esc(v);
  const SHIFTS = ['Day', 'Night'];

  function shiftTimes(shift) { return (S().peekSettings().oncall_shifts || {})[shift] || { start: '', end: '' }; }

  function slotDriverOptions(date, shift, current) {
    const w = O().shiftWindow(shift);
    return O().suggestDrivers({ date, start: w.start, end: w.start, licence: null }).map(s => {
      const hard = s.reasons.filter(r => !/^Busy/.test(r));
      return `<option value="${s.driver.id}" ${current === s.driver.id ? 'selected' : ''} ${hard.length ? 'disabled' : ''}>${esc(s.driver.full_name)}${hard.length ? ' — ' + esc(hard.join(', ')) : ''}</option>`;
    }).join('');
  }

  function vehicleOptions(date, current) {
    return S().peek('vehicles').filter(v => v.vehicle_class !== 'Goods' && !['Retired', 'Inactive'].includes(v.status)).map(v => {
      const e = S().getVehicleEligibility(v.id, date);
      return `<option value="${v.id}" ${current === v.id ? 'selected' : ''} ${e.eligible ? '' : 'disabled'}>${esc(v.registration_number + ' ' + v.make + ' ' + v.model)}${e.eligible ? '' : ' — ' + esc(e.reasons.join(', '))}</option>`;
    }).join('');
  }

  function openSlotModal({ slot, date, shift }, onDone) {
    const d = slot ? slot.date : date;
    const sh = slot ? slot.shift : shift;
    const { modalEl, modal } = global.UI.showModal({
      title: `${sh} on-call · ${V().formatDayShort(d)}`,
      bodyHtml: `
        <div class="small text-muted mb-2">${esc(shiftTimes(sh).start)}–${esc(shiftTimes(sh).end)}. The on-call driver takes emergency hospital trips with the on-call vehicle.</div>
        <label class="form-label fw-semibold" for="slDrv">Driver*</label>
        <select id="slDrv" class="form-select mb-2"><option value="">Choose a driver…</option>${slotDriverOptions(d, sh, slot ? slot.driver_id : '')}</select>
        <label class="form-label fw-semibold" for="slVeh">Vehicle*</label>
        <select id="slVeh" class="form-select mb-2"><option value="">Choose a vehicle…</option>${vehicleOptions(d, slot ? slot.vehicle_id : '')}</select>
        <label class="form-label fw-semibold" for="slReason">${slot ? 'Reason for the change*' : 'Note'}</label>
        <input type="text" id="slReason" class="form-control">`,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="slSave" class="btn btn-primary">Save</button>`
    });
    modalEl.querySelector('#slSave').addEventListener('click', () => {
      const drv = modalEl.querySelector('#slDrv').value;
      const veh = modalEl.querySelector('#slVeh').value;
      const reason = modalEl.querySelector('#slReason').value.trim();
      if (!drv || !veh) { global.UI.toast('Choose a driver and a vehicle.', 'danger'); return; }
      if (slot && !reason) { global.UI.toast('Enter a reason for the change.', 'danger'); return; }
      if (slot) {
        S().update('emergencyOnCallRosters', slot.id, { driver_id: drv, vehicle_id: veh, remarks: reason });
        global.ActivityLogService.log('On-call', 'Reassign', `${sh} on-call ${d}: ${S().getDriverName(drv)} with ${S().getVehicleLabel(veh)} (${reason})`, 'onCall', slot.id, []);
      } else {
        const t = shiftTimes(sh);
        S().create('emergencyOnCallRosters', { date: d, shift: sh, start_time: t.start, end_time: t.end, driver_id: drv, vehicle_id: veh, status: 'Active', remarks: reason, cancel_reason: '' }, 'OC');
        global.ActivityLogService.log('On-call', 'Create', `${sh} on-call ${d}: ${S().getDriverName(drv)} with ${S().getVehicleLabel(veh)}`, 'onCall', null, []);
      }
      O().notifyEvent('cover_assigned', { driver_id: drv }, 'On-call duty', `You are on ${sh.toLowerCase()} call on ${V().formatDayShort(d)} with ${S().getVehicleLabel(veh)}.`);
      modal.hide();
      global.AppUI.refreshTopbarBadges();
      global.UI.toast('On-call saved. The driver is notified.');
      onDone && onDone();
    });
  }

  function openCalloutModal(onDone) {
    const ref = S().getRefDate();
    const { modalEl, modal } = global.UI.showModal({
      title: 'Log a call-out',
      bodyHtml: `
        <p class="small text-muted">Emergency trips created for the on-call driver are logged by themselves. Use this when the on-call driver was called out by phone without a trip sheet.</p>
        <div class="row g-2">
          <div class="col-6"><label class="form-label fw-semibold" for="coDate">Date*</label><input type="date" id="coDate" class="form-control" value="${ref}"></div>
          <div class="col-6"><label class="form-label fw-semibold" for="coTime">Time*</label><input type="time" id="coTime" class="form-control" value="${S().getNowTime()}"></div>
          <div class="col-12"><label class="form-label fw-semibold" for="coDrv">Driver*</label><select id="coDrv" class="form-select">${S().getAllDriversWithUsers().map(d => `<option value="${d.id}">${esc(d.full_name)}</option>`).join('')}</select></div>
          <div class="col-12"><label class="form-label fw-semibold" for="coWhy">What happened*</label><input type="text" id="coWhy" class="form-control" placeholder="e.g. Worker with chest pain taken from LV-1 to hospital"></div>
        </div>`,
      footerHtml: `<button class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button id="coSave" class="btn btn-primary">Log call-out</button>`
    });
    modalEl.querySelector('#coSave').addEventListener('click', () => {
      const date = modalEl.querySelector('#coDate').value;
      const time = modalEl.querySelector('#coTime').value;
      const drv = modalEl.querySelector('#coDrv').value;
      const why = modalEl.querySelector('#coWhy').value.trim();
      if (!date || !time || !why) { global.UI.toast('Enter the date, time and what happened.', 'danger'); return; }
      const slot = O().getDriverOnCallAt(drv, date, V().timeToMinutes(time));
      O().logCallout({ rosterId: slot ? slot.id : null, driverId: drv, vehicleId: slot ? slot.vehicle_id : null, date, time, reason: why });
      global.ActivityLogService.log('On-call', 'Call-out', `Call-out of ${S().getDriverName(drv)} on ${date} ${time}: ${why}`, 'onCall', slot ? slot.id : null, []);
      modal.hide();
      global.UI.toast('Call-out logged.');
      onDone && onDone();
    });
  }

  global.Router.register('/rosters', ({ container, query }) => {
    let tab = (query && query.get('tab')) || 'roster';
    let weekStart = S().getRefDate();
    const focus = query && query.get('focus');

    function render() {
      const days = V().eachDate(weekStart, V().addDaysToDate(weekStart, 13));
      const slots = S().peek('emergencyOnCallRosters').filter(o => o.status === 'Active');
      const callouts = S().withNewestFirst(S().getAll('onCallCallouts')).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
      const ref = S().getRefDate();
      const cell = (d, shift) => {
        const slot = slots.find(o => o.date === d && o.shift === shift);
        if (!slot) return `<td class="bg-danger-subtle"><span class="text-danger fw-semibold small">Nobody on call</span><div><button type="button" class="btn btn-sm btn-danger mt-1 add-slot" data-date="${d}" data-shift="${shift}">Add</button></div></td>`;
        const de = slot.driver_id ? S().getDriverEligibility(slot.driver_id, null, d) : { eligible: false, reasons: ['No driver'] };
        const ve = slot.vehicle_id ? S().getVehicleEligibility(slot.vehicle_id, d) : { eligible: false, reasons: ['No vehicle'] };
        const bad = !de.eligible || !ve.eligible;
        const n = S().peek('onCallCallouts').filter(c => c.roster_id === slot.id).length;
        return `<td class="${bad ? 'bg-warning-subtle' : ''} ${focus === slot.id ? 'border border-2 border-primary' : ''}">
          <div class="fw-semibold">${slot.driver_id ? esc(S().getDriverName(slot.driver_id)) : '<span class="text-danger">No driver</span>'}</div>
          <div class="small text-muted">${esc(S().getVehicleLabel(slot.vehicle_id))}${n ? ` · ${n} call-out(s)` : ''}</div>
          ${bad ? `<div class="small text-danger">${esc([...(de.eligible ? [] : de.reasons), ...(ve.eligible ? [] : ve.reasons)].join(', '))}</div>` : ''}
          ${d >= ref ? `<div class="mt-1 d-flex gap-1"><button type="button" class="btn btn-sm ${bad ? 'btn-warning' : 'btn-outline-secondary'} edit-slot" data-id="${slot.id}">Change</button><button type="button" class="btn btn-sm btn-outline-danger cancel-slot" data-id="${slot.id}">Remove</button></div>` : ''}
        </td>`;
      };
      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'On-call roster',
          subtitle: 'One driver and vehicle on call for the day and one for the night, for emergency hospital trips. Gaps are shown in red.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Plan' }, { label: 'On-call roster' }],
          actionsHtml: `<a href="#/rosters/add" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add on-call for several days</a>`
        })}
        <ul class="nav nav-tabs mb-3">
          <li class="nav-item"><button type="button" class="nav-link ${tab === 'roster' ? 'active fw-semibold' : ''}" data-tab="roster">Roster</button></li>
          <li class="nav-item"><button type="button" class="nav-link ${tab === 'callouts' ? 'active fw-semibold' : ''}" data-tab="callouts">Call-outs (${callouts.length})</button></li>
        </ul>
        ${tab === 'roster' ? `
          <div class="d-flex align-items-center gap-2 mb-2">
            <button type="button" class="btn btn-sm btn-outline-secondary" id="wkPrev"><i class="bi bi-chevron-left"></i> Earlier</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="wkToday">From today</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" id="wkNext">Later <i class="bi bi-chevron-right"></i></button>
            <span class="small text-muted ms-2">Day ${esc(shiftTimes('Day').start)}–${esc(shiftTimes('Day').end)} · Night ${esc(shiftTimes('Night').start)}–${esc(shiftTimes('Night').end)} (change in <a href="#/settings/company">Company &amp; rules</a>)</span>
          </div>
          <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise mb-0">
            <thead><tr><th style="width:140px">Date</th><th>Day on-call</th><th>Night on-call</th></tr></thead>
            <tbody>${days.map(d => `<tr><td class="fw-semibold ${d === ref ? 'text-primary' : ''}">${V().formatDayShort(d)}${d === ref ? '<div class="small">Today</div>' : ''}</td>${cell(d, 'Day')}${cell(d, 'Night')}</tr>`).join('')}</tbody>
          </table></div></div>` : `
          <div class="d-flex justify-content-end mb-2"><button type="button" id="logCallout" class="btn btn-sm btn-outline-primary">Log a call-out</button></div>
          <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise mb-0">
            <thead><tr><th>Date &amp; time</th><th>Driver</th><th>Vehicle</th><th>What happened</th><th>Trip</th><th>Logged by</th></tr></thead>
            <tbody>${callouts.length ? callouts.map(c => `<tr><td class="tabular">${V().formatDayShort(c.date)} ${esc(c.time)}</td><td>${esc(S().getDriverName(c.driver_id))}</td><td>${esc(S().getVehicleLabel(c.vehicle_id))}</td><td>${esc(c.reason)}</td><td>${c.job_id ? `<a href="#/trip-sheets/detail/${c.job_id}">${esc(S().getById('jobs', c.job_id)?.trip_number || 'Trip')}</a>` : '—'}</td><td>${esc(c.logged_by || '—')}</td></tr>`).join('') : `<tr><td colspan="6">${global.UI.emptyState('No call-outs yet.')}</td></tr>`}</tbody>
          </table></div></div>`}`;

      container.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { tab = b.getAttribute('data-tab'); render(); }));
      container.querySelector('#wkPrev')?.addEventListener('click', () => { weekStart = V().addDaysToDate(weekStart, -7); render(); });
      container.querySelector('#wkNext')?.addEventListener('click', () => { weekStart = V().addDaysToDate(weekStart, 7); render(); });
      container.querySelector('#wkToday')?.addEventListener('click', () => { weekStart = S().getRefDate(); render(); });
      container.querySelectorAll('.add-slot').forEach(b => b.addEventListener('click', () => openSlotModal({ date: b.dataset.date, shift: b.dataset.shift }, render)));
      container.querySelectorAll('.edit-slot').forEach(b => b.addEventListener('click', () => openSlotModal({ slot: S().getById('emergencyOnCallRosters', b.dataset.id) }, render)));
      container.querySelectorAll('.cancel-slot').forEach(b => b.addEventListener('click', () => {
        global.UI.confirmDialog({
          title: 'Remove on-call', message: 'Remove this on-call slot? The day or night will have nobody on call until you add someone.', confirmLabel: 'Remove', confirmClass: 'btn-danger', requireReason: true,
          onConfirm: reason => {
            S().update('emergencyOnCallRosters', b.dataset.id, { status: 'Cancelled', cancel_reason: reason });
            global.AppUI.refreshTopbarBadges();
            render();
          }
        });
      }));
      container.querySelector('#logCallout')?.addEventListener('click', () => openCalloutModal(render));
      const reqDate = query && query.get('date');
      const reqShift = query && query.get('shift');
      if (reqDate && reqShift && !render.opened) { render.opened = true; openSlotModal({ date: reqDate, shift: reqShift }, render); }
    }
    render();
  });

  global.Router.register('/rosters/add', ({ container, query }) => {
    const ref = S().getRefDate();
    const form = { from: (query && query.get('date')) || ref, to: (query && query.get('date')) || V().addDaysToDate(ref, 6), shift: (query && query.get('shift')) || 'Day', driver: '', vehicle: '' };
    function render() {
      const dates = V().eachDate(form.from, form.to, 62);
      const clash = form.driver ? dates.filter(d => !S().getDriverEligibility(form.driver, null, d).eligible) : [];
      const taken = dates.filter(d => S().peek('emergencyOnCallRosters').some(o => o.date === d && o.shift === form.shift && o.status === 'Active'));
      container.innerHTML = `
        ${global.UI.pageHeader({ title: 'Add on-call', subtitle: 'Put one driver and vehicle on call for a range of days.', breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'On-call roster', hash: '#/rosters' }, { label: 'Add' }] })}
        <div class="enterprise-card p-4">
          <div class="row g-3">
            <div class="col-md-3"><label class="form-label fw-semibold" for="raFrom">From*</label><input type="date" id="raFrom" class="form-control" value="${esc(form.from)}"></div>
            <div class="col-md-3"><label class="form-label fw-semibold" for="raTo">To*</label><input type="date" id="raTo" class="form-control" value="${esc(form.to)}"></div>
            <div class="col-md-2"><label class="form-label fw-semibold" for="raShift">Shift*</label><select id="raShift" class="form-select">${SHIFTS.map(s => `<option ${form.shift === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
            <div class="col-md-4"><label class="form-label fw-semibold" for="raDrv">Driver*</label><select id="raDrv" class="form-select"><option value="">Choose…</option>${S().getAllDriversWithUsers().filter(d => d.account_status === 'Active').map(d => `<option value="${d.id}" ${form.driver === d.id ? 'selected' : ''}>${esc(d.full_name)} (${esc(d.driver_type)})</option>`).join('')}</select></div>
            <div class="col-md-6"><label class="form-label fw-semibold" for="raVeh">Vehicle*</label><select id="raVeh" class="form-select"><option value="">Choose…</option>${vehicleOptions(form.from, form.vehicle)}</select></div>
          </div>
          <div class="mt-3 small">
            ${dates.length} day(s). ${taken.length ? `<span class="text-warning-emphasis">Already covered and skipped: ${taken.map(d => V().formatDayShort(d)).join(', ')}.</span>` : ''}
            ${clash.length ? `<div class="text-danger">Skipped because ${esc(S().getDriverName(form.driver))} is on leave or weekly off: ${clash.map(d => V().formatDayShort(d)).join(', ')}. Those days stay open and show in Needs attention.</div>` : ''}
          </div>
          <div class="d-flex justify-content-end gap-2 pt-3 border-top mt-3"><a href="#/rosters" class="btn btn-outline-secondary">Cancel</a><button type="button" id="raSave" class="btn btn-primary">Save</button></div>
        </div>`;
      const sync = () => { form.from = container.querySelector('#raFrom').value; form.to = container.querySelector('#raTo').value; form.shift = container.querySelector('#raShift').value; form.driver = container.querySelector('#raDrv').value; form.vehicle = container.querySelector('#raVeh').value; };
      ['#raFrom', '#raTo', '#raShift', '#raDrv', '#raVeh'].forEach(s => container.querySelector(s).addEventListener('change', () => { sync(); render(); }));
      container.querySelector('#raSave').addEventListener('click', () => {
        sync();
        if (!form.from || !form.to || form.to < form.from || !form.driver || !form.vehicle) { global.UI.toast('Enter the dates, driver and vehicle.', 'danger'); return; }
        const t = shiftTimes(form.shift);
        let n = 0;
        S().batch(() => {
          dates.filter(d => !taken.includes(d) && !clash.includes(d)).forEach(d => {
            S().create('emergencyOnCallRosters', { date: d, shift: form.shift, start_time: t.start, end_time: t.end, driver_id: form.driver, vehicle_id: form.vehicle, status: 'Active', remarks: '', cancel_reason: '' }, 'OC');
            n++;
          });
        });
        global.ActivityLogService.log('On-call', 'Create', `${n} ${form.shift.toLowerCase()} on-call slot(s) for ${S().getDriverName(form.driver)}`, 'onCall', null, []);
        O().notifyEvent('cover_assigned', { driver_id: form.driver }, 'On-call duty', `You are on ${form.shift.toLowerCase()} call on ${n} day(s) from ${V().formatDayShort(form.from)}.`);
        global.AppUI.refreshTopbarBadges();
        global.UI.toast(`${n} on-call slot(s) added.`);
        global.Router.navigate('/rosters');
      });
    }
    render();
  });
})(window);
