(function (global) {
  'use strict';

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const BADGE_MAP = {
    success: ['active', 'completed', 'approved', 'published', 'valid', 'free', 'available', 'reached', 'on time', 'motorable', 'closed', 'done', 'released', 'sent', 'assigned driver', 'covered'],
    info: ['on trip', 'on duty', 'assigned', 'in progress', 'draft', 'passenger', 'goods', 'driving', 'due now', 'booked now', 'cover driver', 'cover', 'scheduled', 'regular', 'booked'],
    warning: ['pending', 'pending assignment', 'expiring soon', 'expiring today', 'unassigned', 'delayed', 'on leave', 'on call', 'partially assigned', 'minor', 'open', 'overtime', 'late', 'needs cover', 'change requested', 'partly done', 'on break', 'to arrange', 'on hold'],
    danger: ['inactive', 'cancelled', 'rejected', 'expired', 'restricted', 'suspended', 'resigned', 'terminated', 'under maintenance', 'insurance expired', 'registration expired', 'out of service', 'retired', 'unavailable', 'blocked', 'emergency', 'not motorable', 'major', 'critical', 'needs driver', 'driver unavailable', 'not started', 'in workshop', 'no eligible cover', 'needs vehicle'],
    purple: ['in production', 'changed for this day', 'by hand', 'production']
  };

  function badgeClassFor(status) {
    const lower = String(status || '').toLowerCase();
    for (const [tone, list] of Object.entries(BADGE_MAP)) if (list.includes(lower)) return `badge-soft-${tone}`;
    return 'badge-soft-secondary';
  }

  function priorityWord(priority) {
    const raw = priority === 'Normal' || !priority ? 'Fixed' : priority;
    if (raw === 'Emergency') return 'Emergency';
    if (raw === 'Fixed') return 'Fixed time';
    return 'Flexible';
  }

  function priorityBadge(priority) {
    const raw = priority === 'Normal' || !priority ? 'Fixed' : priority;
    const tone = raw === 'Emergency' ? 'danger' : (raw === 'Fixed' ? 'info' : 'secondary');
    return toneBadge(priorityWord(raw), tone);
  }

  function departmentName(id) {
    if (!id) return '—';
    try {
      const name = global.RequestService && global.RequestService.departmentName(id);
      return name || '—';
    } catch (e) { return '—'; }
  }

  // Active departments by default. valueKey 'name' keeps the user form compatible with setValue('Store').
  function departmentSelect(opts) {
    const o = opts || {};
    const name = o.name || 'department_id';
    const id = o.id || name;
    const valueKey = o.valueKey === 'name' ? 'name' : 'id';
    const list = (global.RequestService ? global.RequestService.departments({ includeGeneral: !!o.includeGeneral, includeInactive: !!o.includeInactive }) : []).filter(d => d.id !== o.excludeId);
    const cur = o.value == null ? '' : String(o.value);
    let extra = '';
    if (cur && !list.some(d => String(d[valueKey]) === cur) && global.StorageService) {
      const byId = valueKey === 'id' ? global.StorageService.getById('departments', cur) : null;
      const byName = global.StorageService.peek('departments').find(d => d.name === cur);
      const d = byId || byName;
      if (d && (o.includeGeneral || !d.is_system)) extra = `<option value="${esc(d[valueKey])}" selected>${esc(d.name)}${d.status !== 'Active' ? ' (inactive)' : ''}</option>`;
      else extra = `<option value="${esc(cur)}" selected>${esc(cur)}</option>`;
    }
    const placeholder = o.placeholder == null ? '—' : o.placeholder;
    const options = (placeholder === false ? '' : `<option value="">${esc(placeholder)}</option>`)
      + extra
      + list.map(d => `<option value="${esc(d[valueKey])}" ${String(d[valueKey]) === cur ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
    const cls = 'form-select' + (o.className ? ' ' + o.className : '');
    return `<select class="${cls}" id="${esc(id)}" name="${esc(name)}" ${o.required ? 'required' : ''}>${options}</select>`;
  }

  function statusBadge(status) {
    const s = String(status || '—');
    return `<span class="status-badge ${badgeClassFor(s)}">${esc(s)}</span>`;
  }

  // Badge with an explicit tone: success | info | warning | danger | purple | secondary
  function toneBadge(label, tone = 'secondary', extra = '') {
    return `<span class="status-badge badge-soft-${esc(tone)}" ${extra}>${esc(label)}</span>`;
  }

  // "Free until 11:00" style status pill from OpsService status objects
  function liveStatus(st) {
    if (!st) return '';
    const until = st.until ? ` until ${st.until}` : '';
    return toneBadge(`${st.label}${st.code === 'leave' || st.code === 'weekly_off' || st.code === 'unavailable' ? '' : until}`, st.tone || 'secondary');
  }

  function tagChips(tags) {
    return (tags || []).map(t => {
      const tone = t === 'Overtime' ? 'warning' : (t === 'In production' ? 'purple' : (t === 'On call' ? 'info' : (t === 'Usual vehicle' || t === 'Released' ? 'success' : 'secondary')));
      return `<span class="status-badge badge-soft-${tone} me-1">${esc(t)}</span>`;
    }).join('');
  }

  // Option text for ranked driver / vehicle suggestions
  function suggestionOptionText(name, s) {
    if (!s.ok) return `${name} — not available: ${s.reasons.join('; ')}`;
    return s.tags && s.tags.length ? `${name} — ${s.tags.join(', ')}` : `${name} — free`;
  }

  function pageHeader({ title, subtitle = '', breadcrumbs = [], actionsHtml = '' }) {
    const crumbs = breadcrumbs.map((b, i) => {
      if (i === breadcrumbs.length - 1 || !b.hash) {
        return `<li class="breadcrumb-item active" aria-current="page">${esc(b.label)}</li>`;
      }
      return `<li class="breadcrumb-item"><a href="${esc(b.hash)}" class="text-decoration-none">${esc(b.label)}</a></li>`;
    }).join('');

    return `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 no-print">
        <div>
          <nav aria-label="breadcrumb">
            <ol class="breadcrumb mb-1 small">${crumbs}</ol>
          </nav>
          <h4 class="mb-0 fw-bold">${esc(title)}</h4>
          ${subtitle ? `<div class="text-muted small mt-1">${esc(subtitle)}</div>` : ''}
        </div>
        <div class="d-flex flex-wrap align-items-center gap-2">${actionsHtml}</div>
      </div>
    `;
  }

  function renderPagination(paged, onPageAttr = 'data-page') {
    if (!paged || paged.total === 0) return '';
    const pages = [];
    for (let i = 1; i <= paged.totalPages; i++) {
      pages.push(`
        <li class="page-item ${i === paged.page ? 'active' : ''}">
          <button type="button" class="page-link" ${onPageAttr}="${i}">${i}</button>
        </li>
      `);
    }
    return `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 px-3 py-2 border-top bg-light-subtle small no-print">
        <div class="text-muted">Showing <strong>${paged.start}–${paged.end}</strong> of <strong>${paged.total}</strong> records</div>
        <nav aria-label="Pagination">
          <ul class="pagination pagination-sm mb-0">
            <li class="page-item ${paged.page <= 1 ? 'disabled' : ''}">
              <button type="button" class="page-link" ${onPageAttr}="${paged.page - 1}">&lsaquo;</button>
            </li>
            ${pages.join('')}
            <li class="page-item ${paged.page >= paged.totalPages ? 'disabled' : ''}">
              <button type="button" class="page-link" ${onPageAttr}="${paged.page + 1}">&rsaquo;</button>
            </li>
          </ul>
        </nav>
      </div>
    `;
  }

  function emptyState(message = 'No records match the current filters.', icon = 'bi-inbox') {
    return `
      <div class="text-center py-5 text-muted">
        <i class="bi ${icon} fs-1 d-block mb-2 opacity-50"></i>
        <div class="fw-medium">${esc(message)}</div>
      </div>
    `;
  }

  function toast(message, type = 'success') {
    let container = document.getElementById('fdmsToastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'fdmsToastContainer';
      container.className = 'toast-container position-fixed top-0 end-0 p-3';
      container.style.zIndex = '1100';
      document.body.appendChild(container);
    }
    const bgMap = {
      success: 'text-bg-success',
      danger: 'text-bg-danger',
      warning: 'text-bg-warning',
      info: 'text-bg-primary'
    };
    const el = document.createElement('div');
    el.className = `toast align-items-center ${bgMap[type] || 'text-bg-dark'} border-0`;
    el.setAttribute('role', 'alert');
    el.innerHTML = `
      <div class="d-flex">
        <div class="toast-body">${esc(message)}</div>
        <button type="button" class="btn-close ${type === 'warning' ? '' : 'btn-close-white'} me-2 m-auto" data-bs-dismiss="toast"></button>
      </div>
    `;
    container.appendChild(el);
    const bsToast = new global.bootstrap.Toast(el, { delay: 4000 });
    el.addEventListener('hidden.bs.toast', () => el.remove());
    bsToast.show();
  }

  let modalCounter = 0;

  function showModal({ title, bodyHtml, footerHtml = '', size = '', id = null }) {
    const modalId = id || `fdmsDynamicModal_${++modalCounter}`;
    let existing = document.getElementById(modalId);
    if (existing) {
      const inst = global.bootstrap.Modal.getInstance(existing);
      if (inst) inst.dispose();
      existing.remove();
    }
    const modalEl = document.createElement('div');
    modalEl.className = 'modal fade';
    modalEl.id = modalId;
    modalEl.tabIndex = -1;
    modalEl.innerHTML = `
      <div class="modal-dialog ${size} modal-dialog-scrollable">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title fw-bold">${esc(title)}</h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <div class="modal-body">${bodyHtml}</div>
          ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
        </div>
      </div>
    `;
    document.body.appendChild(modalEl);
    const modal = new global.bootstrap.Modal(modalEl);
    modalEl.addEventListener('hidden.bs.modal', () => {
      modal.dispose();
      modalEl.remove();
    });
    modal.show();
    return { modalEl, modal };
  }

  function confirmDialog({ title, message, confirmLabel = 'Confirm', confirmClass = 'btn-primary', requireReason = false, reasonLabel = 'Reason*', reasonPlaceholder = 'Enter reason...', warningHtml = '', onConfirm }) {
    const bodyHtml = `
      ${warningHtml ? `<div class="alert alert-warning small mb-3">${warningHtml}</div>` : ''}
      <p class="mb-2">${esc(message)}</p>
      ${requireReason ? `
        <div class="mt-3">
          <label class="form-label fw-semibold">${esc(reasonLabel)}</label>
          <textarea id="confirmReasonInput" class="form-control" rows="2" placeholder="${esc(reasonPlaceholder)}" required></textarea>
          <div id="confirmReasonErr" class="text-danger small mt-1 d-none">Reason is required.</div>
        </div>
      ` : ''}
    `;
    const footerHtml = `
      <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button>
      <button type="button" id="confirmDialogSubmitBtn" disabled class="btn ${confirmClass}">${esc(confirmLabel)}</button>
    `;
    const { modalEl, modal } = showModal({ title, bodyHtml, footerHtml });
    const confirm = modalEl.querySelector('#confirmDialogSubmitBtn');
    modalEl.addEventListener('shown.bs.modal', () => { confirm.disabled = false; }, { once: true });
    confirm.addEventListener('click', () => {
      let reason = '';
      if (requireReason) {
        const inp = modalEl.querySelector('#confirmReasonInput');
        reason = inp.value.trim();
        if (!reason) {
          modalEl.querySelector('#confirmReasonErr').classList.remove('d-none');
          inp.focus();
          return;
        }
      }
      modal.hide();
      if (onConfirm) onConfirm(reason);
    });
  }

  global.UI = {
    esc,
    statusBadge,
    priorityBadge,
    departmentSelect,
    departmentName,
    toneBadge,
    liveStatus,
    tagChips,
    suggestionOptionText,
    pageHeader,
    renderPagination,
    emptyState,
    toast,
    showModal,
    confirmDialog
  };
})(window);
