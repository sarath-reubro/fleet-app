(function (global) {
  'use strict';

  // Production manager screens. S01: role shell placeholders. Built in S05 (P01–P10).
  // The Fleet screens are shared with Management (read-only there, S06).
  const P = (o) => global.Screens.placeholder(o);
  const PM = { roles: ['Production Manager'] };

  global.App.route('/pm/home', {
    ...PM, title: 'Home', screen: 'P01', tab: 'home', header: 'home',
    homeHeader: (ctx) => global.Screens.homeHeaderFor(ctx),
    render: () => P({ code: 'P01', title: 'Production manager home', session: 'S05', items: ['What needs attention now: requests, delays, flags', 'Trips running today', 'Release a driver from production'] })
  });

  global.App.route('/pm/trips', {
    ...PM, title: 'Trips', screen: 'P02', tab: 'trips', header: 'tab',
    render: () => P({ code: 'P02', title: 'Trips', session: 'S05', items: ['All trips by day, with status', 'New trip in 4 steps', 'Reassign or cancel a trip'] })
  });

  global.App.route('/pm/requests', {
    ...PM, perm: ['approve_requests', 'request_vehicle'], title: 'Requests', screen: 'P05', tab: 'requests', header: 'tab',
    render: () => P({ code: 'P05', title: 'Requests', session: 'S05', items: ['Requests to approve, and my own requests', 'Approve with a vehicle and driver, or reject with a reason', 'Never approve your own request'] })
  });

  global.App.route('/fleet/vehicles', {
    roles: ['Production Manager', 'Management'], perm: ['view_fleet_board'], title: 'Fleet', screen: 'P07', tab: 'fleet', header: 'tab',
    render: (ctx) => P({ code: ctx.role === 'Management' ? 'M02' : 'P07', title: 'Fleet', session: ctx.role === 'Management' ? 'S05 / S06' : 'S05', items: ['Vehicles and drivers: live status now', 'Daily chart of runs and trips', ctx.role === 'Management' ? 'View only' : 'Tap a driver to release from production'] })
  });
})(window);
