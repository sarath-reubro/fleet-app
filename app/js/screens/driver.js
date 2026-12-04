(function (global) {
  'use strict';

  // Driver screens. S01: role shell placeholders. Built in S03 (D01–D08) and S04 (D09–D14).
  const P = (o) => global.Screens.placeholder(o);
  const DRV = { roles: ['Driver'], perm: ['driver_functions'] };

  global.App.route('/driver/today', {
    ...DRV, title: 'Today', screen: 'D01', tab: 'today', header: 'home',
    homeHeader: (ctx) => global.Screens.homeHeaderFor(ctx),
    render: () => P({ code: 'D01', title: 'Today', session: 'S03', items: ['The next job first: staff run or trip, with its time', 'Start, reach each stop, Job Done', 'Report a delay or flag a problem'] })
  });

  global.App.route('/driver/trips', {
    ...DRV, title: 'Trips', screen: 'D02', tab: 'trips', header: 'tab',
    render: () => P({ code: 'D02', title: 'Trips', session: 'S03', items: ['Today, Tomorrow and Later', 'Every trip and staff run assigned to me', 'Trip details: stops, passengers, goods, contacts'] })
  });

  global.App.route('/driver/vehicle', {
    ...DRV, title: 'Vehicle', screen: 'D09', tab: 'vehicle', header: 'tab',
    render: () => P({ code: 'D09', title: 'My vehicle', session: 'S04', items: ['Today\'s vehicle, documents and service due', 'Odometer at the start and end of the day', 'Report a vehicle issue with a photo'] })
  });
})(window);
