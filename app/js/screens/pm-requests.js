(function (global) {
  'use strict';

  // Requests for the production manager: the list (P05), one request (P06) and planning it (P06b).
  const S = () => global.StorageService;
  const V = () => global.ValidationService;
  const U = () => global.UI;
  const F = () => global.FieldService;
  const RS = () => global.RequestService;
  const A = () => global.App;
  const P = () => global.PMScreens;
  const esc = value => U().esc(value);
  const roles = ['Production Manager'];
  const loc = id => (id ? S().getLocationName(id) : '');
  const allowed = perm => F().can(perm);
  const depName = id => RS().departmentName(id);
  const who = r => S().getUserFullName(r.requester_id);
  const isGoods = r => (S().getById('tripTypes', r.trip_type_id) || {}).classification === 'Goods';
  const typeName = id => (S().getById('vehicleTypes', id) || {}).name || '';
  const listText = names => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
  const when = (date, time) => `${V().formatDayShort(date)} ${time}`;
  const asked = r => (r.status === 'Change requested' && r.change_request && r.change_request.tasks && r.change_request.tasks.length ? r.change_request.tasks : RS().tasksOfRequest(r.id).filter(t => t.status !== 'Cancelled'));
  const km = n => (n ? `${n} km away` : 'the same place');

  // ---------------------------------------------------------------- P05
  function requestCard(r, user) {
    const mine = r.requester_id === user.id;
    const cat = S().getById('tripTypes', r.trip_type_id);
    const job = r.linked_job_id && S().getById('jobs', r.linked_job_id);
    const open = ['Pending', 'Change requested'].includes(r.status);
    return U().infoCard({
      id: r.request_number, href: `#/pm/request/${r.id}`, attrs: { 'data-request-row': r.id },
      pills: U().priorityPill(r.priority) + U().chip(r.status), title: global.Requests.whenWords(r),
      action: open && !mine ? 'Review' : '',
      lines: [
        ['person', `${mine ? 'You' : who(r)} · ${depName(r.department_id)}`],
        [global.Requests.catIcon(cat), [cat && cat.name, asked(r).map(t => loc(t.location_id)).filter(Boolean).join(' → ')].filter(Boolean).join(' · ')],
        r.vehicle_type_id && ['truck', `${typeName(r.vehicle_type_id)}${r.outside_self_arrange ? `, ${depName(r.department_id)} arranges it` : ''}`],
        job && !open && ['signpost-split', job.trip_number || job.job_number, 'muted'],
        r.status === 'Change requested' && ['pencil-square', RS().changeLines(r).join('; '), 'warn'],
        open && mine && ['hourglass-split', 'Waiting for another approver', 'warn']
      ]
    });
  }

  const PRIORITIES = ['Emergency', 'Fixed', 'Flexible'];
  const priorityOf = r => (['Emergency', 'Flexible'].includes(r.priority) ? r.priority : 'Fixed');

  function hrefWith(ctx, patch) {
    const q = new URLSearchParams(ctx.query);
    Object.entries(patch).forEach(([k, v]) => { if (v) q.set(k, v); else q.delete(k); });
    const text = q.toString();
    return `#/pm/requests${text ? '?' + text : ''}`;
  }

  A().route('/pm/requests', {
    roles, perm: ['approve_requests', 'request_vehicle'], title: 'Requests', screen: 'P05', tab: 'requests', header: 'tab',
    render: ctx => {
      const approve = allowed('approve_requests');
      const mine = allowed('request_vehicle');
      const seg = mine && (!approve || ctx.query.get('seg') === 'mine') ? 'mine' : ctx.query.get('seg') === 'decided' ? 'decided' : 'approve';
      const open = approve ? F().pmOpenRequests() : [];
      const segs = [approve && { value: 'approve', label: `To plan (${open.length})` }, mine && { value: 'mine', label: 'Mine' }, approve && { value: 'decided', label: 'Decided' }].filter(Boolean);
      let body;
      if (seg === 'mine') body = global.Requests.myRequestsContent(ctx, '#/pm/requests?seg=mine&status=');
      else {
        const all = seg === 'approve' ? open : S().peek('vehicleRequests').filter(r => !['Pending', 'Change requested'].includes(r.status))
          .sort((a, b) => String(b.planned_at || b.requested_start).localeCompare(String(a.planned_at || a.requested_start)));
        const dep = ctx.query.get('dep') || '';
        const pri = PRIORITIES.includes(ctx.query.get('pri')) ? ctx.query.get('pri') : '';
        const state = ctx.query.get('state') || '';
        const inDep = all.filter(r => !dep || r.department_id === dep);
        const inPri = inDep.filter(r => !pri || priorityOf(r) === pri);
        const states = [...new Set(inPri.map(r => r.status))];
        const rows = inPri.filter(r => !state || r.status === state);
        const count = (list, fn) => list.filter(fn).length;
        body = `${P().departmentFilter([...new Set(all.map(r => r.department_id))], dep)}
          <div class="filter-block">${P().chipRow([{ label: 'All', n: inDep.length, on: !pri, href: hrefWith(ctx, { pri: '' }) },
            ...PRIORITIES.filter(p => count(inDep, r => priorityOf(r) === p) || p === pri).map(p => ({ label: p, n: count(inDep, r => priorityOf(r) === p), on: p === pri, href: hrefWith(ctx, { pri: p === pri ? '' : p }) }))])}
          ${states.length > 1 || state ? P().chipRow([{ label: 'Every state', on: !state, href: hrefWith(ctx, { state: '' }) }, ...[...new Set([...states, state].filter(Boolean))].map(s => ({ label: s, n: count(inPri, r => r.status === s), on: s === state, href: hrefWith(ctx, { state: s === state ? '' : s }) }))]) : ''}</div>
          ${rows.length ? `<div class="stack">${rows.map(r => requestCard(r, ctx.user)).join('')}</div>` : U().card(U().emptyState({ icon: 'inbox', text: dep || pri || state ? 'No requests match these filters.' : seg === 'approve' ? 'No requests to plan.' : 'No decided requests yet.' }))}`;
      }
      return `<div class="screen-pad pm-screen">
        ${segs.length > 1 ? U().segmented(segs, seg, { name: 'pm-requests', hrefFor: v => '#/pm/requests?seg=' + v }) : ''}
        ${U().splitView(body, 'Request details', 'Select a request.')}
      </div>`;
    },
    mount: (root, ctx) => {
      A().mountDetails(root, ctx, 'a[href^="#/pm/request/"], a[href^="#/requests/"]');
      root.querySelector('[name="dep"]')?.addEventListener('change', e => A().go(hrefWith(ctx, { dep: e.target.value })));
    }
  });

  // ---------------------------------------------------------------- P06
  const nearCard = ({ id, top, title, line, button }) => `<div class="card" data-near="${esc(id)}"><div class="ic-top"><span class="ic-id num">${esc(top)}</span></div>
    <div class="ic-title">${esc(title)}</div>${U().iconLine('geo-alt', line)}<div class="card-btn">${button}</div></div>`;

  function goodsText(items) { return P().formatWeight(items); }

  // The changes that keepPlan cannot take over: the plan itself has to be made again.
  function mustPlanAgain(r) {
    const c = (r.change_request && r.change_request.changes) || {};
    return c.tasks ? 'The stops changed, so this needs a new plan.' : c.goods_items ? 'The load changed, so this needs a new plan.' : c.vehicle_type_id !== undefined ? 'The vehicle type changed, so this needs a new plan.' : '';
  }

  function requestDetail(ctx) {
    const r = S().getById('vehicleRequests', ctx.params.id);
    if (!r) return `<div class="screen-pad">${U().emptyState({ icon: 'search', text: 'This request was not found.', action: 'Requests', href: '#/pm/requests' })}</div>`;
    const actor = RS().actorUser(ctx.user.id);
    const mine = r.requester_id === ctx.user.id;
    const pending = r.status === 'Pending' && !r.linked_job_id;
    const changed = r.status === 'Change requested';
    const user = S().getById('users', r.requester_id) || {};
    const cat = S().getById('tripTypes', r.trip_type_id);
    const near = pending && !mine ? RS().canGoWith(r.id) : { trips: [], requests: [] };
    const others = near.requests.filter(x => (S().getById('vehicleRequests', x.request_id) || {}).requester_id !== ctx.user.id);
    const trips = RS().tripsOfRequest(r);
    const history = RS().requestTimeline(r.id);
    const again = changed ? mustPlanAgain(r) : '';
    const [, word, time] = global.Requests.whenWords(r).match(/^(Needed by|Requested|Planned) (.*)$/) || ['', 'Time', global.Requests.whenWords(r)];
    const stops = asked(r);
    const lines = [
      ['geo-alt', `Starts at ${loc(r.start_location_id || r.pickup_location_id)}`], [isGoods(r) ? 'box-seam' : 'people', isGoods(r) ? goodsText(r.goods_items) : [`${r.passengers || 1} passenger${Number(r.passengers || 1) === 1 ? '' : 's'}`, r.passenger_names].filter(Boolean).join(' · ')],
      ['airplane', [r.flight_number, r.flight_time].filter(Boolean).join(' at ')], ['truck', typeName(r.vehicle_type_id)],
      ['arrow-return-left', r.return_needed ? `Return${r.return_time ? `, back by ${r.return_time}` : ' needed'}` : ''], ['chat-left-text', r.purpose], ['sticky', r.instructions && r.instructions !== r.purpose ? r.instructions : ''],
      ['person-badge', r.guest_details], ['paperclip', r.attachment && (typeof r.attachment === 'object' ? r.attachment.name : r.attachment)], ['arrow-repeat', r.copied_from_request_id ? `Again for ${r.copied_from_request_id}` : '', 'muted'],
      ['chat-square-text', r.approval_remarks, 'muted']
    ];
    return `<div class="screen-pad pm-screen${!mine && (pending || changed) ? ' has-pair' : ''}">
      ${U().card(`${U().contactRow({ name: mine ? `${who(r)} (you)` : who(r), sub: `${user.role || ''} · ${depName(r.department_id)}`, phone: mine ? '' : user.phone, telHref: global.Screens.telHref })}
        <div class="line-top"><div class="card-head"><span class="ic-pills">${U().priorityPill(r.priority)}${U().chip(r.status)}</span></div>
        <div class="cr-label">${esc(word)}</div><div class="big-when">${esc(time)}</div>${U().iconLine(global.Requests.catIcon(cat), cat ? cat.name : 'Request')}
        ${r.priority === 'Flexible' && r.window_from ? U().iconLine('hourglass', `Any time from ${global.Requests.fmtWhen(r.window_from)}`) : ''}${lines.map(l => U().iconLine(...l)).join('')}</div>`)}
      ${pending && mine ? `<div class="note-card warning">${U().icon('hourglass-split')}<span><b>Waiting for another approver.</b> You asked for this one, so the other production manager plans it.</span></div>` : ''}
      ${r.outside_self_arrange && pending ? `<div class="band">${U().icon('truck')}<span>${esc(depName(r.department_id))} asks to arrange the ${esc((typeName(r.vehicle_type_id) || 'vehicle').toLowerCase())} itself.</span></div>` : ''}
      ${r.status === 'Rejected' ? `<div class="note-card danger">${U().icon('x-circle-fill')}<span><b>Not approved.</b> ${esc(r.rejection_reason || '')}</span></div>` : ''}
      ${r.status === 'Cancelled' ? `<div class="note-card danger">${U().icon('x-circle-fill')}<span><b>Cancelled${r.cancelled_by ? ` by ${esc(r.cancelled_by)}` : ''}.</b> ${esc(r.cancel_reason || '')}</span></div>` : ''}
      ${changed ? U().card(`<h2 class="card-title">What changed</h2>${RS().changeLines(r).map(t => U().iconLine('pencil-square', t)).join('')}${again ? U().iconLine('info-circle', again, 'warn') : ''}`) : ''}
      ${trips.length ? U().card(trips.map(j => U().listRow({ title: j.trip_number || j.job_number, sub: [V().formatDayShort(j.date), j.driver_id && S().getDriverName(j.driver_id)].filter(Boolean).join(' · '), chip: j.status, href: `#/pm/trip/${j.id}` })).join(''), { flush: true }) : ''}
      ${U().sectionTitle(changed && r.change_request.tasks ? 'Asked stops' : stops.length > 1 ? 'Stops' : 'Stop')}
      <div class="stack">${stops.map((t, i) => U().taskCard({ ...RS().taskView({ ...t, request_id: r.id }, actor), moved_from: t.moved_from_location_id ? loc(t.moved_from_location_id) : '' }, { number: i + 1, telHref: global.Screens.telHref })).join('') || U().card(U().iconLine('geo-alt', loc(r.drop_location_id)))}</div>
      ${near.trips.length || others.length ? `${U().sectionTitle('Can go with')}<p class="t-caption">Within ${esc(String(near.nearby_km))} km and inside the time asked for.</p>
        <div class="stack">${near.trips.map(t => nearCard({ id: t.job_id, top: `${t.trip_number} · ${t.driver}`, title: `${t.time.replace('–', ' to ')}`, line: `${t.place}, ${km(t.km)}. ${t.extra_km ? `Adds about ${t.extra_km} km` : 'No extra distance'}.`, button: U().btnSecondary('Add to this trip', { icon: 'plus-lg', attrs: { 'data-pm-join-trip': t.job_id } }) })).join('')}
        ${others.map(x => { const o = S().getById('vehicleRequests', x.request_id); return nearCard({ id: x.request_id, top: `${x.request_id} · ${x.department}`, title: global.Requests.whenWords(o), line: `${x.place}, ${km(x.km)}`, button: U().btnSecondary('Combine', { icon: 'union', attrs: { 'data-pm-combine': x.request_id } }) }); }).join('')}</div>` : ''}
      ${history.length ? U().sectionTitle('History') + U().card(U().timeline(history.map(e => ({ title: e.event, sub: [e.by, String(e.time).slice(0, 10) !== S().getRefDate() && V().formatDayShort(String(e.time).slice(0, 10))].filter(Boolean).join(' · '), planned: e.time, state: 'done' })))) : ''}
      ${mine && allowed('request_vehicle') ? `<a class="btn btn-secondary btn-block" href="#/requests/${esc(r.id)}">Open in My requests</a>` : ''}
      ${pending && !mine ? U().actionPair(U().btnDangerOutline('Reject', { attrs: { 'data-pm-reject': true } }), U().btnPrimary('Approve', { attrs: { 'data-pm-approve': true } })) : ''}
      ${changed && !mine ? (again ? `<div class="big-action-bar" data-big-action>${U().btnPrimary('Plan again', { attrs: { 'data-pm-again': true } })}</div>` : U().actionPair(U().btnSecondary('Plan again', { attrs: { 'data-pm-again': true } }), U().btnPrimary('Keep the plan', { attrs: { 'data-pm-keep': true } }))) : ''}
    </div>`;
  }

  // ---------------------------------------------------------------- P06b
  const TRIP_STATES = ['Assigned', 'Unassigned', 'Planned', 'Pending Assignment'];

  function planSheet(r, { outcome, jobId = '', join = [] } = {}) {
    const user = F().me();
    const near = RS().canGoWith(r.id);
    const pending = F().pmOpenRequests().filter(x => x.id !== r.id && x.status === 'Pending' && x.requester_id !== user.id);
    const nearIds = near.requests.map(x => x.request_id);
    pending.sort((a, b) => (nearIds.includes(a.id) ? 0 : 1) - (nearIds.includes(b.id) ? 0 : 1));
    const type = r.vehicle_type_id ? S().getById('vehicleTypes', r.vehicle_type_id) : null;
    const owned = !type || (!type.outside_only && S().peek('vehicles').some(v => v.vehicle_type_id === type.id && v.status === 'Active'));
    const head = !!r.outside_self_arrange;
    const cat = S().getById('tripTypes', r.trip_type_id) || {};
    const arrangers = F().pmArrangers();
    const form = {
      outcome: outcome || (head ? 'head' : owned ? 'new' : 'outside'), join: new Set(join.length ? join : nearIds.filter(id => pending.some(p => p.id === id))), jobId,
      date: (r.requested_start || '').slice(0, 10), start_time: (r.requested_start || '').slice(11, 16), end_time: (r.requested_end || '').slice(11, 16),
      passengers: r.passengers || 1, vehicleId: '', driverId: '', flightNumber: r.flight_number || '', flightTime: r.flight_time || '', remarks: '',
      typeId: r.vehicle_type_id || '', arrangerId: arrangers.some(u => u.id === user.id) ? user.id : (arrangers[0] || {}).id || '', note: ''
    };
    const s = U().sheet({
      title: `Approve ${r.request_number}`,
      body: `<p class="sh-msg">${esc([who(r), depName(r.department_id), cat.name, global.Requests.whenWords(r)].filter(Boolean).join(' · '))}</p>
        <div class="field" data-field="outcome"><div class="radio-cards outcome-grid" role="radiogroup" aria-label="How">${[
          head && ['head', `${depName(r.department_id)} arranges it`, `${who(r)} books the ${typeName(r.vehicle_type_id).toLowerCase() || 'vehicle'}`],
          ['new', 'New trip', 'A company vehicle'],
          ['add', 'Add to a trip', near.trips.length ? `${near.trips.length} trip${near.trips.length > 1 ? 's' : ''} close by` : 'A trip already planned'],
          ['combine', 'Combine', nearIds.length ? `${nearIds.length} request${nearIds.length > 1 ? 's' : ''} close by` : 'With other requests'],
          ['outside', 'Outside vehicle', owned ? 'Type, arranger and note' : 'The company has none of this type']
        ].filter(Boolean).map(([value, label, sub]) => `<label class="radio-card${value === 'head' ? ' wide' : ''}"><input type="radio" name="outcome" value="${value}"${value === form.outcome ? ' checked' : ''}><span class="rc-main"><span class="rc-label">${esc(label)}</span><span class="rc-sub">${esc(sub)}</span></span></label>`).join('')}</div></div>
        <div data-plan-form></div><div data-plan-picks></div><div data-plan-end></div>`,
      actions: `${P().errorBox}${U().btnPrimary('Approve', { attrs: { 'data-pm-submit': true } })}`
    });
    s.el.classList.add('sheet-full');
    const box = name => s.el.querySelector(`[data-plan-${name}]`);
    let options = null;
    const ids = () => (form.outcome === 'combine' ? [r.id, ...pending.filter(p => form.join.has(p.id)).map(p => p.id)] : [r.id]);
    const requests = () => ids().map(id => S().getById('vehicleRequests', id));
    const goods = () => requests().some(isGoods);
    const start = () => (form.date && form.start_time ? `${form.date}T${form.start_time}` : '');
    const end = () => (form.date && form.end_time ? `${form.end_time <= form.start_time && form.end_time !== form.start_time ? V().addDaysToDate(form.date, 1) : form.date}T${form.end_time}` : '');
    const tripList = () => {
      const near2 = near.trips.map(t => t.job_id);
      return S().peek('jobs').filter(j => TRIP_STATES.includes(j.status) && j.vehicle_mode !== 'outside' && (j.date === form.date || near2.includes(j.id)))
        .sort((a, b) => (near2.includes(a.id) ? 0 : 1) - (near2.includes(b.id) ? 0 : 1) || String(a.planned_start).localeCompare(String(b.planned_start)));
    };

    const timeFields = label => `${U().dateField({ label: 'Date', name: 'date', value: form.date, required: true })}
      <div class="btn-row">${U().timeField({ label, name: 'start_time', value: form.start_time, required: true })}${U().timeField({ label: 'Expected end', name: 'end_time', value: form.end_time, required: true })}</div>
      ${r.priority === 'Flexible' && r.window_from ? `<p class="sec-note">Flexible: ${esc(global.Requests.fmtWhen(r.window_from))} to ${esc(global.Requests.fmtWhen(r.needed_by))}.</p>` : ''}`;

    // The questions of the chosen outcome. Drawn again only when the outcome changes, so nothing typed is lost.
    function drawForm() {
      const o = form.outcome;
      const airport = /airport/i.test(cat.name || '');
      box('form').innerHTML = o === 'new' || o === 'combine' ? `
        ${o === 'combine' ? `<div class="field" data-field="join"><div class="field-label">Take along</div>${pending.length ? pending.map(p => { const n = near.requests.find(x => x.request_id === p.id); return `<label class="tick-row tick-card"><input type="checkbox" name="join" value="${esc(p.id)}"${form.join.has(p.id) ? ' checked' : ''}><span class="tick">${U().icon('check-lg')}</span><span class="rc-main"><span class="rc-label">${esc(`${p.request_number} · ${depName(p.department_id)}`)}</span><span class="rc-sub">${esc([global.Requests.whenWords(p), n && km(n.km)].filter(Boolean).join(' · '))}</span></span></label>`; }).join('') : '<p class="t-caption">No other requests are waiting.</p>'}</div>` : ''}
        ${timeFields('Planned start')}
        ${o === 'new' && !isGoods(r) ? U().field({ name: 'passengers', label: 'Passengers', type: 'number', inputmode: 'numeric', value: form.passengers, required: true }) : ''}
        ${o === 'new' && airport ? `<div class="btn-row">${U().field({ name: 'flightNumber', label: 'Flight number', value: form.flightNumber })}${U().timeField({ name: 'flightTime', label: 'Flight time', value: form.flightTime })}</div>` : ''}`
        : o === 'add' ? (tripList().length ? U().radioCards({ label: 'Trip', name: 'jobId', value: form.jobId, options: tripList().map(j => ({ value: j.id, label: `${j.trip_number || j.job_number} · ${j.driver_id ? S().getDriverName(j.driver_id) : 'No driver yet'}`, sub: [`${V().formatDayShort(j.date)} ${U().time(j.planned_start)}–${U().time(j.revised_end || j.expected_end)}`, loc(j.end_location_id), near.trips.some(t => t.job_id === j.id) && 'close by'].filter(Boolean).join(' · ') })) }) : U().card(U().emptyState({ icon: 'signpost-split', text: `No planned trips on ${V().formatDayShort(form.date)}.` })))
        : o === 'outside' ? `${owned ? '' : `<div class="note-card info">${U().icon('info-circle')}<span>This will be an outside vehicle. The company has none of this type.</span></div>`}
          ${U().select({ label: 'Vehicle type', name: 'typeId', value: form.typeId, placeholder: 'Choose a type', required: true, options: S().peek('vehicleTypes').filter(t => t.status !== 'Inactive').map(t => ({ value: t.id, label: t.name })) })}
          ${U().select({ label: 'Who arranges it?', name: 'arrangerId', value: form.arrangerId, required: true, options: arrangers.map(u => ({ value: u.id, label: `${S().getUserFullName(u.id)}${u.department_id ? ` (${depName(u.department_id)})` : u.id === user.id ? ' (you)' : ''}` })) })}
          ${timeFields('Start')}${U().textarea({ name: 'note', label: 'Note for the arranger', rows: 2, max: 200, value: form.note, placeholder: 'For example: needs a side loader' })}`
        : '';
      draw();
    }

    function sentence() {
      const o = form.outcome;
      const deps = [...new Set(requests().map(x => depName(x.department_id)))];
      if (o === 'head') return `${who(r)} books the ${typeName(r.vehicle_type_id).toLowerCase() || 'vehicle'} for ${global.Requests.fmtWhen(r.fixed_at || r.requested_start)} and enters the supplier, the number and the driver.`;
      if (o === 'outside') {
        const u = arrangers.find(x => x.id === form.arrangerId);
        return form.typeId && u && start() ? `${S().getUserFullName(u.id)} arranges a ${typeName(form.typeId).toLowerCase()} for ${when(form.date, form.start_time)}.` : '';
      }
      if (o === 'add') return '';
      const v = S().getById('vehicles', form.vehicleId);
      return v && form.driverId && start() && end() ? `${S().getDriverName(form.driverId)} drives ${v.registration_number} on ${when(form.date, form.start_time)} to ${form.end_time} for ${listText(deps)}.` : '';
    }

    // Everything worked out from the answers: vehicles and drivers, the driver's day, the stops with times, the warnings.
    function draw() {
      const o = form.outcome;
      P().resultError(s.el);
      let picks = '';
      const extra = [];
      let ready = true;
      if (o === 'new' || o === 'combine') {
        const list = requests();
        const query = { start: start(), end: end(), passengers: form.passengers, vehicleId: form.vehicleId, driverId: form.driverId };
        if (query.start && query.end) {
          options = F().pmApprovalOptions(list, query);
          if (!options.vehicles.find(v => v.vehicle.id === form.vehicleId)?.selectable) form.vehicleId = '';
          options = F().pmApprovalOptions(list, { ...query, vehicleId: form.vehicleId });
          if (!options.drivers.find(d => d.driver.id === form.driverId)?.selectable) form.driverId = '';
          const kind = goods() ? 'Goods' : 'Passenger';
          picks = P().resources({ ...options, vehicles: options.vehicles.filter(({ vehicle }) => (vehicle.vehicle_class || 'Passenger') === kind) }, form.vehicleId, form.driverId);
          if (form.driverId) extra.push(P().driverDay(form.driverId, form.date, { except: near.trips.length || tripList().length ? '' : 'all' }));
          const plan = RS().planPreview(ids(), { date: form.date, start_time: form.start_time, vehicle_id: form.vehicleId });
          if (plan.stops.length) extra.push(`${U().sectionTitle('Stops and times')}${U().card(`<ol class="plan-stops"><li><time>${esc(plan.start_time)}</time><span><b>${esc(plan.start_place)}</b>Start</span></li>${plan.stops.map(x => `<li class="${x.late ? 'late' : ''}"><time>${esc(x.time)}</time><span><b>${esc(x.place)}</b>${esc([x.activity, list.length > 1 && x.request_id, x.fixed && `fixed ${x.fixed}`, x.late && `${x.late} min late`].filter(Boolean).join(' · '))}</span></li>`).join('')}</ol>`)}`);
          if (plan.warnings.length) extra.push(`<div class="note-card warning" data-plan-warning>${U().icon('exclamation-triangle')}<span>${plan.warnings.map(esc).join('<br>')}</span></div>`);
          if (o === 'combine' && ids().length < 2) ready = false;
        } else ready = false;
        ready = ready && !!form.vehicleId && !!form.driverId;
      } else if (o === 'add') {
        const look = form.jobId ? F().addRequestToTrip(r.id, form.jobId, { preview: true }) : null;
        const job = form.jobId && S().getById('jobs', form.jobId);
        if (look && !look.ok) extra.push(`<div class="note-card danger">${U().icon('x-circle')}<span>${esc(look.error)}</span></div>`);
        else if (look) {
          extra.push(`<div class="band" data-plan-add>${U().icon('signpost-split')}<span>${esc(`Adds ${look.extra_km ? `about ${look.extra_km} km and ` : ''}${look.extra_minutes} minutes. ${job.trip_number || job.job_number} then ends at ${U().time(look.new_end)}.`)}</span></div>`);
          const bad = [...look.conflicts.map(c => `It would then clash with ${c.ref} ${c.window}.`), ...look.warnings];
          if (bad.length) extra.push(`<div class="note-card warning" data-plan-warning>${U().icon('exclamation-triangle')}<span>${bad.map(esc).join('<br>')}</span></div>`);
          if (job.driver_id) extra.push(P().driverDay(job.driver_id, job.date, { except: 'all' }));
        }
        ready = !!(look && look.ok && !look.conflicts.length);
      }
      box('picks').innerHTML = picks;
      // The remarks stay as typed: only the parts above them are drawn again.
      const text = sentence();
      if (!box('end').querySelector('[data-plan-extra]')) box('end').innerHTML = `<div class="plan-extra" data-plan-extra></div><div data-plan-remarks>${U().textarea({ name: 'remarks', label: 'Note on the approval', rows: 2, max: 200, placeholder: 'Optional' })}</div><div data-plan-sentence></div>`;
      box('extra').innerHTML = extra.join('');
      box('remarks').hidden = !(o === 'new' || o === 'combine');
      box('sentence').innerHTML = text ? `<div class="band">${U().icon('check2-circle')}<span>${esc(text)}</span></div>` : '';
      const button = s.el.querySelector('[data-pm-submit]');
      const job = form.jobId && S().getById('jobs', form.jobId);
      button.querySelector('span').textContent = o === 'head' ? `Approve: ${depName(r.department_id)} arranges it` : o === 'outside' ? `Approve: outside ${typeName(form.typeId).toLowerCase() || 'vehicle'}`
        : o === 'add' ? (job ? `Add to ${job.trip_number || job.job_number}` : 'Add to the trip') : o === 'combine' && ids().length > 1 ? `Combine ${ids().length} requests into one trip` : 'Approve and create trip';
      button.classList.toggle('is-waiting', !ready);
    }

    drawForm();
    const keep = e => { if (e.target.name in form && !['outcome', 'join', 'jobId'].includes(e.target.name)) form[e.target.name] = e.target.value; };
    s.el.addEventListener('input', keep);
    s.el.addEventListener('change', e => {
      keep(e);
      const name = e.target.name;
      if (name === 'outcome') { form.outcome = e.target.value; drawForm(); return; }
      if (name === 'join') { if (e.target.checked) form.join.add(e.target.value); else form.join.delete(e.target.value); draw(); return; }
      if (name === 'jobId') { form.jobId = e.target.value; draw(); return; }
      if (['date', 'start_time', 'end_time', 'passengers', 'typeId', 'arrangerId'].includes(name)) draw();
    });
    s.el.addEventListener('click', e => {
      const v = e.target.closest('[data-pm-vehicle]');
      const d = e.target.closest('[data-pm-driver]');
      const day = e.target.closest('[data-day-add]');
      if (v) form.vehicleId = v.dataset.pmVehicle;
      if (d) form.driverId = d.dataset.pmDriver;
      if (day) {
        form.outcome = 'add';
        form.jobId = day.dataset.dayAdd;
        s.el.querySelector('[name="outcome"][value="add"]').checked = true;
        drawForm();
        box('form').scrollIntoView({ block: 'start' });
      } else if (v || d) draw();
    });

    s.el.querySelector('[data-pm-submit]').addEventListener('click', async e => {
      const o = form.outcome;
      const button = e.currentTarget;
      const planned = o === 'new' || o === 'combine';
      if (planned && (!start() || !end() || !form.vehicleId || !form.driverId || form.end_time === form.start_time)) {
        P().resultError(s.el, !start() || !end() || form.end_time === form.start_time ? 'Choose the date, the start and a later end.' : 'Choose a vehicle and a driver.'); return;
      }
      if (o === 'combine' && ids().length < 2) { P().resultError(s.el, 'Tick at least one request to take along.'); return; }
      if (o === 'add' && !form.jobId) { P().resultError(s.el, 'Choose a trip.'); return; }
      if (o === 'outside' && !form.typeId) { P().resultError(s.el, 'Choose the vehicle type.'); return; }
      button.disabled = true;
      try {
        let result;
        if (planned) {
          if (!(await P().confirmRelease(options.drivers.find(d => d.driver.id === form.driverId), start(), end()))) return;
          result = F().planRequests(ids(), { start: start(), end: end(), vehicleId: form.vehicleId, driverId: form.driverId, passengers: form.passengers, remarks: form.remarks, flightNumber: form.flightNumber, flightTime: form.flightTime, confirmRelease: true });
        } else if (o === 'add') result = F().addRequestToTrip(r.id, form.jobId);
        else if (o === 'outside') result = F().approveOutside([r.id], { vehicle_type_id: form.typeId, arranger_user_id: form.arrangerId, date: form.date, start_time: form.start_time, end_time: form.end_time, note: form.note });
        else result = F().approveHeadArrangement(r.id);
        if (!result.ok) { P().showError(s.el, result); return; }
        const no = result.job ? result.job.trip_number || result.job.job_number : '';
        s.close();
        U().toast(planned && ids().length > 1 ? `${listText(ids())} go together. Trip ${no} created.` : o === 'add' ? `${r.request_number} is on ${no}. The driver is told.` : o === 'outside' ? `Approved with an outside vehicle. ${S().getUserFullName(form.arrangerId)} is told.` : o === 'head' ? `Approved. ${who(r)} can book it now.` : `Request approved. Trip ${no} created.`);
        A().rerender();
      } finally {
        button.disabled = false;
      }
    });
    return s;
  }

  A().route('/pm/request/:id', {
    roles, perm: ['approve_requests'], screen: 'P06', title: ctx => ctx.params.id, parent: '#/pm/requests',
    render: requestDetail,
    mount: (root, ctx) => {
      const r = S().getById('vehicleRequests', ctx.params.id);
      if (!r) return;
      const find = sel => root.querySelector(sel) || (root.closest('.split-detail') ? null : document.querySelector(`#fixedAction ${sel}`));
      find('[data-pm-approve]')?.addEventListener('click', () => planSheet(r));
      root.querySelectorAll('[data-pm-join-trip]').forEach(b => b.addEventListener('click', () => planSheet(r, { outcome: 'add', jobId: b.dataset.pmJoinTrip })));
      root.querySelectorAll('[data-pm-combine]').forEach(b => b.addEventListener('click', () => planSheet(r, { outcome: 'combine', join: [b.dataset.pmCombine] })));
      find('[data-pm-reject]')?.addEventListener('click', () => P().reasonSheet({
        title: `Reject ${r.request_number}?`, message: `${who(r)} will be told.`, label: 'Reject request',
        submit: why => {
          const result = F().rejectRequest(r.id, why);
          if (result.ok) { U().toast('Request rejected.'); A().rerender(); }
          return result;
        }
      }));
      find('[data-pm-keep]')?.addEventListener('click', () => {
        const result = F().keepPlan(r.id);
        U().toast(result.ok ? 'Plan kept. The driver and the requester are told.' : result.error, { error: !result.ok });
        if (result.ok) A().rerender();
      });
      find('[data-pm-again]')?.addEventListener('click', async () => {
        const trips = RS().tripsOfRequest(r).filter(j => !['Completed', 'Cancelled'].includes(j.status));
        const no = listText(trips.map(j => j.trip_number || j.job_number));
        if (!(await U().confirmSheet({ title: `Plan ${r.request_number} again?`, icon: 'arrow-repeat', confirmLabel: 'Plan again', message: `${no ? `It leaves ${no} and the driver is told. ` : ''}You then choose a new trip for it.` }))) return;
        const result = F().planAgain(r.id);
        if (!result.ok) { U().toast(result.error, { error: true }); return; }
        A().rerender();
        planSheet(S().getById('vehicleRequests', r.id));
      });
    }
  });
})(window);
