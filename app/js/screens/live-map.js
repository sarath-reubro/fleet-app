(function (global) {
  'use strict';

  // P11 Live map: the vehicles on a trip now. Trip hours only: a break, off duty or an outside vehicle is never here.
  const S = () => global.StorageService;
  const U = () => global.UI;
  const RS = () => global.RequestService;
  const F = () => global.FieldService;
  const esc = v => global.UI.esc(v);

  // The map stays in the page while positions change, so it keeps its place and zoom and only the pins move.
  let live = null; // { el, api, user, chosen }

  function onTheRoad() {
    const seen = RS().livePositions();
    const trips = S().peek('jobs').filter(j => j.status === 'On Trip').map(j => ({ job: j, pos: seen.find(p => p.job_id === j.id) || null }));
    const runs = S().peek('dailyTransportRuns').filter(r => r.status === 'On Trip');
    return { trips: trips.sort((a, b) => Number(!!b.pos) - Number(!!a.pos)), runs };
  }

  function row({ job, pos }, planner) {
    const v = S().getById('vehicles', job.vehicle_id) || {};
    const plate = v.registration_number || 'No vehicle';
    const lines = [['signpost-split', [job.trip_number || job.job_number, S().getTripTypeName(job.trip_type_id), global.PMScreens.departmentText(job)].filter(Boolean).join(' · ')],
      ['geo-alt', `Next: ${RS().nextStopName(job.id) === '—' ? S().getLocationName(job.end_location_id) : RS().nextStopName(job.id)}`],
      ['broadcast', pos ? `Last seen ${RS().seenText(pos.at)}` : 'No position yet', 'muted']];
    return `<article class="card info-card map-row" data-map-job="${esc(job.id)}">
      <button type="button" class="map-pick" data-map-pick="${esc(job.id)}" aria-pressed="false"${pos ? '' : ' disabled'}>
        <span class="ic-title">${esc(plate)} · ${esc(S().getDriverName(job.driver_id))}</span>${lines.map(l => U().iconLine(...l)).join('')}</button>
      ${planner ? `<a class="ic-action" href="#/pm/trip/${esc(job.id)}">Open the trip</a>` : ''}</article>`;
  }

  function points(chosen) {
    const vehicles = RS().livePositions().map(p => ({ lat: p.latitude, lng: p.longitude, tone: 'info', tagDir: 'bottom', tag: (S().getById('vehicles', p.vehicle_id) || {}).registration_number || 'Vehicle', job: p.job_id }));
    const job = chosen && S().getById('jobs', chosen);
    if (!job) return vehicles;
    const ids = [job.start_location_id, ...RS().tasksOfTrip(job.id).filter(t => !t.trip_point && t.status !== 'Cancelled').map(t => t.location_id)];
    const stops = [...new Set(ids)].map(id => S().getById('locations', id)).filter(l => l && l.latitude != null).map(l => ({ lat: l.latitude, lng: l.longitude, tone: 'default', tag: global.AppPlaces.shortName(l.name) }));
    return [...stops, ...vehicles];
  }

  function paint(root) {
    const list = points(live.chosen);
    live.api.setMarkers(list);
    // A tap on a pin chooses its vehicle, like a tap on the card.
    live.api.map.eachLayer(layer => {
      if (!layer.getLatLng || !layer.options.icon) return;
      const hit = list.find(p => p.job && Math.abs(p.lat - layer.getLatLng().lat) < 1e-6 && Math.abs(p.lng - layer.getLatLng().lng) < 1e-6);
      if (hit) layer.on('click', () => choose(document.querySelector('#screen .screen-root'), hit.job));
    });
    live.api.setPolyline(live.chosen ? RS().pingsFor(live.chosen).map(p => ({ lat: p.latitude, lng: p.longitude })) : []);
    root.querySelectorAll('[data-map-pick]').forEach(b => {
      const on = b.dataset.mapPick === live.chosen;
      b.setAttribute('aria-pressed', String(on));
      b.closest('.map-row').classList.toggle('chosen', on);
    });
  }

  function choose(root, jobId) {
    if (!live || !root) return;
    live.chosen = live.chosen === jobId ? '' : jobId;
    paint(root);
    live.api.fit();
    if (live.chosen) root.querySelector('.map-row.chosen')?.scrollIntoView({ block: 'nearest' });
  }

  global.App.route('/fleet/map', {
    roles: ['Production Manager', 'Management', 'Department Head'], perm: ['view_live_map'], title: 'Fleet', screen: 'P11', tab: 'fleet', header: 'tab',
    render: ctx => {
      const { trips, runs } = onTheRoad();
      const planner = ctx.role === 'Production Manager';
      return `<div class="screen-pad pm-screen">
        ${global.Fleet.tabs('map')}
        ${trips.length || runs.length ? `<div class="map-split"><div class="map-side">
          ${trips.some(t => t.pos) ? `<div data-fleet-map role="application" aria-label="Map of the vehicles on a trip"></div>
            <p class="map-foot">${U().icon('info-circle')}Positions in this demo are simulated. A break or off duty is not shown.</p>` : U().card(U().emptyState({ icon: 'map', text: 'No positions yet. They come in when a driver is on the road.' }))}</div>
          <div class="map-side">${U().sectionTitle(`On a trip now (${trips.length})`)}
          <div class="stack">${trips.map(t => row(t, planner)).join('')}
          ${runs.map(r => `<article class="card info-card"><div class="ic-title">${esc((S().getById('vehicles', r.vehicle_id) || {}).registration_number || 'No vehicle')} · ${esc(S().getDriverName(r.driver_id))}</div>${U().iconLine('bus-front', r.name)}${U().iconLine('broadcast', 'No position yet', 'muted')}</article>`).join('')}</div></div></div>`
          : U().card(U().emptyState({ icon: 'map', text: 'No vehicle is on a trip or a run right now.' }))}
      </div>`;
    },
    mount: (root, ctx) => {
      const box = root.querySelector('[data-fleet-map]');
      if (!box) return;
      if (live && live.user === ctx.user.id && live.alive) {
        box.replaceWith(live.el);
        live.api.invalidate();
      } else {
        box.classList.add('tall');
        const mine = { el: box, user: F().me().id, chosen: '', alive: true };
        live = mine;
        mine.api = global.AppPlaces.mountMap(box, { zoomButtons: true, zoom: 11 });
        mine.api.map.on('unload', () => { mine.alive = false; });
        mine.fresh = true;
      }
      if (live.chosen && !RS().livePositions().some(p => p.job_id === live.chosen)) live.chosen = '';
      paint(root);
      if (live.fresh) { live.fresh = false; live.api.fit(); }
      root.querySelectorAll('[data-map-pick]').forEach(b => b.addEventListener('click', () => choose(root, b.dataset.mapPick)));
    }
  });
})(window);
