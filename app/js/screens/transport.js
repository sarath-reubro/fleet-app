(function (global) {
  'use strict';

  // My transport (A09) and Not travelling (A10), used by every role that has staff transport (bible S02).
  // Data: FieldService.myTransport (materialised runs + projections) and FieldService.markNotTravelling.
  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const U = () => global.UI;
  const esc = (v) => global.UI.esc(v);
  const SC = () => global.Screens;

  // ------------------------------------------------------------------ Ride card
  function stateChip(r) {
    if (r.delay) return U().chip(`Delayed ~${r.delay.minutes} min`, { tone: 'warning' });
    return U().chip(r.state.label, { tone: r.state.tone || 'neutral', live: r.state.key === 'onway' });
  }

  function stopLine(label, stop, done) {
    if (!stop) return '';
    return `<li class="${done ? 'done' : ''}"><span class="rs-dot" aria-hidden="true"></span><span class="rs-label">${esc(label)}</span>
      <span class="rs-place">${esc(stop.name)}</span><span class="rs-time num">${esc(stop.actual_time ? U().time(stop.actual_time) : U().time(stop.planned_time))}</span></li>`;
  }

  function rideCard(r, { big = false, link = false } = {}) {
    const time = r.pickup ? r.pickup.planned_time : r.planned_start;
    const kind = r.run_type ? `${r.run_type} run` : 'Run';
    if (r.absent) {
      return `<div class="ride card absent" data-ride="${esc(r.id)}">
        <div class="ride-top"><div class="ride-when"><div class="ride-time num">${esc(U().time(time))}</div><div class="ride-day">${esc(U().dayLabel(r.date))} · ${esc(kind)}</div></div>${stateChip(r)}</div>
        <div class="ride-name">${esc(r.name)}</div>
        <div class="ride-note"><i class="bi bi-person-dash" aria-hidden="true"></i><span>You are not on this run${r.absence_reason ? ': ' + esc(r.absence_reason) : ''}.</span></div>
      </div>`;
    }
    const live = r.state.detail ? `<div class="ride-live"><i class="bi bi-${r.state.key === 'arrived' ? 'check-circle' : r.state.key === 'cancelled' ? 'x-circle' : 'broadcast'}" aria-hidden="true"></i><span>${esc(r.state.detail)}</span></div>` : '';
    const delay = r.delay ? `<div class="ride-delay"><i class="bi bi-clock-history" aria-hidden="true"></i><span>The driver reported a delay of about ${esc(r.delay.minutes)} min${r.delay.reason ? ` (${esc(r.delay.reason)})` : ''} at ${esc(U().time(r.delay.reported_at))}.</span></div>` : '';
    const v = r.vehicle;
    const foot = `<div class="ride-foot">
        ${v ? U().vehicleThumb(v, { size: 'sm' }) : `<span class="vthumb sm" aria-hidden="true">${U().icon('bus-front')}</span>`}
        <div class="rf-main"><div class="rf-plate">${v ? `${esc(v.registration_number)}<span class="rf-model"> · ${esc(`${v.make} ${v.model}`)}</span>` : 'Vehicle to be confirmed'}</div>
          <div class="rf-sub">${r.driver ? 'Driver ' + esc(r.driver.name) : 'Driver to be confirmed'}</div></div>
        ${r.driver && r.driver.phone ? `<a class="icon-btn call" href="${esc(SC().telHref(r.driver.phone))}" aria-label="Call ${esc(r.driver.name)}">${U().icon('telephone-fill')}</a>` : ''}
      </div>`;
    return `<div class="ride card${big ? ' big' : ''}${r.state.key === 'cancelled' ? ' cancelled' : ''}" data-ride="${esc(r.id)}">
      ${link ? `<a class="ride-link" href="#/my-transport" aria-label="Open my transport"></a>` : ''}
      <div class="ride-top"><div class="ride-when"><div class="ride-time num">${esc(U().time(time))}</div><div class="ride-day">${esc(U().dayLabel(r.date))} · ${esc(kind)}</div></div>${stateChip(r)}</div>
      <div class="ride-name">${esc(r.name)}</div>
      <ol class="ride-stops">${stopLine('Pick-up', r.pickup, r.pickup && r.pickup.reached)}${stopLine('Drop', r.drop, r.drop && r.drop.reached)}</ol>
      ${live}${delay}${foot}
    </div>`;
  }

  // A short line for lists (the next 7 days, tomorrow on the home screen).
  function rideRow(r) {
    const time = r.pickup ? r.pickup.planned_time : r.planned_start;
    return U().listRow({
      time: U().time(time), title: r.name,
      sub: r.absent ? `Not travelling${r.absence_reason ? ': ' + r.absence_reason : ''}` : `Pick-up ${r.pickup ? r.pickup.name : '—'} · Drop ${r.drop ? r.drop.name : '—'}`,
      end: r.absent ? U().chip('Not travelling', { tone: 'warning' }) : (r.delay ? U().chip(`Delayed ~${r.delay.minutes} min`, { tone: 'warning' }) : ''),
      chevron: false
    });
  }

  function absenceCard(a) {
    const range = a.from_date === a.to_date ? U().dayLabel(a.from_date) : `${U().dayLabel(a.from_date)} – ${U().dayLabel(a.to_date)}`;
    return `<div class="absence card" data-absence="${esc(a.id)}">
      <div class="ab-main"><span class="ab-icon">${U().icon('person-dash')}</span>
        <div style="min-width:0"><div class="t-label" style="color:#000">Not travelling ${esc(range)}</div><div class="t-caption">${esc(a.reason)}${a.created_by ? ' · marked by ' + esc(a.created_by) : ''}</div></div></div>
      ${U().btnText('I will travel', { attrs: { 'data-cancel-absence': a.id } })}
    </div>`;
  }

  // ------------------------------------------------------------------ A10 Not travelling (sheet)
  const REASONS = ['Leave', 'Sick', 'Working elsewhere', 'Other'];

  function openNotTravelling(user, { onDone } = {}) {
    const ref = S().getRefDate();
    const tomorrow = global.ValidationService.addDaysToDate(ref, 1);
    const body = `<form novalidate data-nt-form>
      <div data-form-alert></div>
      ${U().chips({ label: 'When?', name: 'when', options: [{ value: 'today', label: `Today (${U().fullDate(ref).slice(0, 10)})` }, { value: 'tomorrow', label: `Tomorrow (${U().fullDate(tomorrow).slice(0, 10)})` }, { value: 'dates', label: 'Choose dates' }], value: 'tomorrow', required: true })}
      <div class="nt-dates" data-nt-dates hidden>
        <div class="btn-row" style="gap:12px"><div style="flex:1;min-width:0">${U().dateField({ label: 'From', name: 'from', value: tomorrow })}</div><div style="flex:1;min-width:0">${U().dateField({ label: 'To', name: 'to', value: tomorrow })}</div></div>
      </div>
      ${U().chips({ label: 'Why?', name: 'reason', options: REASONS, required: true })}
      <div data-nt-other hidden>${U().field({ label: 'Tell us more', name: 'other', placeholder: 'For example: home visit' })}</div>
      <p class="t-caption" style="margin:0">The driver's passenger list and the transport chart are updated. You can undo this later.</p>
    </form>`;
    const s = U().sheet({
      title: "I'm not travelling", body,
      actions: `${U().btnPrimary('Confirm', { icon: 'check2', attrs: { 'data-nt-ok': true } })}${U().btnText('Not now', { block: true, attrs: { 'data-nt-cancel': true } })}`
    });
    const form = s.el.querySelector('[data-nt-form]');
    form.querySelectorAll('input[type=date]').forEach(i => i.setAttribute('min', ref));
    form.addEventListener('change', () => {
      const v = U().formValues(form);
      form.querySelector('[data-nt-dates]').hidden = v.when !== 'dates';
      form.querySelector('[data-nt-other]').hidden = v.reason !== 'Other';
    });
    s.el.querySelector('[data-nt-cancel]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-nt-ok]').addEventListener('click', () => {
      const v = U().formValues(form);
      const from = v.when === 'today' ? ref : v.when === 'tomorrow' ? tomorrow : v.from;
      const to = v.when === 'dates' ? v.to : from;
      const reason = v.reason === 'Other' ? (v.other || '').trim() : v.reason;
      if (v.reason === 'Other' && !reason) { SC().showErrors(form, { ok: false, field: 'other', error: 'Say why, in a few words.' }); return; }
      const res = F().markNotTravelling(user.id, from, to, reason);
      SC().showErrors(form, res, { from: v.when === 'dates' ? 'from' : 'when', to: v.when === 'dates' ? 'to' : 'when' });
      if (!res.ok) return;
      s.close(true);
      const range = from === to ? U().dayLabel(from) : `${U().dayLabel(from)} to ${U().dayLabel(to)}`;
      U().toast(`Marked not travelling: ${range}.`);
      global.App.rerender();
      if (onDone) onDone(res);
    });
    return s;
  }

  async function confirmCancelAbsence(absenceId) {
    const a = S().getById('employeeAbsences', absenceId);
    if (!a) return;
    const range = a.from_date === a.to_date ? U().dayLabel(a.from_date) : `${U().dayLabel(a.from_date)} to ${U().dayLabel(a.to_date)}`;
    const ok = await U().confirmSheet({ title: 'Travel again?', message: `You go back on the passenger list for ${range}.`, confirmLabel: 'Yes, I will travel', icon: 'person-check' });
    if (!ok) return;
    const res = F().cancelNotTravelling(absenceId);
    if (!res.ok) { U().toast(res.error, { error: true }); return; }
    U().toast(`Back on the passenger list: ${range}.`);
    global.App.rerender();
  }

  // Wires the shared buttons of transport blocks inside a screen root.
  function wireTransport(root, user) {
    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-not-travelling]')) { openNotTravelling(user); return; }
      const c = e.target.closest('[data-cancel-absence]');
      if (c) confirmCancelAbsence(c.getAttribute('data-cancel-absence'));
    });
  }

  // ------------------------------------------------------------------ A09 My transport
  function noTransport() {
    return U().emptyState({ icon: 'bus-front', text: 'You do not have company transport. If you need it, ask your administrator.' });
  }

  function myTransportBody(user) {
    if (!F().can('own_transport', user.id)) return noTransport();
    const ref = S().getRefDate();
    const tomorrow = global.ValidationService.addDaysToDate(ref, 1);
    const rides = F().myTransport(user.id);
    const absences = F().myAbsences(user.id);
    const today = rides.filter(r => r.date === ref);
    const tmr = rides.filter(r => r.date === tomorrow);
    const later = rides.filter(r => r.date > tomorrow);
    const byDay = {};
    later.forEach(r => { (byDay[r.date] = byDay[r.date] || []).push(r); });
    const laterHtml = later.length ? `<details class="later card flush" data-later>
        <summary><span><span class="t-label" style="color:#000">Next 7 days</span><span class="t-caption" style="display:block">${later.length} ride${later.length === 1 ? '' : 's'}${later.some(r => r.absent) ? ', some not travelling' : ''}</span></span>${U().icon('chevron-down', 'later-chev')}</summary>
        ${Object.keys(byDay).sort().map(d => `<div class="later-day">${esc(U().dayLabel(d))}</div>${byDay[d].map(rideRow).join('')}`).join('')}
      </details>` : '';
    const block = (label, list, emptyText) => `${U().sectionTitle(label)}${list.length ? list.map(r => rideCard(r)).join('') : U().card(`<p class="t-body t-muted" style="margin:0">${esc(emptyText)}</p>`)}`;
    return `${absences.length ? `${U().sectionTitle('Not travelling')}${absences.map(absenceCard).join('')}` : ''}
      ${block('Today', today, 'No rides today.')}
      ${block('Tomorrow', tmr, 'No rides tomorrow.')}
      ${laterHtml ? `${U().sectionTitle('Later')}${laterHtml}` : ''}
      <div style="margin-top:20px">${U().btnSecondary("I'm not travelling", { icon: 'person-dash', attrs: { 'data-not-travelling': true } })}</div>
      <p class="t-caption t-center" style="margin:12px 0 0">Times are approximate. Delays reported by the driver show here.</p>`;
  }

  global.App.route('/my-transport', {
    title: 'My transport', screen: 'A09', header: 'inner', perm: ['own_transport'],
    render: (ctx) => `<div class="screen-pad">${myTransportBody(ctx.user)}</div>`,
    mount: (root, ctx) => wireTransport(root, ctx.user)
  });

  global.Transport = { rideCard, rideRow, stateChip, absenceCard, openNotTravelling, confirmCancelAbsence, wireTransport, noTransport };
})(window);
