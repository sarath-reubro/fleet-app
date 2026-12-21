(function (global) {
  'use strict';

  const storage = global.StorageService;
  const tools = global.DemoTools;
  const $ = (id) => document.getElementById(id);
  const frames = [...document.querySelectorAll('.phone-fit iframe')];
  const pickers = [...document.querySelectorAll('[data-slot]')];
  const buttons = [...document.querySelectorAll('[data-offline]')];
  const slots = pickers.map(p => p.dataset.slot);
  const origin = location.protocol === 'file:' ? '*' : location.origin;
  const FIRST = { a: 'USR-128', b: 'USR-126', c: 'USR-118' }; // Shaji, Joshy, and Jayesh on the third phone
  const wanted = { ...FIRST }; // who a phone logs in as, as soon as it reports that nobody is logged in
  let restoring = false; // after a reset every phone first logs out; only then a person is logged in again
  const users = {}; // who each phone says it is now

  // File documents can have opaque origins. Check the actual frame on replies in both modes.
  function send(slot, action, userId) {
    $('phone-' + slot).contentWindow.postMessage({ demo: action, userId }, origin);
  }
  function login(slot, userId) { delete wanted[slot]; send(slot, 'persona', userId); }

  // v1.1: employees have no app login (app_access false); the department heads log in instead.
  const roles = ['Department Head', 'Driver', 'Production Manager', 'Management'];
  for (const picker of pickers) {
    picker.add(new Option('Choose a person', ''));
    for (const role of roles) {
      const group = document.createElement('optgroup');
      group.label = role;
      const list = global.FDMS_SEED_DATA.users.filter(u => u.status === 'Active' && u.role === role && u.app_access !== false);
      list.sort((a, b) => a.first_name.localeCompare(b.first_name) || a.last_name.localeCompare(b.last_name));
      for (const user of list) {
        const name = [user.first_name, user.last_name].filter(Boolean).join(' ');
        group.append(new Option(role === 'Department Head' ? `${name} · ${global.RequestService.departmentName(user.department_id)}` : name, user.id));
      }
      picker.append(group);
    }
    picker.addEventListener('change', () => login(picker.dataset.slot, picker.value));
  }
  for (const box of document.querySelectorAll('[data-quick]')) {
    for (const [id, name] of tools.QUICK) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = name; b.dataset.user = id;
      b.addEventListener('click', () => login(box.dataset.quick, id));
      box.append(b);
    }
  }
  for (const button of buttons) button.addEventListener('click', () => send(button.dataset.offline, 'offline'));

  global.addEventListener('message', e => {
    if (origin !== '*' && e.origin !== origin) return;
    const index = frames.findIndex(frame => frame.contentWindow === e.source);
    if (index < 0 || e.data?.demo !== 'state') return;
    const slot = slots[index];
    users[slot] = e.data.userId || '';
    pickers[index].value = users[slot];
    buttons[index].setAttribute('aria-pressed', String(!!e.data.offline));
    document.querySelectorAll(`[data-quick="${slot}"] button`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.user === users[slot])));
    // The page opens with Shaji and Joshy, and a story with its own people. After Reset or a log out nobody is logged in by itself.
    if (wanted[slot]) { if (!users[slot]) login(slot, wanted[slot]); else if (!restoring) delete wanted[slot]; }
    drawStep();
  });

  // ---------------------------------------------------------------- clock and presenter actions
  function clock() {
    const date = storage.getRefDate();
    const time = storage.getNowTime();
    const output = $('demoClock');
    output.dateTime = date + 'T' + time;
    output.textContent = global.ValidationService.formatDayShort(date) + ' ' + date.slice(0, 4) + ' · ' + time;
  }
  storage.init();
  clock();
  global.addEventListener('storage', () => { clock(); drawStep(); });
  setInterval(clock, 15000);

  function say(text, bad) {
    const p = $('said');
    p.textContent = text || ''; p.hidden = !text; p.classList.toggle('bad', !!bad);
    if (text) openScript(true);
  }
  $('near').addEventListener('click', () => { const r = tools.moveNear(); say(r.text, !r.ok); });
  $('pass').addEventListener('click', () => { const r = tools.passTime(10); say(r.text, !r.ok); clock(); drawStep(); });

  $('third').addEventListener('click', () => {
    const on = $('third').getAttribute('aria-pressed') !== 'true';
    $('third').setAttribute('aria-pressed', String(on));
    document.querySelector('[data-phone="c"]').hidden = !on;
    document.querySelector('main').classList.toggle('three', on);
    const frame = $('phone-c');
    if (on && !frame.getAttribute('src')) { wanted.c = FIRST.c; frame.src = frame.dataset.src; }
  });

  // ---------------------------------------------------------------- the stories as a script
  const trip = () => storage.getById('jobs', 'JOB-0040') || {};
  const STORIES = [
    { id: 2, name: '2. The stop moves', reset: true, phones: { a: 'USR-128', b: 'USR-126' }, steps: [
      ['b', 'USR-126', 'Joshy is at Al Noor Tools. The card says "Waiting for Shaji Thomas until 10:36": the shop told Joshy to go to the main store.'],
      ['a', 'USR-128', 'Shaji sees the question on Home. Tap the card, look at the map and the reason, then tap Approve.'],
      ['b', 'USR-126', 'Joshy gets the answer at once. Open TRP-1040: the stop is now the main store in Ras Al Khor.'],
      ['', '', 'Tap "Move Joshy near the next stop" at the top.'],
      ['b', 'USR-126', 'The phone asks "You are at Al Noor Tools main store. Mark reached?" Tap Yes.'],
      ['b', 'USR-126', 'Tap Job Done, choose Done and save. Then finish the trip with the name of the person who received the goods.'],
      ['a', 'USR-128', 'Shaji\'s request is Completed. The admin panel shows the same under Trip Requests, REQ-0032.'],
      ['', '', 'The other ending: tap Start again, do not answer on Shaji\'s phone, and tap "Pass 10 minutes".'],
      ['a', 'USR-118', 'Now Jayesh gets "Decide now" and can approve or reject the change.']
    ] },
    { id: 3, name: '3. Nine of ten items', reset: true, phones: { a: 'USR-128', b: 'USR-118' }, steps: [
      ['a', 'USR-128', 'Yesterday\'s purchase is only partly done. Open Requests, Past, REQ-0026: "9 of 10 items; the cutter is out of stock".'],
      ['a', 'USR-128', 'Tap Request again. Only the open task is copied. Choose the date and time, change the quantity to 1, and send it.'],
      ['b', 'USR-118', 'Jayesh gets the new request, REQ-0043. It says "Again for REQ-0026". Tap Approve to plan it.'],
      ['', '', 'The admin panel shows REQ-0043 under Trip Requests, with the link to the first request.']
    ] },
    { id: 6, name: '6. Bring it back', reset: false, phones: { a: 'USR-118', b: 'USR-126' }, needs: () => (trip().status === 'Completed' ? '' : 'First play story 2 to the end: Joshy must finish TRP-1040.'), steps: [
      ['b', 'USR-126', 'Joshy\'s trip is finished. On Today, tap Take a break. Lunch, LV-2 and the Hilux are chosen already. Tap Start break.'],
      ['a', 'USR-118', 'Jayesh opens Fleet. DXB 10005 shows "With Joshy at LV-2 (break)". Tap Ask to bring it back, and confirm.'],
      ['b', 'USR-126', 'Joshy gets "Please bring DXB 10005 to MSPV now". Tap On my way.'],
      ['a', 'USR-118', 'Jayesh sees "On my way" on the fleet board. The admin panel shows it too, under Fleet Board.'],
      ['b', 'USR-126', 'At MSPV, tap It\'s back, and end the break. Joshy is free for the 11:00 trip.']
    ] }
  ];
  let story = null; let at = 0;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const nameOf = (id) => (tools.QUICK.find(q => q[0] === id) || [])[1] || '';

  function openScript(on) {
    document.querySelector('.script').classList.toggle('closed', !on);
    $('hideScript').textContent = on ? 'Hide' : 'Show';
    $('hideScript').setAttribute('aria-expanded', String(on));
  }
  $('hideScript').addEventListener('click', () => openScript($('hideScript').getAttribute('aria-expanded') !== 'true'));

  function start(s) {
    story = s; at = 0; say('');
    openScript(true);
    const people = $('third').getAttribute('aria-pressed') === 'true' ? { c: FIRST.c, ...s.phones } : s.phones;
    if (s.reset) {
      Object.assign(wanted, people);
      restoring = true;
      setTimeout(() => { restoring = false; }, 3000);
      restore();
    } else for (const [slot, id] of Object.entries(people)) login(slot, id);
    drawStories(); drawStep();
  }
  function drawStories() {
    $('stories').replaceChildren(...STORIES.map(s => {
      const b = el('button', '', s.name);
      b.type = 'button'; b.dataset.story = s.id; b.setAttribute('aria-pressed', String(story === s));
      b.addEventListener('click', () => start(s));
      return b;
    }));
  }
  function drawStep() {
    const box = $('step');
    if (!story) { box.replaceChildren(el('p', 'hint', 'Choose a story. Stories 2 and 3 start from the sample data; story 6 continues after story 2.')); return; }
    const stop = story.needs ? story.needs() : '';
    if (stop) { box.replaceChildren(el('p', 'hint', stop)); return; }
    const [slot, who, text] = story.steps[at];
    const row = el('div', 'step-row');
    row.append(el('span', 'count', `${at + 1} / ${story.steps.length}`));
    if (slot) row.append(el('span', 'where', `Phone ${slot.toUpperCase()} · ${nameOf(who)}`));
    row.append(el('span', 'what', text));
    const nav = el('div', 'step-nav');
    const button = (label, id, off, fn) => { const b = el('button', '', label); b.type = 'button'; b.id = id; b.disabled = off; b.addEventListener('click', fn); nav.append(b); };
    if (slot && slot in users && users[slot] !== who) button(`Log in ${nameOf(who)} on phone ${slot.toUpperCase()}`, 'stepLogin', false, () => login(slot, who));
    button('Back', 'stepBack', at === 0, () => { at -= 1; drawStep(); });
    button('Next', 'stepNext', at === story.steps.length - 1, () => { at += 1; drawStep(); });
    if (story.reset) button('Start again', 'stepAgain', false, () => start(story));
    box.replaceChildren(row, nav);
  }
  drawStories(); drawStep();

  // ---------------------------------------------------------------- reset
  function restore() {
    global.FieldService.resetDemo();
    clock();
    // Reload the admin even if a modal or a touched form is blocking its regular live refresh.
    $('admin').src = '../index.html';
  }
  const reset = $('reset');
  let resetTimer;
  function disarm() {
    resetTimer = null;
    reset.classList.remove('armed');
    reset.textContent = 'Reset to the sample data';
  }
  reset.addEventListener('click', () => {
    if (!resetTimer) {
      reset.classList.add('armed');
      reset.textContent = 'Tap again to reset everything';
      resetTimer = setTimeout(disarm, 4000);
      return;
    }
    clearTimeout(resetTimer);
    disarm();
    story = null; at = 0; say('');
    slots.forEach(slot => delete wanted[slot]);
    restore();
    drawStories(); drawStep();
  });

  const observer = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      target.style.setProperty('--phone-scale', Math.min(1, contentRect.width / 417, contentRect.height / 876));
    }
  });
  frames.forEach(frame => observer.observe(frame.parentElement));
})(window);
