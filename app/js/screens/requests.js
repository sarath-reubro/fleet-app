(function (global) {
  'use strict';

  // Request a vehicle (A11), My requests (A12), Request detail (A13). Writes go through FieldService.
  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const RS = () => global.RequestService;
  const U = () => global.UI;
  const V = () => global.ValidationService;
  const P = () => global.AppPlaces;
  const esc = (v) => global.UI.esc(v);
  const SC = () => global.Screens;
  const REQ = { perm: ['request_vehicle'] };

  const loc = (id) => (id ? S().getLocationName(id) : '—');
  const catOf = (r) => (r ? S().getById('tripTypes', r.trip_type_id) : null);
  const linkedJob = (r) => (r && r.linked_job_id ? S().getById('jobs', r.linked_job_id) : null);
  const actorOf = (user) => RS().actorUser(user.id);
  const CLOSED = ['Completed', 'Partly done', 'Rejected', 'Cancelled'];

  function catIcon(cat) {
    const n = String(cat && cat.name || '').toLowerCase();
    if (/airport/.test(n)) return 'airplane';
    if (/emergency/.test(n)) return 'heart-pulse';
    if (/hospital/.test(n)) return 'hospital';
    if (/purchase/.test(n)) return 'cart';
    if (/steel|goods/.test(n) || (cat && cat.classification === 'Goods')) return 'truck';
    if (/office/.test(n)) return 'briefcase';
    if (/employee/.test(n)) return 'people';
    return 'car-front';
  }

  function segmentOf(r) {
    if (r.status === 'Pending' || r.status === 'Change requested') return 'pending';
    if (r.status === 'In progress') return 'approved';
    if (r.status === 'Approved') {
      const j = linkedJob(r);
      if (j && ['Completed', 'Cancelled'].includes(j.status)) return 'past';
      if (!j && String(r.requested_start || '').slice(0, 10) < S().getRefDate()) return 'past';
      return 'approved';
    }
    return 'past';
  }

  function fmtWhen(s) {
    if (!s) return '—';
    return `${V().formatDayShort(String(s).slice(0, 10))} ${String(s).slice(11, 16)}`;
  }
  // [word, time]: what the time on a request means now.
  function whenParts(r) {
    if (r.planned_at) return ['Planned', fmtWhen(r.planned_at)];
    if (r.priority === 'Flexible' && r.needed_by) return ['Needed by', fmtWhen(r.needed_by)];
    return ['Requested', fmtWhen(r.fixed_at || r.requested_start)];
  }
  const whenWords = (r) => whenParts(r).join(' ');

  function mspvId() {
    const all = S().peek('locations');
    const hit = all.find(l => l.name === 'MSPV') || all.find(l => /MSPV/i.test(l.name || ''));
    return (hit && hit.id) || 'LOC-001';
  }
  function sees(r, user) {
    if (!r || !user) return false;
    const actor = actorOf(user);
    return RS().actsForRequester(actor, r) || RS().isPlanner(actor);
  }
  function plannerPhone() {
    const u = S().peek('users').find(x => x.role === 'Production Manager' && x.status === 'Active' && x.phone);
    return u ? u.phone : '';
  }

  const askedTasks = (r) => (r.status === 'Change requested' && r.change_request && r.change_request.tasks && r.change_request.tasks.length ? r.change_request.tasks : null);
  const stopNames = (r) => (askedTasks(r) || RS().tasksOfRequest(r.id)).map(t => loc(t.location_id)).filter(n => n && n !== '—');
  function rideText(r) {
    const j = linkedJob(r);
    if (!j) return '';
    const b = S().peek('outsideBookings').find(x => x.job_id === j.id);
    if (b) return `Outside vehicle · ${b.supplier || b.status}`;
    const v = j.vehicle_id ? S().getById('vehicles', j.vehicle_id) : null;
    return [j.trip_number || j.job_number, v && v.registration_number, j.driver_id && S().getDriverName(j.driver_id)].filter(Boolean).join(' · ');
  }

  // The request card used by My requests, the department home and the planner's own list.
  function requestCard(r, { href, user, action, actionIcon } = {}) {
    const cat = catOf(r);
    const left = RS().tasksOfRequest(r.id).filter(t => ['partly_done', 'not_done'].includes(t.outcome) && t.outcome_remark).map(t => t.outcome_remark);
    const who = user && r.requester_id !== user.id ? S().getUserFullName(r.requester_id) : '';
    return U().infoCard({
      id: r.request_number, href: href || `#/requests/${encodeURIComponent(r.id)}`, attrs: { 'data-request-row': true },
      pills: U().priorityPill(r.priority) + U().chip(r.status), title: whenWords(r), action, actionIcon,
      lines: [
        [catIcon(cat), [cat && cat.name, stopNames(r).join(' → ')].filter(Boolean).join(' · ')],
        rideText(r) && ['signpost-split', rideText(r)],
        who && ['person', `Asked by ${who}`, 'muted'],
        r.outside_self_arrange && r.status === 'Pending' && ['hourglass-split', 'Waiting for the production manager', 'warn'],
        r.status === 'Change requested' && ['hourglass-split', 'The production manager decides on the change', 'warn'],
        left.length && ['info-circle', left.join('; '), 'warn']
      ]
    });
  }

  const SEGS = [{ value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'past', label: 'Past' }];
  const EMPTY = {
    pending: 'No requests waiting. Need a vehicle? Send a request.',
    approved: 'No approved trips coming up.',
    past: 'No past requests yet.'
  };

  function myRequestsContent(ctx, segmentPath) {
    const user = ctx.user;
    const head = user.role === 'Department Head';
    const pm = ctx.role === 'Production Manager' && ctx.path === '/pm/requests';
    const scope = head && ctx.query.get('scope') === 'mine' ? 'mine' : (head ? 'dept' : 'mine');
    let all = F().myRequests(user.id);
    if (head && scope === 'mine') all = all.filter(r => r.requester_id === user.id);
    const counts = { pending: 0, approved: 0, past: 0 };
    all.forEach(r => { counts[segmentOf(r)]++; });
    const requested = ctx.query.get(pm ? 'status' : 'seg');
    const seg = SEGS.some(s => s.value === requested) ? requested : (counts.pending || !counts.approved ? 'pending' : 'approved');
    let list = all.filter(r => segmentOf(r) === seg);
    const haveStatus = [...new Set(list.map(r => r.status))];
    const havePri = [...new Set(list.map(r => r.priority))];
    const flt = ctx.query.get('flt');
    const pri = ctx.query.get('pri');
    if (flt && haveStatus.includes(flt)) list = list.filter(r => r.status === flt);
    if (pri && havePri.includes(pri)) list = list.filter(r => r.priority === pri);
    list.sort((a, b) => seg === 'past' ? String(b.requested_start || '').localeCompare(String(a.requested_start || '')) : String(a.requested_start || '').localeCompare(String(b.requested_start || '')));
    const segHref = (v) => {
      if (segmentPath) return segmentPath + v;
      const q = new URLSearchParams();
      if (head) q.set('scope', scope);
      q.set('seg', v);
      return `#/requests?${q}`;
    };
    const keep = () => {
      const q = new URLSearchParams(ctx.query);
      return q;
    };
    const chipHref = (key, value) => {
      const q = keep();
      if (q.get(key) === value) q.delete(key); else q.set(key, value);
      return `#${ctx.path}?${q}`;
    };
    const scopeHref = (v) => { const q = keep(); q.set('scope', v); return `#/requests?${q}`; };
    const filterChip = (label, on, href) => `<a class="filter-chip${on ? ' on' : ''}" href="${esc(href)}"${on ? ' aria-current="true"' : ''}><span>${esc(label)}</span></a>`;
    const clearQuery = keep(); clearQuery.delete('flt'); clearQuery.delete('pri');
    const choices = (haveStatus.length > 1 ? haveStatus.length : 0) + (havePri.length > 1 ? havePri.length : 0);
    const filters = !choices ? '' : [
      filterChip('All', !(flt || pri), `#${ctx.path}?${clearQuery}`),
      ...(haveStatus.length > 1 ? haveStatus.map(x => filterChip(x, flt === x, chipHref('flt', x))) : []),
      ...(havePri.length > 1 ? havePri.map(x => filterChip(x, pri === x, chipHref('pri', x))) : [])
    ].join('');
    return `<div class="seg-gap">
      ${ctx.path === '/pm/requests' ? '' : U().btnPrimary('Request a vehicle', { icon: 'plus-lg', attrs: { 'data-go': '#/requests/new' } })}
      ${head ? U().segmented([{ value: 'mine', label: 'Mine' }, { value: 'dept', label: `My department · ${user.department || 'Department'}` }], scope, { name: 'scope', hrefFor: scopeHref }) : ''}
      ${U().segmented(SEGS.map(x => ({ ...x, label: counts[x.value] ? `${x.label} (${counts[x.value]})` : x.label })), seg, { name: 'reqseg', hrefFor: segHref })}
      ${filters ? `<div class="filter-row">${filters}</div>` : ''}
      ${list.length ? `<div class="stack">${list.map(r => requestCard(r, { user, href: pm ? `#/pm/request/${encodeURIComponent(r.id)}` : '' })).join('')}</div>` :
        U().card(U().emptyState({ icon: seg === 'pending' ? 'inbox' : seg === 'approved' ? 'check2-circle' : 'clock-history', text: EMPTY[seg] }))}
    </div>`;
  }

  global.App.route('/requests', {
    ...REQ, title: 'My requests', screen: 'A12',
    tab: (ctx) => (ctx.role === 'Department Head' ? 'requests' : null),
    header: (ctx) => (ctx.role === 'Department Head' ? 'tab' : 'inner'),
    render: ctx => `<div class="screen-pad">${myRequestsContent(ctx)}</div>`
  });

  // ================================================================== A11
  // The tiles: links on the first page, buttons in the "Change" sheet of a form that is already filled in.
  function categoryTiles(base) {
    const cats = S().peek('tripTypes').filter(t => t.status !== 'Inactive');
    const inner = (c) => `<span class="ct-icon${c.classification === 'Goods' ? ' goods' : ''}">${U().icon(catIcon(c))}</span><span class="ct-name">${esc(c.name)}</span>`;
    const tile = (c) => (base ? `<a class="cat-tile" href="${esc(base)}?type=${encodeURIComponent(c.id)}" data-cat="${esc(c.id)}">${inner(c)}</a>`
      : `<button type="button" class="cat-tile" data-cat="${esc(c.id)}">${inner(c)}</button>`);
    const group = (label, sub, list) => (list.length ? `${U().sectionTitle(label)}<p class="sec-note">${esc(sub)}</p><div class="cat-grid">${list.map(tile).join('')}</div>` : '');
    return `${group('People', 'A car, van or bus with a driver', cats.filter(c => c.classification !== 'Goods'))}
      ${group('Goods', 'A pickup or truck for materials', cats.filter(c => c.classification === 'Goods'))}`;
  }

  function goodsItemHtml(i, g = {}) {
    const st = S().peekSettings();
    return `<div class="goods-item" data-goods-item="${i}">
      <div class="gi-head"><span class="t-label">Item ${i + 1}</span>${i > 0 ? U().btnText('Remove', { danger: true, attrs: { 'data-remove-item': i } }) : ''}</div>
      ${U().select({ label: 'Material', name: `g_material_${i}`, options: st.materials || [], value: g.material || '', placeholder: 'Choose', required: true })}
      <div data-gi-custom ${g.material === 'Other' ? '' : 'hidden'}>${U().field({ label: 'Which material?', name: `g_custom_${i}`, value: g.custom_material || '' })}</div>
      <div class="btn-row" style="gap:12px">
        <div style="flex:1;min-width:0">${U().field({ label: 'Quantity', name: `g_qty_${i}`, type: 'number', inputmode: 'decimal', value: g.quantity ?? '', required: true })}</div>
        <div style="flex:1;min-width:0">${U().select({ label: 'Unit', name: `g_unit_${i}`, options: st.units || [], value: g.unit || '', placeholder: 'Choose', required: true })}</div>
      </div>
      ${U().field({ label: 'Weight in kg', name: `g_kg_${i}`, type: 'number', inputmode: 'decimal', value: g.weight_kg ?? '', hint: 'Optional. Helps pick the right vehicle.' })}
    </div>`;
  }

  function stopCard(st, i, n) {
    const acts = Object.entries(RS().ACTIVITIES).map(([value, label]) => ({ value, label }));
    const tool = (dir, ic, label, off) => `<button type="button" class="icon-btn" data-stop-move="${dir}" aria-label="Move stop ${i + 1} ${label}"${off ? ' disabled' : ''}>${U().icon(ic)}</button>`;
    return `<div class="stop-card" data-stop>
      <div class="stop-head"><span class="task-no">${i + 1}</span><span>Stop ${i + 1}</span>
        ${n > 1 ? `${tool('up', 'arrow-up', 'up', i === 0)}${tool('down', 'arrow-down', 'down', i === n - 1)}<button type="button" class="icon-btn danger" data-stop-remove aria-label="Remove stop ${i + 1}">${U().icon('trash')}</button>` : ''}</div>
      ${P().field({ label: 'Place', name: i === 0 ? 'drop_location_id' : `stop_loc_${i}`, value: st.location_id || '', required: true })}
      ${U().select({ label: 'Activity', name: `stop_act_${i}`, options: acts, value: st.activity || 'drop', required: true })}
      ${U().field({ label: 'What to do', name: `stop_do_${i}`, value: st.description || '', placeholder: 'What happens at this stop' })}
      <div class="btn-row">
        ${U().field({ label: 'Contact name', name: `stop_cn_${i}`, value: st.contact_name || '', placeholder: 'Optional' })}
        ${U().field({ label: 'Phone', name: `stop_cp_${i}`, value: st.contact_phone || '', inputmode: 'tel', placeholder: 'Optional' })}
      </div>
    </div>`;
  }

  function typeOptions() {
    const types = S().peek('vehicleTypes').filter(t => t.status !== 'Inactive');
    return [{ value: '', label: 'Any' }, ...types.map(t => ({ value: t.id, label: t.outside_only ? `${t.name} · Outside` : t.name }))];
  }

  function readStops(form) {
    return [...form.querySelectorAll('[data-stop]')].map(card => ({
      location_id: (card.querySelector('[data-place-field] input[type=hidden]') || {}).value || '',
      activity: (card.querySelector('select[name^="stop_act_"]') || {}).value || '',
      description: (card.querySelector('[name^="stop_do_"]') || {}).value || '',
      contact_name: (card.querySelector('[name^="stop_cn_"]') || {}).value || '',
      contact_phone: (card.querySelector('[name^="stop_cp_"]') || {}).value || ''
    }));
  }

  function readPayload(form, cat) {
    const v = U().formValues(form);
    const priority = v.priority || 'Fixed';
    const out = {
      department_id: v.department_id,
      trip_type_id: cat.id,
      priority,
      start_location_id: v.pickup_location_id,
      tasks: readStops(form),
      vehicle_type_id: v.vehicle_type_id || null,
      outside_self_arrange: !!v.outside_self_arrange,
      return_needed: v.return_needed === 'yes',
      return_time: v.return_time || '',
      purpose: v.purpose || '',
      instructions: v.instructions || '',
      attachment: v.attachment || null,
      passenger_names: v.passenger_names || '',
    };
    // Only the fields on this form. An empty flight key would wipe a stored flight on a later edit.
    if (form.querySelector('[name=flight_number]')) {
      out.flight_number = v.flight_number || '';
      out.flight_time = v.flight_time || '';
    }
    if (form.querySelector('[name=hospital_mode]')) out.hospital_mode = v.hospital_mode || '';
    if (priority === 'Flexible') {
      out.fixed_at = null;
      out.window_from = v.from_date && v.from_time ? `${v.from_date}T${v.from_time}` : '';
      out.needed_by = v.need_date && v.need_time ? `${v.need_date}T${v.need_time}` : '';
    } else {
      out.fixed_at = v.date && v.time ? `${v.date}T${v.time}` : '';
      out.window_from = null;
      out.needed_by = null;
    }
    if (cat.classification === 'Goods') {
      out.passengers = 0;
      out.goods_items = [...form.querySelectorAll('[data-goods-item]')].map(el => {
        const i = el.dataset.goodsItem;
        const material = v[`g_material_${i}`] || '';
        const qty = v[`g_qty_${i}`];
        const kg = v[`g_kg_${i}`];
        return {
          material,
          custom_material: material === 'Other' ? (v[`g_custom_${i}`] || '') : '',
          quantity: qty === '' || qty == null ? '' : Number(qty),
          unit: v[`g_unit_${i}`] || '',
          weight_kg: kg === '' || kg == null ? null : Number(kg)
        };
      });
    } else {
      out.passengers = Number(v.passengers || 0);
      out.goods_items = [];
    }
    const again = form.dataset.again;
    if (again) out.copied_from_request_id = again;
    return out;
  }

  const ERR_MAP = { tasks: 'drop_location_id', fixed_at: 'time', start_location_id: 'pickup_location_id', window_from: 'from_time', needed_by: 'need_time' };
  function showRequestErrors(form, res) {
    if (res && res.errors) {
      const errors = {};
      Object.entries(res.errors).forEach(([k, msg]) => { errors[ERR_MAP[k] || k] = msg; });
      // "Choose the place of each stop" belongs under the stop that has none.
      const empty = res.errors.tasks ? form.querySelector('[data-stop] .place-trigger.empty') : null;
      if (empty) { delete errors.drop_location_id; errors[empty.closest('.field').dataset.field] = res.errors.tasks; }
      SC().showErrors(form, { ok: false, errors });
    } else SC().showErrors(form, res ? { ...res, field: ERR_MAP[res.field] || res.field } : res);
    const first = form.querySelector('.field.has-error');
    if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function summaryHtml(f, cat) {
    const pairs = [['Department', (S().getById('departments', f.department_id) || {}).name || '—'], ['Trip for', cat.name], ['Priority', f.priority]];
    if (f.priority === 'Flexible') pairs.push(['From', fmtWhen(f.window_from)], ['Needed by', fmtWhen(f.needed_by)]);
    else pairs.push(['Time', fmtWhen(f.fixed_at)]);
    pairs.push(['Start', loc(f.start_location_id)]);
    f.tasks.forEach((t, i) => pairs.push([`Stop ${i + 1}`, loc(t.location_id)]));
    if (cat.classification === 'Goods') pairs.push(['Goods', (f.goods_items || []).map(g => `${g.material === 'Other' ? g.custom_material : g.material}: ${g.quantity} ${g.unit}`).join('; ')]);
    else pairs.push(['Passengers', f.passengers]);
    if (f.passenger_names) pairs.push(['Names', f.passenger_names]);
    if (f.flight_number || f.flight_time) pairs.push(['Flight', `${f.flight_number}${f.flight_time ? ' at ' + f.flight_time : ''}`.trim()]);
    if (f.hospital_mode) pairs.push(['Hospital', f.hospital_mode]);
    if (f.return_needed) pairs.push(['Return', `Back by ${f.return_time || '—'}`]);
    if (f.outside_self_arrange) pairs.push(['Outside', 'My department arranges it']);
    pairs.push(['Purpose', f.purpose]);
    return U().keyValue(pairs);
  }

  const section = (title, inner, attrs = '') => `<section class="card form-card"${attrs}><h2 class="card-title">${title}</h2>${inner}</section>`;
  const optional = '<span class="opt-title">(optional)</span>';

  function attachmentField(name) {
    return `<div class="field" data-field="attachment"><span class="field-label">Attachment ${optional}</span>
      <label class="photo-field${name ? ' has-photo' : ''}"><span class="pf-thumb">${U().icon(name ? 'file-earmark-check' : 'paperclip')}</span>
        <span><span class="pf-text" data-attachment-name>${esc(name || 'Add a photo or a file')}</span><span class="pf-sub">${name ? 'Tap to choose another' : 'A quotation, a delivery note, a list'}</span></span>
        <input type="file" id="f_attachment_file" data-attachment-file><input type="hidden" name="attachment" value="${esc(name || '')}"></label>
      <div class="field-foot"><div></div></div></div>`;
  }

  function requestForm(ctx, cat, seed) {
    const u = ctx.user;
    const ref = S().getRefDate();
    const ef = cat.extra_fields || [];
    const isGoods = cat.classification === 'Goods';
    const deps = RS().requestDepartments(actorOf(u));
    const head = u.role === 'Department Head';
    const editId = ctx.params && ctx.params.id && ctx.path.endsWith('/edit') ? ctx.params.id : '';
    const emergency = !!cat.is_emergency;
    const pri = seed.priority || (emergency ? 'Emergency' : 'Fixed');
    const fixed = seed.fixed_at || '';
    const date = fixed.slice(0, 10) || (pri === 'Emergency' ? ref : V().addDaysToDate(ref, 1));
    const time = fixed.slice(11, 16) || (pri === 'Emergency' ? S().getNowTime() : '');
    const from = seed.window_from || '';
    const need = seed.needed_by || '';
    const stops = seed.tasks && seed.tasks.length ? seed.tasks : [{ location_id: '', activity: isGoods ? 'deliver' : 'drop' }];
    const depId = seed.department_id || (deps[0] && deps[0].id) || '';
    const again = seed.copied_from_request_id && !editId ? seed.copied_from_request_id : '';
    const dep = S().getById('departments', depId);
    // A stored request shows what is stored. Only a new one starts with the usual hospital choice.
    const hospital = seed.hospital_mode || (editId || seed.kept ? '' : (/pick/i.test(cat.name) && !/drop/i.test(cat.name) ? 'Pick-up' : 'Drop'));
    return `<form class="screen-pad stack" novalidate data-req-form data-type="${esc(cat.id)}"${editId ? ` data-edit="${esc(editId)}"` : ''}${again ? ` data-again="${esc(again)}"` : ''}>
      ${again ? `<div class="note-card info">${U().icon('arrow-repeat')}<span>What was left from ${esc(again)}. Check it and choose a new time.</span></div>` : ''}
      <div data-form-alert></div>
      ${section('Requester', head
        ? `<div class="locked-row">${U().avatar(S().getUserFullName(u.id))}<div class="cr-main"><div class="cr-val">${esc(S().getUserFullName(u.id))}</div><div class="cr-label">Department head · ${esc(dep ? dep.name : '')}</div></div>${U().icon('lock')}<input type="hidden" name="department_id" value="${esc(depId)}"></div>`
        : U().select({ label: 'Department', name: 'department_id', options: deps.map(d => ({ value: d.id, label: d.name })), value: depId, required: true, hint: 'General is for company trips that belong to no department.' }))}
      ${section('What is it for?', `
        <div class="req-cat"><span class="ct-icon${isGoods ? ' goods' : ''}">${U().icon(catIcon(cat))}</span>
          <div class="cr-main"><div class="ic-title">${esc(cat.name)}</div></div>
          ${U().btnText('Change', { attrs: { 'data-change-cat': true, 'aria-label': 'Change what it is for' } })}</div>
        ${U().chips({ label: 'Priority', name: 'priority', options: [...(emergency ? [{ value: 'Emergency', label: 'Emergency' }] : []), { value: 'Fixed', label: 'Fixed time' }, { value: 'Flexible', label: 'Flexible' }], value: pri, required: true,
          hint: emergency ? 'Emergency goes first and the planners get a loud alert.' : `${cat.name} cannot be raised as Emergency.` })}`)}
      ${section('When', `
        <div data-fixed${pri === 'Flexible' ? ' hidden' : ''}><p class="sec-note">The time at the first stop.</p>
          <div class="btn-row">${U().dateField({ label: 'Date', name: 'date', value: date, required: true })}${U().timeField({ label: 'Time', name: 'time', value: time, required: true })}</div></div>
        <div data-flex${pri === 'Flexible' ? '' : ' hidden'}><p class="sec-note">Any time in between. The production manager plans it.</p>
          <div class="btn-row">${U().dateField({ label: 'From', name: 'from_date', value: from.slice(0, 10), required: true })}${U().timeField({ label: 'Time', name: 'from_time', value: from.slice(11, 16), required: true })}</div>
          <div class="btn-row">${U().dateField({ label: 'Needed by', name: 'need_date', value: need.slice(0, 10), required: true })}${U().timeField({ label: 'Time', name: 'need_time', value: need.slice(11, 16), required: true })}</div></div>`)}
      ${section('Route and stops', `
        ${P().field({ label: 'Start from', name: 'pickup_location_id', value: seed.start_location_id || mspvId(), required: true })}
        <div data-stops>${stops.map((st, i) => stopCard(st, i, stops.length)).join('')}</div>
        ${U().btnSecondary('Add a stop', { icon: 'plus-lg', attrs: { 'data-add-stop': true } })}`)}
      ${isGoods ? section('Goods', `<div class="field" data-field="goods_items">
            <div data-goods-list>${(seed.goods_items && seed.goods_items.length ? seed.goods_items : [{}]).map((g, i) => goodsItemHtml(i, g)).join('')}</div>
            ${U().btnSecondary('Add another item', { icon: 'plus-lg', attrs: { 'data-add-item': true } })}
            <div class="field-foot"><div></div></div></div>`)
        : section('Passengers', `${U().stepper({ label: 'How many?', name: 'passengers', value: seed.passengers || 1, min: 1, max: 60, required: true, hint: 'Count yourself if you travel.' })}
            ${U().field({ label: 'Names', name: 'passenger_names', value: seed.passenger_names || '', placeholder: 'Optional' })}
            ${ef.includes('flight_details') ? `<div class="btn-row">${U().field({ label: 'Flight number', name: 'flight_number', value: seed.flight_number || '', placeholder: 'e.g. EK 532' })}${U().timeField({ label: 'Flight time', name: 'flight_time', value: seed.flight_time || '' })}</div>` : ''}
            ${ef.includes('hospital_details') ? U().chips({ label: 'Hospital', name: 'hospital_mode', options: [{ value: 'Drop', label: 'Drop' }, { value: 'Pick-up', label: 'Pick-up' }, { value: 'Combined Drop & Return', label: 'Drop and return' }], value: hospital }) : ''}`)}
      ${section('Return and vehicle', `
        ${U().chips({ label: 'Return needed?', name: 'return_needed', options: [{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }], value: seed.return_needed ? 'yes' : 'no' })}
        <div data-return${seed.return_needed ? '' : ' hidden'}>${U().timeField({ label: 'Back by', name: 'return_time', value: seed.return_time || '' })}</div>
        ${U().select({ label: 'Vehicle type', name: 'vehicle_type_id', options: typeOptions(), value: seed.vehicle_type_id || '', hint: 'Any lets the office choose.' })}
        ${head && F().can('arrange_outside', u.id) ? `<div class="field" data-field="outside_self_arrange"><label class="tick-row"><input type="checkbox" name="outside_self_arrange" value="yes"${seed.outside_self_arrange ? ' checked' : ''}><span class="tick">${U().icon('check')}</span><span>Outside vehicle, my department arranges it</span></label>
          <div class="field-foot"><div><div class="field-hint">The production manager approves it before you book.</div></div></div></div>` : ''}`)}
      ${section('Purpose', `
        ${U().textarea({ label: 'Why do you need the vehicle?', name: 'purpose', value: seed.purpose || '', placeholder: isGoods ? 'For example: steel needed at ARES for the next job' : 'For example: going on annual leave', max: 200, rows: 2, required: true })}
        ${U().textarea({ label: 'Note for the driver', name: 'instructions', value: seed.instructions || '', placeholder: 'Optional', max: 300, rows: 2 })}
        ${attachmentField(seed.attachment || '')}`)}
      ${U().btnPrimary(editId ? 'Send this change' : 'Send request', { type: 'submit', icon: 'send' })}
    </form>`;
  }

  // What is typed, as a seed for the same form with another category. Goods stay on goods, passengers on people.
  function seedForCategory(form, from, to) {
    const f = readPayload(form, from);
    const sameKind = from.classification === to.classification;
    const priority = to.is_emergency && !from.is_emergency ? 'Emergency' : (f.priority === 'Emergency' && !to.is_emergency ? 'Fixed' : f.priority);
    return { ...f, kept: true, priority, goods_items: sameKind ? f.goods_items : [], passengers: sameKind ? f.passengers : 1, passenger_names: sameKind ? f.passenger_names : '' };
  }

  function openCategories(root, ctx, form, cat) {
    const s = U().sheet({ title: 'What is it for?', body: `<p class="sh-msg">The rest of the form stays as you filled it in.</p>${categoryTiles('')}` });
    s.el.classList.add('sheet-full');
    s.el.addEventListener('click', (e) => {
      const tile = e.target.closest('[data-cat]');
      if (!tile) return;
      const next = S().getById('tripTypes', tile.dataset.cat);
      s.close();
      if (!next || next.id === cat.id) return;
      const seed = seedForCategory(form, cat, next);
      const lost = cat.classification !== next.classification
        && (cat.classification === 'Goods' ? form.querySelector('[name^="g_material_"]').value : (Number(U().formValues(form).passengers) > 1 || U().formValues(form).passenger_names));
      root.innerHTML = requestForm(ctx, next, seed);
      mountForm(root, ctx);
      global.App.markFormDirty(true);
      if (lost) U().toast(cat.classification === 'Goods' ? `${next.name} carries people. The goods you entered are removed.` : `${next.name} carries goods. The passengers you entered are removed.`, { icon: 'info-circle' });
    });
  }

  function mountForm(root, ctx) {
    const form = root.querySelector('[data-req-form]');
    if (!form) return;
    const cat = S().getById('tripTypes', form.dataset.type);
    const ref = S().getRefDate();
    ['date', 'from_date', 'need_date'].forEach(n => form.querySelector(`[name=${n}]`).setAttribute('min', ref));
    P().wire(form);
    let nextIndex = form.querySelectorAll('[data-goods-item]').length || 1;
    const dirty = () => global.App.markFormDirty(true);
    const drawStops = (stops) => {
      form.querySelector('[data-stops]').innerHTML = stops.map((st, i) => stopCard(st, i, stops.length)).join('');
      dirty();
    };
    form.addEventListener('input', dirty);
    form.addEventListener('change', (e) => {
      const v = U().formValues(form);
      form.querySelector('[data-fixed]').hidden = v.priority === 'Flexible';
      form.querySelector('[data-flex]').hidden = v.priority !== 'Flexible';
      form.querySelector('[data-return]').hidden = v.return_needed !== 'yes';
      const sel = e.target.closest('select[name^="g_material_"]');
      if (sel) sel.closest('[data-goods-item]').querySelector('[data-gi-custom]').hidden = sel.value !== 'Other';
      if (e.target.hasAttribute('data-attachment-file') && e.target.files && e.target.files[0]) {
        form.querySelector('[name=attachment]').value = e.target.files[0].name;
        form.querySelector('[data-attachment-name]').textContent = e.target.files[0].name;
      }
      dirty();
    });
    form.addEventListener('click', (e) => {
      if (e.target.closest('[data-change-cat]')) { openCategories(root, ctx, form, cat); return; }
      if (e.target.closest('[data-add-stop]')) { drawStops([...readStops(form), { location_id: '', activity: cat.classification === 'Goods' ? 'deliver' : 'drop' }]); return; }
      const mv = e.target.closest('[data-stop-move]');
      const gone = e.target.closest('[data-stop-remove]');
      if (mv || gone) {
        const i = [...form.querySelectorAll('[data-stop]')].indexOf((mv || gone).closest('[data-stop]'));
        const stops = readStops(form);
        if (gone) stops.splice(i, 1);
        else {
          const j = i + (mv.dataset.stopMove === 'up' ? -1 : 1);
          if (j < 0 || j >= stops.length) return;
          [stops[i], stops[j]] = [stops[j], stops[i]];
        }
        drawStops(stops);
        return;
      }
      if (e.target.closest('[data-add-item]')) { form.querySelector('[data-goods-list]').insertAdjacentHTML('beforeend', goodsItemHtml(nextIndex++)); dirty(); return; }
      const rm = e.target.closest('[data-remove-item]');
      if (rm) { rm.closest('[data-goods-item]').remove(); dirty(); }
    });
    let sending = false;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (sending || U().isSheetOpen()) return;
      const f = readPayload(form, cat);
      const editing = form.dataset.edit;
      const errors = RS().validateRequest(f, actorOf(ctx.user), { editing: editing ? S().getById('vehicleRequests', editing) : null });
      if (Object.keys(errors).length) { showRequestErrors(form, { ok: false, errors }); return; }
      SC().showErrors(form, { ok: true });
      const s = U().sheet({
        title: editing ? 'Send this change?' : 'Send this request?',
        body: summaryHtml(f, cat),
        actions: `${U().btnPrimary(editing ? 'Send this change' : 'Send request', { icon: 'send', attrs: { 'data-ok': true } })}${U().btnText('Check again', { block: true, attrs: { 'data-cancel': true } })}`
      });
      s.el.querySelector('[data-cancel]').addEventListener('click', () => s.close(false));
      s.el.querySelector('[data-ok]').addEventListener('click', () => {
        if (sending) return;
        sending = true;
        const res = editing ? F().editRequest(editing, f) : F().createRequest(f);
        s.close(true);
        sending = false;
        if (!res.ok) { showRequestErrors(form, res); if (!res.errors) U().toast(res.error, { error: true }); return; }
        global.App.markFormDirty(false);
        global.App.go(`#/requests/${encodeURIComponent(res.request.id)}`, { replace: true });
        U().toast(editing ? 'Change sent' : 'Request sent to the production managers');
      });
    });
  }

  global.App.route('/requests/new', {
    ...REQ, title: 'Request a vehicle', screen: 'A11', header: 'inner', parent: '#/requests',
    render: (ctx) => {
      const again = ctx.query.get('again');
      const draft = again ? RS().requestAgainDraft(again, actorOf(ctx.user)) : null;
      if (draft && !draft.ok) return `<div class="screen-pad">${U().emptyState({ icon: 'search', text: draft.error || 'This request was not found.' })}</div>`;
      const seed = draft ? draft.form : {};
      const cat = S().getById('tripTypes', ctx.query.get('type') || seed.trip_type_id || '');
      if (!cat || cat.status === 'Inactive') return `<div class="screen-pad"><h1 class="t-section">What is it for?</h1>${categoryTiles('#/requests/new')}</div>`;
      return requestForm(ctx, cat, seed);
    },
    mount: mountForm
  });

  function blockedEdit(r) {
    if (r.status === 'In progress' || RS().tripsOfRequest(r).some(j => ['On Trip', 'Completed'].includes(j.status))) {
      const phone = plannerPhone();
      return `<div class="screen-pad"><div class="card form-card"><p>The driver has started. Phone the production manager.</p>
        ${phone ? `<a class="btn btn-primary btn-block" href="${esc(SC().telHref(phone))}"><i class="bi bi-telephone-fill" aria-hidden="true"></i><span>Call the production manager</span></a>` : ''}</div></div>`;
    }
    if (CLOSED.includes(r.status)) {
      const again = r.status === 'Partly done' ? `<a class="btn btn-primary btn-block" href="#/requests/new?again=${encodeURIComponent(r.id)}">Request again</a>` : '';
      return `<div class="screen-pad"><div class="card form-card"><p>Use Request again.</p>${again}</div></div>`;
    }
    return '';
  }

  global.App.route('/requests/:id/edit', {
    ...REQ, title: ctx => ((S().getById('vehicleRequests', ctx.params.id) || {}).status === 'Pending' ? 'Edit request' : 'Request a change'), screen: 'A11', header: 'inner', parent: '#/requests',
    render: (ctx) => {
      const r = S().getById('vehicleRequests', ctx.params.id);
      if (!sees(r, ctx.user)) return `<div class="screen-pad">${U().emptyState({ icon: 'search', text: 'This request was not found.' })}</div>`;
      const blocked = blockedEdit(r);
      if (blocked) return blocked;
      const cat = S().getById('tripTypes', r.trip_type_id);
      if (!cat) return `<div class="screen-pad">${U().emptyState({ icon: 'search', text: 'This request was not found.' })}</div>`;
      const tasks = (askedTasks(r) || RS().tasksOfRequest(r.id)).map(t => ({ location_id: t.location_id, activity: t.activity, description: t.description, contact_name: t.contact_name, contact_phone: t.contact_phone }));
      return requestForm(ctx, cat, { ...r, tasks });
    },
    mount: mountForm
  });

  // ================================================================== A13
  const CANCEL_REASONS = ['Plans changed', 'Not needed any more', 'Wrong details', 'Other'];

  function cancelCopy(r, j) {
    const tn = j ? (j.trip_number || j.job_number) : '';
    if (r.status === 'In progress' || (j && j.status === 'On Trip')) return `The driver is told to skip it. Trip ${tn} goes on.`;
    if (r.status === 'Pending' && !j) return 'The production managers are told. Nothing is planned yet.';
    const others = j ? RS().requestIdsOfTrip(j).filter(id => id !== r.id) : [];
    if (others.length) return `Trip ${tn} goes on for the other departments. This stop leaves.`;
    return `Trip ${tn} is cancelled and the driver is told.`;
  }

  function openCancel(r) {
    const j = linkedJob(r) || RS().tripsOfRequest(r)[0] || null;
    const s = U().sheet({
      title: 'Cancel this request?',
      body: `<form novalidate data-cancel-form>
        <div class="sh-icon danger">${U().icon('x-circle')}</div>
        <p class="sh-msg">${esc(cancelCopy(r, j))}</p>
        <div data-form-alert></div>
        ${U().chips({ label: 'Why?', name: 'reason', options: CANCEL_REASONS, required: true })}
        <div data-cancel-other hidden>${U().field({ label: 'Tell us more', name: 'other' })}</div>
      </form>`,
      actions: `${U().btnDanger('Cancel request', { attrs: { 'data-cancel-ok': true } })}${U().btnText('Keep it', { block: true, attrs: { 'data-cancel-keep': true } })}`
    });
    const form = s.el.querySelector('[data-cancel-form]');
    form.addEventListener('change', () => { form.querySelector('[data-cancel-other]').hidden = U().formValues(form).reason !== 'Other'; });
    s.el.querySelector('[data-cancel-keep]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-cancel-ok]').addEventListener('click', () => {
      const v = U().formValues(form);
      const reason = v.reason === 'Other' ? (v.other || '').trim() : v.reason;
      if (!v.reason) { SC().showErrors(form, { ok: false, field: 'reason', error: 'Choose a reason.' }); return; }
      if (v.reason === 'Other' && !reason) { SC().showErrors(form, { ok: false, field: 'other', error: 'Say why, in a few words.' }); return; }
      const res = F().cancelRequest(r.id, reason);
      SC().showErrors(form, res);
      if (!res.ok) return;
      s.close(true);
      U().toast('Request cancelled.');
      global.App.rerender();
    });
  }

  function taskBits(t, full) {
    const place = S().getById('locations', t.location_id);
    const moved = t.moved_from_location_id ? S().getLocationName(t.moved_from_location_id) : '';
    return {
      place: t.place || loc(t.location_id),
      activity_label: full ? (RS().ACTIVITIES[t.activity] || t.activity || '') : '',
      description: full ? (t.description || '') : '',
      contact_name: full ? (t.contact_name || '') : '',
      contact_phone: full ? (t.contact_phone || '') : '',
      outcome_label: full && t.outcome ? (RS().OUTCOMES[t.outcome] || t.outcome) : '',
      outcome_remark: full ? (t.outcome_remark || '') : '',
      on_hold: full && t.on_hold,
      cancelled: full && t.status === 'Cancelled',
      moved_from: full ? moved : '',
      latitude: place ? place.latitude : null,
      longitude: place ? place.longitude : null
    };
  }

  function shareText(r, cat, j) {
    const drv = j && j.driver_id ? S().getDriverWithUser(j.driver_id) : null;
    const veh = j && j.vehicle_id ? S().getById('vehicles', j.vehicle_id) : null;
    const when = j ? j.planned_start : r.requested_start;
    return [
      `MSPV Transport: ${cat ? cat.name : 'Trip'} on ${U().fullDate(String(when).slice(0, 10))} at ${U().time(when)}.`,
      `Pick-up: ${loc(j ? j.start_location_id : r.pickup_location_id)}`,
      `Drop: ${loc(j ? j.end_location_id : r.drop_location_id)}`,
      drv ? `Driver: ${drv.full_name}${drv.phone ? ', ' + drv.phone : ''}` : '',
      veh ? `Vehicle: ${veh.registration_number} (${veh.make} ${veh.model})` : '',
      j ? `Trip ${j.trip_number || j.job_number}` : ''
    ].filter(Boolean).join('\n');
  }

  function firstFixedLine(r) {
    if (r.priority === 'Flexible' || !r.fixed_at) return r.needed_by ? ['clock', `Needed by ${fmtWhen(r.needed_by)}`] : null;
    const first = (askedTasks(r) || RS().tasksOfRequest(r.id))[0];
    return ['clock', `${r.priority === 'Emergency' ? 'Emergency' : 'Fixed'} ${fmtWhen(r.fixed_at)}${first ? ` at ${loc(first.location_id)}` : ''}`];
  }

  function rideCard(r, j, view, user) {
    if (!j || j.status === 'Cancelled') return U().card(`<div class="ic-line muted">${U().icon('hourglass-split')}<span>${r.status === 'Pending' ? 'No vehicle yet. The production manager plans it.' : 'No vehicle.'}</span></div>`);
    const tel = SC().telHref;
    const no = j.trip_number || j.job_number;
    const head = `<div class="card-head"><h2 class="card-title">Your ride</h2><span class="tag blue">${esc(no)}</span></div>`;
    const others = (view ? view.tasks : []).filter(t => t.restricted);
    const shared = others.length ? `<div class="line-top"><div class="cr-label">Also on this trip</div>${others.map(t => U().iconLine('geo-alt', [t.place, t.department].filter(Boolean).join(' · '))).join('')}</div>` : '';
    const booking = view && view.outside;
    if (j.vehicle_mode === 'outside' || booking) {
      const b = booking || {};
      const booked = b.status && !['To arrange', 'Cancelled'].includes(b.status);
      return U().card(`${head}
        <div class="veh-line"><span class="ct-icon goods">${U().icon('truck')}</span><div class="cr-main"><div class="cr-val">Outside vehicle</div><div class="cr-label">${esc(booked ? [b.vehicle_number, b.supplier].filter(Boolean).join(' · ') : 'Not booked yet')}</div></div>${b.status ? U().chip(b.status) : ''}</div>
        ${booked && b.driver_name ? U().contactRow({ name: b.driver_name, sub: 'Driver', phone: b.driver_phone, telHref: tel }) : ''}
        ${b.id && RS().canArrange(S().getById('outsideBookings', b.id), actorOf(user)) ? `<a class="ic-action" href="#/outside/${esc(b.id)}">${b.status === 'To arrange' ? 'Book the vehicle' : 'Open the booking'}</a>` : ''}
        ${shared}<p class="map-foot">${U().icon('info-circle')}Outside vehicles have no live tracking.</p>`);
    }
    const veh = j.vehicle_id ? S().getById('vehicles', j.vehicle_id) : null;
    const drv = j.driver_id ? S().getDriverWithUser(j.driver_id) : null;
    const live = j.status === 'On Trip';
    const pos = live ? RS().pingsFor(j.id).pop() : null;
    return U().card(`${head}
      ${veh ? `<div class="veh-line">${U().vehicleThumb(veh)}<div class="cr-main"><div class="cr-val">${esc(veh.registration_number)}</div><div class="cr-label">${esc(`${veh.make || ''} ${veh.model || ''}`.trim())}</div></div></div>` : ''}
      ${drv ? U().contactRow({ name: drv.full_name, sub: 'Driver', phone: drv.phone, telHref: tel }) : ''}
      ${shared}
      ${live ? `<div class="ride-map"><div data-live-map role="img" aria-label="Map of the trip"></div><p class="map-foot" data-last-seen>${U().icon('broadcast')}${pos ? `Last seen ${esc(U().time(pos.at))}` : 'No position yet'}</p></div>`
        : (['Completed'].includes(j.status) ? '' : `<div class="map-later ride-map">${U().icon('map')}<span>Live map available when this trip starts</span></div>`)}
      ${['Completed'].includes(j.status) ? '' : `<div class="ride-map">${U().btnSecondary(navigator.share ? 'Share with a guest' : 'Copy the details', { icon: 'share', attrs: { 'data-share': true, 'data-share-text': shareText(r, catOf(r), j) } })}</div>`}`);
  }

  function detailPage(r, user) {
    const cat = catOf(r);
    const j = linkedJob(r) || RS().tripsOfRequest(r)[0] || null;
    const actor = actorOf(user);
    const view = j ? RS().tripView(j.id, actor) : null;
    const started = !!j && ['On Trip', 'Completed'].includes(j.status);
    const asked = askedTasks(r);
    const own = RS().tasksOfRequest(r.id);
    const change = S().peek('tripChangeRequests').find(c => c.request_id === r.id && c.status === 'Waiting');
    const open = !CLOSED.includes(r.status);
    const canEdit = open && r.status !== 'In progress' && !started;
    const history = RS().requestTimeline(r.id);
    const lastAsk = [...history].reverse().find(e => e.status === 'Change requested');
    const phone = plannerPhone();
    const [word, when] = whenParts(r);
    const card = (t, i) => U().taskCard(taskBits(t, true), { telHref: SC().telHref, number: i + 1 });
    const note = (tone, ic, html) => `<div class="note-card ${tone}">${U().icon(ic)}<span>${html}</span></div>`;
    const details = [['Department', (S().getById('departments', r.department_id) || {}).name], ['Asked by', S().getUserFullName(r.requester_id)], ['Start from', loc(r.start_location_id || r.pickup_location_id)], ['Purpose', r.purpose],
      cat && cat.classification !== 'Goods' && ['Passengers', [r.passengers, r.passenger_names].filter(Boolean).join(' · ')],
      (r.goods_items || []).length && ['Goods', r.goods_items.map(g => `${g.material === 'Other' ? g.custom_material || 'Other' : g.material}: ${g.quantity} ${g.unit}${g.weight_kg ? `, ${U().kg(g.weight_kg)}` : ''}`).join('; ')],
      r.flight_number && ['Flight', `${r.flight_number}${r.flight_time ? ' at ' + r.flight_time : ''}`],
      r.return_needed && ['Return', r.return_time ? `Back by ${r.return_time}` : 'Yes'],
      r.vehicle_type_id && ['Vehicle type', (S().getById('vehicleTypes', r.vehicle_type_id) || {}).name],
      r.outside_self_arrange && ['Outside vehicle', 'The department arranges it'],
      r.instructions && ['Note for the driver', r.instructions],
      r.attachment && ['Attachment', typeof r.attachment === 'object' ? r.attachment.name : r.attachment],
      r.copied_from_request_id && ['Again for', r.copied_from_request_id]].filter(Boolean);
    return `<div class="screen-pad">
      ${U().card(`<div class="card-head"><span class="ic-pills">${U().chip(r.status)}</span>${U().priorityPill(r.priority)}</div>
        <div class="cr-label">${esc(word === 'Planned' ? 'Planned start' : word)}</div><div class="big-when">${esc(when)}</div>
        ${word === 'Needed by' ? '' : U().iconLine(...(firstFixedLine(r) || ['clock', '']))}
        ${U().iconLine(catIcon(cat), cat ? cat.name : 'Request')}`)}
      <div class="stack" data-notes>
        ${r.status === 'Rejected' ? note('danger', 'x-circle-fill', `<b>Not approved.</b> ${esc(r.rejection_reason || '')}`) : ''}
        ${r.status === 'Cancelled' ? note('danger', 'x-circle-fill', `<b>Cancelled</b>${r.cancelled_by ? ` by ${esc(r.cancelled_by)}` : ''}. ${esc(r.cancel_reason || '')}`) : ''}
        ${r.status === 'Change requested' ? note('warning', 'hourglass-split', `<b>Waiting for the production manager.</b> ${esc(lastAsk ? lastAsk.event : '')}`) : ''}
        ${r.outside_self_arrange && r.status === 'Pending' ? note('warning', 'hourglass-split', 'Waiting for the production manager. You can book the vehicle after the approval.') : ''}
        ${change ? global.Department.changeCard(change) : ''}
      </div>
      ${U().sectionTitle('Vehicle')}${rideCard(r, j, view, user)}
      ${U().sectionTitle(asked ? 'Asked stops' : 'Stops')}
      ${asked ? asked.map(card).join('') : own.map(t => RS().taskView(t, actor)).map(card).join('') || U().card('<p class="t-caption">—</p>')}
      ${r.status === 'In progress' ? `<div class="page-actions"><p class="t-body">Need another change? Call the production manager.</p>${phone ? `<a class="btn btn-soft btn-block" href="${esc(SC().telHref(phone))}">${U().icon('telephone-fill')}<span>Call the production manager</span></a>` : ''}</div>` : ''}
      ${U().sectionTitle('Details')}${U().card(U().keyValue(details))}
      ${U().sectionTitle('History')}${U().card(history.length ? U().timeline(history.map(e => ({ title: e.event, sub: [e.by, String(e.time).slice(0, 10) !== S().getRefDate() && V().formatDayShort(String(e.time).slice(0, 10))].filter(Boolean).join(' · '), planned: e.time, state: 'done' }))) : '<p class="t-caption">—</p>')}
      <div class="page-actions">
        ${canEdit ? `<a class="btn btn-primary btn-block" href="#/requests/${esc(r.id)}/edit">${r.status === 'Pending' ? 'Edit' : r.status === 'Approved' ? 'Request a change' : 'Change it again'}</a>` : ''}
        ${r.status === 'Partly done' ? `<a class="btn btn-primary btn-block" href="#/requests/new?again=${esc(r.id)}">${U().icon('arrow-repeat')}<span>Request again</span></a>` : ''}
        ${open ? U().btnDangerOutline('Cancel request', { attrs: { 'data-cancel-request': true } }) : ''}
      </div>
    </div>`;
  }

  // The trip while it runs: the vehicle's last position and this request's own stops.
  function mountLiveMap(el, r, j) {
    const pos = RS().pingsFor(j.id).pop();
    const points = RS().tasksOfRequest(r.id).map(t => S().getById('locations', t.location_id)).filter(p => p && p.latitude != null)
      .map(p => ({ lat: p.latitude, lng: p.longitude, tone: 'default', tag: P().shortName(p.name) }));
    if (pos) points.push({ lat: pos.latitude, lng: pos.longitude, tone: 'info', tagDir: 'bottom', tag: (S().getById('vehicles', j.vehicle_id) || {}).registration_number || 'Vehicle' });
    P().mountMap(el, { zoom: 13 }).setMarkers(points).fit();
  }

  global.App.route('/requests/:id', {
    ...REQ, title: (ctx) => ctx.params.id, screen: 'A13', header: 'inner', parent: '#/requests',
    render: (ctx) => {
      const r = S().getById('vehicleRequests', ctx.params.id);
      return sees(r, ctx.user) ? detailPage(r, ctx.user) : `<div class="screen-pad">${U().emptyState({ icon: 'search', text: 'This request was not found.' })}</div>`;
    },
    mount: (root, ctx) => {
      const r = S().getById('vehicleRequests', ctx.params.id);
      if (!sees(r, ctx.user)) return;
      const cancel = root.querySelector('[data-cancel-request]');
      if (cancel) cancel.addEventListener('click', () => openCancel(r));
      const share = root.querySelector('[data-share]');
      if (share) share.addEventListener('click', async () => {
        const text = share.dataset.shareText;
        if (navigator.share) { try { await navigator.share({ title: 'MSPV Transport', text }); } catch (e) { /* closed */ } return; }
        try { await navigator.clipboard.writeText(text); U().toast('Copied. Paste it in a message.'); } catch (e) { U().toast('This phone does not allow copying.', { error: true }); }
      });
      const mapEl = root.querySelector('[data-live-map]');
      const j = linkedJob(r) || RS().tripsOfRequest(r)[0];
      if (mapEl && j) mountLiveMap(mapEl, r, j);
    }
  });

  global.Requests = { myRequestsContent, requestCard, segmentOf, catIcon, whenWords, fmtWhen };
})(window);
