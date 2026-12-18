(function (global) {
  'use strict';

  // Request a vehicle (A11), My requests (A12), Request detail (A13). Bible S02 scope 6.
  // The form follows the trip category (tripTypes: classification + extra_fields), as the admin's trip form does.
  // Writes: FieldService.submitRequest / cancelRequest (fields as seed REQ-0030).
  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const U = () => global.UI;
  const V = () => global.ValidationService;
  const esc = (v) => global.UI.esc(v);
  const SC = () => global.Screens;
  const REQ = { perm: ['request_vehicle'] };

  const loc = (id) => S().getLocationName(id);
  const catOf = (r) => S().getById('tripTypes', r.trip_type_id);
  const linkedJob = (r) => (r.linked_job_id ? S().getById('jobs', r.linked_job_id) : null);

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

  // The status the requester sees: the request status, then the trip's once it is on the road.
  function displayStatus(r) {
    const j = linkedJob(r);
    if (r.status === 'Approved' && j) {
      if (j.status === 'On Trip') return 'On Trip';
      if (j.status === 'Completed') return 'Completed';
      if (j.status === 'Cancelled') return 'Cancelled';
    }
    return r.status;
  }

  function segmentOf(r) {
    // v1.1 statuses: Change requested waits like Pending; In progress is on the road; Partly done is closed (past).
    if (r.status === 'Pending' || r.status === 'Change requested') return 'pending';
    if (r.status === 'In progress') return 'approved';
    if (r.status === 'Approved') {
      const j = linkedJob(r);
      if (j && ['Completed', 'Cancelled'].includes(j.status)) return 'past';
      if (!j && String(r.requested_start).slice(0, 10) < S().getRefDate()) return 'past';
      return 'approved';
    }
    return 'past';
  }

  function requestRow(r) {
    const cat = catOf(r);
    const d = String(r.requested_start || '').slice(0, 10);
    return U().listRow({
      time: U().time(r.requested_start), timeSub: U().dayLabel(d),
      title: cat ? cat.name : 'Trip request', sub: `${r.request_number} · ${loc(r.pickup_location_id)} → ${loc(r.drop_location_id)}`,
      chip: displayStatus(r), attrs: { 'data-request-row': true }, href: `#/requests/${encodeURIComponent(r.id)}`
    });
  }

  // ================================================================== A12 My requests
  const SEGS = [{ value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'past', label: 'Past' }];
  const EMPTY = {
    pending: 'No requests waiting. Need a vehicle? Send a request.',
    approved: 'No approved trips coming up.',
    past: 'No past requests yet.'
  };

  function myRequestsContent(ctx, segmentPath = '#/requests?seg=') {
    const all = F().myRequests(ctx.user.id);
    const counts = { pending: 0, approved: 0, past: 0 };
    all.forEach(r => { counts[segmentOf(r)]++; });
    const requested = ctx.query.get(ctx.role === 'Production Manager' && ctx.path === '/pm/requests' ? 'status' : 'seg');
    const seg = SEGS.some(s => s.value === requested) ? requested : (counts.pending || !counts.approved ? 'pending' : 'approved');
    const list = all.filter(r => segmentOf(r) === seg)
      .sort((a, b) => seg === 'past' ? String(b.requested_start).localeCompare(String(a.requested_start)) : String(a.requested_start).localeCompare(String(b.requested_start)));
    return `
      ${U().btnPrimary('Request a vehicle', { icon: 'plus-lg', attrs: { 'data-go': '#/requests/new' } })}
      <div style="margin-top:16px">${U().segmented(SEGS.map(s => ({ ...s, label: counts[s.value] ? `${s.label} (${counts[s.value]})` : s.label })), seg, { name: 'reqseg', hrefFor: v => segmentPath + v })}</div>
      ${list.length ? `<div class="card flush">${list.map(requestRow).join('')}</div>` : U().card(U().emptyState({ icon: seg === 'pending' ? 'inbox' : seg === 'approved' ? 'check2-circle' : 'clock-history', text: EMPTY[seg] }))}
    `;
  }

  global.App.route('/requests', {
    ...REQ, title: 'My requests', screen: 'A12',
    tab: (ctx) => (ctx.role === 'Department Head' ? 'requests' : null),
    header: (ctx) => (ctx.role === 'Department Head' ? 'tab' : 'inner'),
    render: ctx => `<div class="screen-pad">${myRequestsContent(ctx)}</div>`
  });

  // ================================================================== A11 Request a vehicle
  function categoryPicker() {
    const cats = S().peek('tripTypes').filter(t => t.status !== 'Inactive');
    const tile = (c) => `<a class="cat-tile" href="#/requests/new?type=${encodeURIComponent(c.id)}" data-cat="${esc(c.id)}">
      <span class="ct-icon${c.classification === 'Goods' ? ' goods' : ''}">${U().icon(catIcon(c))}</span><span class="ct-name">${esc(c.name)}</span></a>`;
    const group = (label, sub, list) => (list.length ? `${U().sectionTitle(label)}<p class="t-caption" style="margin:-4px 0 10px">${esc(sub)}</p><div class="cat-grid">${list.map(tile).join('')}</div>` : '');
    return `<div class="screen-pad">
      <p class="t-body" style="margin:0 0 4px">What is the trip for?</p>
      ${group('People', 'A car, van or bus with a driver', cats.filter(c => c.classification !== 'Goods'))}
      ${group('Goods', 'A pickup or truck for materials', cats.filter(c => c.classification === 'Goods'))}
    </div>`;
  }

  function locationOptions() {
    return S().peek('locations').filter(l => l.status !== 'Inactive')
      .map(l => ({ value: l.id, label: l.type ? `${l.name} (${l.type})` : l.name }));
  }

  function goodsItemHtml(i, g = {}) {
    const st = S().peekSettings();
    return `<div class="goods-item" data-goods-item="${i}">
      <div class="gi-head"><span class="t-label">Item ${i + 1}</span>${i > 0 ? U().btnText('Remove', { danger: true, attrs: { 'data-remove-item': i } }) : ''}</div>
      ${U().select({ label: 'Material', name: `g_material_${i}`, options: st.materials || [], value: g.material || '', placeholder: 'Choose', required: true })}
      <div data-gi-custom ${g.material === 'Other' ? '' : 'hidden'}>${U().field({ label: 'Which material?', name: `g_custom_${i}`, value: g.custom_material || '' })}</div>
      <div class="btn-row" style="gap:12px">
        <div style="flex:1;min-width:0">${U().field({ label: 'Quantity', name: `g_qty_${i}`, type: 'number', inputmode: 'decimal', value: g.quantity || '', required: true })}</div>
        <div style="flex:1;min-width:0">${U().select({ label: 'Unit', name: `g_unit_${i}`, options: st.units || [], value: g.unit || '', placeholder: 'Choose', required: true })}</div>
      </div>
      ${U().field({ label: 'Weight in kg', name: `g_kg_${i}`, type: 'number', inputmode: 'decimal', value: g.weight_kg || '', hint: 'Optional. Helps pick the right vehicle.' })}
    </div>`;
  }

  function requestForm(ctx, cat) {
    const u = ctx.user;
    const ref = S().getRefDate();
    const ef = cat.extra_fields || [];
    const isGoods = cat.classification === 'Goods';
    const locs = locationOptions();
    const fromDefault = u.accommodation_id || '';
    return `<form class="screen-pad" novalidate data-req-form data-type="${esc(cat.id)}">
      <div class="req-cat card">
        <span class="ct-icon${isGoods ? ' goods' : ''}">${U().icon(catIcon(cat))}</span>
        <div style="flex:1;min-width:0"><div class="t-caption">Trip for</div><div class="t-label" style="color:#000;font-size:16px">${esc(cat.name)}</div></div>
        <a class="btn btn-text" href="#/requests/new">Change</a>
      </div>
      <div data-form-alert></div>
      ${U().select({ label: 'From', name: 'pickup_location_id', options: locs, value: fromDefault, placeholder: 'Choose a place', required: true })}
      ${U().select({ label: 'To', name: 'drop_location_id', options: locs, value: '', placeholder: 'Choose a place', required: true })}
      <div class="btn-row" style="gap:12px">
        <div style="flex:1;min-width:0">${U().dateField({ label: 'Date', name: 'date', value: V().addDaysToDate(ref, 1), required: true })}</div>
        <div style="flex:1;min-width:0">${U().timeField({ label: 'Time', name: 'time', value: '', required: true })}</div>
      </div>
      ${isGoods ? `<div class="field" data-field="goods_items"><div class="field-label">Goods<span class="req" aria-hidden="true">*</span></div>
          <div data-goods-list>${goodsItemHtml(0)}</div>
          ${U().btnSecondary('Add another item', { icon: 'plus-lg', attrs: { 'data-add-item': true } })}
          <div class="field-foot"><div></div></div></div>`
        : `${U().stepper({ label: 'Passengers', name: 'passengers', value: 1, min: 1, max: 60, required: true, hint: 'Including you, if you travel.' })}
          ${U().field({ label: 'Guest details', name: 'guest_details', placeholder: 'Name and phone, if the trip is for a guest', hint: 'Optional.' })}`}
      ${ef.includes('flight_details') ? `<div class="btn-row" style="gap:12px">
          <div style="flex:1;min-width:0">${U().field({ label: 'Flight number', name: 'flight_number', placeholder: 'e.g. EK 532' })}</div>
          <div style="flex:1;min-width:0">${U().timeField({ label: 'Flight time', name: 'flight_time' })}</div></div>` : ''}
      ${ef.includes('hospital_details') ? U().chips({ label: 'Hospital', name: 'hospital_mode', options: [{ value: 'Drop', label: 'Drop' }, { value: 'Pick-up', label: 'Pick-up' }, { value: 'Combined Drop & Return', label: 'Drop and return' }], value: /pick/i.test(cat.name) ? 'Pick-up' : 'Drop' }) : ''}
      ${U().chips({ label: 'Return trip needed?', name: 'return_needed', options: [{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }], value: 'no' })}
      <div data-return hidden>${U().timeField({ label: 'Back by', name: 'return_time', required: true })}</div>
      ${U().textarea({ label: 'Purpose', name: 'purpose', placeholder: isGoods ? 'For example: steel needed at ARES for the next job' : 'For example: going on annual leave', max: 200, rows: 3, required: true })}
      ${U().textarea({ label: 'Note for the driver', name: 'instructions', placeholder: 'Anything the driver should know', max: 300, rows: 3, hint: 'Optional.' })}
      ${U().btnPrimary('Send request', { type: 'submit', icon: 'send' })}
      <p class="t-caption t-center" style="margin:12px 0 0">A production manager approves it and you get a message.</p>
    </form>`;
  }

  function readForm(form, cat) {
    const v = U().formValues(form);
    const out = {
      trip_type_id: cat.id, pickup_location_id: v.pickup_location_id, drop_location_id: v.drop_location_id, date: v.date, time: v.time,
      passengers: v.passengers !== undefined ? Number(v.passengers) : 0, guest_details: v.guest_details || '',
      purpose: v.purpose || '', instructions: v.instructions || '', return_needed: v.return_needed === 'yes', return_time: v.return_time || '',
      flight_number: v.flight_number || '', flight_time: v.flight_time || '', hospital_mode: v.hospital_mode || ''
    };
    if (cat.classification === 'Goods') {
      out.goods_items = [...form.querySelectorAll('[data-goods-item]')].map(el => {
        const i = el.dataset.goodsItem;
        return { material: v[`g_material_${i}`] || '', custom_material: v[`g_custom_${i}`] || '', quantity: v[`g_qty_${i}`] || '', unit: v[`g_unit_${i}`] || '', weight_kg: v[`g_kg_${i}`] || '' };
      });
    }
    return out;
  }

  function summaryHtml(f, cat) {
    const pairs = [['Trip for', cat.name], ['Date', `${U().fullDate(f.date)} at ${f.time}`], ['From', loc(f.pickup_location_id)], ['To', loc(f.drop_location_id)]];
    if (cat.classification === 'Goods') pairs.push(['Goods', f.goods_items.map(g => `${g.material === 'Other' ? g.custom_material : g.material}: ${g.quantity} ${g.unit}${g.weight_kg ? ` (${U().kg(g.weight_kg)})` : ''}`).join('; ')]);
    else pairs.push(['Passengers', f.passengers]);
    if (f.guest_details) pairs.push(['Guest', f.guest_details]);
    if (f.flight_number || f.flight_time) pairs.push(['Flight', `${f.flight_number}${f.flight_time ? ' at ' + f.flight_time : ''}`.trim()]);
    if (f.hospital_mode) pairs.push(['Hospital', f.hospital_mode]);
    if (f.return_needed) pairs.push(['Return', `Back by ${f.return_time}`]);
    pairs.push(['Purpose', f.purpose]);
    return U().keyValue(pairs);
  }

  // Confirm before sending (Part 2.5), showing what is sent.
  function confirmSummary(summary, ic) {
    return new Promise(resolve => {
      const s = U().sheet({
        title: 'Send this request?',
        body: `<div class="sh-icon">${U().icon(ic)}</div>${summary}`,
        actions: `${U().btnPrimary('Send request', { icon: 'send', attrs: { 'data-ok': true } })}${U().btnText('Check again', { block: true, attrs: { 'data-cancel': true } })}`,
        onClose: (r) => resolve(r === true)
      });
      s.el.querySelector('[data-ok]').addEventListener('click', () => s.close(true));
      s.el.querySelector('[data-cancel]').addEventListener('click', () => s.close(false));
    });
  }

  global.App.route('/requests/new', {
    ...REQ, title: 'Request a vehicle', screen: 'A11', header: 'inner', parent: '#/requests',
    render: (ctx) => {
      const type = ctx.query.get('type');
      const cat = type ? S().getById('tripTypes', type) : null;
      if (!cat || cat.status === 'Inactive') return categoryPicker();
      return requestForm(ctx, cat);
    },
    mount: (root, ctx) => {
      const form = root.querySelector('[data-req-form]');
      if (!form) return;
      const cat = S().getById('tripTypes', form.dataset.type);
      const ref = S().getRefDate();
      form.querySelector('[name=date]').setAttribute('min', ref);
      let nextIndex = 1;
      form.addEventListener('change', (e) => {
        const v = U().formValues(form);
        form.querySelector('[data-return]').hidden = v.return_needed !== 'yes';
        const sel = e.target.closest('select[name^="g_material_"]');
        if (sel) sel.closest('[data-goods-item]').querySelector('[data-gi-custom]').hidden = sel.value !== 'Other';
      });
      form.addEventListener('click', (e) => {
        if (e.target.closest('[data-add-item]')) {
          form.querySelector('[data-goods-list]').insertAdjacentHTML('beforeend', goodsItemHtml(nextIndex++));
          global.App.markFormDirty(true);
          return;
        }
        const rm = e.target.closest('[data-remove-item]');
        if (rm) rm.closest('[data-goods-item]').remove();
      });
      let confirming = false;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (confirming) return;
        const f = readForm(form, cat);
        const errors = F().validateRequest(f, ctx.user);
        if (Object.keys(errors).length) {
          SC().showErrors(form, { ok: false, errors });
          const first = form.querySelector('.field.has-error');
          if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
          return;
        }
        SC().showErrors(form, { ok: true });
        confirming = true;
        const ok = await confirmSummary(summaryHtml(f, cat), catIcon(cat));
        confirming = false;
        if (!ok) return;
        const res = F().submitRequest(f);
        if (!res.ok) { SC().showErrors(form, res); return; }
        global.App.markFormDirty(false);
        global.App.go(`#/requests/${encodeURIComponent(res.request.id)}`, { replace: true });
        U().toast('Request sent to the production managers');
      });
    }
  });

  // ================================================================== A13 Request detail
  function shareText(r, cat, j, drv, veh) {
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

  function timelineItems(r, j, role) {
    const items = [{ title: 'Request sent', sub: r.created_at ? U().dayLabel(r.created_at.slice(0, 10)) : '', planned: r.created_at || null, state: 'done' }];
    if (r.status === 'Pending') items.push({ title: role === 'Production Manager' ? 'Waiting for another approver' : 'Waiting for a production manager', sub: 'You get a message when it is approved.', state: 'current' });
    if (r.status === 'Rejected') items.push({ title: `Rejected${r.reviewed_by ? ' by ' + r.reviewed_by : ''}`, sub: r.rejection_reason || '', planned: r.reviewed_at, state: 'bad' });
    const oldAppDefault = r.approval_remarks === 'Approved by Admin' && /\(app\)$/.test(r.reviewed_by);
    if (r.reviewed_at && (r.status === 'Approved' || (r.status === 'Cancelled' && r.linked_job_id))) items.push({ title: `Approved${r.reviewed_by ? ' by ' + r.reviewed_by : ''}`, sub: oldAppDefault ? '' : r.approval_remarks || '', planned: r.reviewed_at, state: 'done' });
    if (j) {
      const tn = j.trip_number || j.job_number;
      if (j.status === 'Cancelled') items.push({ title: `Trip ${tn} cancelled`, sub: j.cancel_reason || '', state: 'bad' });
      else {
        items.push({ title: `Trip ${tn}: driver assigned`, sub: `${U().dayLabel(j.date)} at ${U().time(j.planned_start)}`, state: j.status === 'Assigned' ? 'current' : 'done' });
        if (j.status === 'On Trip') items.push({ title: 'On the way', sub: j.actual_start ? `Started ${U().time(j.actual_start)}` : '', planned: j.actual_start, state: 'current' });
        if (j.status === 'Completed') items.push({ title: 'Trip done', sub: j.actual_end ? `Finished ${U().time(j.actual_end)}` : '', planned: j.actual_end, state: 'done' });
      }
    }
    if (r.status === 'Cancelled') items.push({ title: 'Cancelled', sub: r.cancel_reason || '', state: 'bad' });
    return items;
  }

  function rideBlock(r, cat, j) {
    if (!j || j.status === 'Cancelled') return '';
    const drv = j.driver_id ? S().getDriverWithUser(j.driver_id) : null;
    const veh = j.vehicle_id ? S().getById('vehicles', j.vehicle_id) : null;
    const text = shareText(r, cat, j, drv, veh);
    return `${U().sectionTitle('Your ride')}
      <div class="card ride-approved">
        <div class="ra-when"><div class="ride-time num">${esc(U().time(j.planned_start))}</div><div class="ride-day">${esc(/^(Today|Tomorrow)$/.test(U().dayLabel(j.date)) ? `${U().dayLabel(j.date)} · ${U().fullDate(j.date)}` : U().fullDate(j.date))}</div></div>
        ${veh ? `<div class="ra-vehicle">${U().vehicleThumb(veh, { size: 'lg' })}<div class="ra-plate">${esc(veh.registration_number)}</div><div class="t-caption">${esc(`${veh.make} ${veh.model}`)} · ${esc(veh.vehicle_type || '')}</div></div>` : ''}
        ${drv ? `<div class="ra-driver">${U().avatar(drv.full_name)}<div style="flex:1;min-width:0"><div class="t-label" style="color:#000">${esc(drv.full_name)}</div><div class="t-caption num">${esc(drv.phone || '')} · Driver</div></div>
          ${drv.phone ? `<a class="icon-btn call" href="${esc(SC().telHref(drv.phone))}" aria-label="Call ${esc(drv.full_name)}">${U().icon('telephone-fill')}</a>` : ''}</div>` : ''}
        <a class="btn btn-secondary btn-block" href="${esc('https://wa.me/?text=' + encodeURIComponent(text))}" target="_blank" rel="noopener" data-share data-share-text="${esc(text)}"><i class="bi bi-whatsapp" aria-hidden="true"></i><span>Share with guest</span></a>
      </div>`;
  }

  const CANCEL_REASONS = ['Plans changed', 'Not needed any more', 'Wrong details', 'Other'];

  function openCancel(r, j) {
    const approved = r.status === 'Approved' && j && j.status !== 'Cancelled';
    const tn = j ? (j.trip_number || j.job_number) : '';
    const drv = approved && j.driver_id ? S().getDriverName(j.driver_id) : '';
    const s = U().sheet({
      title: approved ? 'Cancel this trip?' : 'Cancel this request?',
      body: `<form novalidate data-cancel-form>
        <div class="sh-icon danger">${U().icon('x-circle')}</div>
        <p class="sh-msg">${approved ? `Trip ${esc(tn)} is cancelled${drv ? ' and ' + esc(drv) + ' is told' : ''}. The production managers are told too.` : 'The production managers are told. You can send a new request later.'}</p>
        <div data-form-alert></div>
        ${U().chips({ label: 'Why?', name: 'reason', options: CANCEL_REASONS, required: true })}
        <div data-cancel-other hidden>${U().field({ label: 'Tell us more', name: 'other' })}</div>
      </form>`,
      actions: `${U().btnDanger(approved ? 'Cancel trip' : 'Cancel request', { attrs: { 'data-cancel-ok': true } })}${U().btnText('Keep it', { block: true, attrs: { 'data-cancel-keep': true } })}`
    });
    const form = s.el.querySelector('[data-cancel-form]');
    form.addEventListener('change', () => { form.querySelector('[data-cancel-other]').hidden = U().formValues(form).reason !== 'Other'; });
    s.el.querySelector('[data-cancel-keep]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-cancel-ok]').addEventListener('click', () => {
      const v = U().formValues(form);
      const reason = v.reason === 'Other' ? (v.other || '').trim() : v.reason;
      if (v.reason === 'Other' && !reason) { SC().showErrors(form, { ok: false, field: 'other', error: 'Say why, in a few words.' }); return; }
      const res = F().cancelRequest(r.id, reason);
      SC().showErrors(form, res);
      if (!res.ok) return;
      s.close(true);
      U().toast(res.tripCancelled ? `Trip ${tn} cancelled. The driver is told.` : 'Request cancelled.');
      global.App.rerender();
    });
  }

  global.App.route('/requests/:id', {
    ...REQ, title: (ctx) => ctx.params.id, screen: 'A13', header: 'inner', parent: '#/requests',
    render: (ctx) => {
      const r = S().getById('vehicleRequests', ctx.params.id);
      if (!r || r.requester_id !== ctx.user.id) return `<div class="screen-pad">${U().emptyState({ icon: 'search', text: 'This request was not found in your requests.', action: 'My requests', href: '#/requests' })}</div>`;
      const cat = catOf(r);
      const j = linkedJob(r);
      const isGoods = cat && cat.classification === 'Goods';
      const st = displayStatus(r);
      const canCancel = ['Pending', 'Approved'].includes(r.status) && !(j && ['On Trip', 'Completed', 'Cancelled'].includes(j.status));
      const details = [['Date', `${U().fullDate(String(r.requested_start).slice(0, 10))} at ${U().time(r.requested_start)}`], ['From', loc(r.pickup_location_id)], ['To', loc(r.drop_location_id)]];
      if (isGoods) details.push(['Goods', (r.goods_items || []).map(g => `${g.material === 'Other' ? g.custom_material : g.material}: ${g.quantity} ${g.unit}${g.weight_kg ? ` (${U().kg(g.weight_kg)})` : ''}`).join('; ') || '—']);
      else details.push(['Passengers', r.passengers]);
      if (r.guest_details) details.push(['Guest', r.guest_details]);
      details.push(['Purpose', r.purpose]);
      if (r.instructions) details.push(['Notes', r.instructions]);
      return `<div class="screen-pad">
        <div class="card req-head">
          <span class="ct-icon${isGoods ? ' goods' : ''}">${U().icon(catIcon(cat))}</span>
          <div style="flex:1;min-width:0"><div class="t-label" style="color:#000;font-size:17px">${esc(cat ? cat.name : 'Trip request')}</div><div class="t-caption">${esc(r.request_number)}</div></div>
          ${U().chip(st)}
        </div>
        ${r.status === 'Rejected' ? `<div class="form-alert" role="status"><i class="bi bi-x-circle-fill" aria-hidden="true"></i><span>Not approved${r.rejection_reason ? ': ' + esc(r.rejection_reason) : ''}. Call a production manager if you still need a vehicle.</span></div>` : ''}
        ${rideBlock(r, cat, j)}
        ${U().sectionTitle('Status')}
        ${U().card(U().timeline(timelineItems(r, j, ctx.role)))}
        ${U().sectionTitle('Details')}
        ${U().card(U().keyValue(details))}
        ${canCancel ? `<div style="margin-top:16px">${U().btnText(r.status === 'Approved' ? 'Cancel this trip' : 'Cancel request', { danger: true, block: true, icon: 'x-circle', attrs: { 'data-cancel-request': true } })}</div>` : ''}
      </div>`;
    },
    mount: (root, ctx) => {
      const r = S().getById('vehicleRequests', ctx.params.id);
      if (!r) return;
      const c = root.querySelector('[data-cancel-request]');
      if (c) c.addEventListener('click', () => openCancel(r, linkedJob(r)));
      const sh = root.querySelector('[data-share]');
      if (sh) sh.addEventListener('click', (e) => {
        if (navigator.share) {
          e.preventDefault();
          navigator.share({ title: 'MSPV Transport', text: sh.dataset.shareText }).catch(() => { /* closed */ });
        }
      });
    }
  });

  global.Requests = { myRequestsContent, requestRow, displayStatus, segmentOf, catIcon };
})(window);
