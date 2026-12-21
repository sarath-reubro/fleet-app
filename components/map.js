(function (global) {
  'use strict';

  // One map wrapper. Pages call destroy, and a sweep drops maps whose element has left the page,
  // so a re-render does not leave Leaflet listeners behind.
  const maps = new Set();
  const TONE = { danger: '#dc2626', warning: '#d97706', success: '#15803d', info: '#1d4ed8', default: '#334155' };
  const DUBAI = [25.2048, 55.2708];

  function iconUrls() {
    const link = document.querySelector('link[href*="leaflet.css"]');
    const href = link && link.href ? link.href : '';
    const base = href ? href.replace(/leaflet\.css(\?.*)?$/, 'images/') : 'assets/vendor/leaflet/images/';
    return { iconUrl: base + 'marker-icon.png', iconRetinaUrl: base + 'marker-icon-2x.png', shadowUrl: base + 'marker-shadow.png' };
  }

  function pinIcon(tone) {
    const colour = TONE[tone] || TONE.default;
    return global.L.divIcon({
      className: 'r7-pin-wrap',
      html: `<span class="r7-pin" style="background:${colour}"></span>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9]
    });
  }

  function sweep() {
    [...maps].forEach(w => { if (!w.el || !w.el.isConnected) w.destroy(); });
  }

  function armWatch() {
    if (armWatch.done || !document.body) return;
    armWatch.done = true;
    new MutationObserver(() => sweep()).observe(document.body, { childList: true, subtree: true });
  }

  function create(el, opts) {
    if (!el) throw new Error('MapUI.create needs an element');
    if (!global.L) throw new Error('Leaflet is not loaded');
    sweep();
    armWatch();
    const prev = [...maps].find(w => w.el === el);
    if (prev) prev.destroy();

    const o = opts || {};
    const urls = iconUrls();
    global.L.Icon.Default.mergeOptions(urls);

    el.classList.add('r7-map');
    const note = document.createElement('div');
    note.className = 'r7-map-note';
    note.hidden = true;
    note.textContent = 'Map background needs an internet connection';

    // Leaflet empties the container while it starts, so the note is added after the map exists.
    const map = global.L.map(el, {
      center: o.center || DUBAI,
      zoom: o.zoom || 11,
      scrollWheelZoom: true
    });
    el.appendChild(note);
    let tilesFailed = false;
    const tiles = global.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    });
    tiles.on('tileerror', () => {
      if (tilesFailed) return;
      tilesFailed = true;
      note.hidden = false;
    });
    tiles.addTo(map);

    const markers = global.L.layerGroup().addTo(map);
    let line = null;
    const bumps = [];
    const bump = () => { try { map.invalidateSize(); } catch (e) { /* removed */ } };
    bumps.push(bump);
    const modal = el.closest('.modal');
    if (modal) modal.addEventListener('shown.bs.modal', bump);
    document.addEventListener('shown.bs.tab', bump);
    window.addEventListener('resize', bump);
    setTimeout(bump, 60);
    setTimeout(bump, 280);

    const api = {
      el,
      map,
      setMarkers(list) {
        markers.clearLayers();
        (list || []).forEach(p => {
          if (!Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lng))) return;
          const m = global.L.marker([Number(p.lat), Number(p.lng)], {
            icon: pinIcon(p.tone),
            draggable: !!p.draggable,
            title: p.label || '',
            autoPan: true
          });
          if (p.popupHtml) m.bindPopup(p.popupHtml);
          if (p.tag) m.bindTooltip(global.UI.esc(p.tag), { permanent: true, direction: p.tagDir || 'top', offset: p.tagDir === 'bottom' ? [0, 8] : [0, -8], className: 'r7-map-tag' });
          if (p.draggable && typeof p.onDrag === 'function') {
            m.on('dragend', () => {
              const ll = m.getLatLng();
              p.onDrag(ll.lat, ll.lng, p);
            });
          }
          m.addTo(markers);
        });
        return api;
      },
      setPolyline(points, style) {
        if (line) { map.removeLayer(line); line = null; }
        const latlngs = (points || []).filter(p => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))).map(p => [Number(p.lat), Number(p.lng)]);
        if (latlngs.length >= 2) {
          const s = style || {};
          line = global.L.polyline(latlngs, {
            color: TONE[s.tone] || TONE.info,
            weight: 4,
            dashArray: s.dashed ? '8 8' : null
          }).addTo(map);
        }
        return api;
      },
      fit() {
        const layers = [];
        markers.eachLayer(l => layers.push(l));
        if (line) layers.push(line);
        if (!layers.length) { map.setView(o.center || DUBAI, o.zoom || 11); return api; }
        const group = global.L.featureGroup(layers);
        map.fitBounds(group.getBounds().pad(0.2), { padding: [24, 24], maxZoom: 16 });
        return api;
      },
      invalidate() { bump(); return api; },
      destroy() {
        maps.delete(api);
        document.removeEventListener('shown.bs.tab', bump);
        window.removeEventListener('resize', bump);
        if (modal) modal.removeEventListener('shown.bs.modal', bump);
        try { map.remove(); } catch (e) { /* already gone */ }
        if (note.parentNode) note.parentNode.removeChild(note);
      }
    };
    maps.add(api);
    if (o.points && o.points.length) api.setMarkers(o.points).fit();
    return api;
  }

  global.MapUI = { create, sweep };
})(window);
