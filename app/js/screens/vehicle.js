(function (global) {
  'use strict';

  // Vehicle screens (bible S04): D09 Vehicle tab, D10 Report an issue (drivers now, production managers from S05),
  // D11 the odometer sheet (start of day before the first Start on a vehicle, end of day from the Vehicle tab).
  // Writes go through FieldService.logOdometer / reportIssue (records as seed ODO-002 / ISS-002).
  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const U = () => global.UI;
  const V = () => global.ValidationService;
  const SC = () => global.Screens;
  const esc = (v) => global.UI.esc(v);
  const OFF = () => global.AppOffline;
  const km = (n) => U().km(n);

  function note(tone, ic, html) {
    return `<div class="note-card ${tone}"><i class="bi bi-${esc(ic)}" aria-hidden="true"></i><span>${html}</span></div>`;
  }

  function clearOnEdit(form) {
    const clear = (e) => { const f = e.target.closest('[data-field]'); if (f && f.classList.contains('has-error')) U().setFieldError(form, f.dataset.field, ''); };
    form.addEventListener('change', clear);
    form.addEventListener('input', clear);
  }

  // ------------------------------------------------------------------ D11 Odometer (sheet)
  // which: 'start' | 'end'. intro: extra text (e.g. "This is planned for 18:35. Start now?"). onDone(res) after a good save.
  // More than 600 km (a day, or above the last reading) asks once more: "Yes, the reading is right".
  function openOdometer({ vehicleId, which, intro, confirmLabel, onDone }) {
    const v = S().getById('vehicles', vehicleId);
    if (!v) return null;
    const st = F().odometerState(vehicleId);
    const isStart = which === 'start';
    if (!isStart && !st.log) return null;
    const hint = isStart ? `Last reading on ${v.registration_number}: ${km(st.lastKm)}` : `Start today: ${km(st.log.start_km)} at ${st.log.start_time || '—'}`;
    const body = `<form novalidate data-odo-form>
      <div data-form-alert></div>
      ${intro ? `<p class="sh-msg">${intro}</p>` : ''}
      <div class="odo-veh">${U().vehicleThumb(v, { size: 'sm' })}<div><div class="rf-plate">${esc(v.registration_number)}</div><div class="t-caption">${esc(`${v.make} ${v.model}`)}</div></div></div>
      ${U().field({ label: isStart ? 'Start of day: km on the dashboard' : 'End of day: km on the dashboard', name: 'km', type: 'text', inputmode: 'numeric', placeholder: String(isStart ? st.lastKm : st.log.start_km), hint, required: true, autocomplete: 'off' })}
      ${isStart ? '' : tonightFields(v)}
      ${U().photoField({ label: 'Photo of the dashboard (optional)', name: 'photo', text: 'Take a photo', sub: 'Opens the camera on your phone' })}
    </form>`;
    const s = U().sheet({ title: isStart ? 'Odometer: start of day' : 'Odometer: end of day', body, actions: `${U().btnPrimary(confirmLabel || 'Save reading', { icon: 'speedometer2', attrs: { 'data-odo-ok': true } })}${U().btnText('Not now', { block: true, attrs: { 'data-odo-cancel': true } })}` });
    const form = s.el.querySelector('[data-odo-form]');
    const okBtn = s.el.querySelector('[data-odo-ok]');
    const okLabel = okBtn.querySelector('span').textContent;
    let confirmHigh = false;
    clearOnEdit(form);
    if (!isStart) {
      global.AppPlaces.wire(form);
      form.addEventListener('change', () => { form.querySelector('[data-tonight-other]').hidden = U().formValues(form).tonight !== 'other'; });
    }
    form.querySelector('[name=km]').addEventListener('input', () => { if (confirmHigh) { confirmHigh = false; okBtn.querySelector('span').textContent = okLabel; } });
    s.el.querySelector('[data-odo-cancel]').addEventListener('click', () => s.close());
    okBtn.addEventListener('click', () => {
      const val = U().formValues(form);
      const tonight = isStart ? {} : { tonight: { place: val.tonight || '', location_id: val.tonight === 'other' ? val.tonight_location : null } };
      const res = F().logOdometer(vehicleId, which, { km: val.km, photo: val.photo, confirmHigh, ...tonight });
      SC().showErrors(form, res);
      if (!res.ok) {
        if (res.warn) {
          confirmHigh = true;
          okBtn.querySelector('span').textContent = 'Yes, the reading is right';
          // Give the warning time to appear before the same button can accept it.
          okBtn.disabled = true;
          setTimeout(() => { if (!s.el.inert) okBtn.disabled = false; }, 350);
        }
        return;
      }
      s.close(true);
      if (onDone) onDone(res);
    });
    return s;
  }

  // "Where is the vehicle tonight?" (spec 10): asked with the end reading, so the office knows who keeps the vehicle.
  function tonightFields(v) {
    const home = F().breakOptions().home;
    return `${U().radioCards({ label: 'Where is the vehicle tonight?', name: 'tonight', required: true, options: [{ value: 'base', label: 'At base', sub: S().getLocationName(v.base_site_id) },
      home && { value: 'accommodation', label: home.name, sub: 'Your accommodation' }, { value: 'other', label: 'Another place' }] })}
      <div data-tonight-other hidden>${global.AppPlaces.field({ label: 'Place', name: 'tonight_location', required: true })}</div>`;
  }

  // ------------------------------------------------------------------ D09 Vehicle tab
  function docRow(title, sub, info) {
    const st = info.status;
    const chip = st === 'Valid' ? U().chip('Valid') : U().chip(st === 'Expired' ? 'Expired' : (st === 'Expiring today' ? 'Expiring today' : 'Expiring soon'));
    const days = info.daysLeft === null ? '' : info.daysLeft < 0 ? ` · ${-info.daysLeft} day${info.daysLeft === -1 ? '' : 's'} ago` : info.daysLeft <= 60 ? ` · in ${info.daysLeft} day${info.daysLeft === 1 ? '' : 's'}` : '';
    return `<div class="doc-row"><div class="dr-main"><div class="dr-title">${esc(title)}</div><div class="dr-sub">${esc(sub)}${esc(days)}</div></div>${chip}</div>`;
  }

  // The same sentence as on the web: "Repaired: <what>, <who>, <date>".
  function repairedText(i) {
    const r = i.resolution || {};
    return `Repaired: ${String(r.action || '—').replace(/\.+$/, '')}, ${r.closed_by || '—'}, ${r.resolved_at ? U().fullDate(String(r.resolved_at).slice(0, 10)) : '—'}`;
  }

  function issueItem(i) {
    const notes = (i.corrective_notes || []).map(n => `<div class="iss-note">${U().icon('chat-left-text')}<span><b>${esc(n.by)}</b>, ${esc(SC().whenText(n.at))}: ${esc(n.note)}</span></div>`).join('');
    const waiting = OFF() && OFF().pendingIssue(i.issue_number);
    const photos = (i.photo_urls || []).filter(Boolean);
    return `<details class="later iss-item" data-issue="${esc(i.id)}">
      <summary><span class="iss-head"><span class="iss-title">${esc(i.title)}</span>
        <span class="iss-chips">${U().chip(i.motorability)}${U().chip(i.severity, { tone: i.severity === 'Major' ? 'warning' : 'neutral' })}${waiting ? OFF().chip() : ''}</span>
        <span class="t-caption">${esc(i.issue_number)} · ${esc(i.issue_type)}${i.other_type_desc ? ' (' + esc(i.other_type_desc) + ')' : ''} · ${esc(SC().whenText(i.reported_at))} · ${esc(i.reported_by_name || '')}</span></span>${U().icon('chevron-down', 'later-chev')}</summary>
      <div class="iss-body"><p class="t-body" style="margin:0">${esc(i.description)}</p>
        ${i.odometer_km ? `<div class="t-caption" style="margin-top:6px">Odometer ${esc(km(i.odometer_km))}</div>` : ''}
        ${photos.length ? `<div class="iss-photos">${photos.map(p => `<img src="${esc(p)}" alt="Issue photo">`).join('')}</div>` : ''}
        ${notes || '<div class="t-caption" style="margin-top:8px">The office has not added a note yet.</div>'}</div>
    </details>`;
  }

  function odometerCard(vv) {
    const o = vv.odometer;
    const log = o.log;
    const wStart = OFF() && OFF().pendingOdo(vv.vehicle.id, 'start');
    const wEnd = OFF() && OFF().pendingOdo(vv.vehicle.id, 'end');
    const rows = log
      ? `<div class="odo-grid">
          <div><div class="t-caption">Start</div><div class="odo-val num">${esc(km(log.start_km))}</div><div class="t-caption">${esc(log.start_time || '—')}${wStart ? '' : ''}</div>${wStart ? OFF().chip() : ''}</div>
          <div><div class="t-caption">End</div><div class="odo-val num">${log.end_km !== null && log.end_km !== undefined ? esc(km(log.end_km)) : '—'}</div><div class="t-caption">${esc(log.end_time || (o.needsEnd ? 'Enter at the end of the day' : ''))}</div>${wEnd ? OFF().chip() : ''}</div>
          ${log.end_km !== null && log.end_km !== undefined ? `<div><div class="t-caption">Today</div><div class="odo-val num">${esc(km(log.end_km - log.start_km))}</div></div>` : ''}
        </div>`
      : `<p class="t-body" style="margin:0">No reading from you on this vehicle today. You enter it when you start your first run or trip with it, or here.</p>`;
    const btn = o.needsStart ? U().btnSecondary('Enter the start reading', { icon: 'speedometer2', attrs: { 'data-odo': 'start' } })
      : o.needsEnd ? U().btnSecondary('Enter the end-of-day reading', { icon: 'speedometer2', attrs: { 'data-odo': 'end' } }) : '';
    return `${U().sectionTitle('Odometer today')}<div class="card" data-odo-card>${rows}${btn ? `<div style="margin-top:12px">${btn}</div>` : ''}</div>`;
  }

  function serviceCard(sv) {
    let main; let chip = '';
    if (sv.maintenance) { main = `In the workshop${sv.until ? ' until ' + V().formatDayShort(sv.until) : ''}`; chip = U().chip('In workshop'); }
    else if (sv.nextKm || sv.nextDate) {
      main = `Next service at ${sv.nextKm ? km(sv.nextKm) : ''}${sv.nextKm && sv.nextDate ? ' or ' : ''}${sv.nextDate ? U().fullDate(sv.nextDate) : ''}`;
      chip = sv.overdue ? U().chip('Overdue', { tone: 'danger' }) : sv.due ? U().chip('Due soon', { tone: 'warning' }) : '';
    } else main = 'No service plan on record';
    const sub = sv.maintenance ? (sv.reason || '') : [sv.kmLeft !== null ? (sv.kmLeft < 0 ? `${km(-sv.kmLeft)} over` : `${km(sv.kmLeft)} to go`) : '', sv.daysLeft !== null ? (sv.daysLeft < 0 ? `${-sv.daysLeft} days late` : `${sv.daysLeft} days`) : ''].filter(Boolean).join(' · ');
    return `${U().sectionTitle('Service')}<div class="card"><div class="doc-row" style="border:0;padding:0"><div class="dr-main"><div class="dr-title">${esc(main)}</div>${sub ? `<div class="dr-sub">${esc(sub)}</div>` : ''}</div>${chip}</div></div>`;
  }

  function vehicleBody(ctx) {
    const mine = F().myVehicles(ctx.user.id);
    const all = [...mine.today, ...mine.others];
    if (!all.length) return `<div class="screen-pad">${U().emptyState({ icon: 'truck-front', text: 'No vehicle is assigned to you. Ask your administrator.' })}</div>`;
    const want = ctx.query.get('v');
    const vid = all.includes(want) ? want : mine.current;
    const vv = F().vehicleView(vid, ctx.user.id);
    const v = vv.vehicle;
    const picker = all.length > 1 ? `<div class="veh-picker" role="tablist" aria-label="Your vehicles">${all.map(id => {
      const x = S().getById('vehicles', id);
      return `<a class="veh-pick${id === vid ? ' active' : ''}" role="tab" aria-selected="${id === vid}" href="#/driver/vehicle?v=${esc(id)}"><span class="vp-plate">${esc(x.registration_number)}</span><span class="vp-model">${esc(x.model)}${mine.today.includes(id) ? ' · today' : ''}</span></a>`;
    }).join('')}</div>` : '';
    const statusChip = vv.service.maintenance ? U().chip('In workshop') : !vv.motorable ? U().chip('Not motorable') : !vv.eligible ? U().chip('Blocked', { tone: 'danger' }) : U().chip('Motorable');
    const today = vv.duties.length ? `<div class="ds-facts">${vv.duties.map(d => `<span>${U().icon(d.kind === 'run' ? 'bus-front' : 'signpost-split')}${esc(d.start)} ${esc(d.ref)}</span>`).join('')}</div>` : '';
    let notes = '';
    if (!vv.motorable) notes += note('danger', 'exclamation-octagon-fill', `<b>Not motorable:</b> ${esc(vv.blocking.map(i => `${i.issue_number} ${i.title}`).join(', '))}. Don't drive it. The office plans a replacement.`);
    else if (!vv.eligible) notes += note('danger', 'exclamation-octagon-fill', `<b>Can't be used now:</b> ${esc(vv.reasons.join(', '))}.`);
    if (vv.custody) notes += note('info', 'key-fill', esc(vv.custody.text));
    vv.oncall.forEach(sl => { notes += note('info', 'telephone-fill', `${esc(sl.label)} ${esc(sl.window)} with this vehicle.`); });
    const lic = F().licenceInfo(ctx.user.id);
    const docs = vv.docs.map(d => docRow(d.document_type, `${d.document_number ? d.document_number + ' · ' : ''}expires ${U().fullDate(d.expiry_date)}`, d.info)).join('')
      + (lic ? docRow('Your driving licence', `${lic.number} · ${lic.categories.join(', ')} · expires ${U().fullDate(lic.expiry_date)}`, lic.info) : '');
    return `<div class="screen-pad">
      ${picker}
      <div class="vehicle-grid"><section><div class="card veh-card">
        ${U().vehicleThumb(v, { size: 'lg' })}
        <div class="veh-top"><div><div class="veh-plate">${esc(v.registration_number)}</div><div class="veh-model">${esc(`${v.make} ${v.model}`)}</div></div>${statusChip}</div>
        <div class="ds-facts"><span>${U().icon(v.vehicle_class === 'Goods' ? 'box-seam' : 'people-fill')}${esc(v.vehicle_class)} · ${esc(v.vehicle_type)}</span><span>${U().icon('person-vcard')}${esc(vv.capacity)}</span><span>${U().icon('credit-card-2-front')}${esc(v.licence_category)} licence</span></div>
        ${today}
      </div>
      ${notes ? `<div style="margin-top:12px">${notes}</div>` : ''}
      <div class="btn-row veh-actions" style="margin-top:16px">
        <a class="btn btn-primary" href="#/issue/new?vehicle=${esc(v.id)}" data-report-issue>${U().icon('exclamation-triangle')}<span>Report an issue</span></a>
        ${U().btnSecondary('Odometer', { block: false, icon: 'speedometer2', attrs: { 'data-odo': vv.odometer.needsStart ? 'start' : (vv.odometer.needsEnd ? 'end' : 'view') } })}
      </div>
      ${odometerCard(vv)}</section>
      <section>${U().sectionTitle(`Open issues${vv.issues.length ? ' (' + vv.issues.length + ')' : ''}`)}
      ${vv.issues.length ? `<div class="card flush">${vv.issues.map(issueItem).join('')}</div>` : U().card(`<div class="t-body" style="display:flex;gap:10px;align-items:center">${U().icon('check2-circle')}<span>No open issues on this vehicle.</span></div>`)}
      ${vv.repaired.length ? `${U().sectionTitle('Repaired in the last 30 days')}<div class="card">${vv.repaired.map(i => `<div class="doc-row"><div class="dr-main"><div class="dr-title">${esc(i.title)}</div><div class="dr-sub">${esc(repairedText(i))}</div></div>${U().chip('Closed', { tone: 'neutral' })}</div>`).join('')}</div>` : ''}
      ${serviceCard(vv.service)}
      ${U().sectionTitle('Documents')}
      <div class="card">${docs || '<p class="t-body" style="margin:0">No documents on record.</p>'}</div></section></div>
    </div>`;
  }

  function wireVehicle(root, ctx) {
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-odo]');
      if (!b) return;
      const mine = F().myVehicles(ctx.user.id);
      const all = [...mine.today, ...mine.others];
      const vid = all.includes(ctx.query.get('v')) ? ctx.query.get('v') : mine.current;
      const which = b.getAttribute('data-odo');
      if (which === 'view') { const c = root.querySelector('[data-odo-card]'); if (c) c.scrollIntoView({ block: 'center', behavior: 'smooth' }); U().toast('Today\'s readings are in. Thank you.', { icon: 'speedometer2' }); return; }
      openOdometer({
        vehicleId: vid, which, confirmLabel: 'Save reading',
        onDone: (res) => { U().toast(which === 'start' ? `Start reading saved: ${km(res.km)}` : `End reading saved: ${km(res.distance)} today`); global.App.rerender(); }
      });
    });
  }

  global.App.route('/driver/vehicle', {
    roles: ['Driver'], perm: ['driver_functions'], title: 'Vehicle', screen: 'D09', tab: 'vehicle', header: 'tab',
    render: (ctx) => vehicleBody(ctx),
    mount: (root, ctx) => wireVehicle(root, ctx)
  });

  // ------------------------------------------------------------------ D10 Report an issue
  // Drivers pick from their vehicles; a production manager (S05) from every vehicle in use.
  function vehicleChoices(ctx) {
    if (ctx.user.role === 'Driver') {
      const mine = F().myVehicles(ctx.user.id);
      return [...mine.today, ...mine.others].map(id => S().getById('vehicles', id)).filter(Boolean);
    }
    return S().getAll('vehicles').filter(v => !['Retired', 'Inactive'].includes(v.status));
  }

  const TYPE_LABELS = { 'Service Required': 'Service needed', 'Damage': 'Damage', 'Breakdown': 'Breakdown', 'Other': 'Other' };

  function issueBody(ctx) {
    const list = vehicleChoices(ctx);
    if (!list.length) return `<div class="screen-pad">${U().emptyState({ icon: 'truck-front', text: 'No vehicle is assigned to you. Ask your administrator.' })}</div>`;
    const want = ctx.query.get('vehicle');
    const vid = list.some(v => v.id === want) ? want : list[0].id;
    const last = F().lastReading(vid);
    return `<div class="screen-pad"><form novalidate data-issue-form>
      <div data-form-alert></div>
      ${U().select({ label: 'Vehicle', name: 'vehicle', options: list.map(v => ({ value: v.id, label: `${v.registration_number} · ${v.make} ${v.model}` })), value: vid, required: true })}
      ${U().chips({ label: 'What kind of problem?', name: 'issue_type', options: F().ISSUE_TYPES.map(t => ({ value: t, label: TYPE_LABELS[t] || t })), required: true })}
      <div data-other hidden>${U().field({ label: 'What kind?', name: 'other_type_desc', placeholder: 'For example: door lock', required: true, autocomplete: 'off' })}</div>
      ${U().field({ label: 'What is wrong?', name: 'title', placeholder: 'For example: rear tyre puncture', required: true, autocomplete: 'off' })}
      ${U().chips({ label: 'Can the vehicle be driven?', name: 'motorability', options: [{ value: 'Motorable', label: 'Yes, it can be driven' }, { value: 'Not Motorable', label: 'No, it can\'t be driven' }], required: true })}
      ${U().chips({ label: 'How serious is it?', name: 'severity', options: [{ value: 'Minor', label: 'Minor' }, { value: 'Major', label: 'Major' }], required: true })}
      ${U().textarea({ label: 'More details (optional)', name: 'description', placeholder: 'Where, when, what you saw or heard', max: 300, rows: 3 })}
      <div class="field" data-field="photos"><label class="field-label">Photos (optional, up to 3)</label>
        <div class="photo-stack">
          ${U().photoField({ name: 'photo1', text: 'Take a photo', sub: 'Opens the camera on your phone' })}
          <div data-photo-more="2" hidden>${U().photoField({ name: 'photo2', text: 'Add another photo', sub: 'Optional' })}</div>
          <div data-photo-more="3" hidden>${U().photoField({ name: 'photo3', text: 'Add another photo', sub: 'Optional' })}</div>
        </div><div class="field-foot"><div></div></div></div>
      ${U().field({ label: 'Odometer, km (optional)', name: 'odometer_km', type: 'text', inputmode: 'numeric', placeholder: String(last), hint: `Last reading ${km(last)}`, autocomplete: 'off' })}
      <div style="margin-top:8px">${U().btnPrimary('Send to the office', { icon: 'send', attrs: { 'data-issue-send': true } })}</div>
      <p class="t-caption t-center" style="margin:12px 0 0">The office and the production managers are told at once.</p>
    </form></div>`;
  }

  function wireIssue(root, ctx) {
    const form = root.querySelector('[data-issue-form]');
    if (!form) return;
    clearOnEdit(form);
    form.addEventListener('change', (e) => {
      const v = U().formValues(form);
      form.querySelector('[data-other]').hidden = v.issue_type !== 'Other';
      if (v.photo1) form.querySelector('[data-photo-more="2"]').hidden = false;
      if (v.photo2) form.querySelector('[data-photo-more="3"]').hidden = false;
      if (e.target.name === 'vehicle') {
        const last = F().lastReading(v.vehicle);
        const f = form.querySelector('[data-field="odometer_km"]');
        f.querySelector('input').placeholder = String(last);
        const h = f.querySelector('.field-hint'); if (h) h.textContent = `Last reading ${km(last)}`;
      }
    });
    // Photos are read asynchronously (downscaled); the hidden value changes without a change event, so watch it.
    const mo = new MutationObserver(() => {
      const v = U().formValues(form);
      if (v.photo1) form.querySelector('[data-photo-more="2"]').hidden = false;
      if (v.photo2) form.querySelector('[data-photo-more="3"]').hidden = false;
    });
    form.querySelectorAll('.photo-field').forEach(p => mo.observe(p, { attributes: true, attributeFilter: ['class'] }));
    let sending = false;
    form.querySelector('[data-issue-send]').addEventListener('click', async () => {
      if (sending) return;
      const v = U().formValues(form);
      const input = { issue_type: v.issue_type, other_type_desc: v.other_type_desc, title: v.title, description: v.description, severity: v.severity, motorability: v.motorability, odometer_km: v.odometer_km, photos: [v.photo1, v.photo2, v.photo3].filter(Boolean) };
      // Check the form first (validate-only call), so errors show before the confirm sheet.
      const check = F().validateIssue(v.vehicle, input);
      SC().showErrors(form, check, { photos: 'photos' });
      if (!check.ok) { const err = form.querySelector('.has-error, .form-alert'); if (err) err.scrollIntoView({ block: 'center' }); return; }
      const veh = S().getById('vehicles', v.vehicle);
      const urgent = v.motorability === 'Not Motorable';
      sending = true;
      const ok = await U().confirmSheet(urgent
        ? { title: `Take ${veh.registration_number} off the road?`, icon: 'exclamation-octagon-fill', danger: true, confirmLabel: 'Yes, report it',
            message: `${veh.registration_number} can't be used for runs or trips until the office closes this issue. The administrator will plan a replacement. The office and the production managers are told now.` }
        : { title: 'Send this issue to the office?', icon: 'send', confirmLabel: 'Send', message: `${veh.registration_number} stays in use. The office and the production managers are told now.` });
      sending = false;
      if (!ok) return;
      const res = F().reportIssue(v.vehicle, input);
      SC().showErrors(form, res, { photos: 'photos' });
      if (!res.ok) return;
      global.App.markFormDirty(false);
      U().toast(urgent ? `${res.issue.issue_number} sent. The office plans a replacement.` : `${res.issue.issue_number} sent to the office`);
      global.App.go(ctx.user.role === 'Driver' ? `#/driver/vehicle?v=${encodeURIComponent(v.vehicle)}` : '#/me');
    });
  }

  global.App.route('/issue/new', {
    roles: ['Driver', 'Production Manager'], perm: ['report_issues'], title: 'Report an issue', screen: 'D10', header: 'inner', parent: '#/driver/vehicle',
    render: (ctx) => issueBody(ctx),
    mount: (root, ctx) => wireIssue(root, ctx)
  });

  global.Vehicle = { openOdometer };
})(window);
