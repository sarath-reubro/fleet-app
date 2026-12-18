(function (global) {
  'use strict';

  // Employee home (E01, bible S02 scope 7): greeting, the next ride (large), tomorrow's rides, "I'm not travelling",
  // and the latest request. My transport (A09) and requests (A11–A13) are their own screens.
  const S = () => global.StorageService;
  const F = () => global.FieldService;
  const U = () => global.UI;
  const esc = (v) => global.UI.esc(v);
  const T = () => global.Transport;

  function nextRideBlock(user) {
    const ref = S().getRefDate();
    const rides = F().myTransport(user.id);
    const next = F().nextRide(user.id);
    const todayAbsent = rides.filter(r => r.date === ref && r.absent);
    let html = U().sectionTitle(next && next.state.key === 'onway' ? 'Your ride now' : 'Next ride', { action: 'My transport', href: '#/my-transport' });
    if (todayAbsent.length && !(next && next.date === ref)) {
      html += `<div class="note-card warning"><i class="bi bi-person-dash" aria-hidden="true"></i><span>You are marked not travelling today${todayAbsent[0].absence_reason ? ': ' + esc(todayAbsent[0].absence_reason) : ''}.</span></div>`;
    }
    html += next ? T().rideCard(next, { big: true, link: true }) : U().card(`<p class="t-body t-muted" style="margin:0">No rides in the next 7 days.</p>`);
    return html;
  }

  function tomorrowBlock(user, next) {
    const tomorrow = global.ValidationService.addDaysToDate(S().getRefDate(), 1);
    const list = F().myTransport(user.id).filter(r => r.date === tomorrow && !(next && r.id === next.id));
    if (!list.length) return '';
    return `${U().sectionTitle(`Tomorrow, ${U().fullDate(tomorrow).slice(0, 10)}`)}<div class="card flush">${list.map(T().rideRow).join('')}</div>`;
  }

  function requestBlock(user) {
    if (!F().can('request_vehicle', user.id)) return '';
    const latest = F().myRequests(user.id)[0];
    return `${U().sectionTitle('My requests', { action: 'See all', href: '#/requests' })}
      ${latest ? `<div class="card flush">${global.Requests.requestRow(latest)}</div>` : ''}
      <div style="margin-top:12px">${U().btnSecondary('Request a vehicle', { icon: 'plus-lg', attrs: { 'data-go': '#/requests/new' } })}</div>`;
  }

  global.App.route('/home', {
    // v1.1: E01 is removed from the spec; department heads use it as their interim home until H01 (R8).
    title: 'Home', screen: 'E01', tab: 'home', header: 'home', roles: ['Department Head'],
    homeHeader: (ctx) => global.Screens.homeHeaderFor(ctx),
    render: (ctx) => {
      const u = ctx.user;
      const hasTransport = F().can('own_transport', u.id);
      const next = hasTransport ? F().nextRide(u.id) : null;
      return `<div class="screen-pad home-pad home-grid">
        <section>${hasTransport ? `${nextRideBlock(u)}${tomorrowBlock(u, next)}
          <div style="margin-top:16px">${U().btnSecondary("I'm not travelling", { icon: 'person-dash', attrs: { 'data-not-travelling': true } })}</div>`
          : `${U().sectionTitle('My transport')}${U().card(T().noTransport())}`}
        </section><section>${requestBlock(u)}</section>
      </div>`;
    },
    mount: (root, ctx) => T().wireTransport(root, ctx.user)
  });
})(window);
