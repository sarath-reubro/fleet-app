(function (global) {
  'use strict';

  // The driver's v1.1 sheets: D15 Request a change, D16 Break, D17 Where is the vehicle now, and the cards they put on Today
  // (break, vehicle kept away from base, "please bring it back"). The question at a stop ("You are at ... Mark reached?") is here too.
  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const RS = () => global.RequestService;
  const U = () => global.UI;
  const P = () => global.AppPlaces;
  const SC = () => global.Screens;
  const esc = (v) => global.UI.esc(v);
  const OFF = () => global.AppOffline;
  const loc = (id) => (id ? S().getLocationName(id) : '');
  const hm = (s) => String(s || '').slice(11, 16);
  const baseName = (v) => loc(v && v.base_site_id) || 'MSPV';
  const model = (v) => `${v.make} ${String(v.model || '').replace(/\s*\(.*\)$/, '')}`;

  function sheet(opts, okLabel, okIcon) {
    const s = U().sheet({ ...opts, actions: `${U().btnPrimary(okLabel, { icon: okIcon, attrs: { 'data-sheet-ok': true } })}${U().btnText('Not now', { block: true, attrs: { 'data-sheet-cancel': true } })}` });
    s.el.querySelector('[data-sheet-cancel]').addEventListener('click', () => s.close());
    s.ok = (fn) => s.el.querySelector('[data-sheet-ok]').addEventListener('click', fn);
    return s;
  }
  // "Another place" shows the place field under the choices.
  function otherPlace(root, choice, box) {
    const toggle = () => { root.querySelector(box).hidden = U().formValues(root)[choice] !== 'other'; };
    P().wire(root);
    root.addEventListener('change', toggle);
    toggle();
  }

  // ------------------------------------------------------------------ D16 Take a break
  function openBreak() {
    const o = F().breakOptions();
    if (!o) return;
    const first = o.vehicles[0];
    const s = sheet({
      title: 'Take a break',
      body: `<form novalidate data-break-form><div data-form-alert></div>
        ${U().chips({ label: 'Type', name: 'break_type', options: o.types, value: o.types[0], required: true })}
        ${U().radioCards({ label: 'Taking a vehicle?', name: 'vehicle_id', value: o.lastVehicle || '', options: [...o.vehicles.map(v => ({ value: v.id, label: `${v.registration_number} · ${model(v)}`, sub: v.id === o.lastVehicle && v === first ? 'The one you just used' : '' })), { value: '', label: 'No' }] })}
        ${U().radioCards({ label: 'Where?', name: 'where', value: o.home ? 'home' : 'other', options: [o.home && { value: 'home', label: o.home.name, sub: 'Your accommodation' }, { value: 'other', label: 'Another place' }] })}
        <div data-other-place>${P().field({ label: 'Place', name: 'location_id', required: true })}</div>
        <div class="map-later">${U().icon('geo-alt')}<span>Your location is not shared during a break.</span></div></form>`
    }, 'Start break', 'cup-hot');
    const form = s.el.querySelector('[data-break-form]');
    otherPlace(form, 'where', '[data-other-place]');
    s.ok(() => {
      const v = U().formValues(form);
      if (v.where === 'other' && !v.location_id) { SC().showErrors(form, { ok: false, field: 'location_id', error: 'Choose where you take the break.' }); return; }
      const res = F().startBreak({ break_type: v.break_type, vehicle_id: v.vehicle_id || null, location_id: v.where === 'home' ? o.home.id : v.location_id });
      SC().showErrors(form, res);
      if (!res.ok) return;
      s.close(true);
      U().toast(`On break since ${hm(res.break.started_at)}`);
      global.App.rerender();
    });
  }

  // ------------------------------------------------------------------ D17 End the break: where is the vehicle now?
  // next: { label, vehicleId, run } when the driver starts a trip or a run from here (one step). run() starts it.
  async function endBreak(next) {
    const me = F().myDriver();
    const b = me && RS().currentBreak(me.id);
    if (!b) return;
    const v = RS().breakVehicle(b);
    const label = next ? next.label : 'End break';
    const save = (input) => {
      const res = F().endBreak(input);
      if (!res.ok) return res;
      if (next) next.run(); else { U().toast(`Break ended at ${hm(res.break.ended_at)}`); global.App.rerender(); }
      return res;
    };
    if (!v || (next && next.vehicleId === v.id)) {
      const ok = await U().confirmSheet({ title: next ? 'End your break and start?' : 'End your break?', icon: 'cup-hot', confirmLabel: label,
        message: `On break since ${hm(b.started_at)} (${b.break_type}).${v ? ` You leave with ${v.registration_number}.` : ''}` });
      if (!ok) return;
      const res = save(v ? { vehicle_place: 'here' } : {});
      if (!res.ok) U().toast(res.error, { error: true });
      return;
    }
    const s = sheet({
      title: `Where is ${v.registration_number} now?`,
      body: `<form novalidate data-end-form><div data-form-alert></div>
        <p class="sh-msg">${esc(model(v))}. On break since ${esc(hm(b.started_at))}.</p>
        ${U().radioCards({ name: 'vehicle_place', value: '', options: [{ value: 'base', label: 'Back at base', sub: baseName(v) }, { value: 'here', label: `Still at ${loc(b.location_id)}`, sub: 'It stays with you' }, { value: 'other', label: 'Another place' }] })}
        <div data-other-place>${P().field({ label: 'Place', name: 'location_id', required: true })}</div></form>`
    }, label, next ? 'play-fill' : 'check-lg');
    const form = s.el.querySelector('[data-end-form]');
    otherPlace(form, 'vehicle_place', '[data-other-place]');
    s.ok(() => {
      const x = U().formValues(form);
      const res = save({ vehicle_place: x.vehicle_place || '', location_id: x.vehicle_place === 'other' ? x.location_id : null });
      SC().showErrors(form, res);
      if (res.ok) s.close(true);
    });
  }

  // ------------------------------------------------------------------ Cards on Today
  function bringBackCard(b) {
    const plate = b.vehicle.registration_number;
    const wait = OFF() && OFF().pendingFor('bringback', b.id).length ? OFF().chip() : '';
    if (b.status === "Can't now") return `<div class="card">${U().iconLine('info-circle', `You told the office at ${hm(b.answered_at)} that you can't bring ${plate} now: ${b.reason}`, 'muted')}${wait}
      <div class="card-btn">${U().btnSecondary(`It's back at ${b.to}`, { icon: 'check-lg', attrs: { 'data-bring-done': b.id } })}</div></div>`;
    if (b.status === 'On my way') {
      return `<div class="card info-card" data-bring="${esc(b.id)}"><div class="card-head"><div class="ic-title">On your way with ${esc(plate)}</div>${wait}</div>${U().iconLine('geo-alt', `Bring it to ${b.to}. You answered at ${hm(b.answered_at)}.`)}
        <div class="card-btn">${U().btnPrimary(`It's back at ${b.to}`, { icon: 'check-lg', attrs: { 'data-bring-done': b.id } })}</div></div>`;
    }
    return `<div class="card info-card alert" data-bring="${esc(b.id)}">
      <div class="ic-title bring-title">${U().icon('exclamation-triangle')}<span>Please bring ${esc(plate)} to ${esc(b.to)} now</span></div>
      ${U().iconLine('person', `${b.asked_by} asked at ${hm(b.asked_at)}`)}
      <div class="action-pair card-btn">${U().btnPrimary('On my way', { attrs: { 'data-bring-yes': b.id } })}${U().btnSecondary("Can't now", { attrs: { 'data-bring-no': b.id } })}</div></div>`;
  }

  function breakCard(b) {
    const v = RS().breakVehicle(b);
    const wait = OFF() && OFF().pendingFor('break', 'break').length ? OFF().chip() : '';
    return `<div class="card info-card" data-break-card><div class="card-head"><div class="ic-title">On break since ${esc(hm(b.started_at))}</div>${wait}</div>
      ${U().iconLine('cup-hot', `${b.break_type} · ${loc(b.location_id)}`)}
      ${v ? U().iconLine('truck', `${v.registration_number} is with you at ${loc((RS().custodyOf(v.id) || {}).location_id || b.location_id)}`) : ''}
      <div class="card-btn">${U().btnSecondary('End break', { icon: 'check-lg', attrs: { 'data-end-break': true } })}</div></div>`;
  }

  // Under the duty card: the office's ask first, then the break or the vehicle that is with the driver.
  function todayCards(t) {
    const held = t.custody.filter(c => !(t.onBreak && c.break_id === t.onBreak.id));
    return [...t.bringBack.map(bringBackCard), t.onBreak ? breakCard(t.onBreak) : '',
      held.length ? `<div class="card" data-custody>${held.map(c => U().iconLine('key', `${S().getById('vehicles', c.vehicle_id).registration_number} is with you at ${c.place}`)).join('')}</div>` : ''].join('');
  }
  const breakButton = (t) => (t.canBreak && !t.onBreak && F().breakOptions() ? `<div class="page-actions">${U().btnSecondary('Take a break', { icon: 'cup-hot', attrs: { 'data-take-break': true } })}</div>` : '');

  function openCantNow(id) {
    const s = sheet({ title: "Can't bring it now", body: `<div data-form-alert></div>${U().chips({ label: 'Why?', name: 'why', options: ['On my break', 'Too far away', 'Vehicle problem', 'Other'], required: true })}${U().textarea({ label: 'Tell the office more', name: 'more', max: 160, rows: 2, placeholder: 'For example: back at 11:30' })}` }, 'Tell the office', 'send');
    s.ok(() => {
      const v = U().formValues(s.el);
      const more = (v.more || '').trim();
      if (!v.why) { SC().showErrors(s.el, { ok: false, field: 'why', error: 'Choose why.' }); return; }
      if (v.why === 'Other' && more.length < 3) { SC().showErrors(s.el, { ok: false, field: 'more', error: 'Say why, so the office can plan.' }); return; }
      const res = F().answerBringBack(id, "Can't now", v.why === 'Other' ? more : [v.why, more].filter(Boolean).join(': '));
      if (!res.ok) { SC().showErrors(s.el, res); return; }
      s.close(true); U().toast('The office is told.'); global.App.rerender();
    });
  }

  function wireToday(root) {
    root.addEventListener('click', (e) => {
      const at = (sel) => { const el = e.target.closest(`[${sel}]`); return el && el.getAttribute(sel); };
      if (U().isSheetOpen()) return;
      if (at('data-take-break') !== null) { openBreak(); return; }
      if (at('data-end-break') !== null) { endBreak(); return; }
      if (at('data-bring-no')) { openCantNow(at('data-bring-no')); return; }
      const yes = at('data-bring-yes'); const back = at('data-bring-done');
      if (!yes && !back) return;
      const res = yes ? F().answerBringBack(yes, 'On my way', '') : F().bringBackDone(back);
      U().toast(res.ok ? (yes ? 'The office knows you are on your way.' : 'Thank you. The office is told.') : res.error, { error: !res.ok });
      global.App.rerender();
    });
  }

  // ------------------------------------------------------------------ D15 Request a change
  function whoAnswers(task) {
    const r = task && task.request_id ? S().getById('vehicleRequests', task.request_id) : null;
    if (!r || !r.requester_id) return 'Goes to the production manager.';
    const mins = Number(S().peekSettings().change_answer_minutes || 10);
    return `Goes to ${S().getUserFullName(r.requester_id)} (${RS().departmentName(r.department_id)}). If there is no answer in ${mins} minutes, the office decides.`;
  }

  function openCallOffice() {
    const h = F().helpContact() || {};
    const s = U().sheet({ title: 'No connection: call the office', body: `<p class="sh-msg">A change needs an answer, so it cannot wait on the phone.</p>${h.phone ? U().card(U().contactRow({ name: h.name, sub: h.role || 'Office', phone: h.phone, telHref: SC().telHref })) : ''}`, actions: U().btnSecondary('Close', { attrs: { 'data-close': true } }) });
    s.el.querySelector('[data-close]').addEventListener('click', () => s.close());
  }

  function openChange(jobId) {
    if (OFF() && OFF().isOffline()) { openCallOffice(); return; }
    const v = F().tripView(jobId);
    const open = v ? v.points.filter(p => p.kind === 'task' && !p.done && !p.on_hold) : [];
    if (!v) return;
    const cur = open[0] || null;
    const last = RS().pingsFor(jobId).pop();
    let place = null;
    const acts = Object.entries(RS().ACTIVITIES).map(([value, label]) => ({ value, label }));
    const s = sheet({
      title: 'Request a change',
      body: `<form novalidate data-change-form><div data-form-alert></div>
        ${U().radioCards({ label: 'What changes?', name: 'kind', value: cur ? 'move_task' : 'add_stop', required: true, options: [cur && { value: 'move_task', label: 'This task is at another place', sub: open.length === 1 ? `${cur.activity_label} at ${cur.name}` : 'The stop moves to a different place' }, { value: 'add_stop', label: 'Add a stop', sub: cur ? `After ${cur.name}` : 'One more place on this trip' }] })}
        ${open.length > 1 ? `<div data-which>${U().select({ label: 'Which stop?', name: 'task_id', value: cur.id, options: open.map(p => ({ value: p.id, label: `${p.name}: ${p.activity_label}` })) })}</div>` : ''}
        <div class="field" data-field="place"><span class="field-label">Place<span class="req" aria-hidden="true"> *</span></span>
          <button type="button" class="input place-trigger empty" data-change-place>${U().iconLine('search', 'Search, my location or a pin')}</button><div class="field-foot"><div></div></div></div>
        <div data-activity hidden>${U().select({ label: 'What happens there?', name: 'activity', value: 'collect', options: acts })}</div>
        ${U().textarea({ label: 'What to do', name: 'what_to_do', value: cur ? cur.description || '' : '', required: true, max: 200, rows: 2 })}
        ${U().textarea({ label: 'Note', name: 'note', max: 200, rows: 2, placeholder: 'Why? For example: the shop has it only at the main store' })}
        <p class="t-caption" data-who>${esc(whoAnswers(cur))}</p></form>`
    }, 'Send', 'send');
    const form = s.el.querySelector('[data-change-form]');
    const taskNow = () => open.find(p => p.id === U().formValues(form).task_id) || cur;
    let shown = cur ? cur.description || '' : '';
    form.addEventListener('change', (e) => {
      const x = U().formValues(form);
      const add = x.kind === 'add_stop';
      form.querySelector('[data-activity]').hidden = !add;
      if (['kind', 'task_id'].includes(e.target.name)) {
        // The suggested text follows the stop until the driver writes something else.
        const box = form.querySelector('[name=what_to_do]');
        if (box.value === shown) { shown = add ? '' : (taskNow() || {}).description || ''; box.value = shown; }
      }
      form.querySelector('[data-who]').textContent = whoAnswers(taskNow());
    });
    form.querySelector('[data-change-place]').addEventListener('click', async () => {
      const got = await P().pick({ title: 'Choose the place', commit: 'draft', near: (taskNow() || {}).location_id || v.job.start_location_id, current: last || null });
      if (!got) return;
      place = got;
      const btn = form.querySelector('[data-change-place]');
      btn.classList.remove('empty');
      btn.innerHTML = U().iconLine('geo-alt-fill', got.location_id ? loc(got.location_id) : got.new_place.name);
      U().setFieldError(form, 'place', '');
    });
    s.ok(() => {
      const x = U().formValues(form);
      const t = taskNow();
      const res = F().askChange(jobId, { kind: x.kind, task_id: t ? t.id : null, ...(place || {}), activity: x.activity, what_to_do: x.what_to_do, note: x.note });
      SC().showErrors(form, res);
      if (!res.ok) { if (res.offline) { s.close(); openCallOffice(); } return; }
      s.close(true);
      U().toast('Sent. Carry on; you get the answer here.');
      global.App.rerender();
    });
  }

  // What happened to the driver's changes on this trip: the one that waits, or the last answer.
  function changeNotes(v) {
    const c = v.changes[v.changes.length - 1];
    if (!c) return '';
    const place = c.location_id ? loc(c.location_id) : (c.new_place || {}).name;
    const what = c.kind === 'add_stop' ? `new stop at ${place}` : `the stop moves to ${place}`;
    const line = (tone, ic, html) => `<div class="note-card ${tone}" data-change-note="${esc(c.status)}">${U().icon(ic)}<span>${html}</span></div>`;
    if (c.status === 'Waiting') {
      const who = RS().changeDeciders(c);
      const wait = !who.requester ? 'Waiting for the office.' : who.planners ? 'The office decides now.' : `Waiting for ${S().getUserFullName(c.requester_user_id)} until ${hm(c.escalate_at)}.`;
      return line('warning', 'hourglass-split', `<b>${esc(wait)}</b> You asked: ${esc(what)}. You can go on with other stops.`);
    }
    if (v.job.status !== 'On Trip') return '';
    if (c.status === 'Approved') return line('success', 'check-circle-fill', `<b>Approved at ${esc(hm(c.decided_at))}:</b> ${esc(what)}.`);
    return line('danger', 'x-circle-fill', `<b>Not approved</b> (${esc(c.decided_by)}, ${esc(hm(c.decided_at))}): ${esc(c.reject_reason)}. Carry on as planned.`);
  }

  // ------------------------------------------------------------------ "You are at ... Mark reached?" (spec 9)
  // Worked out from the last position of the trip whenever the screen is drawn. Nothing is saved until the driver taps Yes.
  const NO_KEY = 'fdms11_app_arrival_no:' + ((global.AppAuth && global.AppAuth.slot) || 'main');
  const saidNo = () => { try { return JSON.parse(global.sessionStorage.getItem(NO_KEY) || '[]') || []; } catch (e) { return []; } };
  function arrival(jobId) {
    const p = RS().pingsFor(jobId).pop();
    const ask = p ? RS().arrivalPrompt(jobId, Number(p.latitude), Number(p.longitude)) : null;
    if (!ask || !ask.task_id) return null;
    const key = `${ask.task_id}|${ask.location_id}`;
    return saidNo().includes(key) ? null : { ...ask, key };
  }
  function arrivalCard(jobId) {
    const a = arrival(jobId);
    if (!a) return '';
    return `<div class="card arrive-card" data-arrival="${esc(a.key)}"><div class="arrive-text"><span class="ct-icon">${U().icon('geo-alt')}</span><b>${esc(a.text)}</b></div>
      <div class="action-pair">${U().btnPrimary('Yes', { attrs: { 'data-arrive-yes': a.task_id } })}${U().btnSecondary('Not yet', { attrs: { 'data-arrive-no': a.key } })}</div></div>`;
  }
  function wireArrival(root) {
    root.addEventListener('click', (e) => {
      const yes = e.target.closest('[data-arrive-yes]'); const no = e.target.closest('[data-arrive-no]');
      if (!yes && !no) return;
      e.preventDefault();
      if (no) global.sessionStorage.setItem(NO_KEY, JSON.stringify([...saidNo(), no.dataset.arriveNo].slice(-50)));
      else {
        const res = F().reachTask(yes.dataset.arriveYes, { gps: true });
        U().toast(res.ok ? `Reached ${res.name || ''} at ${res.time || S().getNowTime()}` : res.error, { error: !res.ok });
      }
      global.App.rerender();
    });
  }

  global.Breaks = { openBreak, endBreak, todayCards, breakButton, wireToday, openChange, changeNotes, arrivalCard, wireArrival };
})(window);
