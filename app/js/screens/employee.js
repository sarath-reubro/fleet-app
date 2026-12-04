(function (global) {
  'use strict';

  // Employee screens. S01: role shell placeholders. Built in S02 (bible Appendix B: E01, A09–A13).
  const P = (o) => global.Screens.placeholder(o);

  global.App.route('/home', {
    title: 'Home', screen: 'E01', tab: 'home', header: 'home', roles: ['Employee'],
    homeHeader: (ctx) => global.Screens.homeHeaderFor(ctx),
    render: () => P({ code: 'E01', title: 'My transport today and tomorrow', session: 'S02', items: ['My bus or van: pick-up stop, times, driver and vehicle', 'Delays from the driver, live', 'Mark "not travelling" for a day or a date range'] })
  });

  // My requests: a tab for employees; reached from Me for other roles that may request a vehicle.
  global.App.route('/requests', {
    title: 'My requests', screen: 'A12', perm: ['request_vehicle'],
    tab: (ctx) => (ctx.role === 'Employee' ? 'requests' : null),
    header: (ctx) => (ctx.role === 'Employee' ? 'tab' : 'inner'),
    render: () => P({ code: 'A12', title: 'My requests', session: 'S02', items: ['Request a vehicle: category, date and time, pick-up and drop', 'Status of each request: Pending, Approved, Rejected, Cancelled', 'Cancel a request that is still pending'] })
  });
})(window);
