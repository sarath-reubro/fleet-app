(function (global) {
  'use strict';

  const storage = global.StorageService;
  const frames = [...document.querySelectorAll('.phone-fit iframe')];
  const pickers = [...document.querySelectorAll('[data-slot]')];
  const buttons = [...document.querySelectorAll('[data-offline]')];
  const origin = location.protocol === 'file:' ? '*' : location.origin;

  // File documents can have opaque origins. Check the actual frame on replies in both modes.
  function send(slot, action, userId) {
    document.getElementById('phone-' + slot).contentWindow.postMessage({ demo: action, userId }, origin);
  }

  // v1.1: employees have no app login (app_access false); the department heads log in instead.
  const roles = ['Department Head', 'Driver', 'Production Manager', 'Management'];
  for (const picker of pickers) {
    picker.add(new Option('Choose persona', ''));
    for (const role of roles) {
      const group = document.createElement('optgroup');
      group.label = role;
      const users = global.FDMS_SEED_DATA.users.filter(u => u.status === 'Active' && u.role === role && u.app_access !== false);
      users.sort((a, b) => a.first_name.localeCompare(b.first_name) || a.last_name.localeCompare(b.last_name));
      for (const user of users) group.append(new Option([user.first_name, user.last_name].filter(Boolean).join(' '), user.id));
      picker.append(group);
    }
    picker.addEventListener('change', () => send(picker.dataset.slot, 'persona', picker.value));
  }
  for (const button of buttons) {
    button.addEventListener('click', () => send(button.dataset.offline, 'offline'));
  }
  global.addEventListener('message', e => {
    if (origin !== '*' && e.origin !== origin) return;
    const index = frames.findIndex(frame => frame.contentWindow === e.source);
    if (index < 0 || e.data?.demo !== 'state') return;
    pickers[index].value = e.data.userId || '';
    buttons[index].setAttribute('aria-pressed', String(!!e.data.offline));
  });

  function clock() {
    const date = storage.getRefDate();
    const time = storage.getNowTime();
    const output = document.getElementById('demoClock');
    output.dateTime = date + 'T' + time;
    output.textContent = global.ValidationService.formatDayShort(date) + ' ' + date.slice(0, 4) + ' · ' + time;
  }
  storage.init();
  clock();
  global.addEventListener('storage', clock);
  setInterval(clock, 15000);

  const reset = document.getElementById('reset');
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
    global.FieldService.resetDemo();
    clock();
    // Reload the admin even if a modal or a touched form is blocking its regular live refresh.
    const admin = document.getElementById('admin');
    admin.src = '../index.html';
  });

  const observer = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      target.style.setProperty('--phone-scale', Math.min(1, contentRect.width / 417, contentRect.height / 876));
    }
  });
  frames.forEach(frame => observer.observe(frame.parentElement));
})(window);
