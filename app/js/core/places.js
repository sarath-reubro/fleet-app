(function (global) {
  'use strict';

  // One place sheet for the whole app (spec 9). A field holds a location id; a Google result or a pin
  // is saved once, unless commit is 'draft' (the driver's change is saved only when it is approved).
  const S = () => global.StorageService;
  const U = () => global.UI;
  const esc = (v) => global.UI.esc(v);
  let saving = false;

  function offline() {
    if (global.AppOffline && global.AppOffline.isOffline()) return true;
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }
  function locById(id) { return id ? S().getById('locations', id) : null; }
  function placeLabel(id) { const l = locById(id); return l ? l.name : ''; }
  function nearOf(n) {
    if (!n) return null;
    const lat = n.lat != null ? n.lat : n.latitude;
    const lng = n.lng != null ? n.lng : n.longitude;
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null;
    return { lat: Number(lat), lng: Number(lng) };
  }

  function field({ label, name, value = '', required, hint } = {}) {
    const id = `f_${name}`;
    return `<div class="field" data-field="${esc(name)}" data-place-field>
      ${label ? `<label class="field-label" for="${esc(id)}">${esc(label)}${required ? '<span class="req" aria-hidden="true">*</span>' : ''}</label>` : ''}
      <button type="button" class="input place-trigger${value ? '' : ' empty'}" id="${esc(id)}" data-place-open>${U().iconLine('geo-alt', placeLabel(value) || 'Choose a place')}</button>
      <input type="hidden" name="${esc(name)}" value="${esc(value)}">
      <div class="field-foot"><div>${hint ? `<div class="field-hint">${esc(hint)}</div>` : ''}</div></div>
    </div>`;
  }

  function refresh(root) {
    if (!root) return;
    root.querySelectorAll('[data-place-field]').forEach(box => {
      const hidden = box.querySelector('input[type=hidden]');
      const btn = box.querySelector('[data-place-open]');
      if (!hidden || !btn) return;
      btn.innerHTML = U().iconLine('geo-alt', placeLabel(hidden.value) || 'Choose a place');
      btn.classList.toggle('empty', !hidden.value);
    });
  }

  function wire(root, { near, onChange } = {}) {
    refresh(root);
    root.addEventListener('change', (e) => {
      if (e.target.closest && e.target.closest('[data-place-field]')) refresh(root);
    });
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-place-open]');
      if (!btn || !root.contains(btn)) return;
      e.preventDefault();
      const box = btn.closest('[data-place-field]');
      const hidden = box.querySelector('input[type=hidden]');
      const label = (box.querySelector('.field-label')?.textContent || 'Choose a place').replace(/\*/g, '').trim();
      pick({ title: label, near, current: null }).then(res => {
        if (!res || !res.location_id) return;
        hidden.value = res.location_id;
        hidden.dispatchEvent(new Event('change', { bubbles: true }));
        refresh(root);
        if (onChange) onChange(res.location_id, box);
      });
    });
  }

  // A map inside a card or a sheet. A preview has no zoom buttons and does not catch the page's scroll; `zoom: true` adds them.
  function mountMap(el, { zoomButtons = false, still = false, ...opts } = {}) {
    const api = global.MapUI.create(el, opts);
    if (zoomButtons) api.map.zoomControl.setPosition('bottomright'); else api.map.zoomControl.remove();
    api.map.attributionControl.setPrefix(false);
    if (!zoomButtons) api.map.scrollWheelZoom.disable();
    if (still) { api.map.dragging.disable(); api.map.doubleClickZoom.disable(); }
    let fitted = false;
    const fitIn = () => {
      const pts = [];
      api.map.eachLayer(l => { if (l.getLatLng && l.options.icon) pts.push(l.getLatLng()); });
      if (!pts.length) return api;
      fitted = true;
      api.map.fitBounds(global.L.latLngBounds(pts), { paddingTopLeft: [64, 46], paddingBottomRight: [64, 34], maxZoom: 15, animate: false });
      return api;
    };
    api.fit = fitIn;
    // The box has its real size only after the page or the sheet is on screen.
    const bump = () => { if (!el.isConnected) return; try { api.invalidate(); if (fitted && !api.touched) fitIn(); } catch (e) { /* the sheet has gone */ } };
    api.map.on('mousedown touchstart wheel', () => { api.touched = true; });
    requestAnimationFrame(bump);
    setTimeout(bump, 80);
    setTimeout(bump, 320);
    return api;
  }
  // Pin labels: the name before the comma ("Al Noor Tools main store").
  const shortName = (name) => String(name || '').split(',')[0].trim();

  function row(title, sub, attr, val) {
    return `<button type="button" class="place-opt" ${attr}="${esc(val)}"><span class="place-opt-name">${esc(title)}</span>${sub ? `<span class="place-opt-sub">${esc(sub)}</span>` : ''}</button>`;
  }

  function draftOf(g, source) {
    return {
      name: g.name, address: g.address || '', latitude: Number(g.latitude), longitude: Number(g.longitude),
      google_place_id: g.google_place_id || null, source: source || g.source || 'google'
    };
  }

  function pick({ title = 'Choose a place', near, current, commit } = {}) {
    const draft = commit === 'draft';
    const here = current && Number.isFinite(Number(current.latitude)) && Number.isFinite(Number(current.longitude)) ? current : null;
    return new Promise(resolve => {
      let settled = false;
      let result = null;
      const finish = (v) => { if (settled) return; settled = true; resolve(v); };
      const s = U().sheet({
        title,
        body: `<div class="place-sheet" data-place-sheet>
          <div class="field"><label class="field-label" for="f_place_q">Search</label>
            <input class="input" id="f_place_q" type="search" placeholder="Search places" autocomplete="off"></div>
          <div data-place-list></div>
        </div>`,
        onClose: () => finish(result)
      });
      s.el.classList.add('sheet-full');
      const list = s.el.querySelector('[data-place-list]');
      const q = s.el.querySelector('#f_place_q');

      function render() {
        const query = q.value.trim();
        const found = global.PlaceService.search(query, { near: nearOf(near), limit: 12 });
        const off = offline();
        const parts = ['<div class="place-h">Saved places</div>'];
        if (found.saved.length) {
          parts.push(found.saved.map(l => row(l.name, [l.address || l.city || '', l.needs_check ? 'Added from the app. The office checks it.' : ''].filter(Boolean).join(' · '), 'data-saved', l.id)).join(''));
        } else parts.push(`<p class="place-empty">${query ? 'No places match' : '—'}</p>`);
        if (query) {
          parts.push('<div class="place-h">Google Maps results <span class="demo-tag">demo</span></div>');
          if (off) parts.push('<p class="place-empty">You are offline</p>');
          else if (found.google.length) parts.push(found.google.map((g, i) => row(g.name, g.address || '', 'data-google', i)).join(''));
          else parts.push('<p class="place-empty">No places match</p>');
        }
        if (off) parts.push('<p class="place-empty">You are offline</p>');
        else {
          if (here) parts.push(row('Use my current location', 'Where this phone is now', 'data-current', '1'));
          parts.push(row('Drop a pin', 'Mark a place on the map', 'data-pin', '1'));
        }
        list.innerHTML = parts.join('');
        list._google = found.google;
      }
      q.addEventListener('input', render);
      render();

      list.addEventListener('click', (e) => {
        const btn = e.target.closest('button.place-opt');
        if (!btn || saving) return;
        if (btn.dataset.saved) { result = { location_id: btn.dataset.saved }; s.close(); return; }
        if (offline()) return;
        btn.disabled = true;
        if (btn.dataset.google !== undefined) {
          const g = (list._google || [])[Number(btn.dataset.google)];
          if (!g) { btn.disabled = false; return; }
          if (draft) { result = { new_place: draftOf(g, 'google') }; s.close(); return; }
          saving = true;
          const res = global.FieldService.savePlace('google', g);
          saving = false;
          if (!res || res.ok === false) { U().toast((res && res.error) || 'Could not save the place.'); btn.disabled = false; return; }
          result = { location_id: res.location.id }; s.close(); return;
        }
        if (btn.dataset.current) { openNamed(s, (v) => { result = v; }, here, 'Current location', draft); return; }
        if (btn.dataset.pin) { openPin(s, (v) => { result = v; }, nearOf(near) || (here ? { lat: Number(here.latitude), lng: Number(here.longitude) } : null), draft); }
      });
    });
  }

  function openNamed(parent, setResult, here, defaultName, draft) {
    const s = U().sheet({
      title: 'Use my current location',
      body: `${U().field({ label: 'Name', name: 'pin_name', value: defaultName, required: true })}
        <p class="t-caption">Added from the app. The office checks it.</p><div data-form-alert></div>`,
      actions: `${U().btnPrimary('Save this place', { attrs: { 'data-pin-save': true } })}${U().btnText('Back', { block: true, attrs: { 'data-pin-back': true } })}`
    });
    s.el.classList.add('sheet-full');
    s.el.querySelector('[data-pin-back]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-pin-save]').addEventListener('click', () => {
      if (saving) return;
      const name = s.el.querySelector('[name=pin_name]').value.trim();
      if (!name) { global.Screens.showErrors(s.el, { ok: false, field: 'pin_name', error: 'Enter a name for the pin.' }); return; }
      const body = { name, latitude: Number(here.latitude), longitude: Number(here.longitude), address: '', source: 'pin' };
      if (draft) { setResult({ new_place: draftOf(body, 'pin') }); s.close(); parent.close(); return; }
      if (offline()) { global.Screens.showErrors(s.el, { ok: false, error: 'You are offline' }); return; }
      saving = true;
      const res = global.FieldService.savePlace('pin', body);
      saving = false;
      if (!res || res.ok === false) { global.Screens.showErrors(s.el, res || { ok: false, error: 'Could not save the place.' }); return; }
      setResult({ location_id: res.location.id }); s.close(); parent.close();
    });
  }

  function openPin(parent, setResult, near, draft) {
    const start = near || { lat: 25.2048, lng: 55.2708 };
    let lat = start.lat; let lng = start.lng;
    const s = U().sheet({
      title: 'Drop a pin',
      body: `<div data-pin-map class="r7-map"></div>
        ${U().field({ label: 'Name', name: 'pin_name', required: true, placeholder: 'Name this place' })}
        <p class="t-caption">Added from the app. The office checks it.</p><div data-form-alert></div>`,
      actions: `${U().btnPrimary('Save this place', { attrs: { 'data-pin-save': true } })}${U().btnText('Back', { block: true, attrs: { 'data-pin-back': true } })}`
    });
    s.el.classList.add('sheet-full');
    const map = mountMap(s.el.querySelector('[data-pin-map]'), { center: [lat, lng], zoom: 13, zoomButtons: true });
    const place = () => map.setMarkers([{ lat, lng, draggable: true, tone: 'info', onDrag: (a, b) => { lat = a; lng = b; } }]);
    place();
    map.map.on('click', (ev) => { lat = ev.latlng.lat; lng = ev.latlng.lng; place(); });
    s.el.querySelector('[data-pin-back]').addEventListener('click', () => s.close());
    s.el.querySelector('[data-pin-save]').addEventListener('click', () => {
      if (saving) return;
      const name = s.el.querySelector('[name=pin_name]').value.trim();
      if (!name) { global.Screens.showErrors(s.el, { ok: false, field: 'pin_name', error: 'Enter a name for the pin.' }); return; }
      const body = { name, latitude: lat, longitude: lng, address: '', source: 'pin' };
      if (draft) { setResult({ new_place: draftOf(body, 'pin') }); s.close(); parent.close(); return; }
      if (offline()) { global.Screens.showErrors(s.el, { ok: false, error: 'You are offline' }); return; }
      saving = true;
      const res = global.FieldService.savePlace('pin', body);
      saving = false;
      if (!res || res.ok === false) { global.Screens.showErrors(s.el, res || { ok: false, error: 'Could not save the place.' }); return; }
      setResult({ location_id: res.location.id }); s.close(); parent.close();
    });
  }

  global.AppPlaces = { field, wire, refresh, pick, mountMap, shortName };
})(window);
