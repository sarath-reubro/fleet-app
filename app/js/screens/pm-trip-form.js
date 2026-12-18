(function (global) {
  'use strict';

  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const V = () => global.ValidationService;
  const U = () => global.UI;
  const P = () => global.PMScreens;
  const A = () => global.App;
  const esc = value => U().esc(value);
  const path = '#/pm/trips/new';
  const labels = ['Category', 'Trip details', 'When and where', 'Vehicle and driver', 'Review'];
  let draft;

  const active = collection => S().peek(collection).filter(r => r.status === 'Active');
  const options = records => records.map(r => ({ value: r.id, label: r.name }));
  const category = id => S().getById('tripTypes', id);
  const isGoods = cat => cat.classification === 'Goods';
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
    const locs = active('locations');
    const round = Math.ceil((S().getNowMinutes() + 15) / 15) * 15;
    draft = {
      key,
      form: {
        trip_type_id: '', priority: 'Fixed', trip_date: ctx.query.get('date') || S().getRefDate(),
        start_time: V().minutesToTime(Math.min(22 * 60, round)),
        end_time: V().minutesToTime(Math.min(23 * 60 + 45, round + 120)),
        start_location_id: locs[0]?.id || '', end_location_id: locs[1]?.id || '', return_location_id: '',
        destination_action: F().PM_DESTINATIONS[0], passenger_count: 1, passenger_name: '', contact_number: '', hospital_mode: 'Drop',
        goods_items: [], stops: [], driver_id: ctx.query.get('driver') || '', vehicle_id: ctx.query.get('vehicle') || ''
      }
    };
  }

  function categories(form) {
    const cats = S().peek('tripTypes').filter(c => c.status !== 'Inactive');
    return cats.length ? `<div class="cat-grid pm-categories">${cats.map(c =>
      `<button type="button" class="cat-tile${c.default_priority === 'Emergency' ? ' pm-emergency-category' : ''}" data-pm-category="${esc(c.id)}" aria-pressed="${form.trip_type_id === c.id}">
        <span class="ct-icon${isGoods(c) ? ' goods' : ''}">${U().icon(global.Requests.catIcon(c))}</span>
        <span class="ct-title">${esc(c.name)}</span><span class="ct-sub">${esc(c.classification)}</span>
      </button>`).join('')}</div>` : U().emptyState({ icon: 'signpost-split', text: 'No active trip categories. Add a category in the admin panel.' });
  }

  function passengerDetails(form, cat) {
    const employees = active('users').map(u => ({ value: u.id, label: `${u.employee_id} · ${[u.first_name, u.last_name].filter(Boolean).join(' ')}` }));
    const group = /employee transport/i.test(cat.name) || has(cat, 'route');
    const hospital = /emergency hospital/i.test(cat.name);
    const flight = /airport/i.test(cat.name) || has(cat, 'flight_details');
    return `
      ${group ? select(form, 'employee_group_id', 'Employee group', options(active('employeeGroups')), { placeholder: 'Select group' }) +
        select(form, 'route_id', 'Route', options(active('routes')), { placeholder: 'None' }) : ''}
      ${hospital ? select(form, 'hospital_mode', 'Hospital journey', [
        { value: 'Drop', label: 'Hospital Drop' }, { value: 'Pick-up', label: 'Hospital Pick-up' }, 'Combined Drop & Return'
      ]) : ''}
      ${number(form, 'passenger_count', 'Passengers', 1, { required: true })}
      ${select(form, 'employee_id_ref', 'Select employee', employees, { placeholder: 'Manual entry' })}
      ${field(form, 'passenger_name', 'Passenger or contact name')}
      ${field(form, 'contact_number', 'Contact number', { type: 'tel' })}
      ${flight ? field(form, 'flight_number', 'Flight number') + field(form, 'flight_datetime', 'Flight date and time', { type: 'datetime-local' }) : ''}`;
  }

  function goodsDetails(form, cat) {
    const settings = S().peekSettings();
    return `<div data-pm-goods>${form.goods_items.map((item, i) => {
      const name = key => 'goods_' + i + '_' + key;
      const input = { [name('material')]: item.material, [name('custom_material')]: item.custom_material,
        [name('quantity')]: item.quantity, [name('unit')]: item.unit, [name('weight_kg')]: item.weight_kg };
      return U().card(`
        ${/local purchase/i.test(cat.name) ? field(input, name('material'), 'Item or material', { required: true }) :
          select(input, name('material'), 'Material', settings.materials || ['Other'], { required: true })}
        ${item.material === 'Other' ? field(input, name('custom_material'), 'Material name', { required: true }) : ''}
        <div class="pm-grid">
          ${number(input, name('quantity'), 'Quantity', 1, { required: true })}
          ${select(input, name('unit'), 'Unit', settings.units || ['Pieces'], { required: true })}
        </div>
        ${number(input, name('weight_kg'), 'Weight (kg)', 0)}
        ${form.goods_items.length > 1 ? U().btnText('Remove item', { danger: true, attrs: { 'data-pm-remove-goods': i } }) : ''}`);
    }).join('')}</div>${action('Add item', 'data-pm-add-goods', 'plus-lg')}`;
  }

  function stops(form, cat) {
    const activities = isGoods(cat) ? F().PM_GOODS_STOPS : F().PM_PASSENGER_STOPS;
    return `${U().sectionTitle('Stops and tasks')}
      ${form.stops.map((stop, i) => {
        const name = key => 'stop_' + i + '_' + key;
        const input = { [name('location_id')]: stop.location_id, [name('activity')]: stop.activity, [name('planned_time')]: stop.planned_time, [name('description')]: stop.description };
        return U().card(`
          ${select(input, name('location_id'), 'Location', options(active('locations')), { required: true })}
          ${select(input, name('activity'), 'Activity', activities, { required: true })}
          ${field(input, name('planned_time'), 'Planned time', { type: 'time' })}
          ${field(input, name('description'), 'Task or instructions')}
          ${U().btnText('Remove stop', { danger: true, attrs: { 'data-pm-remove-stop': i } })}`);
      }).join('')}
      ${action('Add stop or task', 'data-pm-add-stop', 'plus-lg')}`;
  }

  function details(form, cat) {
    return `
      ${isGoods(cat) ? goodsDetails(form, cat) : passengerDetails(form, cat)}
      ${U().textarea({ name: 'instructions', label: 'Instructions', value: form.instructions, rows: 2 })}
      <label class="pm-attachment" for="pmAttachment">${U().icon('paperclip')}<span>${esc(form.attachment || 'Add attachment')}</span>
      <input type="file" id="pmAttachment" name="attachment"></label>
      ${stops(form, cat)}`;
  }

  function schedule(form, cat) {
    const locations = options(active('locations'));
    return `
      ${field(form, 'trip_date', 'Trip date', { type: 'date', required: true })}
      <div class="pm-grid">
        ${field(form, 'start_time', 'Start time', { type: 'time', required: true })}
        ${field(form, 'end_time', 'Expected end', { type: 'time', required: true })}
      </div>
      ${form.start_time && form.end_time && form.end_time < form.start_time ? '<p class="t-caption">Expected end is on the next day.</p>' : ''}
      ${select(form, 'start_location_id', isGoods(cat) ? 'Collection location' : 'Start location', locations, { required: true })}
      ${select(form, 'end_location_id', isGoods(cat) ? 'Delivery location' : 'Destination', locations, { required: true })}
      ${select(form, 'destination_action', 'At the destination', F().PM_DESTINATIONS)}
      ${form.destination_action === 'Return to Base' ? select(form, 'return_location_id', 'Return location', locations, { placeholder: 'Choose location', required: true }) : ''}
      ${select(form, 'priority', 'Priority', ['Fixed', 'Flexible', 'Emergency'], { required: true })}`;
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

  function assignments(form) {
    const models = F().pmTripOptions(form);
    const driver = models.drivers.find(d => d.driver.id === form.driver_id);
    const assignment = form.vehicle_id && form.driver_id ? F().validateTripAssignment(form) : null;
    return `
      ${onCall(form, models)}
      ${assignment && !assignment.ok ? `<div class="form-alert" data-pm-assignment-warning>${esc(P().formatReason(assignment.error))}</div>` : ''}
      ${assignment?.conflictText ? `<div class="form-alert" data-pm-assignment-warning>Busy at this time: ${esc(P().formatReason(assignment.conflictText))}.</div>` : ''}
      ${driver?.needsRelease ? `<div class="note-card"><strong>${esc(driver.driver.full_name)} is in production.</strong> A release is required.</div>` :
        (driver?.tags.includes('Overtime') ? '<div class="note-card">Outside duty hours. Counts as overtime.</div>' : '')}
      ${P().resources(models, form.vehicle_id, form.driver_id, { licences: true })}`;
  }

  function review(form, cat) {
    const loc = id => S().getLocationName(id);
    const assignment = F().validateTripAssignment(form);
    return `
      ${U().card(U().keyValue([
        ['Category', cat.name], ['Priority', form.priority], ['Date', U().fullDate(form.trip_date)],
        ['Time', `${form.start_time}–${form.end_time}${form.end_time < form.start_time ? ' (next day)' : ''}`],
        ['From', loc(form.start_location_id)], ['To', loc(form.end_location_id)],
        ['At the destination', form.destination_action], ['Return to', form.return_location_id && form.destination_action === 'Return to Base' ? loc(form.return_location_id) : ''],
        ['Vehicle', S().getVehicleFullLabel(form.vehicle_id)], ['Driver', S().getDriverName(form.driver_id)],
        [isGoods(cat) ? 'Goods' : 'Passengers', isGoods(cat) ? P().formatWeight(form.goods_items) : [form.passenger_count, form.passenger_name].filter(Boolean).join(' · ')],
        ['Flight', form.flight_number], ['Instructions', form.instructions], ['Attachment', form.attachment]
      ].filter(([, value]) => value)))}
      ${form.stops.length ? U().sectionTitle('Stops and tasks') + U().card(U().timeline(form.stops.map(s => ({ title: loc(s.location_id), sub: s.description || s.activity, planned: s.planned_time })))) : ''}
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
      <div class="pm-step-head">${step < 5 ? `<span class="t-caption">Step ${step} of 4</span>` : ''}<h2>${labels[step - 1]}</h2>
      ${step > 1 && step < 5 ? `<p class="t-caption">${esc(cat?.name || '')}${form.priority === 'Emergency' ? ' · Emergency' : ''}</p>` : ''}</div>
      ${P().errorBox}
      <form id="pmTripWizard" data-pm-wizard="${step}" novalidate>
        ${step === 4 ? `<div data-pm-assignment>${assignments(form)}</div>` : stepRenderers[step - 1](form, cat)}
      </form>
    </div>
    ${step > 1 ? `<div class="pm-wizard-actions big-action-bar" data-big-action>
      <button class="icon-btn" type="button" data-pm-prev aria-label="Previous step">${U().icon('chevron-left')}</button>
      ${U().btnPrimary(step === 5 ? 'Create trip' : step === 4 ? 'Review trip' : 'Continue', { type: 'submit', attrs: { 'data-pm-next': true, form: 'pmTripWizard' } })}
    </div>` : ''}`;
  }

  function selectCategory(form, id) {
    const cat = category(id);
    if (!cat || cat.status === 'Inactive') return;
    if (form.trip_type_id !== id) {
      const previous = category(form.trip_type_id);
      form.trip_type_id = id;
      form.priority = cat.default_priority || 'Fixed';
      if (!previous || isGoods(previous) !== isGoods(cat)) form.stops = [];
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
    } else if (el.name === 'attachment') {
      if (el.files?.length) form.attachment = el.files[0].name;
    } else if (el.name) {
      form[el.name] = el.value;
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
    const complete = emergencyReason => {
      const result = F().createTrip({ ...form, confirmRelease: true, emergencyReason, confirmedConflicts: check.conflictText });
      if (result.ok) {
        draft = null;
        A().markFormDirty(false);
        U().toast('Trip saved and assigned.');
        A().go(`#/pm/trip/${result.job.id}`, { replace: true });
      }
      return result;
    };
    try {
      if (!(await P().confirmRelease(check.driver, form.start_time, form.end_time))) return;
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

  function mount(root, ctx) {
    const form = draft.form;
    const step = draftStep(ctx);
    const cat = category(form.trip_type_id);
    const wizard = root.querySelector('[data-pm-wizard]');
    document.querySelector('[data-pm-prev]')?.addEventListener('click', A().back);
    const edit = e => {
      saveInput(form, e.target);
      if (e.type !== 'change') return;
      const name = e.target.name;
      if (name === 'employee_id_ref' && e.target.value) {
        const employee = S().getById('users', e.target.value);
        if (employee) {
          form.passenger_name = S().getUserFullName(employee.id);
          form.contact_number = employee.phone || '';
        }
      }
      if (name === 'employee_id_ref' || name === 'destination_action' || name === 'attachment' || name.endsWith('_material')) A().rerender();
    };
    wizard.addEventListener('input', edit);
    wizard.addEventListener('change', edit);
    wizard.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled) return;
      const d = btn.dataset;
      if (d.pmCategory) { selectCategory(form, d.pmCategory); return; }
      if ('pmAddGoods' in d) form.goods_items.push(newGoods(cat));
      else if ('pmRemoveGoods' in d) form.goods_items.splice(Number(d.pmRemoveGoods), 1);
      else if ('pmAddStop' in d) form.stops.push({ location_id: form.start_location_id, activity: isGoods(cat) ? 'Task' : 'Pickup', planned_time: '', description: '' });
      else if ('pmRemoveStop' in d) form.stops.splice(Number(d.pmRemoveStop), 1);
      else if (d.pmVehicle || d.pmDriver || 'pmUseOncall' in d) {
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
        A().markFormDirty();
        P().resultError(root);
        wizard.querySelector('[data-pm-assignment]').innerHTML = assignments(form);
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
