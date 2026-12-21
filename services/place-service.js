(function (global) {
  'use strict';

  // Place search and duplicate merge. No DOM: the web panel and the mobile app (R8) both call this.
  // A Google hit or a pin becomes a location. needs_check is true when it was added from a request,
  // a trip or the app, and false when an admin adds it on the Locations page.
  const S = () => global.StorageService;
  const LOG = (...a) => (global.ActivityLogService ? global.ActivityLogService.log(...a) : null);
  const fail = (error, field) => ({ ok: false, error, field: field || null });

  // Every field that stores a location id. Same names as the seed and rules/data.mjs.
  const LOC_KEYS = /^(location_id|start_location_id|end_location_id|pickup_location_id|drop_location_id|dropoff_location_id|return_location_id|accommodation_id|worksite_id|base_site_id|from_location_id|to_location_id|old_location_id|moved_from_location_id|created_location_id|merged_into_id)$/;

  const KIND = {
    vehicleRequests: 'requests', jobs: 'trips', jobTasks: 'tasks', jobPickupPoints: 'tasks',
    timetables: 'timetables', timetableStops: 'timetables', timetablePassengers: 'timetables',
    routes: 'routes', routeStops: 'routes',
    users: 'people', employeeGroups: 'people', driverProfiles: 'people', employeeAbsences: 'people',
    dailyTransportRuns: 'runs', dailyTransportRunStops: 'runs', dailyTransportRunPassengers: 'runs',
    driverBreaks: 'breaks', vehicleCustodyLogs: 'custody', tripChangeRequests: 'changes',
    bringBackRequests: 'bringBack', vehicles: 'vehicles', outsideBookings: 'outside', locationPings: 'pings'
  };

  // Fixed demo list. Real Google is not called. "karama medical" must find the medical centre.
  const GOOGLE = [
    { name: 'Karama Medical Centre', address: '18-A Street, Karama, Dubai', city: 'Dubai', latitude: 25.2482, longitude: 55.3064, google_place_id: 'demo-gp-karama-medical', type: 'Hospital' },
    { name: 'Aster Clinic Karama', address: 'Kuwait Street, Karama, Dubai', city: 'Dubai', latitude: 25.2468, longitude: 55.3041, google_place_id: 'demo-gp-aster-karama', type: 'Hospital' },
    { name: 'Al Quoz Steel Supply', address: 'Street 8, Al Quoz Industrial 1, Dubai', city: 'Dubai', latitude: 25.1418, longitude: 55.2312, google_place_id: 'demo-gp-al-quoz-steel', type: 'Supplier' },
    { name: 'Al Noor Tools, Al Quoz', address: 'Al Quoz Industrial 3, Dubai', city: 'Dubai', latitude: 25.1355, longitude: 55.2284, google_place_id: 'demo-gp-al-noor-tools-al-quoz', type: 'Supplier' },
    { name: 'Hardware Market, Al Quoz', address: 'Al Quoz Industrial 2, Dubai', city: 'Dubai', latitude: 25.1389, longitude: 55.2336, google_place_id: 'demo-gp-hardware-market-al-quoz', type: 'Supplier' },
    { name: 'Carrefour Al Quoz', address: 'Sheikh Zayed Road, Al Quoz, Dubai', city: 'Dubai', latitude: 25.1502, longitude: 55.2368, google_place_id: 'demo-gp-carrefour-al-quoz', type: 'Supplier' },
    { name: 'Al Quoz Yard Office', address: '8th Street, Al Quoz Industrial 4, Dubai', city: 'Dubai', latitude: 25.1322, longitude: 55.2215, google_place_id: 'demo-gp-al-quoz-yard', type: 'Work site' },
    { name: 'Dubai International Airport, Terminal 1', address: 'Airport Road, Garhoud, Dubai', city: 'Dubai', latitude: 25.2528, longitude: 55.3644, google_place_id: 'demo-gp-dxb-t1', type: 'Airport' },
    { name: 'Dubai International Airport, Terminal 3', address: 'Airport Road, Dubai', city: 'Dubai', latitude: 25.2456, longitude: 55.3612, google_place_id: 'demo-gp-dxb-t3', type: 'Airport' },
    { name: 'Sharjah International Airport', address: 'Airport Road, Sharjah', city: 'Sharjah', latitude: 25.3286, longitude: 55.5172, google_place_id: 'demo-gp-shj-airport', type: 'Airport' },
    { name: 'Rashid Hospital', address: 'Oud Metha Road, Dubai', city: 'Dubai', latitude: 25.2451, longitude: 55.3178, google_place_id: 'demo-gp-rashid-hospital', type: 'Hospital' },
    { name: 'NMC Royal Hospital DIP', address: 'Dubai Investments Park, Dubai', city: 'Dubai', latitude: 24.9784, longitude: 55.1682, google_place_id: 'demo-gp-nmc-dip', type: 'Hospital' },
    { name: 'Jebel Ali Hospital', address: 'Jebel Ali Village, Dubai', city: 'Dubai', latitude: 25.0062, longitude: 55.0764, google_place_id: 'demo-gp-jebel-ali-hospital', type: 'Hospital' },
    { name: 'Emirates NBD, Deira', address: 'Al Rigga Road, Deira, Dubai', city: 'Dubai', latitude: 25.2664, longitude: 55.3188, google_place_id: 'demo-gp-enbd-deira', type: 'Bank' },
    { name: 'ADCB Bank, Bur Dubai', address: 'Khalid Bin Al Waleed Road, Bur Dubai', city: 'Dubai', latitude: 25.2552, longitude: 55.2974, google_place_id: 'demo-gp-adcb-bur-dubai', type: 'Bank' },
    { name: 'Dubai Islamic Bank, Karama', address: 'Al Ittihad Road, Karama, Dubai', city: 'Dubai', latitude: 25.2496, longitude: 55.3088, google_place_id: 'demo-gp-dib-karama', type: 'Bank' },
    { name: 'Premier Inn, Al Barsha', address: 'Sheikh Zayed Road, Al Barsha, Dubai', city: 'Dubai', latitude: 25.1134, longitude: 55.1992, google_place_id: 'demo-gp-premier-inn-barsha', type: 'Hotel' },
    { name: 'Hilton Garden Inn, Al Mina', address: 'Al Mina Road, Dubai', city: 'Dubai', latitude: 25.2588, longitude: 55.2856, google_place_id: 'demo-gp-hilton-al-mina', type: 'Hotel' },
    { name: 'Deira City Centre', address: 'Port Saeed, Deira, Dubai', city: 'Dubai', latitude: 25.2522, longitude: 55.3328, google_place_id: 'demo-gp-deira-city-centre', type: 'Supplier' },
    { name: 'Sharjah City Centre', address: 'Al Wahda Street, Sharjah', city: 'Sharjah', latitude: 25.3294, longitude: 55.3926, google_place_id: 'demo-gp-sharjah-city-centre', type: 'Supplier' },
    { name: 'Dragon Mart', address: 'International City, Dubai', city: 'Dubai', latitude: 25.1688, longitude: 55.4192, google_place_id: 'demo-gp-dragon-mart', type: 'Supplier' },
    { name: 'Ibn Battuta Mall', address: 'Sheikh Zayed Road, Jebel Ali, Dubai', city: 'Dubai', latitude: 25.0448, longitude: 55.1206, google_place_id: 'demo-gp-ibn-battuta', type: 'Supplier' },
    { name: 'Jebel Ali Free Zone, Gate 4', address: 'Jebel Ali Free Zone, Dubai', city: 'Dubai', latitude: 24.9862, longitude: 55.0894, google_place_id: 'demo-gp-jafza-gate-4', type: 'Work site' },
    { name: 'Union Metro Station', address: 'Al Rigga, Deira, Dubai', city: 'Dubai', latitude: 25.2668, longitude: 55.3142, google_place_id: 'demo-gp-union-metro', type: 'Other' },
    { name: 'Satwa Clinic', address: 'Dhiyafa Street, Satwa, Dubai', city: 'Dubai', latitude: 25.2294, longitude: 55.2742, google_place_id: 'demo-gp-satwa-clinic', type: 'Hospital' },
    { name: 'Al Fahidi Souq', address: 'Al Fahidi, Bur Dubai', city: 'Dubai', latitude: 25.2634, longitude: 55.2972, google_place_id: 'demo-gp-al-fahidi', type: 'Other' }
  ];

  function tokens(q) {
    return String(q || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  }
  function matches(q, parts) {
    const t = tokens(q);
    if (!t.length) return true;
    const h = parts.filter(Boolean).join(' ').toLowerCase();
    return t.every(tok => h.includes(tok));
  }
  function kmBetween(aLat, aLng, bLat, bLng) {
    const R = Math.PI / 180;
    const dLat = (bLat - aLat) * R;
    const dLng = (bLng - aLng) * R;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * R) * Math.cos(bLat * R) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function byNear(list, near, latKey, lngKey) {
    if (!near || !Number.isFinite(Number(near.lat)) || !Number.isFinite(Number(near.lng))) return list;
    return [...list].sort((a, b) => kmBetween(near.lat, near.lng, a[latKey], a[lngKey]) - kmBetween(near.lat, near.lng, b[latKey], b[lngKey]));
  }
  function knownType(type) {
    const types = (S().peekSettings().location_types || []);
    return types.includes(type) ? type : 'Other';
  }
  function actorName(opts) {
    if (!opts) return 'Admin';
    if (typeof opts.by === 'string' && opts.by.trim()) return opts.by.trim();
    if (opts.by && opts.by.name) return opts.by.name;
    return 'Admin';
  }
  // False only when the admin is adding the place on the Locations page.
  function needsCheckFor(opts) {
    if (!opts) return true;
    if (opts.needs_check === false) return false;
    if (opts.needs_check === true) return true;
    const origin = opts.from || opts.source;
    return !(origin === 'locations' || origin === 'admin');
  }
  function blankLocation(extra) {
    return Object.assign({
      short_code: '', alias: '', status: 'Active', notes: '', merged_into_id: null
    }, extra);
  }

  function savedPlaces() {
    return S().getAll('locations').filter(l => l.status === 'Active' && !l.merged_into_id);
  }
  function savedGoogleIds() {
    const ids = new Set();
    S().peek('locations').forEach(l => { if (l.google_place_id && !l.merged_into_id) ids.add(l.google_place_id); });
    return ids;
  }

  function search(q, opts) {
    const o = opts || {};
    const limit = Math.max(1, Number(o.limit) || 12);
    const near = o.near || null;
    let saved = savedPlaces().filter(l => matches(q, [l.name, l.address, l.alias, l.city]));
    saved = byNear(saved, near, 'latitude', 'longitude').slice(0, limit);
    const taken = savedGoogleIds();
    // A place saved by name only (no Google id) is not offered a second time as a Google result.
    const names = new Set(savedPlaces().map(l => l.name.toLowerCase()));
    let google = GOOGLE.filter(g => !taken.has(g.google_place_id) && !names.has(g.name.toLowerCase()) && matches(q, [g.name, g.address, g.city, g.type]));
    google = byNear(google, near, 'latitude', 'longitude').slice(0, limit);
    return { saved, google };
  }

  function saveGoogleResult(result, opts) {
    const r = result || {};
    if (!r.name || !r.google_place_id) return fail('Choose a Google result.', 'place');
    if (!Number.isFinite(Number(r.latitude)) || !Number.isFinite(Number(r.longitude))) return fail('That result has no coordinates.', 'place');
    const existing = S().peek('locations').find(l => l.google_place_id === r.google_place_id && !l.merged_into_id);
    if (existing) return { ok: true, location: Object.assign({}, existing), created: false };
    const src = (opts && opts.source === 'app') ? 'app' : 'google';
    const loc = S().create('locations', blankLocation({
      name: String(r.name).trim(),
      type: knownType(r.type || 'Other'),
      city: r.city || '',
      address: r.address || '',
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      google_place_id: r.google_place_id,
      source: src,
      needs_check: needsCheckFor(opts)
    }), 'LOC');
    LOG('Locations', 'Create', `Added ${loc.name} from Google (${actorName(opts)})`, 'location', loc.id, []);
    return { ok: true, location: loc, created: true };
  }

  function savePin(pin, opts) {
    const p = pin || {};
    const name = String(p.name || '').trim();
    if (!name) return fail('Enter a name for the pin.', 'name');
    const lat = Number(p.lat);
    const lng = Number(p.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      return fail('Drop the pin on the map.', 'place');
    }
    const src = (opts && opts.source === 'app') ? 'app' : 'pin';
    const loc = S().create('locations', blankLocation({
      name,
      type: knownType(p.type || 'Other'),
      city: p.city || '',
      address: p.address || '',
      latitude: lat,
      longitude: lng,
      google_place_id: null,
      source: src,
      needs_check: needsCheckFor(opts)
    }), 'LOC');
    LOG('Locations', 'Create', `Added ${loc.name} from a pin (${actorName(opts)})`, 'location', loc.id, []);
    return { ok: true, location: loc, created: true };
  }

  function needsCheck() {
    return S().getAll('locations').filter(l => l.needs_check && l.status === 'Active' && !l.merged_into_id);
  }

  function markChecked(id, by) {
    const loc = S().getById('locations', id);
    if (!loc) return fail('Place not found.');
    S().update('locations', id, { needs_check: false });
    LOG('Locations', 'Update', `Marked ${loc.name} as checked${by ? ' (' + by + ')' : ''}`, 'location', id, [{ field: 'To check', previous: loc.needs_check ? 'Yes' : 'No', updated: 'No' }]);
    return { ok: true, location: S().getById('locations', id) };
  }

  function eachCollection(fn) {
    const db = S().getDb();
    Object.keys(db).forEach(col => {
      const list = db[col];
      if (!Array.isArray(list)) return;
      list.forEach(rec => { if (rec && typeof rec === 'object' && rec.id) fn(col, rec); });
    });
  }

  function hits(rec, id) {
    return Object.keys(rec).filter(k => LOC_KEYS.test(k) && (rec[k] === id || (Array.isArray(rec[k]) && rec[k].indexOf(id) !== -1)));
  }

  function usage(id) {
    const byKind = {};
    let total = 0;
    eachCollection((col, rec) => {
      if (col === 'locations') return;
      if (!hits(rec, id).length) return;
      const kind = KIND[col] || 'other';
      byKind[kind] = (byKind[kind] || 0) + 1;
      total += 1;
    });
    return Object.assign({ total }, byKind);
  }

  function merge(fromId, intoId, actor) {
    if (!fromId || !intoId) return fail('Choose the place to keep.', 'into');
    if (fromId === intoId) return fail('A place cannot be merged into itself.', 'into');
    const from = S().getById('locations', fromId);
    const into = S().getById('locations', intoId);
    if (!from || !into) return fail('Choose the place to keep.', 'into');
    if (from.merged_into_id) return fail(`${from.name} is already merged.`, 'into');
    if (into.merged_into_id) return fail(`Cannot merge into ${into.name}. It is already merged.`, 'into');
    if (into.status !== 'Active') return fail(`Cannot merge into ${into.name}. It is inactive.`, 'into');
    const who = (actor && actor.name) || (typeof actor === 'string' ? actor : 'Admin');
    let moved = 0;
    S().batch(() => {
      eachCollection((col, rec) => {
        if (col === 'locations' && rec.id === fromId) return;
        const keys = hits(rec, fromId);
        if (!keys.length) return;
        const patch = {};
        keys.forEach(k => {
          patch[k] = Array.isArray(rec[k]) ? rec[k].map(x => (x === fromId ? intoId : x)) : intoId;
        });
        S().update(col, rec.id, patch);
        moved += 1;
      });
      S().update('locations', fromId, { status: 'Inactive', merged_into_id: intoId, needs_check: false });
    });
    LOG('Locations', 'Merge', `Merged ${from.name} into ${into.name} (${moved} record${moved === 1 ? '' : 's'})`, 'location', intoId, [
      { field: 'Merged', previous: from.name, updated: into.name }
    ]);
    return { ok: true, moved, into: S().getById('locations', intoId), from: S().getById('locations', fromId) };
  }

  global.PlaceService = {
    search, saveGoogleResult, savePin, needsCheck, markChecked, usage, merge,
    GOOGLE, LOC_KEYS
  };
})(window);
