(function (global) {
  'use strict';

  // Driver screens (bible S03): D01 Today, D02 Trips, D03 Run, D04 Trip, and the sheets D05 Delay, D06 Proof of delivery,
  // D07 Flag a problem. D08 (the emergency alert) is js/core/push.js. S04: the odometer before the first Start of the day on a
  // vehicle (vehicle.js), the on-call card and the trip sheet link on Today (driver-day.js), "Waiting to send" chips (offline).
  // Every write goes through FieldService (startRun, reachStop, startTrip, ...), which mirrors the admin's own writes.
  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const U = () => global.UI;
  const V = () => global.ValidationService;
  const esc = (v) => global.UI.esc(v);
  const SC = () => global.Screens;
  const DRV = { roles: ['Driver'], perm: ['driver_functions'] };
  const tmin = (t) => V().timeToMinutes(t);

  // ------------------------------------------------------------------ Small pieces
  const STATUS_TONE = { driving: 'info', due: 'info', late: 'danger', free: 'success', production: 'neutral', on_call: 'warning', off_duty: 'neutral', leave: 'warning', weekly_off: 'neutral', unavailable: 'danger' };
  const NEXT_ICON = { start: 'play-fill', reach: 'geo-alt-fill', arrive: 'geo-alt-fill', task: 'check2-circle', phase: 'hourglass-split', finish: 'flag-fill', wait: 'clock' };

  // Offline (S04): taps saved on the phone and not sent yet.
  const waitChip = (kind, id) => (global.AppOffline && global.AppOffline.pendingFor(kind, id).length ? global.AppOffline.chip() : '');

  // What changed on an open trip or run: a delay, a stop on hold, a stop that moved.
  function delayChip(d) {
    if (!['Assigned', 'On Trip'].includes(d.status)) return '';
    if (d.delay) return U().chip(`Delayed ~${d.delay.estimated_minutes} min`, { tone: 'warning' });
    return d.held ? U().chip('On hold') : (d.moved ? U().chip('Changed', { tone: 'info' }) : '');
  }

  // Time first (drivers think in times), a type icon, the title, and one chip under the route (the title keeps the full width).
  function dutyRow(d) {
    // Lists stay calm: no chip for the usual "Assigned"; Emergency, delay, On Trip, Completed and the rest keep theirs.
    const chip = (d.emergency && d.status !== 'Completed' ? U().chip('Emergency', { tone: 'danger' }) : (delayChip(d) || (d.status === 'Assigned' ? '' : U().chip(d.status, { live: d.status === 'On Trip' })))) + waitChip(d.kind, d.id);
    return `<a class="list-row duty-row${d.status === 'Completed' ? ' is-done' : ''}" href="${esc(d.href)}">
      <div class="lr-time">${esc(d.startText)}<small>${d.start < 0 ? 'Yesterday' : (d.endText ? 'to ' + esc(d.endText) : '')}</small></div>
      <div class="lr-icon${d.emergency ? ' danger' : ''}">${U().icon(d.icon)}</div>
      <div class="lr-main"><div class="lr-title">${esc(d.short)}</div><div class="lr-sub">${esc(d.sub)}${d.kind === 'trip' ? ' · ' + esc(d.ref) : ''}</div>${chip ? `<div class="lr-chip">${chip}</div>` : ''}</div>
      <div class="lr-end">${U().icon('chevron-right', 'lr-chev')}</div>
    </a>`;
  }

  function bigFor(next) {
    if (!next) return '';
    const tone = next.key === 'finish' ? 'success' : '';
    return U().bigAction(next.label, { icon: NEXT_ICON[next.key] || 'arrow-right', sub: next.sub || '', tone, attrs: next.disabled ? { disabled: true, 'data-next': next.key } : { 'data-next': next.key } });
  }

  // The fixed big action is moved out of the screen root by the router, so it is wired here.
  function wireBig(handler, root = document) {
    const b = root.querySelector('[data-big-action] button') ||
      (root.closest?.('.split-detail') ? null : document.querySelector('#fixedAction [data-big-action] button'));
    if (b && !b.disabled) b.addEventListener('click', handler);
  }

  // One action at a time: a second tap while a sheet is open does nothing.
  let busy = false;
  async function once(fn) {
    if (busy) return;
    busy = true;
    try { await fn(); } finally { busy = false; }
  }

  function finish(res, message) {
    if (!res || !res.ok) { U().toast((res && res.error) || 'That did not work. Try again.', { error: true }); global.App.rerender(); return false; }
    U().toast(message);
    global.App.rerender();
    return true;
  }

  function earlyText(plannedHHMM) {
    return tmin(plannedHHMM) - S().getNowMinutes() > 30 ? `This is planned for ${plannedHHMM}. Start now?` : '';
  }

  function vehicleLine(v, extra) {
    if (!v) return '';
    return `<div class="ds-vehicle">${U().vehicleThumb(v, { size: 'sm' })}<div class="rf-main"><div class="rf-plate">${esc(v.registration_number)}<span class="rf-model"> · ${esc(`${v.make} ${v.model}`)}</span></div>${extra ? `<div class="rf-sub">${esc(extra)}</div>` : ''}</div></div>`;
  }

  function note(tone, ic, html) {
    return `<div class="note-card ${tone}"><i class="bi bi-${esc(ic)}" aria-hidden="true"></i><span>${html}</span></div>`;
  }

  function flagNote(flag) {
    if (!flag) return '';
    return note('danger', 'flag-fill', `<b>You flagged a problem at ${esc(U().time(flag.at))}:</b> ${esc(flag.reason)}. It stays assigned to you until the office reassigns it.`);
  }

  function personList(list) {
    return list.map(p => `<div class="person-row">${U().avatar(p.name, { size: 'sm' })}<span class="pr-name">${esc(p.name)}</span>${p.phone ? `<a class="icon-btn call" href="${esc(SC().telHref(p.phone))}" aria-label="Call ${esc(p.name)}">${U().icon('telephone-fill')}</a>` : ''}</div>`).join('');
  }

  // A field's error goes away as soon as the driver changes that field.
  function clearOnEdit(form) {
    const clear = (e) => { const f = e.target.closest('[data-field]'); if (f && f.classList.contains('has-error')) U().setFieldError(form, f.dataset.field, ''); };
    form.addEventListener('change', clear);
    form.addEventListener('input', clear);
  }

  // A labelled phone line with a 48 px call button at the end (key-value columns are too narrow for both).
  function contactRow(label, value, phone, who) {
    return `<div class="contact-row"><div class="cr-main"><div class="cr-label">${esc(label)}</div><div class="cr-val">${esc(value)}</div></div>${phone ? `<a class="icon-btn call" href="${esc(SC().telHref(phone))}" aria-label="Call ${esc(who || value)}">${U().icon('telephone-fill')}</a>` : ''}</div>`;
  }

  function mapsLink(href) {
    return href ? `<a class="maps-link" href="${esc(href)}" target="_blank" rel="noopener">${U().icon('map')}<span>Open in Google Maps</span></a>` : '';
  }

  // ------------------------------------------------------------------ D05 Delay (sheet)
  function openDelay(kind, id) {
    const isRun = kind === 'run';
    const view = isRun ? F().runView(id) : F().tripView(id);
    if (!view) return;
    const reasons = ['Heavy traffic', 'Waiting for passengers', 'Vehicle problem', ...(!isRun && view.isAirport ? ['Flight late'] : []), 'Other'];
    const told = isRun
      ? 'The passengers still waiting or on board are told, each with their own stop and new time. The office is told too.'
      : `The office is told${view.requester ? ` and so is ${esc(view.requester.name)}` : ''}. The new end time shows on the trip.`;
    const body = `<form novalidate data-delay-form>
      <div data-form-alert></div>
      ${U().chips({ label: 'Why?', name: 'reason', options: reasons, required: true })}
      ${U().chips({ label: 'How late?', name: 'minutes', options: [{ value: '5', label: '5 min' }, { value: '10', label: '10 min' }, { value: '15', label: '15 min' }, { value: '30', label: '30 min' }, { value: 'custom', label: 'Other' }], value: '10', required: true })}
      <div data-custom-min hidden>${U().stepper({ label: 'Minutes', name: 'custom', value: 45, min: 5, max: 240, step: 5, unit: 'min' })}</div>
      ${U().textarea({ label: 'Note (optional)', name: 'note', placeholder: 'For example: road closed, taking another route', max: 200, rows: 2 })}
      <p class="t-caption" style="margin:0">${told}</p>
    </form>`;
    const s = U().sheet({ title: 'Report a delay', body, actions: `${U().btnPrimary('Send', { icon: 'send', attrs: { 'data-delay-ok': true } })}${U().btnText('Not now', { block: true, attrs: { 'data-delay-cancel': true } })}` });
    const form = s.el.querySelector('[data-delay-form]');
    clearOnEdit(form);
    form.addEventListener('change', () => {
      const v = U().formValues(form);
      form.querySelector('[data-custom-min]').hidden = v.minutes !== 'custom';
      const lab = form.querySelector('[data-field="note"] .field-label');
      if (lab) lab.firstChild.textContent = v.reason === 'Other' ? 'What is happening?' : 'Note (optional)';
    });
    s.el.querySelector('[data-delay-cancel]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-delay-ok]').addEventListener('click', () => {
      const v = U().formValues(form);
      const minutes = v.minutes === 'custom' ? Number(v.custom) : Number(v.minutes);
      const input = { reason: v.reason, minutes, note: v.note };
      const res = isRun ? F().reportRunDelay(id, input) : F().reportTripDelay(id, input);
      SC().showErrors(form, res);
      if (!res.ok) return;
      s.close(true);
      finish(res, isRun ? `Delay sent to the office.${res.told ? ` ${res.told} passenger${res.told === 1 ? '' : 's'} told in the app.` : ''}` : `Delay sent. New end time ${res.revisedEnd}.`);
    });
  }

  // ------------------------------------------------------------------ D07 Flag a problem (sheet)
  const FLAG_REASONS = ['Vehicle problem', 'Cannot reach the place', 'Nobody there', 'I am not well', 'Other'];

  function openFlag(kind, id) {
    const word = kind === 'run' ? 'run' : 'trip';
    const body = `<form novalidate data-flag-form>
      <div data-form-alert></div>
      <p class="sh-msg">Tell the office about a problem. You can't decline a ${word}: it stays assigned to you, and the administrator reassigns it if needed. The office and the production managers are told now.</p>
      ${U().chips({ label: 'What is wrong?', name: 'reason', options: FLAG_REASONS, required: true })}
      ${U().textarea({ label: 'Tell the office more (optional)', name: 'more', placeholder: 'For example: the AC stopped and the engine is hot', max: 160, rows: 2 })}
    </form>`;
    const s = U().sheet({ title: 'Flag a problem', body, actions: `${U().btnDanger('Send to the office', { icon: 'flag-fill', attrs: { 'data-flag-ok': true } })}${U().btnText('Not now', { block: true, attrs: { 'data-flag-cancel': true } })}` });
    const form = s.el.querySelector('[data-flag-form]');
    clearOnEdit(form);
    s.el.querySelector('[data-flag-cancel]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-flag-ok]').addEventListener('click', () => {
      const v = U().formValues(form);
      const more = (v.more || '').trim();
      if (!v.reason) { SC().showErrors(form, { ok: false, field: 'reason', error: 'Choose what is wrong.' }); return; }
      if (v.reason === 'Other' && more.length < 3) { SC().showErrors(form, { ok: false, field: 'more', error: 'Say what the problem is.' }); return; }
      const text = v.reason === 'Other' ? more : (more ? `${v.reason}: ${more}` : v.reason);
      const res = F().flagProblem(kind, id, text);
      SC().showErrors(form, res, { reason: 'more' });
      if (!res.ok) return;
      s.close(true);
      finish(res, `Sent to the office. The ${word} stays assigned to you.`);
    });
  }

  // ------------------------------------------------------------------ Actions (one tap + a confirm, bible Part 2.5)
  async function runAction(runId) {
    const v = F().runView(runId);
    const nx = v && v.next;
    if (!nx || nx.disabled) return;
    if (nx.key === 'start') {
      const first = nx.stop;
      if (startAfterBreak(v.run.vehicle_id, 'End the break and start', () => runAction(runId), () => F().startRun(runId), 'run', runId)) return;
      // The first Start of the day on a vehicle asks for the odometer first (S04 D11); that sheet is the confirm.
      if (startWithOdometer('run', runId, earlyText(v.run.planned_start), 'Save and start run', () => F().startRun(runId))) return;
      const ok = await U().confirmSheet({
        title: 'Start the run?', icon: 'play-fill', confirmLabel: 'Start run',
        message: earlyText(v.run.planned_start) || `${first ? first.name : 'The first stop'} is marked as reached at ${S().getNowTime()}. The office sees the run on the road.`
      });
      if (!ok) return;
      const res = F().startRun(runId);
      finish(res, res.ok ? `Started at ${res.time}` : '');
      return;
    }
    if (nx.key === 'reach') {
      const st = nx.stop;
      const who = [st.on.length ? `${st.on.length} getting on` : '', st.off.length ? `${st.off.length} getting off` : '', st.expected ? `${st.expected} expected` : ''].filter(Boolean).join(', ');
      const ok = await U().confirmSheet({
        title: `Reached ${st.name}?`, icon: 'geo-alt-fill', confirmLabel: nx.last ? 'Yes, run done' : 'Yes, reached',
        message: `${who ? who + '. ' : ''}Planned ${st.planned_time}.${nx.last ? ' This is the last stop: the run is completed.' : ''}`
      });
      if (!ok) return;
      const res = F().reachStop(runId, st.id);
      finish(res, res.ok ? (res.completed ? `Run completed at ${res.time}` : `Reached ${res.stop.name} at ${res.time}`) : '');
    }
  }

  async function tripAction(jobId, pointId, step) {
    const v = F().tripView(jobId);
    if (!v) return;
    let nx = v.next;
    if (pointId) {
      const p = v.points.find(x => x.id === pointId);
      if (!p || p.done) return;
      nx = p.kind === 'pickup' ? { key: 'reach', point: p } : { key: step || 'task', point: p, needsPod: v.isGoods && F().isDeliveryTask(p) };
    }
    if (!nx || nx.disabled) return;
    const tno = v.job.trip_number;
    if (nx.key === 'start') {
      if (startAfterBreak(v.job.vehicle_id, 'End the break and start', () => tripAction(jobId), () => F().startTrip(jobId), 'trip', jobId)) return;
      if (startWithOdometer('trip', jobId, earlyText((v.job.planned_start || '').slice(11, 16)), 'Save and start trip', () => F().startTrip(jobId))) return;
      const ok = await U().confirmSheet({
        title: `Start ${tno}?`, icon: 'play-fill', confirmLabel: 'Start trip',
        message: earlyText((v.job.planned_start || '').slice(11, 16)) || `From ${v.start.name}. The office sees you on the road${v.requester ? ` and ${v.requester.name} is told` : ''}.`
      });
      if (!ok) return;
      const res = F().startTrip(jobId);
      finish(res, res.ok ? `Started at ${res.time}` : '');
      return;
    }
    if (['reach', 'arrive'].includes(nx.key)) {
      const p = nx.point;
      const ok = await U().confirmSheet({ title: `Reached ${p.name}?`, icon: 'geo-alt-fill', confirmLabel: 'Yes, reached', message: `${p.label}. Planned ${p.planned_time || '—'}.` });
      if (!ok) return;
      const res = nx.key === 'arrive' ? F().reachTask(p.id, {}) : F().reachPoint(p.id);
      finish(res, res.ok ? `Reached ${res.name || p.name} at ${res.time || S().getNowTime()}` : '');
      return;
    }
    if (nx.key === 'task') { openResult(v, nx.point, nx.needsPod); return; }
    if (nx.key === 'phase') {
      const waiting = nx.phase === 'Waiting';
      const ok = await U().confirmSheet({
        title: waiting ? `Waiting at ${v.dest.name}?` : `Returning to ${v.returnTo}?`, icon: waiting ? 'hourglass-split' : 'arrow-return-left', confirmLabel: waiting ? 'Yes, waiting' : 'Yes, returning',
        message: waiting ? 'The office sees that you are waiting at the destination. Tap Finish trip when the job is done.' : 'The office sees that you are on the way back. Tap Finish trip when you arrive.'
      });
      if (!ok) return;
      const res = F().setDestinationPhase(jobId, nx.phase);
      finish(res, res.ok ? (waiting ? `Waiting at ${res.place}` : `Returning to ${res.place}`) : '');
      return;
    }
    if (nx.key === 'finish') finishFlow(v);
  }

  // Start during a break: ending the break and starting is one step. The odometer still comes first when it is due.
  function startAfterBreak(vehicleId, label, again, start, kind, id) {
    const me = F().myDriver();
    if (!me || !global.RequestService.currentBreak(me.id)) return false;
    const reading = F().startReadingFor(kind, id);
    global.Breaks.endBreak({ label: reading ? 'End the break' : label, vehicleId, run: () => {
      if (reading) { global.App.rerender(); setTimeout(() => once(() => again()), 300); return; }
      const res = start();
      finish(res, res.ok ? `Started at ${res.time}` : '');
    } });
    return true;
  }

  // Start of day on a vehicle without a reading from this driver today: the odometer sheet, then Start.
  function startWithOdometer(kind, id, early, label, start) {
    const need = F().startReadingFor(kind, id);
    if (!need || !global.Vehicle) return false;
    const intro = `${early ? esc(early) + ' ' : ''}First start today with ${esc(need.vehicle.registration_number)}: enter the km on the dashboard.`;
    global.Vehicle.openOdometer({
      vehicleId: need.vehicle.id, which: 'start', intro, confirmLabel: label,
      onDone: () => { const res = start(); finish(res, res.ok ? `Started at ${res.time}` : ''); }
    });
    return true;
  }

  // Job Done: how it went (spec 4.3), with the proof of delivery in the same sheet where the goods are handed over.
  function podFields(intro) {
    return `<div data-pod>${intro ? `<h3 class="card-title">${intro}</h3>` : ''}${U().photoField({ label: 'Photo of the delivery note', name: 'pod_photo', text: 'Take a photo', sub: 'Opens the camera on your phone' })}
      ${U().field({ label: 'Received by', name: 'received_by', placeholder: 'Name of the person who took the goods', autocomplete: 'off', hint: 'Add the photo, the name, or both.' })}</div>`;
  }
  const podOf = (x) => (x.pod_photo || (x.received_by || '').trim() ? { photo: x.pod_photo, receivedBy: x.received_by } : null);
  const POD_FIELDS = { pod: 'received_by', photo: 'pod_photo', receivedBy: 'received_by' };

  function openResult(v, p, needsPod) {
    const s = U().sheet({
      title: 'Job Done',
      body: `<form novalidate data-result-form><div data-form-alert></div>
        <p class="sh-msg"><b>${esc(p.name)}</b><br>${esc(p.label)}</p>${U().outcomePicker()}
        ${needsPod ? podFields() : U().photoField({ label: 'Photo (optional)', name: 'photo', text: 'Take a photo', sub: 'Opens the camera on your phone' })}</form>`,
      actions: `${U().btnPrimary('Save', { icon: 'check2-circle', attrs: { 'data-result-ok': true } })}${U().btnText('Not now', { block: true, attrs: { 'data-result-cancel': true } })}`
    });
    const form = s.el.querySelector('[data-result-form]');
    form.addEventListener('change', () => { const pod = form.querySelector('[data-pod]'); if (pod) pod.hidden = U().formValues(form).outcome === 'not_done'; });
    s.el.querySelector('[data-result-cancel]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-result-ok]').addEventListener('click', () => {
      const x = U().formValues(form);
      const pod = needsPod && x.outcome !== 'not_done' ? podOf(x) : null;
      const res = F().completeTask(p.id, { outcome: x.outcome, remark: x.outcome === 'done' ? '' : x.remark, photo: x.photo || null, ...(pod ? { pod } : {}) });
      SC().showErrors(form, res, POD_FIELDS);
      if (!res.ok) return;
      s.close(true);
      finish(res, `${{ done: 'Job Done', partly_done: 'Partly done', not_done: 'Not done' }[x.outcome]}: ${p.name}`);
    });
  }

  // Finish: a plain question when every stop has its result; else a sheet that asks for what is missing.
  async function finishFlow(v) {
    const no = v.job.trip_number;
    const left = v.points.filter(p => !p.done);
    const open = left.filter(p => p.kind === 'task' && !p.on_hold);
    const held = left.filter(p => p.on_hold);
    const untapped = left.filter(p => p.kind !== 'task');
    const needsPod = F().finishNeedsPod(v.job, Object.fromEntries(open.map(p => [p.id, '-'])));
    const notes = [
      untapped.length ? `${untapped.length} stop${untapped.length === 1 ? ' is' : 's are'} not marked: ${untapped.map(p => p.label).join(', ')}. The office sees ${untapped.length === 1 ? 'it' : 'them'} as not done.` : '',
      held.length ? `${held.map(p => p.name).join(', ')} is on hold and goes back to the office.` : '',
      v.requesters.length ? `${v.requesters.map(r => r.name).filter((n, i, a) => a.indexOf(n) === i).join(' and ')} ${v.requesters.length === 1 ? 'is' : 'are'} told.` : ''].filter(Boolean).join(' ');
    if (!open.length && !needsPod && !v.endTask) {
      const ok = await U().confirmSheet({ title: `Finish ${no}?`, icon: 'flag-fill', confirmLabel: 'Finish trip', message: `${notes ? notes + ' ' : ''}The trip is marked completed at ${S().getNowTime()}.` });
      if (!ok) return;
      const res = F().finishTrip(v.job.id);
      finish(res, res.ok ? `${no} completed at ${res.time}` : '');
      return;
    }
    const s = U().sheet({
      title: `Finish ${no}?`,
      body: `<form novalidate data-finish-form><div data-form-alert></div>
        ${open.length ? `<p class="sh-msg"><b>${open.length} stop${open.length === 1 ? ' has' : 's have'} no result.</b> Go back and tap Job Done, or say why ${open.length === 1 ? 'it was' : 'they were'} not done.</p>
          ${open.map(p => `<div class="open-stop"><b>${esc(p.name)}</b>${U().textarea({ label: 'Why was it not done?', name: `why_${p.id}`, required: true, max: 300, rows: 2 })}</div>`).join('')}` : ''}
        ${v.endTask ? `<h3 class="card-title">${esc(v.dest.name)}</h3>${U().outcomePicker()}` : ''}
        ${needsPod ? podFields('Proof of delivery') : ''}
        ${notes ? `<p class="t-caption">${esc(notes)}</p>` : ''}</form>`,
      actions: `${U().btnPrimary('Finish trip', { icon: 'flag-fill', attrs: { 'data-finish-ok': true } })}${U().btnText('Go back', { block: true, attrs: { 'data-finish-cancel': true } })}`
    });
    const form = s.el.querySelector('[data-finish-form]');
    form.addEventListener('change', () => { const pod = form.querySelector('[data-pod]'); if (pod && v.endTask) pod.hidden = U().formValues(form).outcome === 'not_done'; });
    s.el.querySelector('[data-finish-cancel]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-finish-ok]').addEventListener('click', () => {
      const x = U().formValues(form);
      const missing = open.find(p => (x[`why_${p.id}`] || '').trim().length < 3);
      if (missing) { SC().showErrors(form, { ok: false, field: `why_${missing.id}`, error: 'Say why, in a few words.' }); return; }
      const pod = needsPod && x.outcome !== 'not_done' ? podOf(x) : null;
      const res = F().finishTrip(v.job.id, { ...(pod ? { pod } : {}), results: Object.fromEntries(open.map(p => [p.id, x[`why_${p.id}`]])), ...(v.endTask ? { outcome: x.outcome, remark: x.outcome === 'done' ? '' : x.remark } : {}) });
      SC().showErrors(form, res, POD_FIELDS);
      if (!res.ok) return;
      s.close(true);
      finish(res, `${no} completed at ${res.time}`);
    });
  }

  // ------------------------------------------------------------------ D01 Today
  function dutyCard(t) {
    let line; let sub = `${t.driver.driver_type} driver`;
    if (t.leave) { line = 'On leave today'; sub = `${t.leave.leave_type} leave until ${V().formatDayShort(t.leave.to_date)}`; }
    else if (t.weeklyOff) line = 'Weekly off today';
    else if (t.inWindow) line = `On duty ${t.window.start}–${t.window.end}`;
    else if (t.beforeWindow) line = `Off duty until ${t.window.start}`;
    else { line = 'Off duty'; sub = `Duty hours ${t.window.start}–${t.window.end}`; }
    const st = t.status;
    const stText = st.code === 'break' ? `On break since ${st.since}` : `${st.label}${st.until && !['off_duty'].includes(st.code) ? ' until ' + st.until : ''}`;
    const shift = t.onCall ? (S().peekSettings().oncall_shifts || {})[t.onCall.shift] : null;
    return `<div class="card duty-card" data-duty-card>
      <div class="dc-row">
        <span class="dc-ico">${U().icon(t.inWindow ? 'person-badge' : 'moon-stars')}</span>
        <div class="dc-main"><div class="dc-line">${esc(line)}</div><div class="dc-sub">${esc(sub)}</div></div>
      </div>
      <div class="dc-badges">
        <span class="dc-status">Now: ${U().chip(stText, { tone: STATUS_TONE[st.code] || 'neutral', live: st.code === 'driving' })}</span>
        ${t.onCall ? `<span class="oncall-badge">${U().icon('telephone-fill')}<span>On call · ${esc(t.onCall.shift)}${shift ? ` until ${esc(shift.end)}` : ''}</span></span>` : ''}
      </div>
    </div>`;
  }

  // A change the driver asked for on the trip that runs now: waiting, approved or not.
  function changeOn(jobId) { const v = F().tripView(jobId); return v ? global.Breaks.changeNotes(v) : ''; }

  function nowCard(d) {
    const label = d.status === 'On Trip' ? 'On the road now' : (d.start <= S().getNowMinutes() ? 'Due now' : 'Next');
    const started = d.status === 'On Trip';
    const kind = d.kind === 'run' ? 'Staff run' : 'Trip';
    const progress = started && d.progress && d.progress.total ? `<div class="nc-progress">${U().progressBar(d.progress.done, d.progress.total, { label: `${d.progress.done} of ${d.progress.total} ${d.progress.unit} done` })}</div>` : '';
    const nextLine = started && d.nextPlace ? `<div class="nc-next">${U().icon('geo-alt-fill')}<span>Next: <b>${esc(d.nextPlace)}</b></span></div>` : '';
    const phase = d.phase ? `<div class="nc-next">${U().icon(d.phase === 'Waiting' ? 'hourglass-split' : 'arrow-return-left')}<span>${d.phase === 'Waiting' ? 'Waiting at the destination' : 'Returning'}</span></div>` : '';
    return `${U().sectionTitle(label)}
      <a class="card now-card${d.emergency ? ' is-emergency' : ''}" href="${esc(d.href)}" data-now="${esc(d.id)}">
        <div class="nc-top"><span class="nc-kind">${U().icon(d.icon)}<span>${esc(kind)} · ${esc(d.ref)}</span></span><span class="nc-chips">${waitChip(d.kind, d.id)}${d.emergency ? U().chip('Emergency', { tone: 'danger' }) : ''}${d.held ? U().chip('On hold') : ''}${U().chip(d.status)}</span></div>
        <div class="nc-time num">${esc(d.startText)}<span class="nc-end">${d.endText ? '–' + esc(d.endText) : ''}${d.revised ? ' (new end)' : ''}</span>${d.start < 0 ? '<span class="nc-end"> · yesterday</span>' : ''}</div>
        <div class="nc-title">${esc(d.title)}</div>
        <div class="nc-route">${esc(d.sub)}</div>
        ${progress}${nextLine}${phase}
        ${d.delay && ['Assigned', 'On Trip'].includes(d.status) ? `<div class="nc-delay">${U().icon('clock-history')}<span>Delay reported: about ${esc(d.delay.estimated_minutes)} min</span></div>` : ''}
        ${d.flag ? `<div class="nc-flag">${U().icon('flag-fill')}<span>Problem flagged: ${esc(d.flag.reason)}</span></div>` : ''}
        ${d.vehicle ? `<div class="nc-veh">${U().vehicleThumb(d.vehicle, { size: 'sm' })}<span><b>${esc(d.vehicle.registration_number)}</b> · ${esc(`${d.vehicle.make} ${d.vehicle.model}`)}</span>${U().icon('chevron-right', 'lr-chev')}</div>` : ''}
      </a>`;
  }

  // "2 trips · 1 staff run"
  function countText(list) {
    const trips = list.filter(d => d.kind === 'trip').length;
    const runs = list.filter(d => d.kind === 'run').length;
    return [trips ? `${trips} trip${trips === 1 ? '' : 's'}` : '', runs ? `${runs} staff run${runs === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
  }

  function tomorrowRow(t) {
    const parts = [];
    if (t.tomorrow.leave) parts.push('On leave');
    else if (t.tomorrow.weeklyOff) parts.push('Weekly off');
    if (t.tomorrow.trips) parts.push(`${t.tomorrow.trips} trip${t.tomorrow.trips === 1 ? '' : 's'}`);
    if (t.tomorrow.runs) parts.push(`${t.tomorrow.runs} staff run${t.tomorrow.runs === 1 ? '' : 's'}`);
    return `<div class="card flush" style="margin-top:16px">${U().listRow({ icon: 'calendar-event', title: `Tomorrow, ${U().fullDate(t.tomorrow.date).slice(0, 10)}`, sub: parts.join(' · ') || 'Nothing planned yet', href: '#/driver/trips?seg=tomorrow' })}</div>`;
  }

  function todayBody(ctx) {
    const t = F().driverToday(ctx.user.id);
    if (!t) return `<div class="screen-pad">${U().emptyState({ icon: 'person-x', text: 'Your driver profile was not found. Ask your administrator.' })}</div>`;
    const any = t.now || t.overdue.length || t.upNext.length || t.done.length;
    let main = dutyCard(t) + global.Breaks.todayCards(t);
    if (global.DriverDay) main += global.DriverDay.onCallCards(ctx);
    if (t.now) main += nowCard(t.now) + (t.now.kind === 'trip' && t.now.status === 'On Trip' ? changeOn(t.now.id) + global.Breaks.arrivalCard(t.now.id) : '');
    main += global.Breaks.breakButton(t);
    let html = '';
    if (t.overdue.length) html += `${U().sectionTitle('Not started yet')}${note('warning', 'exclamation-triangle-fill', 'These were planned earlier today. Start them, or flag a problem so the office knows.')}<div class="card flush">${t.overdue.map(dutyRow).join('')}</div>`;
    if (t.upNext.length) html += `${U().sectionTitle('Up next')}<div class="card flush">${t.upNext.map(dutyRow).join('')}</div>`;
    if (!any) html += `${U().sectionTitle('Today')}${U().card(U().emptyState({ icon: 'calendar-check', text: 'No runs or trips for you today.' }), { flush: true })}`;
    if (t.done.length) {
      html += `<details class="later card flush done-today" data-done-today style="margin-top:16px">
        <summary><span><span class="t-label" style="color:#000">Done today</span><span class="t-caption" style="display:block">${esc(countText(t.done))}</span></span>${U().icon('chevron-down', 'later-chev')}</summary>
        ${t.done.map(dutyRow).join('')}
      </details>`;
    }
    html += tomorrowRow(t);
    html += `<div class="card flush" style="margin-top:12px">${U().listRow({ icon: 'file-earmark-text', title: 'Daily trip sheet', sub: 'Your day on one page: print or share', href: '#/driver/sheet' })}</div>`;
    const big = t.now ? bigFor(t.now.next) : '';
    return `<div class="screen-pad home-pad home-grid"><section>${main}</section><section>${html}</section></div>${big}`;
  }

  function wireNow(ctx) {
    const t = F().driverToday(ctx.user.id);
    if (!t || !t.now || !t.now.next) return;
    const d = t.now;
    wireBig(() => once(() => (d.kind === 'run' ? runAction(d.id) : tripAction(d.id))));
  }

  global.App.route('/driver/today', {
    ...DRV, title: 'Today', screen: 'D01', tab: 'today', header: 'home',
    homeHeader: (ctx) => SC().homeHeaderFor(ctx),
    render: (ctx) => todayBody(ctx),
    mount: (root, ctx) => { wireNow(ctx); global.Breaks.wireToday(root); global.Breaks.wireArrival(root); if (global.DriverDay) global.DriverDay.wireOnCall(root); }
  });

  // ------------------------------------------------------------------ D02 Trips
  const SEGS = [{ value: 'today', label: 'Today' }, { value: 'tomorrow', label: 'Tomorrow' }, { value: 'later', label: 'Later' }, { value: 'done', label: 'Done' }];
  const SEG_EMPTY = { today: 'No runs or trips today.', tomorrow: 'Nothing planned for tomorrow yet.', later: 'Nothing planned in the next 7 days yet.', done: 'Nothing done in the last 7 days.' };

  global.App.route('/driver/trips', {
    ...DRV, title: 'Trips', screen: 'D02', tab: 'trips', header: 'tab',
    render: (ctx) => {
      const seg = SEGS.some(s => s.value === ctx.query.get('seg')) ? ctx.query.get('seg') : 'today';
      const groups = F().driverTrips(seg, ctx.user.id);
      const items = groups.reduce((n, g) => n + g.items.length, 0);
      const list = items
        ? groups.map(g => `${U().sectionTitle(`${U().dayLabel(g.date)}${['Today', 'Tomorrow', 'Yesterday'].includes(U().dayLabel(g.date)) ? ', ' + U().fullDate(g.date).slice(0, 10) : ''}`)}<div class="card flush">${g.items.map(dutyRow).join('')}</div>`).join('')
        : U().emptyState({ icon: 'signpost-split', text: SEG_EMPTY[seg] });
      return `<div class="screen-pad">
        ${U().segmented(SEGS, seg, { name: 'trips', hrefFor: (v) => `#/driver/trips?seg=${v}` })}
        ${U().splitView(list + (seg === 'later' && items ? '<p class="t-caption t-center" style="margin:12px 0 0">Runs not generated yet follow the timetable and may still change.</p>' : ''),
          'Run or trip details', items ? 'Select a run or trip.' : SEG_EMPTY[seg])}
      </div>`;
    },
    mount: (root, ctx) => global.App.mountDetails(root, ctx, 'a.duty-row')
  });

  // ------------------------------------------------------------------ D03 Run
  function stopItem(s, v, current) {
    const state = s.status === 'Reached' ? 'done' : (current ? 'current' : 'pending');
    const counts = [s.pickup_count || s.on.length ? `+${s.pickup_count || s.on.length} on` : '', s.dropoff_count || s.off.length ? `−${s.dropoff_count || s.off.length} off` : '', s.expected ? `${s.expected} expected` : ''].filter(Boolean).join(' · ');
    const late = s.actual_time && tmin(s.actual_time) - tmin(s.planned_time) > 5;
    const people = s.on.length || s.off.length ? `<details class="sp-people"><summary>${U().icon('people')}<span>${[s.on.length ? `${s.on.length} getting on` : '', s.off.length ? `${s.off.length} getting off` : ''].filter(Boolean).join(', ')}</span>${U().icon('chevron-down', 'later-chev')}</summary>
        ${s.on.length ? `<div class="sp-group">Getting on</div>${personList(s.on)}` : ''}${s.off.length ? `<div class="sp-group">Getting off</div>${personList(s.off)}` : ''}
      </details>` : '';
    return `<li class="stop ${state}" data-stop="${esc(s.id)}">
      <div class="sp-rail"><span class="sp-dot"></span></div>
      <div class="sp-body">
        <div class="sp-head"><span class="sp-name">${esc(s.name)}</span><span class="sp-time num">${esc(s.planned_time)}</span></div>
        <div class="sp-meta">${esc(s.activity || '')}${counts ? ' · ' + esc(counts) : ''}${s.actual_time ? ` · <span class="sp-actual${late ? ' late' : ''}">Reached ${esc(s.actual_time)}</span>` : ''}</div>
        ${global.AppOffline && global.AppOffline.pendingStop(s.id) ? `<div class="sp-wait">${global.AppOffline.chip()}</div>` : ''}
        ${s.remarks ? `<div class="sp-remarks">${esc(s.remarks)}</div>` : ''}
        ${people}${mapsLink(s.maps)}
      </div>
    </li>`;
  }

  function runBody(ctx) {
    const v = F().runView(ctx.params.id);
    const me = ctx.driver;
    const handedFromMe = v && me && (v.run.assignment_history || []).some(h => h.from_driver_id === me.id);
    if (!v || !me || (v.run.driver_id !== me.id && !handedFromMe)) return `<div class="screen-pad">${U().emptyState({ icon: 'bus-front', text: 'This run is not assigned to you.', action: 'Back to today', href: '#/driver/today' })}</div>`;
    const run = v.run;
    const mine = run.driver_id === me.id;
    const nextStop = run.status === 'On Trip' ? v.stops.find(s => s.status !== 'Reached') : null;
    const open = ['Assigned', 'On Trip'].includes(run.status) && mine && run.date === S().getRefDate();
    const delayToday = v.delay && String(v.delay.reported_at).slice(0, 10) === run.date ? v.delay : null;
    const ho = v.handovers[v.handovers.length - 1];
    let notes = '';
    if (!mine) notes += note('info', 'arrow-left-right', `You handed this run over to <b>${esc(S().getDriverName(run.driver_id))}</b>.`);
    if (ho) notes += note('info', 'arrow-left-right', `<b>Hand-over:</b> ${esc(ho.reason)}. ${esc(S().getDriverName(ho.from_driver_id))} → ${esc(S().getDriverName(ho.to_driver_id))}, recorded by ${esc(ho.changed_by || 'the office')} at ${esc(U().time(ho.changed_at))}.`);
    if (run.is_projected) notes += note('info', 'info-circle', 'This run is not generated yet. Stops and passengers follow the timetable and may still change.');
    if (delayToday && open) notes += note('warning', 'clock-history', `<b>Delay reported at ${esc(U().time(delayToday.reported_at))}:</b> ${esc(delayToday.description || delayToday.reason)} (about ${esc(delayToday.estimated_minutes)} min).`);
    notes += flagNote(v.flag);
    const actual = run.actual_start ? `Started ${run.actual_start}${run.actual_end ? ` · finished ${run.actual_end}` : ''}` : '';
    return `<div class="screen-pad">
      <div class="card ds-card">
        <div class="ds-top"><span class="nc-kind">${U().icon('bus-front')}<span>Staff run · ${esc(run.run_number)}</span></span><span class="nc-chips">${waitChip('run', run.id)}${delayToday && open ? U().chip(`Delayed ~${delayToday.estimated_minutes} min`, { tone: 'warning' }) : ''}${U().chip(run.status === 'Unassigned' ? 'Needs driver' : run.status)}</span></div>
        <div class="ds-title">${esc(run.name)}</div>
        <div class="ds-when num">${esc(U().dayLabel(run.date))} · ${esc(run.planned_start)}–${esc(run.planned_end)}${actual ? ` · ${esc(actual)}` : ''}</div>
        <div class="ds-facts"><span>${U().icon('people-fill')}${v.expected ? `${v.expected} expected` : `${v.passengers} passenger${v.passengers === 1 ? '' : 's'}`}</span><span>${U().icon('geo-alt')}${v.stops.length} stops</span>${run.status === 'On Trip' ? `<span>${U().icon('check2-circle')}${v.reached} reached</span>` : ''}</div>
        ${vehicleLine(v.vehicle, v.vehicle ? `${v.vehicle.vehicle_type || ''}${v.vehicle.passenger_capacity ? ` · ${v.vehicle.passenger_capacity} seats` : ''}` : '')}
      </div>
      ${run.status === 'On Trip' && mine ? shareBand('run') : ''}
      <div class="trip-notes">${notes}</div>
      ${U().sectionTitle('Stops')}
      <div class="card"><ol class="stops">${v.stops.map(s => stopItem(s, v, nextStop && s.id === nextStop.id)).join('')}</ol></div>
      ${open ? `<div class="sec-actions">${problemRow()}</div>` : ''}
    </div>${mine ? bigFor(v.next) : ''}`;
  }

  global.App.route('/driver/run/:id', {
    ...DRV, screen: 'D03', header: 'inner', parent: '#/driver/today',
    title: (ctx) => { const r = F().runView(ctx.params.id); return r ? String(r.run.name || 'Run').split(' – ')[0] : 'Run'; },
    render: (ctx) => runBody(ctx),
    mount: (root, ctx) => {
      const id = ctx.params.id;
      root.addEventListener('click', (e) => {
        if (e.target.closest('[data-delay]')) { once(async () => openDelay('run', id)); return; }
        if (e.target.closest('[data-flag]')) once(async () => openFlag('run', id));
      });
      wireBig(() => once(() => runAction(id)), root);
    }
  });

  // ------------------------------------------------------------------ D04 Trip
  const problemRow = () => `<div class="half-row">${U().btnSecondary('Report a delay', { attrs: { 'data-delay': true } })}${U().btnDangerOutline('Flag a problem', { attrs: { 'data-flag': true } })}</div>`;

  // While a trip or a staff run is on the road, the office sees where the phone is (spec 9).
  function shareBand(kind) {
    const me = F().myDriver();
    const sh = me ? global.RequestService.sharingFor(me.id) : { sharing: false };
    return sh.sharing ? `<div class="share-band" data-sharing>${U().icon('broadcast')}<span><b>${esc(sh.text)}</b><span>It stops when you finish the ${kind}.</span></span></div>` : '';
  }

  function pointItem(p, v, isCurrent, big) {
    const canTap = v.job.status === 'On Trip' && !p.done && !p.on_hold && v.job.driver_id === (global.FieldService.myDriver() || {}).id;
    const task = p.kind === 'task';
    const wait = global.AppOffline && global.AppOffline.pendingPoint(p.id) ? `<div class="sp-wait">${global.AppOffline.chip()}</div>` : '';
    const times = [p.reached_at ? `Reached ${p.reached_at}` : (p.gps_arrived_at ? `GPS arrival ${p.gps_arrived_at}` : ''), task && p.completed_at && !p.cancelled ? `${p.outcome_label && p.outcome !== 'done' ? p.outcome_label : 'Job Done'} ${p.completed_at}` : ''].filter(Boolean).join(' · ');
    const meta = task ? [p.activity_label, p.department, p.request_id].filter(Boolean).join(' · ') : 'Pick-up';
    const state = p.cancelled ? `<div class="stop-note danger">${U().icon('x-circle')}<span>${p.department ? `Cancelled by ${esc(p.department)}` : 'Cancelled'}. Skip it.</span></div>`
      : p.on_hold ? `<div class="stop-note">${U().icon('hourglass-split')}<span>${p.department ? esc(p.department) : 'The office'} is changing this. Wait for the office.</span></div>`
        : p.outcome && p.outcome !== 'done' ? `<div class="stop-note done">${U().icon('info-circle')}<span>${esc(p.outcome_remark)}</span></div>` : '';
    // The big button does the first open step; the stop's own buttons do the rest, in any order.
    const step = (key, label, ic) => (big && big.key === key && big.point && big.point.id === p.id ? '' : U().btnSecondary(label, { icon: ic, attrs: { 'data-point': p.id, 'data-step': key } }));
    // One step per stop: Reached first, then Job Done.
    const acts = !canTap ? '' : (!task ? step('reach', 'Reached', 'geo-alt') : (p.reached_at || p.gps_arrived_at ? step('task', 'Job Done', 'check2-circle') : step('arrive', 'Reached', 'geo-alt')));
    const tags = [task && p.fixed && !p.done ? '<span class="tag blue">Fixed time</span>' : '', p.moved_from ? `<span class="tag">Moved from ${esc(p.moved_from)}</span>` : ''].join('');
    const call = task && !p.done && !p.on_hold && (p.contact_name || p.contact_phone) ? U().contactRow({ name: p.contact_name || 'Contact', phone: p.contact_phone, telHref: SC().telHref }) : '';
    return `<li class="stop ${p.done ? 'done' : (isCurrent ? 'current' : 'pending')}${p.cancelled ? ' cancelled' : ''}" data-point-row="${esc(p.id)}">
      <div class="sp-rail"><span class="sp-dot"></span></div>
      <div class="sp-body${isCurrent ? ' stop-now' : ''}">
        ${isCurrent ? '<div class="sp-kicker">Current stop</div>' : ''}
        <div class="sp-head"><span class="sp-name">${esc(p.name)}</span><span class="sp-time num">${esc(p.planned_time || '')}</span></div>
        <div class="sp-meta">${esc(meta)}${times ? ` · <span class="sp-actual">${esc(times)}</span>` : ''}</div>
        ${tags ? `<div class="stop-tags">${tags}</div>` : ''}
        ${p.cancelled ? '' : `<div class="stop-do">${esc(p.label)}</div>`}
        ${state}${wait}${call}
        ${p.cancelled || p.done ? '' : `<div class="stop-acts">${mapsLink(p.maps)}${acts}</div>`}
      </div>
    </li>`;
  }

  function routeCard(v) {
    const j = v.job;
    const current = j.status === 'On Trip' ? v.points.find(p => !p.done && !p.on_hold) : null;
    const startState = j.actual_start ? 'done' : 'pending';
    const destState = j.status === 'Completed' ? 'done' : (j.status === 'On Trip' && !current ? 'current' : 'pending');
    const destWhat = j.destination_action === 'Return to Base' ? `Drop, then return to ${v.returnTo}` : j.destination_action === 'Wait at Destination' ? 'Wait at the destination' : 'Trip ends here';
    const tasks = v.points.filter(p => p.kind === 'task' && !p.cancelled);
    return `<div class="card"><ol class="stops">
      <li class="stop ${startState}"><div class="sp-rail"><span class="sp-dot"></span></div><div class="sp-body">
        <div class="sp-head"><span class="sp-name">${esc(v.start.name)}</span><span class="sp-time num">${esc((j.planned_start || '').slice(11, 16))}</span></div>
        <div class="sp-meta">Start${j.actual_start ? ` · <span class="sp-actual">Started ${esc(j.actual_start.slice(11, 16))}</span>` : ''}</div>${j.actual_start ? '' : mapsLink(v.start.maps)}</div></li>
      ${v.points.map(p => pointItem(p, v, current && p.id === current.id, v.next)).join('')}
      <li class="stop ${destState}"><div class="sp-rail"><span class="sp-dot"></span></div><div class="sp-body">
        <div class="sp-head"><span class="sp-name">${esc(v.dest.name)}</span><span class="sp-time num">${esc(v.endTime)}</span></div>
        <div class="sp-meta">Destination · ${esc(destWhat)}${j.driver_phase ? ` · <span class="sp-actual">${esc(j.driver_phase)} since ${esc(U().time(j.driver_phase_at))}</span>` : ''}${j.actual_end ? ` · <span class="sp-actual">Done ${esc(j.actual_end.slice(11, 16))}</span>` : ''}</div>${j.actual_end ? '' : mapsLink(v.dest.maps)}</div></li>
    </ol>${tasks.length > 1 && j.status !== 'Completed' ? '<p class="t-caption" style="margin:12px 0 0">Do the stops in any order. Tap Job Done after each one.</p>' : ''}</div>`;
  }

  function podCard(j) {
    const pods = j.pods || (j.pod ? [j.pod] : []);
    if (!pods.length) return '';
    return `${U().sectionTitle('Proof of delivery')}<div class="card flush">${pods.map(p => `<div class="pod-row">
      ${F().isPlaceholderPod(p) ? `<span class="pod-thumb none">${U().icon('file-earmark-text')}</span>` : `<span class="pod-thumb"><img src="${esc(p.photo)}" alt="Delivery note photo"></span>`}
      <div class="pod-main"><div class="t-label" style="color:#000">${p.received_by ? `Received by ${esc(p.received_by)}` : 'Photo of the delivery note'}</div>
        <div class="t-caption">${F().isPlaceholderPod(p) ? 'No photo · ' : ''}${esc(U().time(p.time))}${p.added_by_admin ? ' · added by the office' : ''}</div></div>
    </div>`).join('')}</div>`;
  }

  function tripBody(ctx) {
    const v = F().tripView(ctx.params.id);
    const me = ctx.driver;
    if (!v || !me || v.job.driver_id !== me.id) return `<div class="screen-pad">${U().emptyState({ icon: 'signpost-split', text: 'This trip is not assigned to you.', action: 'Back to today', href: '#/driver/today' })}</div>`;
    const j = v.job;
    const open = ['Assigned', 'On Trip'].includes(j.status) && j.date === S().getRefDate();
    const delay = v.delays[0];
    let notes = '';
    if (j.status === 'Cancelled') notes += note('danger', 'x-circle-fill', `<b>Cancelled.</b> ${esc(j.cancel_reason || '')}`);
    if (delay && open) notes += note('warning', 'clock-history', `<b>Delay reported at ${esc(U().time(delay.reported_at))}:</b> ${esc(delay.reason)} (about ${esc(delay.estimated_minutes)} min). New end ${esc(delay.revised_end || v.endTime)}.`);
    notes += flagNote(v.flag);
    const facts = [];
    const calls = [];
    if (!v.isGoods) {
      facts.push(['Passengers', `${j.passenger_count || 0}${j.passenger_name ? ' · ' + j.passenger_name : ''}`]);
      if (v.isAirport && (j.flight_number || j.flight_datetime)) facts.push(['Flight', `${j.flight_number || ''}${j.flight_datetime ? ' · ' + U().time(j.flight_datetime) : ''}`.trim()]);
      if (j.contact_number) calls.push(contactRow('Contact', j.contact_number, j.contact_number, 'the contact'));
    }
    v.requesters.forEach(r => calls.push(contactRow(`Asked by · ${r.department}`, r.name, r.phone, r.name)));
    const contactCard = facts.length || calls.length ? `${U().sectionTitle(v.isGoods ? 'Contact' : 'Passengers')}<div class="card">${facts.length ? U().keyValue(facts) : ''}${calls.join('')}</div>` : '';
    const goods = v.isGoods && (j.goods_items || []).length ? `${U().sectionTitle('Goods')}<div class="card flush">${(j.goods_items || []).map(g => `<div class="goods-row"><span class="gr-name">${esc(g.material === 'Other' ? g.custom_material : g.material)}</span><span class="gr-qty num">${esc(g.quantity)} ${esc(g.unit)}${g.weight_kg ? ` · ${esc(U().kg(g.weight_kg))}` : ''}</span></div>`).join('')}
      ${j.total_weight_kg ? `<div class="goods-row total"><span class="gr-name">Total</span><span class="gr-qty num">${esc(U().kg(j.total_weight_kg))}</span></div>` : ''}</div>` : '';
    const phaseChip = j.driver_phase && j.status === 'On Trip' ? U().chip(j.driver_phase === 'Waiting' ? 'Waiting' : 'Returning', { tone: 'info' }) : '';
    return `<div class="screen-pad">
      ${j.priority === 'Emergency' && j.status !== 'Completed' ? `<div class="em-banner">${U().icon('exclamation-triangle-fill')}<div><b>Emergency trip</b><span>Go now. If you cannot, call the office at once.</span></div></div>` : ''}
      <div class="card ds-card">
        <div class="ds-top"><span class="nc-kind">${U().icon(v.icon)}<span>Trip · ${esc(j.trip_number)}</span></span><span class="nc-chips">${waitChip('trip', j.id)}${phaseChip}${U().chip(j.status)}</span></div>
        <div class="ds-title">${esc(v.cat ? v.cat.name : 'Trip')}</div>
        ${v.requesters.length ? `<div class="ds-route">${esc([...new Set(v.requesters.map(r => r.department))].join(' and '))}</div>` : ''}
        <div class="ds-when num">${esc(U().dayLabel(j.date))} · ${esc((j.planned_start || '').slice(11, 16))}–${esc(v.endTime)}${j.revised_end ? ' (new end)' : ''}${j.actual_start ? ` · started ${esc(j.actual_start.slice(11, 16))}` : ''}${j.actual_end ? ` · done ${esc(j.actual_end.slice(11, 16))}` : ''}</div>
        <div class="ds-route">${esc(v.start.name)} → ${esc(v.dest.name)}</div>
        ${vehicleLine(v.vehicle, v.vehicle ? v.vehicle.vehicle_type || '' : '')}
      </div>
      ${j.status === 'On Trip' ? shareBand('trip') + global.Breaks.arrivalCard(j.id) : ''}
      <div class="trip-notes">${global.Breaks.changeNotes(v)}${notes}</div>
      ${U().sectionTitle('Stops')}
      ${routeCard(v)}
      ${contactCard}
      ${goods}
      ${j.instructions ? `${U().sectionTitle('Instructions')}${U().card(`<p class="t-body" style="margin:0">${esc(j.instructions)}</p>`)}` : ''}
      ${podCard(j)}
      ${open ? `<div class="sec-actions">
        ${j.status === 'On Trip' && !v.changes.some(c => c.status === 'Waiting') ? U().btnSecondary('Request a change', { icon: 'signpost-split', attrs: { 'data-change': true } }) : ''}
        ${problemRow()}
        ${j.status === 'On Trip' && v.next && v.next.key !== 'finish' ? U().btnText('Finish trip now', { block: true, icon: 'flag', attrs: { 'data-finish-now': true } }) : ''}
      </div>` : ''}
    </div>${bigFor(v.next)}`;
  }

  global.App.route('/driver/trip/:id', {
    ...DRV, screen: 'D04', header: 'inner', parent: '#/driver/today',
    title: (ctx) => { const v = F().tripView(ctx.params.id); return v ? v.job.trip_number : 'Trip'; },
    render: (ctx) => tripBody(ctx),
    mount: (root, ctx) => {
      const id = ctx.params.id;
      root.addEventListener('click', (e) => {
        const pt = e.target.closest('[data-point]');
        if (pt) { once(() => tripAction(id, pt.getAttribute('data-point'), pt.getAttribute('data-step'))); return; }
        if (e.target.closest('[data-change]')) { once(async () => global.Breaks.openChange(id)); return; }
        if (e.target.closest('[data-delay]')) { once(async () => openDelay('trip', id)); return; }
        if (e.target.closest('[data-finish-now]')) { once(() => finishFlow(F().tripView(id))); return; }
        if (e.target.closest('[data-flag]')) once(async () => openFlag('trip', id));
      });
      global.Breaks.wireArrival(root);
      wireBig(() => once(() => tripAction(id)), root);
    }
  });

  global.Driver = { runAction, tripAction, openDelay, openFlag, dutyRow, startWithOdometer };
})(window);
