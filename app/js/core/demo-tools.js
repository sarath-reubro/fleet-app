(function (global) {
  'use strict';

  // Presenter actions on the shared demo data. Used by the presenter panel (one phone) and by demo.html (admin and phones side by side).
  // Every other open page follows through the storage event. Not part of the app.
  const S = () => global.StorageService;
  const RS = () => global.RequestService;
  const JOSHY = 'DRV-005';
  const done = (text, more = {}) => ({ ok: true, text, ...more });
  const no = (text) => ({ ok: false, text });

  // A simulated position about 50 m from the next open stop of the driver's running trip: the driver's phone then asks
  // "You are at ... Mark reached?" and the live map moves. With no open stop left, the vehicle moves to the end place.
  function moveNear(driverId = JOSHY) {
    const who = S().getDriverName(driverId);
    if (RS().currentBreak(driverId)) return no(`${who} is on a break. No position is sent during a break.`);
    const job = S().peek('jobs').find(j => j.driver_id === driverId && j.status === 'On Trip');
    if (!job) return no(`${who} has no trip running now. Start a trip on the driver's phone first.`);
    const trip = job.trip_number || job.job_number;
    const next = RS().tasksOfTrip(job.id).find(t => !t.outcome && t.status !== 'Cancelled' && !t.trip_point && !t.on_hold);
    const place = S().getById('locations', next ? next.location_id : job.end_location_id);
    if (!place || place.latitude == null || place.longitude == null) return no('The next stop has no place on the map.');
    if (next && next.reached_at) return no(`${who} is already at ${place.name}. Finish that stop first.`);
    S().create('locationPings', {
      driver_id: driverId, vehicle_id: job.vehicle_id, job_id: job.id, run_id: null, at: S().nowTimestamp(),
      latitude: Number(place.latitude) + 0.00045, longitude: Number(place.longitude), accuracy_m: 8, speed_kmh: 0, source: 'simulated'
    }, 'GPS');
    return done(next ? `${who} is now near ${place.name} (${trip}). The driver's phone asks "Mark reached?"` : `${who} is now near ${place.name}, the end of ${trip}.`, { job_id: job.id, task_id: next ? next.id : null });
  }

  // Moves the demo clock. A driver's change that waited too long goes to the production managers.
  function passTime(minutes = 10) {
    if ((S().getDb().meta || {}).clock_mode === 'real') return no('The clock follows the real time now. Choose the demo clock in the admin panel, Prototype tools.');
    const waiting = () => S().peek('tripChangeRequests').filter(c => c.escalated_at).length;
    const before = waiting();
    const total = S().getNowMinutes() + minutes;
    S().batch(() => {
      if (total >= 1440) S().setRefDate(global.ValidationService.addDaysToDate(S().getRefDate(), 1));
      S().setDemoTime(global.ValidationService.minutesToTime(total % 1440), 'demo');
      RS().escalateDueChanges();
    });
    const moved = waiting() - before;
    return done(`It is now ${S().getNowTime()}.${moved ? ' No answer in time: the production managers decide now.' : ''}`, { escalated: moved });
  }

  // The three people of the demo stories.
  const QUICK = [['USR-128', 'Shaji'], ['USR-118', 'Jayesh'], ['USR-126', 'Joshy']];

  global.DemoTools = { moveNear, passTime, QUICK };
})(window);
