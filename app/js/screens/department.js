(function (global) {
  'use strict';

  // Department home (H01) and approving a driver's change (H02).
  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const RS = () => global.RequestService;
  const U = () => global.UI;
  const P = () => global.AppPlaces;
  const SC = () => global.Screens;
  const esc = (v) => global.UI.esc(v);
  const CLOSED = ['Completed', 'Partly done', 'Rejected', 'Cancelled'];

  const hm = (s) => String(s || '').slice(11, 16);
  const loc = (id) => (id ? S().getLocationName(id) : '');
  const newPlaceName = (c) => (c.location_id ? loc(c.location_id) : (c.new_place && c.new_place.name) || '—');
  const requestOf = (c) => (c.request_id ? S().getById('vehicleRequests', c.request_id) : null);
  const taskOf = (c) => (c.task_id ? S().getById('jobTasks', c.task_id) : null);
  // The place the change starts from: where the stop was, or the stop before the new one.
  const oldPlaceId = (c) => c.old_location_id || (taskOf(c) || {}).location_id || null;
  function coord(p) {
    if (!p || p.latitude === null || p.latitude === undefined || p.latitude === '') return null;
    return { lat: Number(p.latitude), lng: Number(p.longitude), tag: P().shortName(p.name) };
  }

  // Who may open a change: the side that asked for the trip, and the planners.
  function seesChange(c, user) {
    if (!c || !user) return false;
    const actor = RS().actorUser(user.id);
    const r = requestOf(c);
    return RS().isPlanner(actor) || (!!r && RS().actsForRequester(actor, r));
  }

  // The card that leads to H02: the home page, a request and the planner's screens use it.
  function changeCard(c) {
    const job = S().getById('jobs', c.job_id);
    const who = RS().changeDeciders(c);
    const from = loc(oldPlaceId(c));
    const wait = !who.requester ? 'The production manager decides' : who.escalated ? 'Late: the production manager can decide too' : `Answer by ${hm(c.escalate_at)}`;
    return U().infoCard({
      id: [job && (job.trip_number || job.job_number), c.request_id].filter(Boolean).join(' · '), href: `#/changes/${c.id}`, tone: 'alert', attrs: { 'data-change-card': c.id },
      pills: `<span class="tag">${c.kind === 'add_stop' ? 'New stop' : 'The stop moves'}</span>`,
      title: S().getDriverName(c.requested_by_driver_id),
      lines: [['geo-alt', c.kind === 'add_stop' ? newPlaceName(c) : `${from} → ${newPlaceName(c)}`]], quote: c.note, alert: wait
    });
  }

  // ------------------------------------------------------------------ H01
  const dayOf = (r) => String(r.planned_at || r.fixed_at || (r.priority === 'Flexible' ? r.needed_by : r.requested_start) || '').slice(0, 10);
  function isToday(r) {
    const ref = S().getRefDate();
    if (r.status === 'In progress') return true;
    return !['Rejected', 'Cancelled'].includes(r.status) && dayOf(r) === ref;
  }

  function outsideCards(user, mine) {
    const ref = S().getRefDate();
    const waiting = mine.filter(r => r.outside_self_arrange && r.status === 'Pending').map(r => global.Outside.card({ request: r }, { href: `#/outside/${r.id}` }));
    const bookings = S().peek('outsideBookings').filter(b => {
      const job = S().getById('jobs', b.job_id) || {};
      if (b.status === 'To arrange') return b.arranger_user_id === user.id;
      return b.status === 'Booked' && b.arranger_user_id === user.id && job.date >= ref;
    }).map(b => global.Outside.card({ booking: b }, { href: `#/outside/${b.id}`, action: b.status === 'To arrange' ? 'Book the vehicle' : '' }));
    return [...bookings, ...waiting];
  }

  function home(ctx) {
    const u = ctx.user;
    const mine = F().myRequests(u.id);
    const ids = new Set(mine.map(r => r.id));
    const changes = S().peek('tripChangeRequests').filter(c => c.status === 'Waiting' && ids.has(c.request_id));
    const outside = outsideCards(u, mine);
    const today = mine.filter(isToday).sort((a, b) => (a.status === 'In progress' ? 0 : 1) - (b.status === 'In progress' ? 0 : 1) || String(a.planned_at || a.requested_start).localeCompare(String(b.planned_at || b.requested_start)));
    const next = mine.filter(r => !CLOSED.includes(r.status) && !isToday(r)).sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
    const card = (r) => {
      const live = r.status === 'In progress' && RS().tripsOfRequest(r).some(j => j.status === 'On Trip' && j.vehicle_mode !== 'outside');
      return global.Requests.requestCard(r, { user: u, action: live ? 'View live map' : '', actionIcon: 'geo' });
    };
    const block = (title, cards, more) => (cards.length ? `${U().sectionTitle(title, more)}<div class="stack">${cards.join('')}</div>` : '');
    return `<div class="screen-pad home-pad home-grid"><section>
      ${F().can('request_vehicle', u.id) ? U().btnPrimary('Request a vehicle', { icon: 'plus-lg', attrs: { 'data-go': '#/requests/new' } }) : ''}
      ${block('Needs your answer', changes.map(changeCard))}
      ${block('Outside vehicles to book', outside, { action: 'See all', href: '#/outside' })}
      </section><section>${U().sectionTitle(`${u.department || 'Department'} today`)}
      ${today.length ? `<div class="stack">${today.map(card).join('')}</div>` : U().card(`<div class="ic-line muted">${U().icon('calendar-check')}<span>Nothing for today.</span></div>`)}
      ${block('Coming up', next.slice(0, 5).map(card), { action: 'See all', href: '#/requests' })}
      ${F().can('own_transport', u.id) ? `${U().sectionTitle('My transport')}${U().card(U().listRow({ icon: 'bus-front', title: 'My bus or van', sub: 'Pick-up stop, times and Not travelling', href: '#/my-transport' }), { flush: true })}` : ''}
    </section></div>`;
  }

  global.App.route('/home', {
    title: 'Home', screen: 'H01', tab: 'home', header: 'home', roles: ['Department Head'],
    homeHeader: (ctx) => SC().homeHeaderFor(ctx), render: home
  });

  // ------------------------------------------------------------------ H02
  function changeNote(c, user, decide) {
    const who = RS().changeDeciders(c);
    const asked = c.requester_user_id ? S().getUserFullName(c.requester_user_id) : 'the department';
    const mine = who.requester && RS().actsForRequester(RS().actorUser(user.id), requestOf(c) || {});
    if (mine) return who.escalated ? 'Late: the production manager can decide too' : `Answer by ${hm(c.escalate_at)}`;
    if (!who.requester) return 'A production manager decides this one. Decide now.';
    return decide ? `No answer from ${asked}. Decide now.` : `Waiting for ${asked} until ${hm(c.escalate_at)}. After that you can decide.`;
  }

  function changePage(c, user) {
    const job = S().getById('jobs', c.job_id);
    const req = requestOf(c);
    const veh = job && job.vehicle_id ? S().getById('vehicles', job.vehicle_id) : null;
    const drv = S().getDriverWithUser(c.requested_by_driver_id);
    const name = S().getDriverName(c.requested_by_driver_id);
    const waiting = c.status === 'Waiting';
    const decide = waiting && RS().canDecideChange(c.id, RS().actorUser(user.id));
    const t = taskOf(c);
    const add = c.kind === 'add_stop';
    const note = waiting ? changeNote(c, user, decide) : '';
    return `<div class="screen-pad stack" data-change="${esc(c.id)}">
      ${U().card(`<div class="card-head">${waiting ? `<span class="tag">${add ? 'New stop' : 'The stop moves'}</span>` : U().chip(c.status)}<span class="ic-id num">${esc([job && (job.trip_number || job.job_number), c.request_id].filter(Boolean).join(' · '))}</span></div>
        <div class="ic-title">${esc(`${name} asks to ${add ? 'add a stop at' : 'move the stop to'} ${newPlaceName(c)}.`)}</div>
        ${U().iconLine('truck', veh ? `${veh.registration_number} · ${veh.make} ${veh.model}` : '')}
        ${U().iconLine('clock-history', `Asked at ${hm(c.requested_at)}`)}
        ${note ? `<div class="ic-alert">${U().icon('clock')}<span>${esc(note)}</span></div>` : ''}`)}
      ${U().card(`<div data-change-map role="img" aria-label="Map with both places"></div>
        <div class="line-top">${U().iconLine('circle', { html: `<span class="cr-label">${add ? 'The stop before it' : 'The stop now'}${t && t.gps_arrived_at && !add ? `, arrived ${esc(t.gps_arrived_at)}` : ''}</span><br><b>${esc(loc(oldPlaceId(c)) || 'The start of the trip')}</b>` }, 'muted')}
        ${U().iconLine('geo-alt-fill', { html: `<span class="cr-label">${add ? 'New stop' : 'New place'}</span><br><b>${esc(newPlaceName(c))}</b>${c.new_place && c.new_place.address ? `<br><span class="cr-label">${esc(c.new_place.address)}</span>` : ''}` })}</div>`)}
      ${U().card(`<h2 class="card-title">Why</h2>${c.note ? `<div class="ic-quote">“${esc(c.note)}”</div>` : ''}${U().iconLine('list-check', c.what_to_do)}
        ${drv && drv.phone ? `<div class="line-top">${U().contactRow({ name, sub: 'Driver', phone: drv.phone, telHref: SC().telHref })}</div>` : ''}`)}
      ${waiting ? '' : U().card(`<h2 class="card-title">${esc(c.status)}</h2>${U().keyValue([['By', c.decided_by], ['When', c.decided_at ? SC().whenText(c.decided_at) : '—'], c.reject_reason && ['Reason', c.reject_reason]])}
        ${req ? `<a class="ic-action" href="${user.role === 'Production Manager' ? `#/pm/trip/${esc(c.job_id)}` : `#/requests/${esc(req.id)}`}">${user.role === 'Production Manager' ? 'Open the trip' : 'Open the request'}</a>` : ''}`)}
      ${decide ? U().actionPair(U().btnDangerOutline('Reject', { attrs: { 'data-reject': true } }), U().btnPrimary('Approve', { attrs: { 'data-approve': true } })) : ''}
    </div>`;
  }

  function openReject(c) {
    const s = U().sheet({
      title: 'Reject this change?',
      body: `<p class="sh-msg">${esc(S().getDriverName(c.requested_by_driver_id))} gets your reason and carries on with the trip as it is.</p><div data-form-alert></div>
        ${U().textarea({ label: 'Reason', name: 'reason', required: true, max: 300, rows: 3, placeholder: 'For example: buy it at the Al Quoz shop' })}`,
      actions: `${U().btnDanger('Reject the change', { attrs: { 'data-reject-ok': true } })}${U().btnText('Back', { block: true, attrs: { 'data-cancel': true } })}`
    });
    s.el.querySelector('[data-cancel]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-reject-ok]').addEventListener('click', () => {
      const res = F().decideChange(c.id, false, s.el.querySelector('[name=reason]').value.trim());
      if (!res.ok) { SC().showErrors(s.el, res); return; }
      s.close(true);
      U().toast('Change rejected. The driver is told.');
      global.App.rerender();
    });
  }

  global.App.route('/changes/:id', {
    title: 'Approve a change', screen: 'H02', header: 'inner', perm: ['request_vehicle', 'approve_requests', 'create_trips'], roles: ['Department Head', 'Production Manager', 'Management'],
    parent: ({ params, role }) => {
      const c = S().getById('tripChangeRequests', params.id);
      if (role === 'Department Head' || !c) return null;
      return role === 'Production Manager' ? `#/pm/trip/${c.job_id}` : `#/requests/${c.request_id}`;
    },
    render: (ctx) => {
      const c = S().getById('tripChangeRequests', ctx.params.id);
      return seesChange(c, ctx.user) ? changePage(c, ctx.user) : `<div class="screen-pad">${U().emptyState({ icon: 'search', text: 'This change was not found.' })}</div>`;
    },
    mount: (root, ctx) => {
      const c = S().getById('tripChangeRequests', ctx.params.id);
      if (!seesChange(c, ctx.user)) return;
      const from = coord(S().getById('locations', oldPlaceId(c)));
      const to = coord(c.location_id ? S().getById('locations', c.location_id) : c.new_place);
      const map = P().mountMap(root.querySelector('[data-change-map]'), { zoom: 12, still: true });
      map.setMarkers([from && { ...from, tone: 'default' }, to && { ...to, tone: 'info' }].filter(Boolean));
      if (from && to) map.setPolyline([from, to], { tone: 'info', dashed: true });
      map.fit();
      // The two buttons sit in the fixed bar under the page.
      const bar = root.querySelector('.action-pair') || document.querySelector('#fixedAction .action-pair');
      if (!bar) return;
      bar.querySelector('[data-reject]').addEventListener('click', () => openReject(c));
      bar.querySelector('[data-approve]').addEventListener('click', (e) => {
        e.currentTarget.disabled = true;
        const res = F().decideChange(c.id, true, '');
        U().toast(res.ok ? 'Change approved. The driver is told.' : res.error, { error: !res.ok });
        global.App.rerender();
      });
    }
  });

  global.Department = { changeCard, seesChange };
})(window);
