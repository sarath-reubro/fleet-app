(function (global) {
  'use strict';

  // The rest of the driver's day (bible S04): D12 on-call availability (card on Today + sheet), D13 the daily trip sheet
  // (print / PDF and share, the columns of the admin's printable sheet), D14 My hours (under Me).
  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const U = () => global.UI;
  const V = () => global.ValidationService;
  const SC = () => global.Screens;
  const esc = (v) => global.UI.esc(v);
  const OFF = () => global.AppOffline;
  const DRV = { roles: ['Driver'], perm: ['driver_functions'] };
  const hrs = (m) => V().formatHours(m || 0);

  // ------------------------------------------------------------------ D12 On-call (card on Today + sheet)
  function onCallCards(ctx) {
    const slots = F().onCallSlots(ctx.user.id);
    if (!slots.length) return '';
    return slots.map(sl => {
      const waiting = OFF() && OFF().pendingFor('oncall', sl.roster.id).length;
      const v = sl.vehicle;
      return `<div class="card oncall-card${sl.available ? '' : ' unavailable'}" data-oncall="${esc(sl.roster.id)}">
        <div class="dc-row"><span class="dc-ico oc-ico">${U().icon('telephone-fill')}</span>
          <div class="dc-main"><div class="dc-line">${esc(sl.label)} ${esc(sl.window)}</div>
            <div class="dc-sub">${esc(sl.roster.shift)} shift · ${esc(U().dayLabel(sl.roster.date))}${v ? ` · ${esc(v.registration_number)} ${esc(v.model)}` : ''}</div></div>
          <span class="oc-state">${sl.available ? U().chip('Available') : U().chip('Not available', { tone: 'danger' })}${waiting ? OFF().chip() : ''}</span>
        </div>
        ${!sl.available && sl.log ? `<p class="oc-why">${U().icon('info-circle')}<span>You told the office at ${esc(U().time(sl.log.at))}: ${esc(sl.log.reason)}</span></p>` : ''}
        <div class="oc-act">${sl.available
          ? U().btnSecondary('I am not available', { icon: 'telephone-x', attrs: { 'data-oc-off': sl.roster.id } })
          : U().btnSecondary('I am available again', { icon: 'telephone', attrs: { 'data-oc-on': sl.roster.id } })}</div>
      </div>`;
    }).join('');
  }

  const OC_REASONS = ['I am not well', 'Family emergency', 'Vehicle problem', 'Other'];

  function openUnavailable(rosterId) {
    const sl = F().onCallSlots().find(x => x.roster.id === rosterId);
    if (!sl) return;
    const body = `<form novalidate data-oc-form>
      <div data-form-alert></div>
      <p class="sh-msg">${esc(sl.label)} ${esc(sl.window)}. The office and the production managers are told now, so they can find another on-call driver.</p>
      ${U().chips({ label: 'Why?', name: 'reason', options: OC_REASONS, required: true })}
      ${U().textarea({ label: 'Tell the office more (optional)', name: 'more', placeholder: 'For example: fever since the morning', max: 160, rows: 2 })}
    </form>`;
    const s = U().sheet({ title: 'Not available for on-call', body, actions: `${U().btnDanger('Tell the office', { icon: 'telephone-x', attrs: { 'data-oc-ok': true } })}${U().btnText('Not now', { block: true, attrs: { 'data-oc-cancel': true } })}` });
    const form = s.el.querySelector('[data-oc-form]');
    s.el.querySelector('[data-oc-cancel]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-oc-ok]').addEventListener('click', () => {
      const v = U().formValues(form);
      const more = (v.more || '').trim();
      if (!v.reason) { SC().showErrors(form, { ok: false, field: 'reason', error: 'Choose why.' }); return; }
      if (v.reason === 'Other' && more.length < 3) { SC().showErrors(form, { ok: false, field: 'more', error: 'Say why, in a few words.' }); return; }
      const text = v.reason === 'Other' ? more : (more ? `${v.reason}: ${more}` : v.reason);
      const res = F().setOnCallAvailability(rosterId, false, text);
      SC().showErrors(form, res, { reason: 'more' });
      if (!res.ok) return;
      s.close(true);
      U().toast('The office is told. They will find another driver.');
      global.App.rerender();
    });
  }

  async function setAvailableAgain(rosterId) {
    const sl = F().onCallSlots().find(x => x.roster.id === rosterId);
    if (!sl) return;
    const ok = await U().confirmSheet({ title: 'Available again?', icon: 'telephone', confirmLabel: 'Yes, I am available', message: `${sl.label} ${sl.window}. The office and the production managers are told that you can take emergency trips again.` });
    if (!ok) return;
    const res = F().setOnCallAvailability(rosterId, true, '');
    if (!res.ok) { U().toast(res.error, { error: true }); return; }
    U().toast('The office is told: you are available.');
    global.App.rerender();
  }

  function wireOnCall(root) {
    root.addEventListener('click', (e) => {
      const off = e.target.closest('[data-oc-off]');
      if (off) { e.preventDefault(); openUnavailable(off.getAttribute('data-oc-off')); return; }
      const on = e.target.closest('[data-oc-on]');
      if (on) { e.preventDefault(); setAvailableAgain(on.getAttribute('data-oc-on')); }
    });
  }

  // ------------------------------------------------------------------ D13 Daily trip sheet
  function sheetDate(ctx) {
    const ref = S().getRefDate();
    const q = ctx.query.get('date');
    const min = V().addDaysToDate(ref, -7);
    const max = V().addDaysToDate(ref, 1);
    return /^\d{4}-\d{2}-\d{2}$/.test(q || '') && q >= min && q <= max ? q : ref;
  }

  // The printable sheet: the admin's columns (Time · Run / trip · Vehicle · Route and tasks · Actual · Remarks), on-call,
  // odometer and hours, signature lines. Built once, used for printing (A4) and shown in the print preview shot.
  function printHtml(sh) {
    const d = sh.driver;
    return `<div class="ps">
      <div class="ps-head"><div><div class="ps-kicker">${esc(sh.company)} · Driver's daily trip sheet</div><div class="ps-name">${esc(d.full_name)} <small>${esc(d.employee_id || '')}</small></div>
        <div class="ps-sub">${esc(d.driver_type)} · Licence ${esc((d.licence_categories || []).join(', '))} · Duty ${esc(d.duty_start)}–${esc(d.duty_end)}</div></div>
        <div class="ps-date">${esc(V().formatDayLong(sh.date))}${sh.leave ? `<div>${esc(sh.leave.leave_type)} leave</div>` : sh.weeklyOff ? '<div>Weekly off</div>' : ''}</div></div>
      <table class="ps-table"><thead><tr><th style="width:16mm">Time</th><th style="width:36mm">Run / trip</th><th style="width:30mm">Vehicle</th><th>Route and tasks</th><th style="width:18mm">Actual</th><th style="width:34mm">Remarks</th></tr></thead><tbody>
        ${sh.rows.length ? sh.rows.map(r => `<tr><td class="num">${esc(r.time)}</td><td><b>${esc(r.title)}</b><div class="ps-small">${esc(r.ref)} · ${esc(r.status)}</div></td><td>${esc(r.vehicle)}</td><td class="ps-small">${esc(r.route)}${stopLines(r).map(l => `<div>${esc(l)}</div>`).join('')}</td><td class="num">${esc(r.actual)}</td><td class="ps-small">${esc(r.remarks.join('; '))}</td></tr>`).join('') : '<tr><td colspan="6">No runs or trips.</td></tr>'}
        ${sh.oncall.map(o => `<tr><td class="num">${esc(o.start_time)}–${esc(o.end_time)}</td><td colspan="5"><b>${esc(o.shift)} on-call</b> with ${esc(o.vehicle)}${o.unavailable ? ` · not available: ${esc(o.unavailable.reason)}` : ''}</td></tr>`).join('')}
        ${sh.breaks.map(b => `<tr><td class="num">${esc(b.from)}–${esc(b.to || '…')}</td><td colspan="5"><b>Break: ${esc(b.break_type)}</b> · ${esc([b.place, b.vehicle].filter(Boolean).join(' · '))}</td></tr>`).join('')}
      </tbody></table>
      <div class="ps-foot">
        <table class="ps-table ps-odo"><thead><tr><th>Vehicle</th><th>Start km</th><th>End km</th><th>Km</th></tr></thead><tbody>
          ${sh.odometer.length ? sh.odometer.map(o => `<tr><td>${esc(o.vehicle)}</td><td class="num">${Number(o.start_km).toLocaleString('en-GB')}</td><td class="num">${o.end_km !== null && o.end_km !== undefined ? Number(o.end_km).toLocaleString('en-GB') : ''}</td><td class="num">${o.km !== null ? o.km : ''}</td></tr>`).join('') : '<tr><td colspan="4">No readings yet.</td></tr>'}
        </tbody></table>
        <div class="ps-hours">Driving: <b>${esc(hrs(sh.summary.driving))}</b>${sh.partTime ? ` · Production: <b>${esc(hrs(sh.summary.production))}</b>` : ''}${sh.summary.breaks ? ` · Breaks: <b>${esc(hrs(sh.summary.breaks))}</b>` : ''}${sh.summary.overtime ? ` · Overtime: <b>${esc(hrs(sh.summary.overtime))}</b>` : ''}</div>
      </div>
      <div class="ps-sign"><div>Driver</div><div>Checked by</div></div>
      <div class="ps-printed">Printed from the MSPV Transport app · ${esc(U().fullDate(S().getRefDate()))} ${esc(S().getNowTime())}</div>
    </div>`;
  }

  // One line per stop with a result: "Karama Bank Branch (Accounts): Done 15:05".
  const stopLines = (r) => (r.stops || []).filter(s => s.result).map(s => `${s.place}${s.department ? ` (${s.department})` : ''}: ${s.result}${s.at && s.result !== 'Cancelled' ? ' ' + s.at : ''}${s.remark ? ` – ${s.remark}` : ''}`);

  function shareText(sh) {
    const lines = [`Trip sheet ${V().formatDayShort(sh.date)} – ${sh.driver.full_name}`,
      ...sh.rows.flatMap(r => [`${r.time.split('–')[0]} ${r.title} (${r.vehicleShort})${r.actual ? ' · done ' + r.actual : ''}${r.remarks.length ? ' · ' + r.remarks.join('; ') : ''}`, ...stopLines(r).map(l => `  - ${l}`)]),
      ...sh.breaks.map(b => `Break ${b.break_type} ${b.from}–${b.to || '…'} ${b.place}${b.vehicle ? ` with ${b.vehicle}` : ''}`),
      ...sh.oncall.map(o => `${o.shift} on-call with ${o.vehicle}`),
      ...sh.odometer.filter(o => o.mine).map(o => `${o.vehicle}: ${Number(o.start_km).toLocaleString('en-GB')}–${o.end_km !== null && o.end_km !== undefined ? Number(o.end_km).toLocaleString('en-GB') + ' km (' + o.km + ' km)' : '… km'}`),
      `Driving ${hrs(sh.summary.driving)}${sh.partTime ? ` · Production ${hrs(sh.summary.production)}` : ''}${sh.summary.breaks ? ` · Breaks ${hrs(sh.summary.breaks)}` : ''}${sh.summary.overtime ? ` · Overtime ${hrs(sh.summary.overtime)}` : ''}`];
    return lines.join('\n');
  }

  function sheetBody(ctx) {
    const date = sheetDate(ctx);
    const sh = F().driverSheet(date, ctx.user.id);
    if (!sh) return `<div class="screen-pad">${U().emptyState({ icon: 'person-x', text: 'Your driver profile was not found. Ask your administrator.' })}</div>`;
    const ref = S().getRefDate();
    const prev = V().addDaysToDate(date, -1); const next = V().addDaysToDate(date, 1);
    const canPrev = prev >= V().addDaysToDate(ref, -7); const canNext = next <= V().addDaysToDate(ref, 1);
    const nav = `<div class="day-nav">
      ${canPrev ? `<a class="icon-btn" href="#/driver/sheet?date=${prev}" aria-label="Day before">${U().icon('chevron-left')}</a>` : '<span class="icon-btn" aria-hidden="true"></span>'}
      <div class="dn-label"><b>${esc(U().dayLabel(date))}</b><span>${esc(U().fullDate(date))}</span></div>
      ${canNext ? `<a class="icon-btn" href="#/driver/sheet?date=${next}" aria-label="Next day">${U().icon('chevron-right')}</a>` : '<span class="icon-btn" aria-hidden="true"></span>'}
    </div>`;
    const rows = sh.rows.length ? sh.rows.map(r => `<div class="ts-row">
        <div class="ts-time num">${esc(r.time)}</div>
        <div class="ts-main"><div class="ts-title">${esc(r.title)}</div>
          <div class="ts-meta">${esc(r.ref)} · ${esc(r.vehicleShort)}</div>
          <div class="ts-route">${esc(r.route)}</div>
          ${stopLines(r).length ? `<div class="ts-stops">${r.stops.filter(s => s.result).map(s => `<div${['Done', 'Cancelled'].includes(s.result) ? '' : ' class="left"'}><b>${esc(s.place)}</b>: ${esc(s.result)}${s.remark ? `. ${esc(s.remark)}` : ''}</div>`).join('')}</div>` : ''}
          ${r.actual ? `<div class="ts-actual">${U().icon('check2-circle')}<span>Actual ${esc(r.actual)}</span></div>` : ''}
          ${r.remarks.length ? `<div class="ts-remarks">${esc(r.remarks.join(' · '))}</div>` : ''}
        </div>
        <div class="ts-chip">${U().chip(r.status)}${OFF() && OFF().pendingFor(r.kind, r.id).length ? OFF().chip() : ''}</div>
      </div>`).join('') : `<div class="ts-empty">${sh.leave ? `${esc(sh.leave.leave_type)} leave.` : sh.weeklyOff ? 'Weekly off.' : 'No runs or trips.'}</div>`;
    const oc = sh.oncall.map(o => `<div class="ts-row"><div class="ts-time num">${esc(o.start_time)}–${esc(o.end_time)}</div><div class="ts-main"><div class="ts-title">${esc(o.shift)} on-call</div><div class="ts-meta">${esc(o.vehicle)}</div>${o.unavailable ? `<div class="ts-remarks">Not available: ${esc(o.unavailable.reason)}</div>` : ''}</div></div>`).join('');
    const odo = sh.odometer.length ? `<table class="odo-table"><thead><tr><th>Vehicle</th><th>Start</th><th>End</th><th>Km</th></tr></thead><tbody>${sh.odometer.map(o => `<tr><td>${esc(o.vehicle)}${o.mine ? '' : `<div class="t-caption">${esc(S().getDriverName(o.driver_id))}</div>`}</td><td class="num">${Number(o.start_km).toLocaleString('en-GB')}</td><td class="num">${o.end_km !== null && o.end_km !== undefined ? Number(o.end_km).toLocaleString('en-GB') : '—'}</td><td class="num">${o.km !== null ? o.km : '—'}</td></tr>`).join('')}</tbody></table>` : '<p class="t-body" style="margin:0">No readings yet.</p>';
    const tiles = `<div class="stats stats-3">${U().statTile({ value: hrs(sh.summary.driving), label: 'Driving', icon: 'speedometer' })}${sh.partTime ? U().statTile({ value: hrs(sh.summary.production), label: 'Production', icon: 'tools' }) : U().statTile({ value: hrs(sh.summary.available), label: 'Free in duty hours', icon: 'cup-hot' })}${U().statTile({ value: hrs(sh.summary.overtime), label: 'Overtime', icon: 'clock-history', tone: sh.summary.overtime ? 'warning' : '' })}</div>`;
    return `<div class="screen-pad">
      ${nav}
      <div class="card ts-card">
        <div class="ts-head"><div class="ts-kicker">${esc(sh.company)} · Driver's daily trip sheet</div><div class="ts-name">${esc(sh.driver.full_name)}</div>
          <div class="t-caption">${esc(sh.driver.driver_type)} · Duty ${esc(sh.driver.duty_start)}–${esc(sh.driver.duty_end)} · ${esc(V().formatDayLong(date))}</div></div>
        ${rows}${oc}
      </div>
      ${sh.breaks.length ? `${U().sectionTitle('Breaks')}<div class="card ts-card">${sh.breaks.map(b => `<div class="ts-row"><div class="ts-time num">${esc(b.from)}–${esc(b.to || '…')}</div><div class="ts-main"><div class="ts-title">${esc(b.break_type)}</div><div class="ts-meta">${esc([b.place, b.vehicle || 'No vehicle'].join(' · '))}</div></div>${b.to ? '' : `<div class="ts-chip">${U().chip('On break')}</div>`}</div>`).join('')}</div>` : ''}
      ${U().sectionTitle('Odometer')}
      <div class="card">${odo}</div>
      ${U().sectionTitle('Hours')}
      ${tiles}
      ${date === ref ? '<p class="t-caption" style="margin:8px 0 0">Today counts up to now.</p>' : ''}
      <div class="btn-row ts-actions" style="margin-top:20px">
        ${U().btnPrimary('Print / PDF', { block: false, icon: 'printer', attrs: { 'data-print': true } })}
        ${U().btnSecondary('Copy for Teams', { block: false, icon: 'clipboard', attrs: { 'data-copy': true } })}
      </div>
      ${navigator.share ? U().btnText('Share', { block: true, icon: 'share', attrs: { 'data-share': true } }) : ''}
    </div>`;
  }

  // Printing: the sheet is copied to a top-level #printRoot (outside the phone frame), and the print CSS shows only that.
  function preparePrint(date) {
    const sh = F().driverSheet(date || S().getRefDate());
    if (!sh) return false;
    let root = document.getElementById('printRoot');
    if (!root) { root = document.createElement('div'); root.id = 'printRoot'; document.body.appendChild(root); }
    root.innerHTML = printHtml(sh);
    document.body.classList.add('printing');
    return true;
  }
  function endPrint() { document.body.classList.remove('printing'); const r = document.getElementById('printRoot'); if (r) r.innerHTML = ''; }
  global.addEventListener('afterprint', endPrint);

  function wireSheet(root, ctx) {
    const date = sheetDate(ctx);
    const pr = root.querySelector('[data-print]');
    if (pr) pr.addEventListener('click', () => { if (preparePrint(date)) { global.print(); setTimeout(endPrint, 500); } });
    const cp = root.querySelector('[data-copy]');
    if (cp) cp.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(shareText(F().driverSheet(date))); U().toast('Copied. Paste it in Teams.'); } catch (e) { U().toast('This phone does not allow copying.', { error: true }); }
    });
    const sh = root.querySelector('[data-share]');
    if (sh) sh.addEventListener('click', () => {
      const data = F().driverSheet(date);
      navigator.share({ title: `Trip sheet ${V().formatDayShort(date)}`, text: shareText(data) }).catch(() => { /* cancelled */ });
    });
  }

  global.App.route('/driver/sheet', {
    ...DRV, title: 'Daily trip sheet', screen: 'D13', header: 'inner', parent: '#/driver/today',
    render: (ctx) => sheetBody(ctx),
    mount: (root, ctx) => wireSheet(root, ctx)
  });

  // ------------------------------------------------------------------ D14 My hours
  function dayLine(s) {
    const label = U().dayLabel(s.date);
    const parts = s.leave ? ['On leave'] : [s.weeklyOff ? 'Weekly off' : '', s.driving ? `Driving ${hrs(s.driving)}` : (s.weeklyOff ? '' : 'No driving'), s.production ? `Production ${hrs(s.production)}` : '', s.breaks ? `Breaks ${hrs(s.breaks)}` : '', s.overtime ? `Overtime ${hrs(s.overtime)}` : ''].filter(Boolean);
    return `<div class="hr-row"><div class="hr-day"><b>${esc(label)}</b><span>${esc(['Today', 'Yesterday'].includes(label) ? V().formatDayShort(s.date) : '')}</span></div><div class="hr-val">${esc(parts.join(' · '))}</div><div class="hr-trips num">${s.trips ? `${s.trips} dut${s.trips === 1 ? 'y' : 'ies'}` : ''}</div></div>`;
  }

  function hoursBody(ctx) {
    const h = F().driverHours(ctx.user.id);
    if (!h) return `<div class="screen-pad">${U().emptyState({ icon: 'person-x', text: 'Your driver profile was not found. Ask your administrator.' })}</div>`;
    const t = h.today; const w = h.week;
    const third = (s) => (h.partTime ? U().statTile({ value: hrs(s.production), label: 'Production', icon: 'tools' }) : U().statTile({ value: hrs(s.available), label: 'Free in duty hours', icon: 'cup-hot' }));
    const tiles = (s) => `<div class="stats stats-2">${U().statTile({ value: hrs(s.driving), label: 'Driving', icon: 'speedometer' })}${third(s)}${U().statTile({ value: hrs(s.breaks), label: 'Breaks', icon: 'cup-hot' })}${U().statTile({ value: hrs(s.overtime), label: 'Overtime', icon: 'clock-history', tone: s.overtime ? 'warning' : '' })}</div>`;
    const explain = h.partTime
      ? `Production = duty hours (${esc(h.window)}) − driving − breaks. You work in production when you are not driving.`
      : `Free in duty hours = duty hours (${esc(h.window)}) − driving − breaks. Overtime is driving outside your duty hours.`;
    return `<div class="screen-pad">
      ${note('info', 'info-circle', `${explain} Breaks count as neither working time nor production time.`)}
      ${U().sectionTitle(`Today, ${V().formatDayShort(h.to)}`)}
      ${tiles(t)}
      <p class="t-caption" style="margin:8px 0 0">${t.leave ? 'On leave today.' : t.weeklyOff ? 'Weekly off today.' : 'Counted up to now, from the times you tap Start and Finish.'}</p>
      ${U().sectionTitle(`This week, ${V().formatDayShort(h.from)} – ${V().formatDayShort(h.to)}`)}
      ${tiles(w)}
      <div class="card flush" style="margin-top:12px">${[...w.days].reverse().map(dayLine).join('')}</div>
      <div style="margin-top:16px">${U().btnSecondary('Daily trip sheet', { icon: 'file-earmark-text', attrs: { 'data-go': '#/driver/sheet' } })}</div>
    </div>`;
  }

  function note(tone, ic, html) {
    return `<div class="note-card ${tone}"><i class="bi bi-${esc(ic)}" aria-hidden="true"></i><span>${html}</span></div>`;
  }

  global.App.route('/driver/hours', {
    ...DRV, title: 'My hours', screen: 'D14', header: 'inner', parent: '#/me',
    render: (ctx) => hoursBody(ctx)
  });

  global.DriverDay = { onCallCards, wireOnCall, openUnavailable, preparePrint, endPrint, printHtml, shareText };
})(window);
