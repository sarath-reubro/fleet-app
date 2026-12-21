(function (global) {
  'use strict';

  // UI kit (bible Part 3.4). Components return HTML strings; overlays are imperative.
  // Interactive behaviour (password eye, chips, stepper, segmented, counters, photo) is delegated once from install().

  const V = () => global.ValidationService;

  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function attrs(obj) {
    if (!obj) return '';
    return Object.entries(obj).filter(([, v]) => v !== false && v !== null && v !== undefined)
      .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(v)}"`)).join('');
  }
  const icon = (name, extra) => (name ? `<i class="bi bi-${esc(name)}${extra ? ' ' + extra : ''}" aria-hidden="true"></i>` : '');

  // ---------------------------------------------------------------- Formats (Part 2.10)
  function dayLabel(dateStr) {
    if (!dateStr) return '—';
    const ref = global.StorageService.getRefDate();
    const diff = global.StorageService.daysBetween(ref, dateStr);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday';
    return V().formatDayShort(dateStr);
  }
  function fullDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr + 'T00:00:00');
    return isNaN(d) ? dateStr : `${V().formatDayShort(dateStr)} ${d.getFullYear()}`;
  }
  const time = (v) => (v ? V().formatTimeOnly(v) : '—');
  function duration(minutes) {
    const m = Math.max(0, Math.round(minutes || 0));
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (!h) return `${r} min`;
    return r ? `${h} h ${r} min` : `${h} h`;
  }
  const km = (n) => `${Number(n || 0).toLocaleString('en-GB')} km`;
  const kg = (n) => `${Number(n || 0).toLocaleString('en-GB')} kg`;
  function initials(name) {
    const parts = String(name || '').replace(/[^A-Za-z\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  // ---------------------------------------------------------------- Headers, tabs
  function bell(count) {
    const n = Number(count) || 0;
    return `<a class="icon-btn bell" href="#/alerts" aria-label="Alerts${n ? `, ${n} unread` : ''}" data-bell>${icon('bell')}${n ? `<span class="badge">${n > 99 ? '99+' : n}</span>` : ''}</a>`;
  }

  function appHeader({ title, back = false, bellCount = null, actions = '' } = {}) {
    return `<div class="app-header${back ? ' has-back' : ''}">
      ${back ? `<button type="button" class="icon-btn" data-back aria-label="Back">${icon('chevron-left')}</button>` : ''}
      <div class="ah-title">${esc(title || '')}</div>
      ${actions || ''}${bellCount !== null ? bell(bellCount) : ''}
    </div>`;
  }

  // The curved blue header for home screens: the same shape language as the designer's login.
  const CURVE_SMALL = `<div class="curve-host"><svg class="curve" viewBox="0 0 786 68" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" d="M0 0H786V0C748 40 664 66 540 66C380 66 170 44 0 30Z"/></svg></div>`;
  const CURVE_BIG = `<div class="curve-host"><svg class="curve big" viewBox="0 0 786 136" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" d="M0 0H786C720 92 600 136 450 133C300 130 130 108 0 92Z"/></svg></div>`;

  function homeHeader({ hello, name, sub, bellCount = null } = {}) {
    return `<div class="home-header">
      <div class="hh-row">
        <div>
          ${hello ? `<div class="hh-hello">${esc(hello)}</div>` : ''}
          <div class="hh-name">${esc(name || '')}</div>
          ${sub ? `<div class="hh-sub">${esc(sub)}</div>` : ''}
        </div>
        ${bellCount !== null ? bell(bellCount) : ''}
      </div>
    </div>${CURVE_SMALL}`;
  }

  // tabs: [{label, icon, iconActive, href, active}]
  function tabBar(tabs) {
    return `<nav class="tab-bar" aria-label="Main">${tabs.map(t => `<a class="tab${t.active ? ' active' : ''}" href="${esc(t.href)}"${t.active ? ' aria-current="page"' : ''} data-tab="${esc(t.key || t.label)}">
      ${icon(t.active && t.iconActive ? t.iconActive : t.icon)}<span class="tab-label">${esc(t.label)}</span></a>`).join('')}</nav>`;
  }

  // ---------------------------------------------------------------- Buttons
  function btn(cls, label, { icon: ic, block = false, disabled = false, type = 'button', attrs: a } = {}) {
    return `<button type="${type}" class="btn ${cls}${block ? ' btn-block' : ''}"${disabled ? ' disabled' : ''}${attrs(a)}>${icon(ic)}<span>${esc(label)}</span></button>`;
  }
  const btnPrimary = (label, o = {}) => btn('btn-primary', label, { block: true, ...o });
  const btnSecondary = (label, o = {}) => btn('btn-secondary', label, { block: true, ...o });
  const btnDanger = (label, o = {}) => btn('btn-danger', label, { block: true, ...o });
  const btnDangerOutline = (label, o = {}) => btn('btn-danger-outline', label, { block: true, ...o });
  const btnText = (label, o = {}) => btn(`btn-text${o.danger ? ' danger' : ''}`, label, o);

  // The driver's main action: full width, at least 56 px, fixed above the tab bar (router places it).
  function bigAction(label, { icon: ic, sub, tone, attrs: a } = {}) {
    return `<div class="big-action-bar" data-big-action><button type="button" class="big-action${tone ? ' ' + tone : ''}"${attrs(a)}>${icon(ic)}<span>${esc(label)}${sub ? `<span class="ba-sub">${esc(sub)}</span>` : ''}</span></button></div>`;
  }

  // ---------------------------------------------------------------- Cards and lists
  const card = (inner, { flush = false, attrs: a } = {}) => `<div class="card${flush ? ' flush' : ''}"${attrs(a)}>${inner}</div>`;

  function splitView(list, label, prompt) {
    return `<div class="split-view"><div class="split-list">${list}</div>
      <section class="split-detail" aria-label="${esc(label)}">
        <p class="card split-prompt">${esc(prompt)}</p><div data-split-detail></div>
      </section></div>`;
  }

  function sectionTitle(text, { action, href, attrs: a } = {}) {
    const act = action ? (href ? `<a class="st-action" href="${esc(href)}">${esc(action)}</a>` : `<button type="button" class="st-action"${attrs(a)}>${esc(action)}</button>`) : '';
    return `<div class="section-title"><span class="st-text">${esc(text)}</span>${act}</div>`;
  }

  // time · title · subtitle · chip · chevron. With href it is a link; with attrs a button.
  function listRow({ time: t, timeSub, icon: ic, lead, title, sub, chip: ch, end, href, chevron, attrs: a } = {}) {
    const tag = href ? 'a' : (a ? 'button' : 'div');
    const extra = href ? ` href="${esc(href)}"` : (tag === 'button' ? ' type="button"' : '');
    const showChev = chevron !== undefined ? chevron : !!(href || a);
    return `<${tag} class="list-row"${extra}${attrs(a)}>
      ${t !== undefined ? `<div class="lr-time">${esc(t)}${timeSub ? `<small>${esc(timeSub)}</small>` : ''}</div>` : ''}
      ${ic ? `<div class="lr-icon">${icon(ic)}</div>` : ''}${lead || ''}
      <div class="lr-main"><div class="lr-title">${esc(title || '')}</div>${sub ? `<div class="lr-sub">${esc(sub)}</div>` : ''}</div>
      <div class="lr-end">${ch ? chip(ch) : ''}${end || ''}${showChev ? icon('chevron-right', 'lr-chev') : ''}</div>
    </${tag}>`;
  }

  // pairs: [[label, value(html allowed via {html})], ...]
  function keyValue(pairs) {
    return `<dl class="kv">${pairs.filter(Boolean).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v && v.html !== undefined ? v.html : esc(v === null || v === undefined || v === '' ? '—' : v)}</dd>`).join('')}</dl>`;
  }

  function statTile({ value, label, icon: ic, tone } = {}) {
    return `<div class="stat${tone ? ' ' + tone : ''}">${ic ? `<span class="s-icon">${icon(ic)}</span>` : ''}<span class="s-value">${esc(value)}</span><span class="s-label">${esc(label)}</span></div>`;
  }

  // ---------------------------------------------------------------- Status
  // Same words as the admin; colours from Part 3.1.
  const TONES = {
    success: ['completed', 'approved', 'free', 'available', 'active', 'reached', 'done', 'valid', 'motorable', 'resolved', 'sent', 'on duty', 'booked'],
    warning: ['pending', 'delayed', 'expiring', 'expiring soon', 'expiring today', 'under maintenance', 'in workshop', 'unassigned', 'late', 'waiting', 'open', 'in production', 'needs attention',
      'change requested', 'partly done', 'on break', 'to arrange', 'on hold'],
    danger: ['emergency', 'cancelled', 'rejected', 'not motorable', 'expired', 'restricted', 'blocked', 'critical', 'failed', 'on leave'],
    info: ['on trip', 'assigned', 'in progress', 'started', 'returning', 'on call', 'busy']
  };
  function chipTone(status) {
    const s = String(status || '').trim().toLowerCase();
    for (const [tone, words] of Object.entries(TONES)) if (words.includes(s)) return tone;
    if (/^expir/.test(s)) return 'warning';
    if (/not motorable|cancel|reject|emergency/.test(s)) return 'danger';
    if (/on trip|assigned/.test(s)) return 'info';
    return '';
  }
  function chip(status, { tone, live } = {}) {
    const t = tone || chipTone(status);
    const isLive = live !== undefined ? live : /^on trip$/i.test(String(status || ''));
    return `<span class="chip${t ? ' ' + t : ''}${isLive ? ' live' : ''}">${esc(status)}</span>`;
  }

  // Emergency red, Fixed blue, Flexible grey. A status chip is the wrong colour for these words.
  function priorityPill(priority) {
    const p = priority === 'Emergency' || priority === 'Flexible' ? priority : 'Fixed';
    const cls = p === 'Emergency' ? 'pri-emergency' : p === 'Flexible' ? 'pri-flexible' : 'pri-fixed';
    return `<span class="pri-pill ${cls}">${esc(p)}</span>`;
  }

  function mapsHref(lat, lng) {
    if (lat === null || lat === undefined || lat === '' || lng === null || lng === undefined || lng === '') return '';
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lat)},${encodeURIComponent(lng)}`;
  }
  function mapsLink(lat, lng) {
    const href = mapsHref(lat, lng);
    return href ? `<a class="map-link" href="${esc(href)}" target="_blank" rel="noopener">${icon('geo-alt')}<span>Open in Google Maps</span></a>` : '';
  }

  // Done / Partly done / Not done. The remark is required for the last two (the service checks it).
  // A list of choices, one per line, with a second line of text: { value, label, sub }.
  function radioCards({ label, name, options = [], value, required, hint } = {}) {
    return fieldWrap({ label, name, required, hint }, `<div class="radio-cards" role="radiogroup" aria-label="${esc(label || name)}">${options.filter(Boolean).map(o => `<label class="radio-card"><input type="radio" name="${esc(name)}" value="${esc(o.value)}"${String(o.value) === String(value) ? ' checked' : ''}><span class="rc-main"><span class="rc-label">${esc(o.label)}</span>${o.sub ? `<span class="rc-sub">${esc(o.sub)}</span>` : ''}</span><span class="rc-dot" aria-hidden="true"></span></label>`).join('')}</div>`);
  }
  function outcomePicker({ name = 'outcome', value = 'done', remark = '', remarkName = 'remark' } = {}) {
    const opts = [{ value: 'done', label: 'Done', icon: 'check-circle' }, { value: 'partly_done', label: 'Partly done', icon: 'circle-half' }, { value: 'not_done', label: 'Not done', icon: 'x-circle' }];
    return `<div class="outcome-picker" data-outcome-picker>
      <div class="outcome-opts" role="radiogroup" aria-label="Result">${opts.map(o => `<label class="outcome-card ${esc(o.value)}"><input type="radio" name="${esc(name)}" value="${esc(o.value)}"${o.value === value ? ' checked' : ''}>${icon(o.icon)}<span>${esc(o.label)}</span></label>`).join('')}</div>
      <div data-outcome-remark${value === 'done' ? ' hidden' : ''}>${textarea({ label: 'What was left, and why?', name: remarkName, value: remark, max: 300, rows: 3, placeholder: 'For example: 9 of 10 items; the cutter is out of stock', required: true })}</div>
    </div>`;
  }

  // One line with an icon. value may be {html}.
  function iconLine(ic, value, cls = '') {
    if (value === null || value === undefined || value === '') return '';
    return `<div class="ic-line${cls ? ' ' + cls : ''}">${icon(ic)}<span>${value.html !== undefined ? value.html : esc(value)}</span></div>`;
  }
  // The one card for a request, a trip, a driver's change or a booking: number and pills, a title, icon lines, a quote, one action.
  // lines: [[icon, text, class]]. pills: ready html. With href the whole card is the link.
  function infoCard({ id, pills = '', title, lines = [], quote, alert, action, actionIcon, href, tone, attrs: a } = {}) {
    const tag = href ? 'a' : 'article';
    return `<${tag} class="card info-card${tone ? ' ' + tone : ''}"${href ? ` href="${esc(href)}"` : ''}${attrs(a)}>
      ${id || pills ? `<div class="ic-top"><span class="ic-id num">${esc(id || '')}</span><span class="ic-pills">${pills}</span></div>` : ''}
      ${title ? `<div class="ic-title">${esc(title)}</div>` : ''}
      ${lines.filter(Boolean).map(l => iconLine(...l)).join('')}
      ${quote ? `<div class="ic-quote">“${esc(quote)}”</div>` : ''}
      ${alert ? `<div class="ic-alert">${icon('clock')}<span>${esc(alert)}</span></div>` : ''}
      ${action ? `<div class="ic-action">${icon(actionIcon)}<span>${esc(action)}</span></div>` : ''}
    </${tag}>`;
  }
  // A person with a phone: name, number, Call.
  function contactRow({ name, sub, phone, telHref, lead } = {}) {
    return `<div class="contact-row">${lead || avatar(name)}<div class="cr-main"><div class="cr-val">${esc(name || '—')}</div>${sub || phone ? `<div class="cr-label num dotted"><div>${[sub, phone].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join(' ')}</div></div>` : ''}</div>
      ${phone && telHref ? `<a class="icon-btn call" href="${esc(telHref(phone))}" aria-label="Call ${esc(name || 'contact')}">${icon('telephone-fill')}</a>` : ''}</div>`;
  }
  // Two buttons fixed at the bottom (Reject and Approve). The router places it, as it does the driver's big action.
  const actionPair = (left, right) => `<div class="big-action-bar action-pair" data-big-action>${left}${right}</div>`;

  // One stop: place, activity, what to do, contact with Call, outcome and remark, and the map link. extra: ready html under the place.
  function taskCard(t, { telHref, number, extra = '' } = {}) {
    const x = t || {};
    const state = x.cancelled ? chip('Cancelled by requester') : (x.on_hold ? chip('On hold') : (x.outcome_label ? chip(x.outcome_label) : ''));
    return `<article class="card task-card">
      <div class="task-head">${number ? `<span class="task-no">${esc(number)}</span>` : ''}<div class="task-main"><div class="task-place">${esc(x.place || '—')}</div>
        ${x.activity_label ? `<div class="t-caption">${esc(x.activity_label)}</div>` : ''}</div>${state}</div>
      ${x.moved_from ? iconLine('arrow-return-right', `Moved from ${x.moved_from}`, 'muted') : ''}
      ${extra}
      ${x.description ? `<p class="task-do">${esc(x.description)}</p>` : ''}
      ${x.outcome_remark ? `<div class="ic-quote">${esc(x.outcome_remark)}</div>` : ''}
      ${x.contact_name || x.contact_phone ? contactRow({ name: x.contact_name || 'Contact', phone: x.contact_phone, telHref }) : ''}
      ${x.latitude != null && x.longitude != null ? mapsLink(x.latitude, x.longitude) : ''}
    </article>`;
  }

  function avatar(name, { size } = {}) {
    return `<span class="avatar${size ? ' ' + size : ''}" aria-hidden="true">${esc(initials(name))}</span>`;
  }

  // Seed photo, or a class placeholder (bus / van / car / truck icon).
  function vehicleThumb(vehicle, { size } = {}) {
    if (vehicle && vehicle.photo) return `<span class="vthumb${size ? ' ' + size : ''}"><img src="${esc(vehicle.photo)}" alt="${esc(vehicle.registration_number || '')}"></span>`;
    const type = String((vehicle && vehicle.vehicle_type) || '').toLowerCase();
    const ic = /bus/.test(type) ? 'bus-front' : /truck|pickup/.test(type) || (vehicle && vehicle.vehicle_class === 'Goods') ? 'truck' : /van/.test(type) ? 'truck-front' : 'car-front';
    return `<span class="vthumb${size ? ' ' + size : ''}" aria-hidden="true">${icon(ic)}</span>`;
  }

  // ---------------------------------------------------------------- Timelines
  // items: [{title, sub, planned, actual, state: 'done'|'current'|'pending'|'late'}]
  function timeline(items) {
    return `<ol class="timeline">${items.map(it => {
      const late = it.actual && it.planned && V().timeToMinutes(time(it.actual)) - V().timeToMinutes(time(it.planned)) > 5;
      return `<li class="tl-item ${esc(it.state || 'pending')}">
        <div class="tl-rail"><span class="tl-dot"></span></div>
        <div class="tl-body"><div class="tl-title">${esc(it.title)}</div>${it.sub ? `<div class="tl-sub">${esc(it.sub)}</div>` : ''}</div>
        <div class="tl-times">${it.planned ? `<div class="tl-planned">${esc(time(it.planned))}</div>` : ''}${it.actual ? `<div class="tl-actual${late ? ' late' : ''}">${it.state === 'done' ? 'Reached ' : ''}${esc(time(it.actual))}</div>` : ''}</div>
      </li>`;
    }).join('')}</ol>`;
  }

  function progressBar(done, total, { label } = {}) {
    const pct = total ? Math.round((done / total) * 100) : 0;
    return `<div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
      <div class="progress-label"><span>${esc(label || `${done} of ${total} done`)}</span><span>${pct}%</span></div>`;
  }

  // options: [{value, label}] or strings. With hrefFor(value) each segment is a link (route state lives in the URL).
  function segmented(options, active, { name = 'seg', hrefFor } = {}) {
    const opts = options.map(o => (typeof o === 'string' ? { value: o, label: o } : o));
    return `<div class="segmented" role="tablist" data-seg="${esc(name)}">${opts.map(o => {
      const on = String(o.value) === String(active);
      return hrefFor
        ? `<a class="seg${on ? ' active' : ''}" role="tab" aria-selected="${on}" href="${esc(hrefFor(o.value))}" style="display:inline-flex;align-items:center;justify-content:center">${esc(o.label)}</a>`
        : `<button type="button" class="seg${on ? ' active' : ''}" role="tab" aria-selected="${on}" data-value="${esc(o.value)}">${esc(o.label)}</button>`;
    }).join('')}</div>`;
  }

  // ---------------------------------------------------------------- Form controls
  function fieldWrap({ label, name, required, error, hint, counter }, control) {
    const id = `f_${name}`;
    return `<div class="field${error ? ' has-error' : ''}" data-field="${esc(name)}">
      ${label ? `<label class="field-label" for="${esc(id)}">${esc(label)}${required ? '<span class="req" aria-hidden="true">*</span>' : ''}</label>` : ''}
      ${control}
      <div class="field-foot">
        <div>${error ? `<div class="field-error" role="alert">${icon('exclamation-circle')}<span>${esc(error)}</span></div>` : ''}${hint && !error ? `<div class="field-hint">${esc(hint)}</div>` : ''}</div>
        ${counter || ''}
      </div>
    </div>`;
  }

  function field({ label, name, type = 'text', value = '', placeholder = '', required, error, hint, icon: ic, autocomplete, inputmode, disabled } = {}) {
    const id = `f_${name}`;
    const base = `<input class="input" id="${esc(id)}" name="${esc(name)}" type="${esc(type)}" value="${esc(value)}" placeholder="${esc(placeholder)}"${required ? ' required aria-required="true"' : ''}${error ? ' aria-invalid="true"' : ''}${autocomplete ? ` autocomplete="${esc(autocomplete)}"` : ''}${inputmode ? ` inputmode="${esc(inputmode)}"` : ''}${disabled ? ' disabled' : ''}>`;
    let control = base;
    if (type === 'password') {
      control = `<div class="input-wrap">${base}<button type="button" class="icon-btn input-icon" data-toggle-pw aria-label="Show password">${icon('eye')}</button></div>`;
    } else if (ic) {
      control = `<div class="input-wrap leading">${icon(ic, 'lead-icon')}${base}</div>`;
    }
    return fieldWrap({ label, name, required, error, hint }, control);
  }

  function select({ label, name, options = [], value = '', placeholder, required, error, hint, disabled } = {}) {
    const opts = options.map(o => (typeof o === 'string' ? { value: o, label: o } : o));
    const control = `<select class="select" id="f_${esc(name)}" name="${esc(name)}"${required ? ' required' : ''}${disabled ? ' disabled' : ''}>
      ${placeholder ? `<option value="">${esc(placeholder)}</option>` : ''}
      ${opts.map(o => `<option value="${esc(o.value)}"${String(o.value) === String(value) ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}
    </select>`;
    return fieldWrap({ label, name, required, error, hint }, control);
  }

  const dateField = (o = {}) => field({ ...o, type: 'date' });
  const timeField = (o = {}) => field({ ...o, type: 'time' });

  // Single or multi choice. The value is kept in a hidden input (comma-separated for multi).
  function chips({ label, name, options = [], value, multi = false, required, error, hint } = {}) {
    const opts = options.map(o => (typeof o === 'string' ? { value: o, label: o } : o));
    const sel = Array.isArray(value) ? value.map(String) : (value === undefined || value === null || value === '' ? [] : String(value).split(','));
    const control = `<div class="chips" data-chips="${esc(name)}" data-multi="${multi ? '1' : '0'}" role="${multi ? 'group' : 'radiogroup'}">
      ${opts.map(o => `<button type="button" class="chip-opt${sel.includes(String(o.value)) ? ' selected' : ''}" data-value="${esc(o.value)}" aria-pressed="${sel.includes(String(o.value))}">${esc(o.label)}</button>`).join('')}
      <input type="hidden" name="${esc(name)}" value="${esc(sel.join(','))}">
    </div>`;
    return fieldWrap({ label, name, required, error, hint }, control);
  }

  function stepper({ label, name, value = 0, min = 0, max = 9999, step = 1, unit = '', required, error, hint } = {}) {
    const v = Number(value) || 0;
    const control = `<div class="stepper" data-stepper data-min="${min}" data-max="${max}" data-step="${step}">
      <button type="button" data-step-dir="-1" aria-label="Less"${v <= min ? ' disabled' : ''}>−</button>
      <span class="st-val"><span data-st-num>${v}</span>${unit ? `<span class="st-unit">${esc(unit)}</span>` : ''}</span>
      <button type="button" data-step-dir="1" aria-label="More"${v >= max ? ' disabled' : ''}>+</button>
      <input type="hidden" name="${esc(name)}" value="${v}">
    </div>`;
    return fieldWrap({ label, name, required, error, hint }, control);
  }

  // Camera on a real phone, file picker on a desktop. Downscaled before storing (Part 2.11).
  function photoField({ label, name, value = '', text = 'Take a photo', sub = 'Opens the camera on your phone', required, error, hint } = {}) {
    const control = `<label class="photo-field${value ? ' has-photo' : ''}" data-photo>
      <span class="pf-thumb">${value ? `<img src="${esc(value)}" alt="">` : icon('camera')}</span>
      <span><span class="pf-text">${esc(value ? 'Retake photo' : text)}</span><span class="pf-sub" style="display:block">${esc(value ? 'Photo added' : sub)}</span></span>
      <input type="file" accept="image/*" capture="environment">
      <input type="hidden" name="${esc(name)}" value="${esc(value)}">
    </label>`;
    return fieldWrap({ label, name, required, error, hint }, control);
  }

  function textarea({ label, name, value = '', placeholder = '', max = 300, rows = 4, required, error, hint } = {}) {
    const len = String(value || '').length;
    const control = `<textarea class="textarea" id="f_${esc(name)}" name="${esc(name)}" rows="${rows}" placeholder="${esc(placeholder)}" data-max="${max}"${required ? ' required' : ''}>${esc(value)}</textarea>`;
    return fieldWrap({ label, name, required, error, hint, counter: `<div class="counter${len > max ? ' over' : ''}" data-counter>${len} / ${max}</div>` }, control);
  }

  // Read a form inside root into a plain object.
  function formValues(root) {
    const out = {};
    root.querySelectorAll('input[name], select[name], textarea[name]').forEach(el => {
      if ((el.type === 'radio' || el.type === 'checkbox') && !el.checked) return;
      out[el.name] = el.value;
    });
    return out;
  }

  // Show an error under a field without re-rendering the form.
  function setFieldError(root, name, message) {
    const f = root.querySelector(`[data-field="${CSS.escape(name)}"]`);
    if (!f) return;
    f.classList.toggle('has-error', !!message);
    const slot = f.querySelector('.field-foot > div');
    if (slot) slot.innerHTML = message ? `<div class="field-error" role="alert">${icon('exclamation-circle')}<span>${esc(message)}</span></div>` : '';
  }

  // ---------------------------------------------------------------- Page states
  function emptyState({ icon: ic = 'inbox', text, action, href, attrs: a } = {}) {
    const act = action ? (href ? `<a class="btn btn-secondary" href="${esc(href)}">${esc(action)}</a>` : btnSecondary(action, { block: false, attrs: a })) : '';
    return `<div class="empty"><div class="em-ico">${icon(ic)}</div><p class="em-text">${esc(text)}</p>${act}</div>`;
  }
  const offlineBar = (text = 'You are offline. Actions are saved and sent when you are back online.') =>
    `<div class="offline-bar" role="status">${icon('wifi-off')}<span>${esc(text)}</span></div>`;

  // ---------------------------------------------------------------- Overlays
  let host = null; let screenHost = null;
  const openSheets = [];
  function overlayHost() { return host || document.body; }

  function sheet({ title, body = '', actions = '', onClose, dismissible = true } = {}) {
    const scrim = document.createElement('div');
    scrim.className = 'scrim';
    const el = document.createElement('div');
    el.className = 'sheet';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<div class="sh-grip"></div>
      <div class="sh-head"><div class="sh-title">${esc(title || '')}</div>${dismissible ? `<button type="button" class="icon-btn" data-sheet-close aria-label="Close">${icon('x-lg')}</button>` : ''}</div>
      <div class="sh-body">${body}</div>${actions ? `<div class="sh-actions">${actions}</div>` : ''}`;
    const h = overlayHost();
    h.appendChild(scrim); h.appendChild(el);
    let closed = false;
    requestAnimationFrame(() => {
      if (!closed) { scrim.classList.add('show'); el.classList.add('show'); }
    });
    const api = {
      el,
      close(result) {
        if (closed) return;
        closed = true;
        el.inert = true;
        el.querySelectorAll('button').forEach(button => { button.disabled = true; });
        const i = openSheets.indexOf(api); if (i >= 0) openSheets.splice(i, 1);
        scrim.classList.remove('show'); el.classList.remove('show');
        setTimeout(() => { scrim.remove(); el.remove(); }, 240);
        if (onClose) onClose(result);
      }
    };
    openSheets.push(api);
    if (dismissible) {
      scrim.addEventListener('click', () => api.close());
      el.querySelector('[data-sheet-close]').addEventListener('click', () => api.close());
    }
    return api;
  }

  // Resolves true (confirmed) or false. Used before Start, Job Done, Cancel, Approve, Reject, Report.
  function confirmSheet({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Not now', danger = false, icon: ic } = {}) {
    return new Promise(resolve => {
      const s = sheet({
        title,
        body: `${ic ? `<div class="sh-icon${danger ? ' danger' : ''}">${icon(ic)}</div>` : ''}${message ? `<p class="sh-msg">${esc(message)}</p>` : ''}`,
        actions: `${(danger ? btnDanger : btnPrimary)(confirmLabel, { attrs: { 'data-ok': true } })}${btnText(cancelLabel, { block: true, attrs: { 'data-cancel': true } })}`,
        onClose: (r) => resolve(r === true)
      });
      s.el.querySelector('[data-ok]').addEventListener('click', () => s.close(true));
      s.el.querySelector('[data-cancel]').addEventListener('click', () => s.close(false));
    });
  }

  function isSheetOpen() { return openSheets.length > 0; }
  function closeAllSheets() { [...openSheets].forEach(s => s.close()); }

  let toastTimer = null;
  function toast(message, { error = false, icon: ic } = {}) {
    const h = overlayHost();
    h.querySelectorAll('.toast').forEach(t => t.remove());
    const el = document.createElement('div');
    el.className = `toast${error ? ' error' : ''}`;
    el.setAttribute('role', 'status');
    el.innerHTML = `${icon(ic || (error ? 'exclamation-circle-fill' : 'check-circle-fill'))}<span>${esc(message)}</span>`;
    h.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 220); }, 2800);
  }

  // Simulated push: slides in at the top of the phone. The "Simulated push" caption is shown in the presenter panel only.
  function pushBanner({ title, message, when = 'now', onTap } = {}) {
    const h = overlayHost();
    h.querySelectorAll('.push').forEach(p => p.remove());
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'push';
    el.innerHTML = `<span class="pu-icon">${icon('truck-front-fill')}</span>
      <span class="pu-main"><span class="pu-top"><span>MSPV Transport</span><span>${esc(when)}</span></span>
      <span class="pu-title" style="display:block">${esc(title)}</span><span class="pu-msg">${esc(message)}</span></span>`;
    h.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    const hide = () => { el.classList.remove('show'); setTimeout(() => el.remove(), 320); };
    const t = setTimeout(hide, 6000);
    el.addEventListener('click', () => { clearTimeout(t); hide(); if (onTap) onTap(); });
    if (global.Presenter && global.Presenter.notePush) global.Presenter.notePush(title);
    return { close: hide };
  }

  // Full-screen red alert for emergency trips, with a short beep and vibration.
  function emergencyAlert({ title, message, openLabel = 'Open trip', onOpen, onClose } = {}) {
    const h = screenHost || overlayHost();
    const el = document.createElement('div');
    el.className = 'emergency';
    el.setAttribute('role', 'alertdialog');
    el.innerHTML = `<div class="em-icon">${icon('exclamation-triangle-fill')}</div>
      <div class="em-kicker">Emergency trip</div><div class="em-title">${esc(title)}</div><div class="em-msg">${esc(message)}</div>
      <div class="em-actions"><button type="button" class="btn-open" data-em-open>${esc(openLabel)}</button><button type="button" class="btn-close" data-em-close>Close</button></div>`;
    h.appendChild(el);
    beep();
    // Browsers allow vibration only after the user has tapped the page once.
    try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate([300, 150, 300, 150, 300]); } catch (e) { /* not supported */ }
    const close = () => el.remove();
    el.querySelector('[data-em-open]').addEventListener('click', () => { close(); if (onOpen) onOpen(); });
    el.querySelector('[data-em-close]').addEventListener('click', () => { close(); if (onClose) onClose(); });
    return { close };
  }

  function beep() {
    try {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      [0, 0.35, 0.7].forEach(start => {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.type = 'square'; o.frequency.value = 880;
        g.gain.setValueAtTime(0.0001, ctx.currentTime + start);
        g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + 0.25);
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + start); o.stop(ctx.currentTime + start + 0.26);
      });
      setTimeout(() => ctx.close(), 1400);
    } catch (e) { /* audio blocked until the first tap: fine */ }
  }

  function updatedPillHtml() {
    return `<button type="button" class="updated-pill" data-updated-pill>${icon('arrow-clockwise')}<span>Updated, tap to refresh</span></button>`;
  }

  // ---------------------------------------------------------------- Photos (Part 2.11)
  function downscaleImage(file, maxSide = 1024, quality = 0.7) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('The photo could not be read.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('This file is not a photo.'));
        img.onload = () => {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------------------------------------------------------------- Delegated behaviour
  function install(appEl, screenEl) {
    host = appEl.querySelector('#overlayHost') || appEl;
    screenHost = screenEl || null;

    appEl.addEventListener('click', e => {
      const pw = e.target.closest('[data-toggle-pw]');
      if (pw) {
        const input = pw.parentElement.querySelector('input');
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        pw.innerHTML = icon(show ? 'eye-slash' : 'eye');
        pw.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        return;
      }
      const opt = e.target.closest('.chip-opt');
      if (opt) {
        const group = opt.closest('[data-chips]');
        const multi = group.dataset.multi === '1';
        if (multi) { opt.classList.toggle('selected'); }
        else { group.querySelectorAll('.chip-opt').forEach(o => o.classList.toggle('selected', o === opt)); }
        group.querySelectorAll('.chip-opt').forEach(o => o.setAttribute('aria-pressed', o.classList.contains('selected')));
        const hidden = group.querySelector('input[type=hidden]');
        hidden.value = [...group.querySelectorAll('.chip-opt.selected')].map(o => o.dataset.value).join(',');
        hidden.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      const stepBtn = e.target.closest('[data-step-dir]');
      if (stepBtn) {
        const st = stepBtn.closest('[data-stepper]');
        const hidden = st.querySelector('input[type=hidden]');
        const min = Number(st.dataset.min); const max = Number(st.dataset.max); const step = Number(st.dataset.step) || 1;
        const v = Math.min(max, Math.max(min, (Number(hidden.value) || 0) + step * Number(stepBtn.dataset.stepDir)));
        hidden.value = v;
        st.querySelector('[data-st-num]').textContent = v;
        st.querySelector('[data-step-dir="-1"]').disabled = v <= min;
        st.querySelector('[data-step-dir="1"]').disabled = v >= max;
        hidden.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      const seg = e.target.closest('.segmented button.seg');
      if (seg) {
        const group = seg.closest('.segmented');
        group.querySelectorAll('.seg').forEach(s => { s.classList.toggle('active', s === seg); s.setAttribute('aria-selected', s === seg); });
        group.dispatchEvent(new CustomEvent('segchange', { bubbles: true, detail: { name: group.dataset.seg, value: seg.dataset.value } }));
      }
    });

    appEl.addEventListener('input', e => {
      const ta = e.target.closest('textarea[data-max]');
      if (ta) {
        const counter = ta.closest('.field').querySelector('[data-counter]');
        const max = Number(ta.dataset.max);
        if (counter) { counter.textContent = `${ta.value.length} / ${max}`; counter.classList.toggle('over', ta.value.length > max); }
      }
    });

    appEl.addEventListener('change', e => {
      const radio = e.target.closest && e.target.closest('[data-outcome-picker] input[type=radio]');
      if (radio) {
        const box = radio.closest('[data-outcome-picker]');
        const remark = box.querySelector('[data-outcome-remark]');
        if (remark) remark.hidden = radio.value === 'done';
      }
      const file = e.target.closest('[data-photo] input[type=file]');
      if (!file || !file.files || !file.files[0]) return;
      const wrap = file.closest('[data-photo]');
      downscaleImage(file.files[0]).then(url => {
        wrap.querySelector('input[type=hidden]').value = url;
        wrap.classList.add('has-photo');
        wrap.querySelector('.pf-thumb').innerHTML = `<img src="${url}" alt="">`;
        wrap.querySelector('.pf-text').textContent = 'Retake photo';
        wrap.querySelector('.pf-sub').textContent = 'Photo added';
      }).catch(err => toast(err.message, { error: true }));
    });
  }

  // A field's error goes away as soon as the user changes that field (typing, a chip, a photo) (S04).
  function clearOwnError(e) {
    const f = e.target.closest && e.target.closest('.field.has-error[data-field]');
    if (f && f.parentElement) setFieldError(f.parentElement, f.dataset.field, '');
  }
  document.addEventListener('input', clearOwnError, true);
  document.addEventListener('change', clearOwnError, true);
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.chip-opt')) clearOwnError(e); }, true);

  global.UI = {
    esc, attrs, icon, dayLabel, fullDate, time, duration, km, kg, initials,
    bell, appHeader, homeHeader, tabBar, CURVE_SMALL, CURVE_BIG,
    btnPrimary, btnSecondary, btnDanger, btnDangerOutline, btnText, bigAction,
    card, listRow, sectionTitle, keyValue, statTile, splitView,
    chip, chipTone, priorityPill, mapsHref, mapsLink, outcomePicker, radioCards, taskCard, infoCard, iconLine, contactRow, actionPair, avatar, vehicleThumb,
    timeline, progressBar, segmented,
    field, select, dateField, timeField, chips, stepper, photoField, textarea, formValues, setFieldError,
    sheet, confirmSheet, isSheetOpen, closeAllSheets, toast, pushBanner, emergencyAlert, beep,
    emptyState, offlineBar, updatedPillHtml, downscaleImage, install
  };
})(window);
