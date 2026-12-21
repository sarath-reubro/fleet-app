(function (global) {
  'use strict';

  // Arrange an outside vehicle (P12): the list, and one booking for its arranger or a planner.
  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const RS = () => global.RequestService;
  const U = () => global.UI;
  const SC = () => global.Screens;
  const esc = (v) => global.UI.esc(v);
  const WAITING = 'Waiting for the production manager';

  const typeName = (id) => (S().getById('vehicleTypes', id) || {}).name || 'Outside vehicle';
  const loc = (id) => (id ? S().getLocationName(id) : '');

  // What has to be booked, from the trip once it is approved, else from the request.
  function jobOf({ booking, request }) {
    const job = booking ? S().getById('jobs', booking.job_id) : null;
    const req = request || (booking && booking.request_id ? S().getById('vehicleRequests', booking.request_id) : null);
    const tasks = job ? RS().tasksOfTrip(job.id).filter(t => t.status !== 'Cancelled') : (req ? RS().tasksOfRequest(req.id) : []);
    const start = job ? job.start_location_id : req.start_location_id;
    const places = [start, ...tasks.map(t => t.location_id)].filter((id, i, all) => id && id !== all[i - 1]);
    const goods = ((req && req.goods_items && req.goods_items.length ? req.goods_items : job && job.goods_items) || []);
    return {
      job, req, tasks, state: booking ? booking.status : WAITING,
      number: job ? job.trip_number || job.job_number : req.request_number,
      type: typeName((booking && booking.vehicle_type_id) || (job && job.outside_vehicle_type_id) || (req && req.vehicle_type_id)),
      department: (S().getById('departments', (req && req.department_id) || (job && job.department_id)) || {}).name || 'General (company)',
      priority: (req && req.priority) || (job && job.priority) || 'Fixed',
      when: job ? global.Requests.fmtWhen(job.planned_start) : global.Requests.whenWords(req),
      route: places.map(loc).join(' → '),
      goods: goods.map(g => `${g.material === 'Other' ? g.custom_material || 'Other' : g.material}: ${g.quantity} ${g.unit}${g.weight_kg ? ` (${U().kg(g.weight_kg)})` : ''}`).join('; '),
      people: Number((req && req.passengers) || (job && job.passenger_count) || 0),
      note: (booking && booking.note) || ''
    };
  }

  function card(x, { href, action } = {}) {
    const j = jobOf(x);
    const b = x.booking;
    return U().infoCard({
      id: j.number, href, action, pills: U().chip(b ? b.status : 'Pending'), title: `${j.type}, ${j.when.replace(/^Requested /, '')}`,
      lines: [['signpost-split', j.route], ['building', j.department, 'muted'],
        b && b.supplier && ['truck', [b.supplier, b.vehicle_number].filter(Boolean).join(' · ')],
        !b && ['hourglass-split', WAITING, 'warn']]
    });
  }

  const planner = (user) => RS().isPlanner(RS().actorUser(user.id));
  const waitingFor = (user) => F().myRequests(user.id).filter(r => r.outside_self_arrange && r.status === 'Pending');
  const SEGS = { arrange: ['To arrange'], booked: ['Booked'], done: ['Completed', 'Cancelled'] };

  global.App.route('/outside', {
    title: 'Outside vehicles', screen: 'P12', header: 'inner', roles: ['Department Head', 'Production Manager'], perm: ['arrange_outside', 'approve_requests'],
    render: (ctx) => {
      const u = ctx.user;
      const all = S().peek('outsideBookings').filter(b => planner(u) || b.arranger_user_id === u.id);
      const wait = planner(u) ? [] : waitingFor(u);
      const seg = SEGS[ctx.query.get('seg')] ? ctx.query.get('seg') : 'arrange';
      const of = (k) => all.filter(b => SEGS[k].includes(b.status));
      const when = (b) => (S().getById('jobs', b.job_id) || {}).planned_start || '';
      const rows = of(seg).sort((a, b) => (seg === 'done' ? when(b).localeCompare(when(a)) : when(a).localeCompare(when(b))));
      const cards = [...rows.map(b => card({ booking: b }, { href: `#/outside/${b.id}` })), ...(seg === 'arrange' ? wait.map(r => card({ request: r }, { href: `#/outside/${r.id}` })) : [])];
      const count = { arrange: of('arrange').length + wait.length, booked: of('booked').length, done: of('done').length };
      return `<div class="screen-pad">
        ${U().segmented([['arrange', 'To arrange'], ['booked', 'Booked'], ['done', 'Done']].map(([value, label]) => ({ value, label: `${label} (${count[value]})` })), seg, { name: 'outseg', hrefFor: v => `#/outside?seg=${v}` })}
        <div class="stack">${cards.join('') || U().card(U().emptyState({ icon: 'truck', text: { arrange: 'No outside vehicle to arrange.', booked: 'No outside vehicle is booked.', done: 'No finished bookings yet.' }[seg] }))}</div>
      </div>`;
    }
  });

  // The booking of the link, or the head's own request that still waits for approval. Null when this person may not see it.
  function load(id, user) {
    const actor = RS().actorUser(user.id);
    let booking = S().getById('outsideBookings', id);
    const request = booking ? null : S().getById('vehicleRequests', id);
    if (request) {
      const st = RS().outsideStateForRequest(request.id);
      booking = st && st.booking;
      if (!booking) return st && (RS().actsForRequester(actor, request) || RS().isPlanner(actor)) ? { request, booking: null } : null;
    }
    return booking && RS().canArrange(booking, actor) ? { booking, request: null } : null;
  }

  function bookingForm(b) {
    return `<form data-book-form novalidate><div data-form-alert></div>
      ${U().field({ label: 'Supplier', name: 'supplier', value: b.supplier || '', required: true })}
      ${U().field({ label: 'Vehicle number', name: 'vehicle_number', value: b.vehicle_number || '', required: true })}
      ${U().field({ label: 'Driver name', name: 'driver_name', value: b.driver_name || '', required: true })}
      ${U().field({ label: 'Driver phone', name: 'driver_phone', value: b.driver_phone || '', required: true, inputmode: 'tel' })}
      ${U().field({ label: 'Cost in AED', name: 'cost', value: b.cost ?? '', inputmode: 'decimal', placeholder: 'Optional' })}
      ${U().btnPrimary(b.status === 'Booked' ? 'Save booking' : 'Record booking', { type: 'submit', attrs: { 'data-book-save': true } })}
    </form>`;
  }

  function page(found, user) {
    const b = found.booking;
    const j = jobOf(found);
    const byHead = j.req && j.req.outside_self_arrange;
    const money = (n) => (n === null || n === undefined || n === '' ? '—' : `AED ${Number(n).toLocaleString('en-GB')}`);
    const head = U().card(`<div class="card-head"><span class="ic-id num">${esc([j.job && j.number, j.req && j.req.request_number].filter(Boolean).join(' · '))}</span><span class="ic-pills">${U().priorityPill(j.priority)}${U().chip(b ? b.status : 'Pending')}</span></div>
      <div class="big-when">${esc(j.type)}</div>
      ${U().iconLine('calendar-event', j.when)}
      ${U().iconLine('signpost-split', j.route)}
      ${U().iconLine('building', j.department)}
      ${U().iconLine('box-seam', j.goods)}
      ${!j.goods && j.people ? U().iconLine('people', `${j.people} passenger${j.people === 1 ? '' : 's'}`) : ''}
      ${j.req && j.req.return_needed ? U().iconLine('arrow-return-left', `Return${j.req.return_time ? `, back by ${j.req.return_time}` : ' needed'}`) : ''}
      ${j.req ? U().iconLine('chat-left-text', j.req.purpose) : ''}
      ${b ? U().iconLine('person-check', `${S().getUserFullName(b.arranger_user_id) || b.arranger_name || '—'} arranges it`) : ''}
      ${j.note ? `<div class="ic-quote">${esc(j.note)}</div>` : ''}
      ${j.tasks.some(t => t.description) ? `<div class="line-top">${j.tasks.filter(t => t.description).map(t => U().iconLine('geo-alt', { html: `<b>${esc(loc(t.location_id))}</b><br>${esc(t.description)}` })).join('')}</div>` : ''}
      <p class="map-foot">${U().icon('info-circle')}Outside vehicles have no live tracking.</p>`);
    if (!b) return `<div class="screen-pad stack">${head}<div class="note-card warning">${U().icon('hourglass-split')}<span><b>${WAITING}.</b> You can book the vehicle after the approval.</span></div>
      <a class="btn btn-secondary btn-block" href="${planner(user) ? '#/pm/request/' : '#/requests/'}${esc(j.req.id)}">Open the request</a></div>`;
    const details = U().card(`<h2 class="card-title">Booking</h2>${U().keyValue([['Supplier', b.supplier], ['Vehicle', b.vehicle_number], ['Cost', money(b.cost)]])}
      ${b.driver_name ? `<div class="line-top">${U().contactRow({ name: b.driver_name, sub: 'Driver', phone: b.driver_phone, telHref: SC().telHref })}</div>` : ''}`);
    if (b.status === 'To arrange') {
      return `<div class="screen-pad stack" data-outside="${esc(b.id)}">${byHead ? `<div class="band">${U().icon('check-circle')}<span>Approved: you can book the ${esc(j.type.toLowerCase())} now.</span></div>` : ''}${head}
        ${U().card(`<h2 class="card-title">Booking details</h2>${bookingForm(b)}`)}
        ${U().btnText('Cancel arrangement', { danger: true, block: true, attrs: { 'data-cancel-outside': true } })}</div>`;
    }
    if (b.status === 'Booked') {
      return `<div class="screen-pad stack" data-outside="${esc(b.id)}">${head}${details}
        <div data-book-wrap hidden>${U().card(`<h2 class="card-title">Change the booking</h2>${bookingForm(b)}`)}</div>
        ${U().btnPrimary('Mark done', { icon: 'check-lg', attrs: { 'data-mark-done': true } })}
        ${U().btnSecondary('Change booking', { attrs: { 'data-change-booking': true } })}
        ${U().btnText('Cancel arrangement', { danger: true, block: true, attrs: { 'data-cancel-outside': true } })}</div>`;
    }
    const result = b.status === 'Completed'
      ? [['Result', RS().OUTCOMES[b.outcome] || '—'], b.outcome_remark && ['Remark', b.outcome_remark]]
      : [['Cancelled', b.cancelled_at ? SC().whenText(b.cancelled_at) : '—'], ['Reason', b.cancel_reason]];
    return `<div class="screen-pad stack">${head}${U().card(`<h2 class="card-title">${esc(b.status)}</h2>${U().keyValue(result.filter(Boolean))}`)}${b.supplier ? details : ''}</div>`;
  }

  function openDone(b) {
    const s = U().sheet({
      title: 'Mark done', body: `<p class="sh-msg">How did it go?</p><div data-form-alert></div>${U().outcomePicker()}`,
      actions: `${U().btnPrimary('Mark done', { attrs: { 'data-done-ok': true } })}${U().btnText('Not now', { block: true, attrs: { 'data-cancel': true } })}`
    });
    s.el.querySelector('[data-cancel]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-done-ok]').addEventListener('click', () => {
      const v = U().formValues(s.el);
      const res = F().markOutsideDone(b.id, { outcome: v.outcome, remark: v.outcome === 'done' ? '' : v.remark });
      if (!res.ok) { SC().showErrors(s.el, res); return; }
      s.close(true); U().toast('Marked done'); global.App.rerender();
    });
  }

  function openCancel(b) {
    const r = b.request_id ? S().getById('vehicleRequests', b.request_id) : null;
    const s = U().sheet({
      title: 'Cancel this arrangement?',
      body: `<p class="sh-msg">${r ? `${esc(r.request_number)} goes back to the production managers, who plan it again.` : 'The trip is cancelled. The production managers are told.'}${b.status === 'Booked' ? ` Tell ${esc(b.supplier || 'the supplier')} yourself.` : ''}</p>
        <div data-form-alert></div>${U().textarea({ label: 'Reason', name: 'reason', required: true, max: 300, rows: 3 })}`,
      actions: `${U().btnDanger('Cancel arrangement', { attrs: { 'data-cancel-ok': true } })}${U().btnText('Keep it', { block: true, attrs: { 'data-cancel': true } })}`
    });
    s.el.querySelector('[data-cancel]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-cancel-ok]').addEventListener('click', () => {
      const res = F().cancelOutside(b.id, s.el.querySelector('[name=reason]').value.trim());
      if (!res.ok) { SC().showErrors(s.el, res); return; }
      s.close(true); U().toast('Arrangement cancelled'); global.App.rerender();
    });
  }

  global.App.route('/outside/:id', {
    title: 'Arrange outside vehicle', screen: 'P12', header: 'inner', parent: '#/outside', roles: ['Department Head', 'Production Manager'],
    render: (ctx) => {
      const found = load(ctx.params.id, ctx.user);
      return found ? page(found, ctx.user) : `<div class="screen-pad">${U().emptyState({ icon: 'search', text: 'This was not found.' })}</div>`;
    },
    mount: (root, ctx) => {
      const found = load(ctx.params.id, ctx.user);
      const b = found && found.booking;
      if (!b) return;
      const on = (sel, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener('click', fn); };
      const form = root.querySelector('[data-book-form]');
      if (form) {
        form.addEventListener('input', () => global.App.markFormDirty(true));
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const res = F().recordBooking(b.id, U().formValues(form));
          if (!res.ok) { SC().showErrors(form, res); return; }
          global.App.markFormDirty(false);
          U().toast(b.status === 'Booked' ? 'Booking changed' : 'Booked. The planners and the department are told.');
          global.App.rerender();
        });
      }
      on('[data-change-booking]', () => { const w = root.querySelector('[data-book-wrap]'); w.hidden = false; w.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
      on('[data-mark-done]', () => openDone(b));
      on('[data-cancel-outside]', () => openCancel(b));
    }
  });

  global.Outside = { card, jobOf };
})(window);
