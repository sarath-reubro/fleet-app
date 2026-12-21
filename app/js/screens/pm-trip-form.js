(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const V = () => global.ValidationService;
  const RS = () => global.RequestService;
  const U = () => global.UI;
  const P = () => global.PMScreens;
  const A = () => global.App;
  const esc = value => U().esc(value);
  const path = '#/pm/trips/new';
  const labels = ['What kind of trip?', 'Trip details', 'When?', 'Vehicle and driver', 'Review'];
  const bars = ['Category', 'Details', 'Schedule', 'Vehicle'];
  let draft;

  const active = collection => S().peek(collection).filter(r => r.status === 'Active');
  const options = records => records.map(r => ({ value: r.id, label: r.name }));
  const category = id => S().getById('tripTypes', id);
  const isGoods = cat => cat.classification === 'Goods';
  const canEmergency = cat => !!(cat.is_emergency || cat.default_priority === 'Emergency');
  const newStop = cat => ({ location_id: '', activity: isGoods(cat) ? 'deliver' : 'drop', description: '', contact_name: '', contact_phone: '', planned_time: '' });
  const has = (cat, field) => (cat.extra_fields || []).includes(field);
  const draftStep = ctx => {
    const n = Number(ctx.query.get('step') || 1);
    const type = draft && category(draft.form.trip_type_id);
    return type && type.status !== 'Inactive' && n >= 1 && n <= 5 ? n : 1;
  };
  const stepUrl = step => path + '?step=' + step;
  const field = (form, name, label, opts = {}) => U().field({ name, label, value: form[name], ...opts });
  const select = (form, name, label, choices, opts = {}) => U().select({ name, label, value: form[name], options: choices, ...opts });
  const number = (form, name, label, min, opts = {}) => field(form, name, label, { type: 'number', inputmode: 'decimal', ...opts })
    .replace('type="number"', `type="number" min="${min}" step="any"`);
  const action = (label, key, icon) => U().btnSecondary(label, { icon, attrs: { [key]: true } });

  function newGoods(cat, first = false) {
    const settings = S().peekSettings();
    const materials = settings.materials || ['Other'];
    const units = settings.units || ['Pieces'];
    return {
      material: !first && /local purchase/i.test(cat.name) ? '' : (materials.includes('Laser-cut steel') ? 'Laser-cut steel' : materials[0]),
      custom_material: '', quantity: 1, unit: units.includes('Bundles') ? 'Bundles' : units[0], weight_kg: ''
    };
  }

  function init(ctx) {
    const auth = global.AppAuth.read();
    const key = JSON.stringify(auth);
    if (draft?.key === key && (ctx.query.has('step') || A().current?.path === ctx.path)) return;
    const round = Math.ceil((S().getNowMinutes() + 15) / 15) * 15;
    const base = active('locations').find(l => l.name === 'MSPV') || active('locations')[0] || {};
    draft = {
      key,
      form: {
        department_id: (RS().generalDepartment() || {}).id || '', trip_type_id: '', priority: 'Fixed', trip_date: ctx.query.get('date') || S().getRefDate(),
        start_time: V().minutesToTime(Math.min(22 * 60, round)),
        end_time: V().minutesToTime(Math.min(23 * 60 + 45, round + 120)),
        start_location_id: base.id || '', return_location_id: base.id || '',
        destination_action: F().PM_DESTINATIONS[0], passenger_count: 1, passenger_name: '', contact_number: '',
        goods_items: [], stops: [], driver_id: ctx.query.get('driver') || '', vehicle_id: ctx.query.get('vehicle') || '',
        vehicle_mode: 'company', outside_type_id: '', arranger_user_id: F().me().id, outside_note: ''
      }
    };
  }

  function categories(form) {
    const cats = S().peek('tripTypes').filter(c => c.status !== 'Inactive');
    const tile = c => `<button type="button" class="cat-row${canEmergency(c) ? ' urgent' : ''}" data-pm-category="${esc(c.id)}" aria-pressed="${form.trip_type_id === c.id}">
        <span class="ct-icon${isGoods(c) ? ' goods' : ''}">${U().icon(global.Requests.catIcon(c))}</span>
        <span class="cr-main"><b>${esc(c.name)}</b>${canEmergency(c) ? '<small>Goes first, with a loud alert</small>' : ''}</span>${U().icon(form.trip_type_id === c.id ? 'check-circle-fill' : 'chevron-right')}
      </button>`;
    const group = (label, list) => (list.length ? `${label ? U().sectionTitle(label) : ''}<div class="cat-rows">${list.map(tile).join('')}</div>` : '');
    return `${select(form, 'department_id', 'Department', options(RS().departments()), { required: true, hint: 'General is for company trips that belong to no department.' })}
      ${cats.length ? group('', cats.filter(canEmergency)) + group('Passenger', cats.filter(c => !canEmergency(c) && !isGoods(c))) + group('Goods', cats.filter(c => !canEmergency(c) && isGoods(c)))
        : U().emptyState({ icon: 'signpost-split', text: 'No active trip categories. Add a category in the admin panel.' })}`;
  }

  function passengerDetails(form, cat) {
    const flight = /airport/i.test(cat.name) || has(cat, 'flight_details');
    return `
      ${number(form, 'passenger_count', 'How many passengers?', 1, { required: true })}
      ${field(form, 'passenger_name', 'Passenger or contact name', { placeholder: 'Optional' })}
      ${field(form, 'contact_number', 'Contact number', { type: 'tel', placeholder: 'Optional' })}
      ${flight ? field(form, 'flight_number', 'Flight number') + field(form, 'flight_datetime', 'Flight date and time', { type: 'datetime-local' }) : ''}`;
  }

  function goodsDetails(form, cat) {
    const settings = S().peekSettings();
    return `<div data-pm-goods>${form.goods_items.map((item, i) => {
      const name = key => 'goods_' + i + '_' + key;
      const input = { [name('material')]: item.material, [name('custom_material')]: item.custom_material,
        [name('quantity')]: item.quantity, [name('unit')]: item.unit, [name('weight_kg')]: item.weight_kg };
      return `<div class="stop-card">
        ${/local purchase/i.test(cat.name) ? field(input, name('material'), 'Item or material', { required: true }) :
          select(input, name('material'), 'Material', settings.materials || ['Other'], { required: true })}
        ${item.material === 'Other' ? field(input, name('custom_material'), 'Material name', { required: true }) : ''}
        <div class="pm-grid">
          ${number(input, name('quantity'), 'Quantity', 1, { required: true })}
          ${select(input, name('unit'), 'Unit', settings.units || ['Pieces'], { required: true })}
        </div>
        ${number(input, name('weight_kg'), 'Weight (kg)', 0)}
        ${form.goods_items.length > 1 ? U().btnText('Remove item', { danger: true, attrs: { 'data-pm-remove-goods': i } }) : ''}</div>`;
    }).join('')}</div>${action('Add item', 'data-pm-add-goods', 'plus-lg')}`;
  }

  const section = (title, body) => `<section class="card form-card"><h3 class="card-title">${esc(title)}</h3>${body}</section>`;

  function stops(form) {
    const n = form.stops.length;
    const activities = Object.entries(RS().ACTIVITIES).map(([value, label]) => ({ value, label }));
    const tool = (i, dir, icon, off) => `<button type="button" class="icon-btn" data-pm-stop-${dir}="${i}" aria-label="Move stop ${i + 1} ${dir}"${off ? ' disabled' : ''}>${U().icon(icon)}</button>`;
    return `${global.AppPlaces.field({ label: 'Start from', name: 'start_location_id', value: form.start_location_id, required: true })}
      <div data-field="stops">${form.stops.map((stop, i) => {
        const name = key => 'stop_' + i + '_' + key;
        const input = Object.fromEntries(Object.entries(stop).map(([key, value]) => [name(key), value]));
        return `<div class="stop-card" data-pm-stop="${i}">
          <div class="stop-head"><span class="task-no">${i + 1}</span><span>Stop ${i + 1}</span>
            ${n > 1 ? `${tool(i, 'up', 'arrow-up', i === 0)}${tool(i, 'down', 'arrow-down', i === n - 1)}<button type="button" class="icon-btn danger" data-pm-remove-stop="${i}" aria-label="Remove stop ${i + 1}">${U().icon('trash')}</button>` : ''}</div>
          ${global.AppPlaces.field({ label: 'Place', name: name('location_id'), value: stop.location_id, required: true })}
          ${select(input, name('activity'), 'Activity', activities, { required: true })}
          ${field(input, name('description'), 'What to do', { placeholder: 'What happens at this stop' })}
          <div class="btn-row">${field(input, name('contact_name'), 'Contact name', { placeholder: 'Optional' })}${field(input, name('contact_phone'), 'Phone', { inputmode: 'tel', placeholder: 'Optional' })}</div>
          ${field(input, name('planned_time'), 'Planned time', { type: 'time' })}</div>`;
      }).join('')}</div>
      <div class="page-actions">${action('Add a stop', 'data-pm-add-stop', 'plus-lg')}${n > 2 ? action('Suggest an order', 'data-pm-suggest', 'magic') : ''}</div>`;
  }

  function details(form, cat) {
    return `
      ${section('Route and stops', stops(form))}
      ${section(isGoods(cat) ? 'Goods' : 'Passengers', isGoods(cat) ? goodsDetails(form, cat) : passengerDetails(form, cat))}
      ${section('Notes', `${U().textarea({ name: 'instructions', label: 'Note for the driver', value: form.instructions, rows: 2, placeholder: 'Optional' })}
      <label class="pm-attachment" for="pmAttachment">${U().icon('paperclip')}<span>${esc(form.attachment || 'Add an attachment')}</span>
      <input type="file" id="pmAttachment" name="attachment"></label>`)}`;
  }

  function schedule(form, cat) {
    const today = S().getRefDate();
    const days = Array.from({ length: 6 }, (_, i) => V().addDaysToDate(today, i));
    return `
      <div class="day-picks" role="group" aria-label="Day">${days.map((d, i) => `<button type="button" class="day-pick" data-pm-day="${d}" aria-pressed="${d === form.trip_date}"><small>${i === 0 ? 'Today' : esc(V().formatDayShort(d).slice(0, 3))}</small><b>${Number(d.slice(8))}</b></button>`).join('')}</div>
      ${field(form, 'trip_date', 'Date', { type: 'date', required: true })}
      <div class="pm-grid">
        ${field(form, 'start_time', 'Start time', { type: 'time', required: true })}
        ${field(form, 'end_time', 'Expected end', { type: 'time', required: true })}
      </div>
      <p class="sec-note" data-pm-nextday>${form.start_time && form.end_time && form.end_time < form.start_time ? 'The trip ends on the next day.' : ''}</p>
      ${U().chips({ label: 'Priority', name: 'priority', required: true, value: form.priority, options: [...(canEmergency(cat) ? ['Emergency'] : []), { value: 'Fixed', label: 'Fixed time' }, 'Flexible'], hint: canEmergency(cat) ? '' : `${cat.name} cannot be an Emergency.` })}
      ${select(form, 'destination_action', 'After the last stop', [{ value: F().PM_DESTINATIONS[0], label: 'The trip ends there' }, ...F().PM_DESTINATIONS.slice(1).map(v => ({ value: v, label: { 'Return to Base': 'Return to base', 'Wait at Destination': 'Wait there' }[v] || v }))])}
      ${form.destination_action === 'Return to Base' ? global.AppPlaces.field({ name: 'return_location_id', label: 'Return to', value: form.return_location_id, required: true }) : ''}`;
  }

  function onCall(form, models) {
    if (form.priority !== 'Emergency') return '';
    const { roster, drivers } = models;
    const rosterDriver = roster && S().getDriverWithUser(roster.driver_id);
    const vehicle = roster && S().getById('vehicles', roster.vehicle_id);
    const onCallDriver = roster && drivers.find(d => d.driver.id === roster.driver_id);
    const best = drivers.find(d => d.ok);
    return `<div class="pm-emergency" data-pm-oncall>
      <strong>${U().icon('exclamation-triangle-fill')} On call at ${esc(form.start_time)}</strong>
      <div>${roster ? `${esc(rosterDriver?.full_name || 'no driver')} with ${esc(vehicle ? `${vehicle.registration_number} ${vehicle.make} ${vehicle.model}` : 'no vehicle')} (${esc(roster.shift)} on-call)` : 'Nobody is on call at this time.'}</div>
      ${onCallDriver && !onCallDriver.ok ? `<div data-pm-oncall-busy>Not free now: ${esc(P().formatReason(onCallDriver.reasons.join('; ')))}</div>` : ''}
      ${best && (!roster || (onCallDriver && !onCallDriver.ok)) ? `<div data-pm-best>Best free driver: <b>${esc(best.driver.full_name)}</b>${roster && best.tags.length ? ' (' + esc(P().formatReason(best.tags.join(', ').toLowerCase())) + ')' : ''}</div>` : ''}
      ${roster ? action('Use on-call driver and vehicle', 'data-pm-use-oncall', 'telephone') : '<a class="btn btn-secondary" href="../index.html#/rosters" target="_blank" rel="noopener">Open on-call roster</a>'}
    </div>`;
  }

  const placesText = form => [form.start_location_id, ...form.stops.map(x => x.location_id)].filter((id, i, all) => id && id !== all[i - 1]).map(id => S().getLocationName(id)).join(' → ');

  function outsideFields(form) {
    const types = S().peek('vehicleTypes').filter(t => t.status !== 'Inactive');
    const own = t => !t.outside_only && S().peek('vehicles').some(v => v.vehicle_type_id === t.id && v.status === 'Active');
    types.sort((a, b) => Number(own(a)) - Number(own(b)));
    return `<div class="note-card info">${U().icon('truck')}<span>For a vehicle the company hires. It has no live tracking.</span></div>
      ${select(form, 'outside_type_id', 'Vehicle type', options(types), { placeholder: 'Choose a type', required: true })}
      ${select(form, 'arranger_user_id', 'Who arranges it?', F().pmArrangers().map(u => ({ value: u.id, label: `${S().getUserFullName(u.id)}${u.department_id ? ` (${RS().departmentName(u.department_id)})` : u.id === F().me().id ? ' (you)' : ''}` })), { required: true, hint: 'They are told when the trip is saved.' })}
      ${U().textarea({ name: 'outside_note', label: 'Note for the arranger', value: form.outside_note, rows: 2, max: 200, placeholder: 'For example: needs a side loader' })}`;
  }

  function assignments(form) {
    const pick = U().segmented([{ value: 'company', label: 'Company' }, { value: 'outside', label: 'Outside' }], form.vehicle_mode, { name: 'pm-mode' });
    if (form.vehicle_mode === 'outside') return pick + outsideFields(form);
    const models = F().pmTripOptions(form);
    const driver = models.drivers.find(d => d.driver.id === form.driver_id);
    const assignment = form.vehicle_id && form.driver_id ? F().validateTripAssignment(form) : null;
    return `${pick}
      ${onCall(form, models)}
      ${assignment && !assignment.ok ? `<div class="form-alert" data-pm-assignment-warning>${esc(P().formatReason(assignment.error))}</div>` : ''}
      ${assignment?.conflictText ? `<div class="form-alert" data-pm-assignment-warning>Busy at this time: ${esc(P().formatReason(assignment.conflictText))}.</div>` : ''}
      ${driver?.needsRelease ? `<div class="note-card"><span><strong>${esc(driver.driver.full_name)} is in production.</strong> A release is required.</span></div>` :
        (driver?.tags.includes('Overtime') ? '<div class="note-card">Outside duty hours. Counts as overtime.</div>' : '')}
      ${P().resources(models, form.vehicle_id, form.driver_id, { licences: true })}
      ${form.driver_id ? P().driverDay(form.driver_id, form.trip_date) : ''}`;
  }

  function review(form, cat) {
    const loc = id => S().getLocationName(id);
    const outside = form.vehicle_mode === 'outside';
    const assignment = F().validateTripAssignment(form);
    return `
      ${U().card(`<div class="card-head"><span class="ic-pills">${U().priorityPill(form.priority)}${outside ? '<span class="tag blue">Outside</span>' : ''}</span></div>
        <div class="big-when">${esc(cat.name)}</div>
        ${U().iconLine('calendar-event', `${V().formatDayShort(form.trip_date)} ${form.start_time}–${form.end_time}${form.end_time < form.start_time ? ' (next day)' : ''}`)}
        ${U().iconLine('building', RS().departmentName(form.department_id))}
        ${outside ? U().iconLine('truck', `${(S().getById('vehicleTypes', form.outside_type_id) || {}).name || ''}, arranged by ${S().getUserFullName(form.arranger_user_id)}`)
          : U().iconLine('person', S().getDriverName(form.driver_id)) + U().iconLine('truck', S().getVehicleFullLabel(form.vehicle_id))}
        ${U().iconLine(isGoods(cat) ? 'box-seam' : 'people', isGoods(cat) ? P().formatWeight(form.goods_items) : [`${form.passenger_count} passenger${Number(form.passenger_count) === 1 ? '' : 's'}`, form.passenger_name].filter(Boolean).join(' · '))}
        ${U().iconLine('airplane', form.flight_number)}${U().iconLine('chat-left-text', outside ? form.outside_note || form.instructions : form.instructions)}${U().iconLine('paperclip', form.attachment)}
        ${U().iconLine('arrow-return-left', form.destination_action === 'Return to Base' ? `Returns to ${loc(form.return_location_id)}` : form.destination_action === 'Wait at Destination' ? 'Waits at the last stop' : '')}`)}
      ${U().sectionTitle(form.stops.length > 1 ? 'Stops' : 'Stop')}
      ${U().card(`<ol class="plan-stops"><li><time>${esc(form.start_time)}</time><span><b>${esc(loc(form.start_location_id))}</b>Start</span></li>${form.stops.map(x => `<li><time>${esc(x.planned_time || '')}</time><span><b>${esc(loc(x.location_id))}</b>${esc([RS().ACTIVITIES[x.activity], x.description].filter(Boolean).join(' · '))}</span></li>`).join('')}</ol>`)}
      ${assignment.driver?.needsRelease ? '<div class="note-card">Release from production is required.</div>' : ''}
      ${assignment.conflictText ? `<div class="form-alert">Busy at this time: ${esc(P().formatReason(assignment.conflictText))}.</div>` : ''}`;
  }

  function render(ctx) {
    init(ctx);
    const form = draft.form;
    const step = draftStep(ctx);
    const cat = category(form.trip_type_id);
    const stepRenderers = [categories, details, schedule, assignments, review];
    return `<div class="screen-pad pm-screen pm-wizard">
      <ol class="step-bars" aria-label="${step < 5 ? `Step ${step} of 4` : 'All steps done'}">${bars.map((label, i) => `<li class="${i < step ? 'on' : ''}${i === step - 1 ? ' now' : ''}"><span>${label}</span></li>`).join('')}</ol>
      <div class="pm-step-head"><h2>${labels[step - 1]}</h2>
      ${step > 1 && step < 5 ? `<div class="stop-tags"><span class="tag blue">${esc([RS().departmentName(form.department_id), cat?.name].filter(Boolean).join(' · '))}</span>${step > 2 && placesText(form) ? `<span class="tag">${esc(placesText(form))}</span>` : ''}${form.priority === 'Emergency' ? U().priorityPill('Emergency') : ''}</div>` : ''}</div>
      ${P().errorBox}
      <form id="pmTripWizard" data-pm-wizard="${step}" novalidate>
        ${step === 4 ? `<div data-pm-assignment>${assignments(form)}</div>` : stepRenderers[step - 1](form, cat)}
      </form>
    </div>
    ${step > 1 ? `<div class="pm-wizard-actions big-action-bar" data-big-action>
      <button class="icon-btn" type="button" data-pm-prev aria-label="Previous step">${U().icon('chevron-left')}</button>
      ${U().btnPrimary(step === 5 ? 'Create trip' : step === 4 ? 'Review the trip' : 'Next', { type: 'submit', attrs: { 'data-pm-next': true, form: 'pmTripWizard' } })}
    </div>` : ''}`;
  }

  function selectCategory(form, id) {
    const cat = category(id);
    if (!cat || cat.status === 'Inactive') return;
    if (form.trip_type_id !== id) {
      const previous = category(form.trip_type_id);
      form.trip_type_id = id;
      form.priority = canEmergency(cat) ? 'Emergency' : cat.default_priority || 'Fixed';
      if (!previous || isGoods(previous) !== isGoods(cat)) form.stops = [newStop(cat)];
      if (isGoods(cat) && (!previous || !isGoods(previous))) form.goods_items = [newGoods(cat, true)];
      const vehicle = S().getById('vehicles', form.vehicle_id);
      if (vehicle && (vehicle.vehicle_class || 'Passenger') !== cat.classification) form.vehicle_id = '';
      if (form.priority === 'Emergency' && form.trip_date === S().getRefDate()) {
        form.start_time = S().getNowTime();
        form.end_time = V().minutesToTime(S().getNowMinutes() + 120);
      }
    }
    A().go(stepUrl(2));
  }

  function saveInput(form, el) {
    const match = /^(goods|stop)_(\d+)_(.+)$/.exec(el.name);
    if (match) {
      const [, group, index, field] = match;
      const item = (group === 'goods' ? form.goods_items : form.stops)[Number(index)];
      item[field] = el.type === 'number' && el.value !== '' ? Number(el.value) : el.value;
      if (field === 'planned_time') delete item.after;
    } else if (el.name === 'attachment') {
      if (el.files?.length) form.attachment = el.files[0].name;
    } else if (el.name) {
      form[el.name] = el.value;
      if (el.name === 'start_time' && el.value) form.stops.forEach(x => { if (x.after !== undefined) x.planned_time = V().minutesToTime((V().timeToMinutes(el.value) + x.after) % 1440); });
    }
  }

  function validation(form) {
    for (const [step, check] of [
      [2, () => F().validateTripDetails(form, category(form.trip_type_id))],
      [3, () => F().validateTripSchedule(form)],
      [4, () => F().validateTripAssignment(form)]
    ]) {
      const res = check();
      if (!res.ok) return { ...res, step };
      if (step === 4) return res;
    }
  }

  async function submitTrip(root, button, form, check) {
    button.disabled = true;
    const outside = form.vehicle_mode === 'outside';
    const complete = emergencyReason => {
      const result = F().createTrip({ ...form, confirmRelease: true, emergencyReason, confirmedConflicts: check.conflictText });
      if (result.ok) {
        draft = null;
        A().markFormDirty(false);
        U().toast(outside ? (form.arranger_user_id === F().me().id ? 'Trip saved. Arrange the vehicle next.' : `Trip saved. ${S().getUserFullName(form.arranger_user_id)} is told to arrange the vehicle.`) : 'Trip saved and assigned.');
        A().go(`#/pm/trip/${result.job.id}`, { replace: true });
      }
      return result;
    };
    try {
      if (!outside && !(await P().confirmRelease(check.driver, form.start_time, form.end_time))) return;
      if (check.conflicts.length) {
        const jobs = check.conflicts.some(c => c.kind === 'trip');
        const runs = check.conflicts.some(c => c.kind === 'run');
        P().reasonSheet({
          title: 'Emergency: take the vehicle or driver?',
          message: `Busy at this time: ${P().formatReason(check.conflictText)}. ${jobs ? 'Those trips go back to waiting for assignment. ' : ''}${runs ? 'The staff run goes back to needs driver.' : ''}`.trim(),
          label: 'Confirm emergency', submit: complete
        });
      } else {
        const result = complete('');
        if (!result.ok) P().showError(root, result);
      }
    } finally {
      button.disabled = false;
    }
  }

  // Suggest order: the shortest route through the stops typed so far, with the time at each.
  function suggestSheet(form) {
    const result = RS().suggestOrderDraft({ start_location_id: form.start_location_id, date: form.trip_date, start_time: form.start_time, stops: form.stops.map((x, i) => ({ id: String(i), location_id: x.location_id, activity: x.activity })) });
    if (!result.ok) { U().toast(form.stops.some(x => !x.location_id) ? 'Choose a place for every stop first.' : result.error, { error: true }); return; }
    const s = U().sheet({ title: 'Stop order', body: `<div class="band">${U().icon('magic')}<span>${esc(result.changed ? result.text : 'The stops are already in the shortest order.')}</span></div>
        <ol class="order-list">${result.order.map((o, i) => `<li><span class="task-no">${i + 1}</span><span class="ol-main"><b>${esc(o.place)}</b>${esc(o.time)}</span></li>`).join('')}</ol>`,
      actions: result.changed ? `${U().btnPrimary('Use this order', { attrs: { 'data-pm-submit': true } })}${U().btnText('Keep my order', { block: true, attrs: { 'data-order-keep': true } })}` : U().btnSecondary('Close', { attrs: { 'data-order-keep': true } }) });
    s.el.querySelector('[data-order-keep]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-pm-submit]')?.addEventListener('click', () => {
      // A time typed by hand stays. A suggested time is kept as minutes after the start, so it moves when the start moves.
      const start = V().timeToMinutes(form.start_time);
      form.stops = result.order.map(o => {
        const stop = form.stops[Number(o.task_id)];
        return stop.planned_time && stop.after === undefined ? stop : { ...stop, planned_time: o.time, after: (V().timeToMinutes(o.time) - start + 1440) % 1440 };
      });
      s.close();
      A().rerender();
    });
  }

  // Add to this trip, from the driver's day: only the stops go along, no new trip is made.
  async function joinTrip(form, jobId) {
    const job = S().getById('jobs', jobId);
    const no = job.trip_number || job.job_number;
    const names = form.stops.map(x => S().getLocationName(x.location_id)).join(', ');
    if (!(await U().confirmSheet({ title: `Add the stops to ${no}?`, icon: 'plus-circle', confirmLabel: 'Add to this trip', message: `${names} ${form.stops.length > 1 ? 'join' : 'joins'} ${no} as the last stop${form.stops.length > 1 ? 's' : ''}. No new trip is made. The goods or passengers you entered here do not go along.` }))) return;
    const result = F().addStopsToTrip(jobId, form.stops);
    if (!result.ok) { U().toast(result.error, { error: true }); return; }
    draft = null;
    A().markFormDirty(false);
    U().toast(`Added to ${no}. The driver is told.`);
    A().go(`#/pm/trip/${jobId}`, { replace: true });
  }

  function mount(root, ctx) {
    const form = draft.form;
    const step = draftStep(ctx);
    const cat = category(form.trip_type_id);
    const wizard = root.querySelector('[data-pm-wizard]');
    global.AppPlaces.wire(wizard);
    (root.querySelector('[data-pm-prev]') || document.querySelector('#fixedAction [data-pm-prev]'))?.addEventListener('click', A().back);
    const edit = e => {
      const name = e.target.name || '';
      saveInput(form, e.target);
      if (e.type !== 'change') return;
      if (name === 'start_time' || name === 'end_time') wizard.querySelector('[data-pm-nextday]').textContent = form.start_time && form.end_time && form.end_time < form.start_time ? 'The trip ends on the next day.' : '';
      if (['destination_action', 'attachment', 'trip_date'].includes(name) || name.endsWith('_material')) A().rerender();
    };
    wizard.addEventListener('input', edit);
    wizard.addEventListener('change', edit);
    wizard.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled) return;
      const d = btn.dataset;
      const redraw = () => { A().markFormDirty(); P().resultError(root); wizard.querySelector('[data-pm-assignment]').innerHTML = assignments(form); };
      if (d.pmCategory) { selectCategory(form, d.pmCategory); return; }
      if (btn.closest('[data-seg="pm-mode"]')) { form.vehicle_mode = d.value; redraw(); return; }
      if (d.dayAdd) { joinTrip(form, d.dayAdd); return; }
      if ('pmSuggest' in d) { suggestSheet(form); return; }
      if (d.pmDay) form.trip_date = d.pmDay;
      else if ('pmAddGoods' in d) form.goods_items.push(newGoods(cat));
      else if ('pmRemoveGoods' in d) form.goods_items.splice(Number(d.pmRemoveGoods), 1);
      else if ('pmAddStop' in d) form.stops.push(newStop(cat));
      else if ('pmRemoveStop' in d) form.stops.splice(Number(d.pmRemoveStop), 1);
      else if ('pmStopUp' in d || 'pmStopDown' in d) {
        const i = Number(d.pmStopUp ?? d.pmStopDown); const k = 'pmStopUp' in d ? i - 1 : i + 1;
        [form.stops[i], form.stops[k]] = [form.stops[k], form.stops[i]];
        form.stops.forEach(x => { if (x.after !== undefined) { x.planned_time = ''; delete x.after; } }); // the suggested times were for the other order
      } else if (d.pmVehicle || d.pmDriver || 'pmUseOncall' in d) {
        if (d.pmVehicle) form.vehicle_id = d.pmVehicle;
        if (d.pmDriver) form.driver_id = d.pmDriver;
        if ('pmUseOncall' in d) {
          const { roster } = F().pmTripOptions(form);
          if (roster) {
            form.driver_id = roster.driver_id;
            const vehicle = S().getById('vehicles', roster.vehicle_id);
            if (vehicle && (vehicle.vehicle_class || 'Passenger') === cat.classification) form.vehicle_id = vehicle.id;
          }
        }
        redraw();
        return;
      } else return;
      A().rerender();
    });
    wizard.addEventListener('submit', e => {
      e.preventDefault();
      const check = validation(form);
      if (!check.ok && check.step <= step) {
        if (check.step < step) {
          draft.error = check;
          A().go(stepUrl(check.step));
        } else P().showError(root, check);
        return;
      }
      if (step < 5) A().go(stepUrl(step + 1));
      else submitTrip(root, e.submitter || document.querySelector('[data-pm-next]'), form, check);
    });
    if (draft.error?.step === step) {
      P().showError(root, draft.error);
      delete draft.error;
    }
  }

  A().route('/pm/trips/new', { roles: ['Production Manager'], perm: ['create_trips'], title: 'New trip', screen: 'P04', parent: '#/pm/trips', render, mount });
})(window);
