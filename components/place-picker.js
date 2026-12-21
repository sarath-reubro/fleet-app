(function (global) {
  'use strict';

  // One search box wherever a place is chosen. The hidden input keeps the location id
  // so a form reads it the way it used to read a select.
  const esc = (v) => global.UI.esc(v);
  let seq = 0;

  function who() {
    const a = global.AuthService && global.AuthService.getCurrentAdmin();
    return a ? `${a.first_name} ${a.last_name}`.trim() : 'Admin';
  }

  function html(opts) {
    const o = opts || {};
    const name = o.name || 'location_id';
    const id = 'ppq_' + String(name).replace(/[^a-z0-9]+/gi, '_') + '_' + (++seq);
    const label = o.label == null ? 'Place' : o.label;
    return `
      <div class="place-picker" data-place-picker data-name="${esc(name)}">
        ${label === false ? '' : `<label class="form-label fw-semibold" for="${id}">${esc(label)}${o.required ? '*' : ''}</label>`}
        <input type="text" class="form-control place-picker-q" id="${id}" placeholder="${esc(o.placeholder || 'Search saved places or Google')}" autocomplete="off" role="combobox" aria-expanded="false" aria-autocomplete="list">
        <input type="hidden" name="${esc(name)}" value="${esc(o.value || '')}"${o.required ? ' required' : ''}>
      </div>`;
  }

  function closeMenu(el) {
    if (el._ppMenu) { el._ppMenu.remove(); el._ppMenu = null; }
    if (el._ppScroll) { window.removeEventListener('scroll', el._ppScroll, true); el._ppScroll = null; }
    const q = el.querySelector('.place-picker-q');
    if (q) q.setAttribute('aria-expanded', 'false');
    el._ppItems = [];
    el._ppHi = -1;
  }

  // Text typed without choosing a place: an empty box clears the place, anything else goes back to the chosen one,
  // so the box never shows one place while the form saves another.
  function settle(el) {
    closeMenu(el);
    if (!el._ppDirty) return;
    el._ppDirty = false;
    const q = el.querySelector('.place-picker-q');
    const hidden = el.querySelector('input[type="hidden"]');
    if (!q || !hidden) return;
    if (!q.value.trim()) { if (hidden.value) setChosen(el, ''); return; }
    const loc = hidden.value ? global.StorageService.getById('locations', hidden.value) : null;
    q.value = loc ? loc.name : '';
  }

  function placeMenu(el) {
    const q = el.querySelector('.place-picker-q');
    const rect = q.getBoundingClientRect();
    let menu = el._ppMenu;
    if (!menu) {
      menu = document.createElement('div');
      menu.className = 'place-picker-menu';
      menu.setAttribute('role', 'listbox');
      document.body.appendChild(menu);
      el._ppMenu = menu;
    }
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow < 220 && rect.top > spaceBelow ? Math.max(8, rect.top - 280) : rect.bottom + 4;
    menu.style.left = Math.max(8, rect.left) + 'px';
    menu.style.top = top + 'px';
    menu.style.width = Math.max(220, rect.width) + 'px';
    menu.style.maxHeight = '260px';
    return menu;
  }

  function paint(el) {
    const menu = placeMenu(el);
    const items = el._ppItems || [];
    const hi = el._ppHi;
    let htmlRows = '';
    items.forEach((it, i) => {
      if (it.group && it.group !== (items[i - 1] || {}).group) {
        htmlRows += `<div class="place-picker-h">${esc(it.group)}</div>`;
      }
      const cls = 'place-picker-opt' + (i === hi ? ' is-active' : '');
      htmlRows += `<button type="button" class="${cls}" role="option" data-i="${i}" aria-selected="${i === hi}">${it.html}</button>`;
    });
    menu.innerHTML = htmlRows || `<div class="place-picker-empty">No places match.</div>`;
    menu.querySelectorAll('.place-picker-opt').forEach(btn => {
      btn.addEventListener('mousedown', ev => ev.preventDefault());
      btn.addEventListener('click', () => choose(el, items[Number(btn.dataset.i)]));
    });
  }

  function show(el) {
    const q = el.querySelector('.place-picker-q').value.trim();
    const near = el._ppNear || null;
    const found = global.PlaceService.search(q, { near, limit: 8 });
    const exclude = el._ppExclude || null;
    const items = [];
    found.saved.filter(l => l.id !== exclude).forEach(l => {
      items.push({
        group: 'Saved places',
        kind: 'saved',
        id: l.id,
        html: `<span class="fw-semibold">${esc(l.name)}</span><span class="d-block small text-muted">${esc(l.type || '')}${l.address ? ' · ' + esc(l.address) : ''}</span>`
      });
    });
    if (q) {
      found.google.forEach(g => {
        items.push({
          group: 'Google results (demo)',
          kind: 'google',
          result: g,
          html: `<span class="fw-semibold">${esc(g.name)}</span><span class="d-block small text-muted">${esc(g.address || '')}</span>`
        });
      });
    }
    items.push({
      group: '',
      kind: 'pin',
      html: `<span class="fw-semibold"><i class="bi bi-geo-alt me-1"></i>Drop a pin</span><span class="d-block small text-muted">Click the map and name the place</span>`
    });
    el._ppItems = items;
    el._ppHi = items.length ? 0 : -1;
    paint(el);
    el.querySelector('.place-picker-q').setAttribute('aria-expanded', 'true');
    if (!el._ppScroll) {
      el._ppScroll = () => { if (!el.isConnected) closeMenu(el); else if (el._ppMenu) placeMenu(el); };
      window.addEventListener('scroll', el._ppScroll, true);
    }
  }

  function choose(el, item) {
    if (!item) return;
    if (item.kind === 'pin') { closeMenu(el); openPin(el); return; }
    if (item.kind === 'saved') { setChosen(el, item.id); return; }
    if (item.kind === 'google') {
      if (el._ppCommit === 'draft') {
        closeMenu(el);
        const g = item.result;
        if (el._ppOnDraft) el._ppOnDraft({ source: 'google', name: g.name, address: g.address, city: g.city, latitude: g.latitude, longitude: g.longitude, type: g.type, google_place_id: g.google_place_id });
        return;
      }
      const saved = global.PlaceService.saveGoogleResult(item.result, { by: who(), needs_check: true });
      if (!saved.ok) { global.UI.toast(saved.error, 'danger'); return; }
      setChosen(el, saved.location.id);
    }
  }

  function setChosen(el, id) {
    const hidden = el.querySelector('input[type="hidden"]');
    const loc = id ? global.StorageService.getById('locations', id) : null;
    if (hidden) hidden.value = loc ? loc.id : '';
    const q = el.querySelector('.place-picker-q');
    if (q) q.value = loc ? loc.name : '';
    el._ppDirty = false;
    closeMenu(el);
    if (el._ppOnChange) el._ppOnChange(loc ? loc.id : '', loc);
  }

  function openPin(el) {
    const near = el._ppNear;
    const { modalEl } = global.UI.showModal({
      title: 'Drop a pin',
      size: 'modal-lg',
      bodyHtml: `
        <div class="mb-2">
          <label class="form-label fw-semibold" for="pinPlaceName">Name*</label>
          <input type="text" class="form-control" id="pinPlaceName" placeholder="Name of the place">
          <div id="pinPlaceErr" class="text-danger small mt-1 d-none"></div>
        </div>
        <div id="pinPlaceMap" class="r7-map"></div>
        <div class="form-text">Click the map or drag the pin.</div>`,
      footerHtml: `<button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button type="button" class="btn btn-primary" id="pinPlaceSave">Use this pin</button>`
    });
    let lat = near && Number.isFinite(Number(near.lat)) ? Number(near.lat) : 25.2048;
    let lng = near && Number.isFinite(Number(near.lng)) ? Number(near.lng) : 55.2708;
    let dropped = false;
    let map = null;
    const draw = () => {
      if (!map) return;
      map.setMarkers(dropped ? [{ id: 'pin', lat, lng, draggable: true, tone: 'danger', onDrag: (a, b) => { lat = a; lng = b; dropped = true; } }] : []).invalidate();
    };
    modalEl.addEventListener('shown.bs.modal', () => {
      map = global.MapUI.create(modalEl.querySelector('#pinPlaceMap'), { center: [lat, lng], zoom: 13 });
      map.map.on('click', e => { lat = e.latlng.lat; lng = e.latlng.lng; dropped = true; draw(); });
      draw();
    });
    modalEl.querySelector('#pinPlaceSave').addEventListener('click', () => {
      const name = modalEl.querySelector('#pinPlaceName').value.trim();
      const err = modalEl.querySelector('#pinPlaceErr');
      if (!name) { err.textContent = 'Enter a name for the pin.'; err.classList.remove('d-none'); return; }
      if (!dropped) { err.textContent = 'Click the map to drop the pin.'; err.classList.remove('d-none'); return; }
      if (el._ppCommit === 'draft') {
        if (el._ppOnDraft) el._ppOnDraft({ source: 'pin', name, latitude: lat, longitude: lng, lat, lng, type: 'Other' });
        global.bootstrap.Modal.getInstance(modalEl).hide();
        return;
      }
      const saved = global.PlaceService.savePin({ name, lat, lng, type: 'Other' }, { by: who(), needs_check: true });
      if (!saved.ok) { err.textContent = saved.error; err.classList.remove('d-none'); return; }
      global.bootstrap.Modal.getInstance(modalEl).hide();
      setChosen(el, saved.location.id);
    });
  }

  function attach(el, opts) {
    if (el._ppBound) closeMenu(el);
    el._ppOnChange = opts.onChange || null;
    el._ppOnDraft = opts.onDraft || null;
    el._ppNear = opts.near || null;
    el._ppCommit = opts.commit === 'draft' ? 'draft' : 'save';
    el._ppExclude = opts.excludeId || null;
    const q = el.querySelector('.place-picker-q');
    const hidden = el.querySelector('input[type="hidden"]');
    if (hidden && hidden.value && !q.value) {
      const loc = global.StorageService.getById('locations', hidden.value);
      if (loc) q.value = loc.name;
    }
    if (el._ppBound) return; // bound before (a row was added and the form bound again): only the options change
    el._ppBound = true;
    q.addEventListener('focus', () => show(el));
    q.addEventListener('click', () => { if (!el._ppMenu) show(el); });
    q.addEventListener('input', () => { el._ppDirty = true; show(el); });
    q.addEventListener('blur', () => settle(el));
    q.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!el._ppMenu) show(el);
        const items = el._ppItems || [];
        if (!items.length) return;
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        el._ppHi = el._ppHi < 0 ? 0 : (el._ppHi + dir + items.length) % items.length;
        paint(el);
        const btn = el._ppMenu && el._ppMenu.querySelector('.is-active');
        if (btn) btn.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (!el._ppMenu) show(el);
        const items = el._ppItems || [];
        if (el._ppHi >= 0) choose(el, items[el._ppHi]);
      } else if (e.key === 'Escape') {
        if (!el._ppMenu) return;
        e.preventDefault();
        e.stopPropagation();
        settle(el);
      }
    });
    // Capture on document runs before a Bootstrap dialog sees Escape, so the open list closes and the dialog stays.
    if (!attach._keys) {
      attach._keys = (e) => {
        if (e.key !== 'Escape') return;
        const open = [...document.querySelectorAll('[data-place-picker]')].filter(p => p._ppMenu);
        if (!open.length) return;
        e.preventDefault();
        e.stopPropagation();
        open.forEach(p => settle(p));
      };
      document.addEventListener('keydown', attach._keys, true);
    }
    if (!attach._doc) {
      attach._doc = (ev) => {
        document.querySelectorAll('[data-place-picker]').forEach(p => {
          if (p._ppMenu && !p.contains(ev.target) && !p._ppMenu.contains(ev.target)) settle(p);
        });
      };
      document.addEventListener('mousedown', attach._doc);
      window.addEventListener('hashchange', () => document.querySelectorAll('.place-picker-menu').forEach(m => m.remove()));
    }
  }

  function bind(rootEl, opts) {
    if (!rootEl) return;
    const list = rootEl.matches && rootEl.matches('[data-place-picker]') ? [rootEl] : [...rootEl.querySelectorAll('[data-place-picker]')];
    list.forEach(el => attach(el, opts || {}));
  }

  function setValue(rootEl, name, id) {
    if (!rootEl) return;
    const el = [...rootEl.querySelectorAll('[data-place-picker]')].find(p => p.getAttribute('data-name') === name) || (rootEl.matches && rootEl.matches('[data-place-picker]') ? rootEl : null);
    if (!el) return;
    const hidden = el.querySelector('input[type="hidden"]');
    const q = el.querySelector('.place-picker-q');
    const loc = id ? global.StorageService.getById('locations', id) : null;
    if (hidden) hidden.value = loc ? loc.id : (id || '');
    if (q) q.value = loc ? loc.name : '';
    el._ppDirty = false;
  }

  global.PlacePicker = { html, bind, setValue };
})(window);
