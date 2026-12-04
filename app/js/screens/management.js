(function (global) {
  'use strict';

  // Management screens (view only). S01: role shell placeholders. Built in S06 (M01–M07).
  const P = (o) => global.Screens.placeholder(o);
  const MGT = { roles: ['Management'] };

  global.App.route('/mgmt/home', {
    ...MGT, title: 'Home', screen: 'M01', tab: 'home', header: 'home',
    homeHeader: (ctx) => global.Screens.homeHeaderFor(ctx),
    render: () => P({ code: 'M01', title: 'Management home', session: 'S06', items: ['Today at a glance: trips, runs, vehicles in use', 'Punctuality and delays', 'Vehicle utilisation'] })
  });

  global.App.route('/reports', {
    ...MGT, perm: ['view_reports'], title: 'Reports', screen: 'M03', tab: 'reports', header: 'tab',
    render: () => P({ code: 'M03', title: 'Reports', session: 'S06', items: ['Vehicle utilisation', 'Punctuality', 'Driver hours and production hours', 'Trips by category'] })
  });
})(window);
