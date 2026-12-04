(function (global) {
  'use strict';

  function render() {
    const admin = global.AuthService.getCurrentAdmin();
    const adminName = admin ? `${admin.first_name} ${admin.last_name}`.trim() : 'Admin';
    const unread = global.NotificationService.getUnreadCount();
    const refDate = global.StorageService.getRefDate();

    const el = document.getElementById('appTopbar');
    if (!el) return;

    el.innerHTML = `
      <div class="d-flex align-items-center gap-2">
        <button class="btn btn-outline-secondary btn-sm d-lg-none" id="mobileSidebarToggle" aria-label="Toggle menu">
          <i class="bi bi-list fs-5"></i>
        </button>
        <span class="demo-clock d-none d-sm-inline-flex align-items-center gap-2" title="All screens use this date and time. Change it in Prototype Tools.">
          <i class="bi bi-clock"></i>
          <strong>${global.ValidationService.formatDayShort(refDate)} ${refDate.slice(0, 4)}</strong>
          <span class="demo-clock-time">${global.StorageService.getNowTime()}</span>
        </span>
      </div>

      <div class="d-flex align-items-center gap-2">
        <a href="#/trip-sheets/add" class="btn btn-primary btn-sm d-none d-md-inline-flex align-items-center gap-1"><i class="bi bi-plus-lg"></i> Create trip</a>
        <button type="button" class="btn btn-outline-secondary btn-sm" id="openPrototypeToolsBtn" title="Demo date, time and sample data">
          <i class="bi bi-sliders"></i> <span class="d-none d-lg-inline">Prototype tools</span>
        </button>

        <a href="#/notifications" class="btn btn-light btn-sm position-relative border" title="Notifications">
          <i class="bi bi-bell"></i>
          ${unread > 0 ? `<span class="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger" id="topbarNotifBadge">${unread}</span>` : ''}
        </a>

        <div class="dropdown">
          <button class="btn btn-light btn-sm border dropdown-toggle d-flex align-items-center gap-2" type="button" data-bs-toggle="dropdown">
            <span class="rounded-circle bg-primary text-white d-inline-flex align-items-center justify-content-center" style="width:24px;height:24px;font-size:0.75rem;">
              ${global.UI.esc(adminName.charAt(0).toUpperCase())}
            </span>
            <span class="fw-medium d-none d-sm-inline">${global.UI.esc(adminName)}</span>
          </button>
          <ul class="dropdown-menu dropdown-menu-end shadow-sm">
            <li class="dropdown-header small">${global.UI.esc(admin ? admin.email : '')}</li>
            <li><a class="dropdown-item" href="#/settings/profile"><i class="bi bi-person me-2"></i>My profile</a></li>
            <li><a class="dropdown-item" href="#/settings/password"><i class="bi bi-key me-2"></i>Change password</a></li>
            <li><hr class="dropdown-divider"></li>
            <li><button class="dropdown-item text-danger" id="topbarLogoutBtn"><i class="bi bi-box-arrow-right me-2"></i>Logout</button></li>
          </ul>
        </div>
      </div>
    `;

    el.querySelector('#mobileSidebarToggle')?.addEventListener('click', () => {
      document.getElementById('appSidebar')?.classList.toggle('open');
      document.getElementById('sidebarBackdrop')?.classList.toggle('show');
    });

    el.querySelector('#topbarLogoutBtn')?.addEventListener('click', () => {
      global.AuthService.logout();
    });

    el.querySelector('#openPrototypeToolsBtn')?.addEventListener('click', openPrototypeToolsModal);
  }

  function openPrototypeToolsModal() {
    const refDate = global.StorageService.getRefDate();
    const db = global.StorageService.getDb();
    const bodyHtml = `
      <p class="small text-muted">This prototype keeps its data in this browser only. Every screen uses the demo date and time below, so statuses such as "Free until 11:00" stay consistent during a demo.</p>
      <div class="row g-2 mb-2">
        <div class="col-6">
          <label class="form-label fw-semibold small">Demo date</label>
          <input type="date" id="protoRefDateInput" class="form-control" value="${global.UI.esc(refDate)}">
        </div>
        <div class="col-6">
          <label class="form-label fw-semibold small">Demo time</label>
          <input type="time" id="protoTimeInput" class="form-control" value="${global.UI.esc(global.StorageService.getNowTime())}" ${db.meta.clock_mode === 'real' ? 'disabled' : ''}>
        </div>
      </div>
      <div class="form-check form-switch mb-2">
        <input class="form-check-input" type="checkbox" id="protoRealClock" ${db.meta.clock_mode === 'real' ? 'checked' : ''}>
        <label class="form-check-label small" for="protoRealClock">Use this computer's clock for the time</label>
      </div>
      <div class="d-flex gap-2 mb-3">
        <button type="button" id="protoApplyDateBtn" class="btn btn-primary btn-sm">Apply date and time</button>
        <button type="button" id="protoDefaultClockBtn" class="btn btn-outline-secondary btn-sm">Back to demo default (03 Dec 2026, 10:30)</button>
      </div>
      <hr>
      <div class="d-grid gap-2">
        <button type="button" id="protoExportJsonBtn" class="btn btn-outline-primary btn-sm"><i class="bi bi-download me-1"></i> Save a copy of the demo data (JSON)</button>
        <label class="btn btn-outline-secondary btn-sm mb-0"><i class="bi bi-upload me-1"></i> Load demo data from a JSON file
          <input type="file" id="protoImportJsonInput" accept=".json,application/json" class="d-none">
        </label>
        <button type="button" id="protoResetDataBtn" disabled class="btn btn-outline-warning btn-sm mt-2"><i class="bi bi-arrow-counterclockwise me-1"></i> Reset to the sample data</button>
        <button type="button" id="protoClearAllDataBtn" class="btn btn-outline-danger btn-sm"><i class="bi bi-trash me-1"></i> Start empty (clear all data)</button>
      </div>
    `;

    const { modalEl, modal } = global.UI.showModal({
      title: 'Prototype tools',
      bodyHtml,
      footerHtml: `<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Close</button>`
    });

    modalEl.querySelector('#protoRealClock').addEventListener('change', e => {
      modalEl.querySelector('#protoTimeInput').disabled = e.target.checked;
    });

    modalEl.querySelector('#protoApplyDateBtn').addEventListener('click', () => {
      const val = modalEl.querySelector('#protoRefDateInput').value;
      const time = modalEl.querySelector('#protoTimeInput').value;
      const real = modalEl.querySelector('#protoRealClock').checked;
      if (!val) return;
      global.StorageService.setRefDate(val);
      global.StorageService.setDemoTime(time || null, real ? 'real' : 'demo');
      modal.hide();
      global.UI.toast(`Demo clock set to ${global.ValidationService.formatDayShort(val)} ${global.StorageService.getNowTime()}.`);
      global.Router.reload();
    });

    modalEl.querySelector('#protoDefaultClockBtn').addEventListener('click', () => {
      global.StorageService.setRefDate('2026-12-03');
      global.StorageService.setDemoTime('10:30', 'demo');
      modal.hide();
      global.UI.toast('Demo clock set to Thu 03 Dec 2026, 10:30.');
      global.Router.reload();
    });

    modalEl.querySelector('#protoExportJsonBtn').addEventListener('click', () => {
      const jsonStr = global.StorageService.exportDemoJson();
      const blob = new Blob([jsonStr], { type: 'application/json' });
      global.ExportService.downloadBlob(blob, `fdms_demo_backup_${global.StorageService.getRefDate()}.json`);
      global.UI.toast('Demo data saved as a JSON file.');
    });

    modalEl.querySelector('#protoImportJsonInput').addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        try {
          global.StorageService.importDemoJson(ev.target.result);
          modal.hide();
          global.UI.toast('Demo data imported successfully!');
          global.Router.reload();
        } catch (err) {
          global.UI.toast(err.message || 'Invalid JSON dataset.', 'danger');
        }
      };
      reader.readAsText(file);
    });

    const resetButton = modalEl.querySelector('#protoResetDataBtn');
    modalEl.addEventListener('shown.bs.modal', () => { resetButton.disabled = false; }, { once: true });
    resetButton.addEventListener('click', () => {
      resetButton.disabled = true; // one confirm dialog even on a double click (the modal is removed when hidden)
      modalEl.addEventListener('hidden.bs.modal', () => global.UI.confirmDialog({
        title: 'Reset to the sample data?',
        message: 'Everything you changed in this browser is replaced with the sample data (the client operation as of 03 Dec 2026).',
        confirmLabel: 'Reset',
        confirmClass: 'btn-warning',
        onConfirm: () => {
          global.StorageService.resetDemoData();
          global.UI.toast('Sample data restored.', 'warning');
          global.AppUI.refreshTopbarBadges();
          global.Router.reload();
        }
      }), { once: true });
      modal.hide();
    });

    modalEl.querySelector('#protoClearAllDataBtn').addEventListener('click', () => {
      modal.hide();
      global.UI.confirmDialog({
        title: 'Start with empty data?',
        message: 'All records are removed from this browser. Settings, trip categories and the demo admin login are kept. You can bring the sample back with Reset.',
        confirmLabel: 'Clear all data',
        confirmClass: 'btn-danger',
        onConfirm: () => {
          global.StorageService.clearAllData();
          global.UI.toast('All data cleared.');
          global.AppUI.refreshTopbarBadges();
          global.Router.reload();
        }
      });
    });
  }

  global.HeaderComponent = { render, openPrototypeToolsModal };
})(window);
