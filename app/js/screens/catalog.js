(function (global) {
  'use strict';

  // Component catalog (X02, #/catalog, presenter only). Every component in its states, filled with live seed data
  // (no invented names, places or times). The vehicle list re-renders when the admin changes a vehicle.
  const S = () => global.StorageService;
  const O = () => global.OpsService;
  const U = () => global.UI;
  const esc = (v) => global.UI.esc(v);

  const OPS_TONE = { success: 'success', warning: 'warning', danger: 'danger', info: 'info', primary: 'info' };
  const block = (label, inner) => `<div class="cat-block"><div class="cat-label">${esc(label)}</div>${inner}</div>`;
  const loc = (id) => S().getLocationName(id);
  const fullName = (u) => [u.first_name, u.last_name].filter(Boolean).join(' ');

  function swatches() {
    const t = [
      ['Primary', '#0040D3'], ['Pressed', '#0033A8'], ['Primary soft', '#E8EEFC'], ['Sky tint', '#E5F1FD'], ['Background', '#F5F7FB'], ['Border', '#D9DEE6'],
      ['Title', '#000000'], ['Body', '#2A2A2A'], ['Muted', '#7A7A7A'], ['Success', '#15803D'], ['Warning', '#B45309'], ['Danger', '#C4141C']
    ];
    return `<div class="cat-swatches">${t.map(([n, c]) => `<div class="swatch"><div class="sw" style="background:${c};${c === '#F5F7FB' || c === '#E5F1FD' || c === '#E8EEFC' ? 'box-shadow:inset 0 -1px 0 #E2E6ED' : ''}"></div><div class="sw-l">${esc(n)}<span>${c}</span></div></div>`).join('')}</div>`;
  }

  function typeScale() {
    return U().card(`<p class="t-title">Title 26 / 800</p><p class="t-section" style="margin-top:8px">Section 18 / 700</p>
      <p class="t-body" style="margin:6px 0">Body 15 / 400: short words, one main action per screen.</p>
      <p class="t-label" style="margin:0">Label 14 / 600</p><p class="t-caption" style="margin:4px 0 0">Caption 12 / 500</p>`);
  }

  function headers(ref) {
    const joshy = S().getById('users', 'USR-126');
    const unread = joshy ? global.FieldService.unreadCount(joshy.id) : 0;
    const home = joshy ? U().homeHeader({ hello: global.Screens.greeting(), name: joshy.first_name, sub: `Today, ${U().fullDate(ref)} · Driver`, bellCount: unread }) : '';
    return `<div class="stack-gap">
      <div class="demo-frame">${home}<div style="height:12px;background:var(--bg)"></div></div>
      <div class="demo-frame">${U().appHeader({ title: 'Trips', bellCount: unread })}</div>
      <div class="demo-frame">${U().appHeader({ title: 'Run details', back: true })}</div>
    </div>`;
  }

  function tabBars() {
    const tabs = global.App.ROLE_TABS;
    return `<div class="stack-gap">${Object.keys(tabs).map(role => `<div class="t-caption" style="margin-bottom:-4px">${esc(role)}</div>
      <div class="demo-frame">${U().tabBar(tabs[role].map((t, i) => ({ ...t, href: '#/catalog', active: i === 0 })))}</div>`).join('')}</div>`;
  }

  function buttons() {
    return `<div class="stack-gap">
      ${U().btnPrimary('Log in')}
      ${U().btnSecondary('Report a delay', { icon: 'clock-history' })}
      ${U().btnDanger('Cancel trip', { icon: 'x-circle' })}
      <div class="btn-row">${U().btnText('Not now')}${U().btnText('Reject', { danger: true })}</div>
      ${U().btnPrimary('Send request', { disabled: true })}
    </div>`;
  }

  function bigActions(ref) {
    const run = S().getById('dailyTransportRuns', 'RUN-0040');
    const job = S().peek('jobs').find(j => j.date === ref && j.status === 'On Trip');
    return `<div class="stack-gap">
      ${run ? U().bigAction('Start run', { icon: 'play-fill', sub: `${run.id} · ${run.planned_start}` }) : ''}
      ${job ? U().bigAction('Job Done', { icon: 'check2-circle', tone: 'success', sub: `${job.trip_number} · ${loc(job.end_location_id)}` }) : ''}
    </div>`;
  }

  function chipsBlock(ref, now) {
    const words = ['Assigned', 'On Trip', 'Completed', 'Cancelled', 'Pending', 'Approved', 'Rejected', 'Delayed', 'Emergency', 'Free', 'Not motorable', 'Expiring soon',
      'Change requested', 'Partly done', 'On hold', 'On break', 'To arrange', 'Booked'];
    const drivers = S().peek('driverProfiles').map(d => ({ d, st: O().getDriverStatusAt(d.id, ref, now) }));
    return `<div class="wrap-gap">${words.map(w => U().chip(w)).join('')}</div>
      <div class="t-caption" style="margin:12px 0 6px">Drivers now (${esc(now)}), live</div>
      <div class="wrap-gap">${drivers.map(x => `<span class="t-caption" style="color:var(--text)">${esc(S().getDriverName(x.d.id))}</span>${U().chip(x.st.label, { tone: OPS_TONE[x.st.tone] || '' })}`).join('')}</div>`;
  }

  function jobRows(ref) {
    const jobs = S().peek('jobs').filter(j => j.date === ref).sort((a, b) => String(a.planned_start).localeCompare(String(b.planned_start)));
    if (!jobs.length) return U().emptyState({ icon: 'calendar-check', text: 'No trips on this day.' });
    return U().card(jobs.map(j => U().listRow({
      time: U().time(j.planned_start), title: `${j.trip_number} · ${S().getTripTypeName(j.trip_type_id)}`,
      sub: `${loc(j.start_location_id)} → ${loc(j.end_location_id)} · ${S().getDriverName(j.driver_id)}`, chip: j.priority === 'Emergency' && !['Completed', 'Cancelled'].includes(j.status) ? 'Emergency' : j.status,
      href: '#/catalog', chevron: true
    })).join(''), { flush: true });
  }

  // Live: change a vehicle in the admin panel and this list re-renders within about a second.
  function vehicleRows(ref, now) {
    const vs = S().peek('vehicles');
    return U().card(vs.map(v => {
      const st = O().getVehicleStatusAt(v.id, ref, now);
      return U().listRow({
        lead: U().vehicleThumb(v), title: v.registration_number, sub: `${v.make} ${v.model} · ${v.status}`,
        chip: null, end: U().chip(st.label, { tone: OPS_TONE[st.tone] || '' }), attrs: { 'data-vehicle-row': v.id }, chevron: false
      });
    }).join(''), { flush: true });
  }

  function vehicleDetail() {
    const v = S().getById('vehicles', 'VEH-001');
    if (!v) return '';
    return U().card(`<div style="margin-bottom:14px">${U().vehicleThumb(v, { size: 'lg' })}</div>${U().keyValue([
      ['Plate', v.registration_number], ['Vehicle', `${v.make} ${v.model}`], ['Type', `${v.vehicle_type} · ${v.vehicle_class}`],
      ['Seats', v.passenger_capacity], ['Odometer', U().km(v.current_odometer)], ['Next service', v.next_service_date ? U().fullDate(v.next_service_date) : '—']
    ])}`);
  }

  function stats(ref, now) {
    const jobs = S().peek('jobs').filter(j => j.date === ref && j.status !== 'Cancelled');
    const runs = S().peek('dailyTransportRuns').filter(r => r.date === ref && r.status !== 'Cancelled');
    const onTrip = jobs.filter(j => j.status === 'On Trip').length + runs.filter(r => r.status === 'On Trip').length;
    const pending = S().peek('vehicleRequests').filter(r => r.status === 'Pending').length;
    const workshop = S().peek('vehicles').filter(v => v.status === 'Under Maintenance').length;
    return `<div class="stats">
      ${U().statTile({ value: jobs.length + runs.length, label: 'Trips and runs today', icon: 'signpost-split' })}
      ${U().statTile({ value: onTrip, label: `On the road at ${now}`, icon: 'geo-alt', tone: 'success' })}
      ${U().statTile({ value: pending, label: 'Requests pending', icon: 'hourglass-split', tone: 'warning' })}
      ${U().statTile({ value: workshop, label: 'Vehicles in workshop', icon: 'wrench', tone: 'danger' })}
    </div>`;
  }

  function stopItems(run) {
    const stops = S().peek('dailyTransportRunStops').filter(s => s.run_id === run.id).sort((a, b) => a.sequence - b.sequence);
    const firstOpen = stops.findIndex(s => s.status !== 'Reached');
    return stops.map((s, i) => ({
      title: loc(s.location_id),
      sub: [s.activity, s.pickup_count ? `${s.pickup_count} pick-up` : '', s.dropoff_count ? `${s.dropoff_count} drop` : ''].filter(Boolean).join(' · '),
      planned: s.planned_time, actual: s.actual_time,
      state: s.status === 'Reached' ? 'done' : (run.status === 'On Trip' && i === firstOpen ? 'current' : 'pending')
    }));
  }

  function timelines(ref) {
    const runs = S().peek('dailyTransportRuns').filter(r => r.date === ref).sort((a, b) => String(a.planned_start).localeCompare(String(b.planned_start)));
    const live = runs.find(r => r.status === 'On Trip') || runs.find(r => r.status === 'Completed');
    const next = S().getById('dailyTransportRuns', 'RUN-0040') || runs.find(r => r.status === 'Assigned');
    const one = (run) => {
      if (!run) return '';
      const items = stopItems(run);
      const done = items.filter(i => i.state === 'done').length;
      return U().card(`<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;margin-bottom:14px">
        <div><div class="t-label" style="color:#000">${esc(run.name)}</div><div class="t-caption">${esc(run.id)} · ${esc(S().getVehicleFullLabel(run.vehicle_id))}</div></div>${U().chip(run.status)}</div>
        ${U().timeline(items)}<div style="margin-top:16px">${U().progressBar(done, items.length, { label: `${done} of ${items.length} stops reached` })}</div>`);
    };
    return `<div class="stack-gap">${one(live)}${one(next)}</div>`;
  }

  // v1.1: the parts of requests and tasks. The task is a real one of the sample data.
  function requestParts() {
    const t = global.RequestService.tasksOfRequest('REQ-0026')[0];
    const view = t && { place: loc(t.location_id), activity_label: global.RequestService.ACTIVITIES[t.activity], description: t.description, outcome_label: global.RequestService.OUTCOMES[t.outcome], outcome_remark: t.outcome_remark };
    return `<div class="stack-gap"><div class="wrap-gap">${['Emergency', 'Fixed', 'Flexible'].map(p => U().priorityPill(p)).join('')}</div>
      ${view ? U().taskCard(view, { number: 1 }) : ''}${U().card(U().outcomePicker({ name: 'c_outcome' }))}</div>`;
  }

  function mapBlock() { return U().card('<div data-cat-map role="img" aria-label="Map with the trips on the road" style="height:200px;border-radius:12px;overflow:hidden"></div>'); }

  function avatars() {
    const ids = global.Presenter.PERSONAS.flatMap(g => g.ids);
    return `<div class="wrap-gap">${ids.map(id => S().getById('users', id)).filter(Boolean).map(u => U().avatar(fullName(u))).join('')}${(() => { const u = S().getById('users', 'USR-126'); return u ? U().avatar(fullName(u), { size: 'lg' }) : ''; })()}</div>`;
  }

  function forms(ref, now) {
    const st = S().peekSettings();
    const job = S().getById('jobs', 'JOB-0021');
    return U().card(`
      ${U().field({ label: 'Email', name: 'c_email', type: 'email', placeholder: 'name@company.com', icon: 'envelope', required: true })}
      ${U().field({ label: 'Email', name: 'c_email_err', type: 'email', value: 'name@company', required: true, error: 'Enter a valid email address.' })}
      ${U().field({ label: 'Password', name: 'c_pw', type: 'password', value: 'Demo@123', required: true })}
      ${U().select({ label: 'Vehicle class', name: 'c_class', options: st.vehicle_classes || [], placeholder: 'Choose', required: true })}
      <div class="btn-row" style="gap:12px"><div style="flex:1;min-width:0">${U().dateField({ label: 'Date', name: 'c_date', value: ref })}</div><div style="flex:1;min-width:0">${U().timeField({ label: 'Time', name: 'c_time', value: now })}</div></div>
      ${U().chips({ label: 'How late?', name: 'c_late', options: [{ value: 5, label: '5 min' }, { value: 10, label: '10 min' }, { value: 15, label: '15 min' }, { value: 30, label: '30 min' }], value: '10' })}
      ${U().chips({ label: 'Materials', name: 'c_mat', multi: true, options: (st.materials || []).slice(0, 5), value: (st.materials || []).slice(0, 1) })}
      ${U().stepper({ label: 'Passengers', name: 'c_pax', value: job ? job.passenger_count : 1, min: 1, max: 14 })}
      ${U().photoField({ label: 'Photo of the odometer', name: 'c_photo' })}
      ${U().textarea({ label: 'Note', name: 'c_note', placeholder: 'Anything the driver should know', max: 200, hint: 'Optional' })}
    `);
  }

  function segmentedBlock() {
    return `${U().segmented([{ value: 'today', label: 'Today' }, { value: 'tomorrow', label: 'Tomorrow' }, { value: 'later', label: 'Later' }], 'today', { name: 'cat' })}`;
  }

  function overlays() {
    return `<div class="stack-gap">
      ${U().btnSecondary('Bottom sheet', { icon: 'window-dock', attrs: { 'data-demo': 'sheet' } })}
      ${U().btnSecondary('Confirm sheet', { icon: 'question-circle', attrs: { 'data-demo': 'confirm' } })}
      ${U().btnSecondary('Toast', { icon: 'chat-square-text', attrs: { 'data-demo': 'toast' } })}
      ${U().btnSecondary('Simulated push', { icon: 'bell', attrs: { 'data-demo': 'push' } })}
      ${U().btnSecondary('Emergency alert', { icon: 'exclamation-triangle', attrs: { 'data-demo': 'emergency' } })}
    </div>`;
  }

  function pageStates() {
    return `<div class="stack-gap">
      ${U().card(U().emptyState({ icon: 'calendar-check', text: 'No trips today. New trips show up here as soon as they are assigned.', action: 'Open tomorrow', href: '#/catalog' }))}
      <div class="demo-frame">${U().offlineBar()}</div>
      <div class="demo-frame" style="height:68px;background:var(--bg)">${U().updatedPillHtml().replace('data-updated-pill', 'data-pill-sample')}</div>
    </div>`;
  }

  function render() {
    const ref = S().getRefDate();
    const now = S().getNowTime();
    return `<div class="screen-pad">
      <p class="t-caption" style="margin:0 0 4px">Design system from the designer's v0 login. Live seed data, ${esc(U().fullDate(ref))} ${esc(now)}.</p>
      ${block('Colours', swatches())}
      ${block('Type: Inter', typeScale())}
      ${block('Headers', headers(ref))}
      ${block('Tab bar per role', tabBars())}
      ${block('Buttons', buttons())}
      ${block('Driver main action', bigActions(ref))}
      ${block('Status chips', chipsBlock(ref, now))}
      ${block('Stat tiles', stats(ref, now))}
      ${block('List rows: trips today', jobRows(ref))}
      ${block('Vehicles: live from the admin panel', vehicleRows(ref, now))}
      ${block('Key-value and vehicle photo', vehicleDetail())}
      ${block('Timeline and progress', timelines(ref))}
      ${block('Priority, task and result', requestParts())}
      ${block('Live map', mapBlock())}
      ${block('Segmented', segmentedBlock())}
      ${block('Avatars', avatars())}
      ${block('Form controls', forms(ref, now))}
      ${block('Overlays', overlays())}
      ${block('Page states', pageStates())}
    </div>`;
  }

  function mount(root) {
    const box = root.querySelector('[data-cat-map]');
    const points = global.RequestService.livePositions().map(p => ({ id: p.job_id, lat: Number(p.latitude), lng: Number(p.longitude), tone: 'info', tag: (S().getById('vehicles', p.vehicle_id) || {}).registration_number || p.trip_number }));
    if (box && global.MapUI) { try { global.MapUI.create(box, { points }); } catch (e) { box.textContent = 'The map is not available.'; } }
    root.addEventListener('click', async e => {
      const b = e.target.closest('[data-demo]');
      if (!b) return;
      const ref = S().getRefDate();
      const now = S().getNowTime();
      const kind = b.dataset.demo;
      if (kind === 'sheet') {
        const s = U().sheet({
          title: 'Report a delay',
          body: `${U().chips({ label: 'How late?', name: 'sh_late', options: [{ value: 5, label: '5 min' }, { value: 10, label: '10 min' }, { value: 15, label: '15 min' }, { value: 30, label: '30 min' }] })}
                 ${U().textarea({ label: 'Note', name: 'sh_note', max: 200, rows: 3 })}`,
          actions: `${U().btnPrimary('Send', { attrs: { 'data-ok': true } })}`
        });
        s.el.querySelector('[data-ok]').addEventListener('click', () => { s.close(); U().toast('Catalog preview: nothing was sent'); });
      } else if (kind === 'confirm') {
        const run = S().getById('dailyTransportRuns', 'RUN-0040');
        const ok = await U().confirmSheet({ title: 'Start the run?', icon: 'play-fill', message: run ? `${run.name}. This is planned for ${run.planned_start}. Start now?` : 'Start now?', confirmLabel: 'Start' });
        U().toast(ok ? `Catalog preview: would start at ${now}` : 'Not started');
      } else if (kind === 'toast') {
        U().toast(`Started at ${now}`);
      } else if (kind === 'push') {
        const d = S().getAll('notificationDeliveries').sort((a, c) => String(c.time).localeCompare(String(a.time)))[0];
        if (d) U().pushBanner({ title: d.title, message: d.message, onTap: () => U().toast('Opens the related screen (S02)') });
        else U().toast('No message in the sample data.', { error: true });
      } else if (kind === 'emergency') {
        const j = S().peek('jobs').find(x => x.priority === 'Emergency');
        if (!j) { U().toast('No emergency trip in the sample data.', { error: true }); return; }
        U().emergencyAlert({
          title: `${j.trip_number}`,
          message: `${S().getTripTypeName(j.trip_type_id)} · ${loc(j.start_location_id)} → ${loc(j.end_location_id)} · ${U().dayLabel(j.date)} ${U().time(j.planned_start)} (catalog preview)`,
          onOpen: () => U().toast('Opens the trip (S03)')
        });
      }
    });
    root.addEventListener('segchange', e => U().toast(`${e.detail.value[0].toUpperCase()}${e.detail.value.slice(1)} selected`, { icon: 'check2' }));
    // Catalog fields are samples: typing in them must not hold back the live re-render.
    root.addEventListener('input', () => global.App.markFormDirty(false));
    root.addEventListener('change', () => global.App.markFormDirty(false));
  }

  global.Catalog = { render, mount };
})(window);
