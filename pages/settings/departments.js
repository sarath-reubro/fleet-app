(function (global) {
  'use strict';

  const RS = () => global.RequestService;
  const esc = (v) => global.UI.esc(v);
  const actor = () => RS().actorAdmin();

  function peopleOf(depId) {
    return global.StorageService.peek('users').filter(u => u.department_id === depId);
  }

  function openMove(dep, onDone) {
    const people = peopleOf(dep.id);
    const targets = RS().departments({ includeGeneral: false }).filter(d => d.id !== dep.id);
    const { modalEl, modal } = global.UI.showModal({
      title: `Move people from ${dep.name}`,
      size: 'modal-lg',
      bodyHtml: `
        <p class="small">Choose who moves, and the department they move to. General is not offered for people.</p>
        <div class="mb-3">
          <label class="form-label fw-semibold" for="depMoveTarget">Move to*</label>
          ${global.UI.departmentSelect({ id: 'depMoveTarget', name: 'depMoveTarget', includeGeneral: false, placeholder: 'Choose a department', excludeId: dep.id })}
        </div>
        <div class="form-check mb-2"><input class="form-check-input" type="checkbox" id="depMoveAll" checked><label class="form-check-label" for="depMoveAll">All ${people.length} people</label></div>
        <div class="r7-check-list border rounded">
          ${people.length ? people.map(u => `<label class="d-flex gap-2 align-items-center border-bottom px-2 py-1 mb-0 small"><input type="checkbox" class="form-check-input dep-person" value="${esc(u.id)}" checked> <span>${esc((u.first_name + ' ' + (u.last_name || '')).trim())} <span class="text-muted">${esc(u.role)}</span></span></label>`).join('') : '<div class="p-2 small text-muted">No people in this department.</div>'}
        </div>
        <div id="depMoveErr" class="text-danger small mt-2 d-none"></div>`,
      footerHtml: `<button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button type="button" class="btn btn-primary" id="depMoveSave">Move people</button>`
    });
    const all = modalEl.querySelector('#depMoveAll');
    all?.addEventListener('change', () => modalEl.querySelectorAll('.dep-person').forEach(c => { c.checked = all.checked; }));
    modalEl.querySelector('#depMoveSave').addEventListener('click', () => {
      const toId = modalEl.querySelector('#depMoveTarget').value;
      const ids = [...modalEl.querySelectorAll('.dep-person:checked')].map(c => c.value);
      const err = modalEl.querySelector('#depMoveErr');
      const res = RS().movePeople(dep.id, toId, actor(), ids);
      if (!res.ok) { err.textContent = res.error; err.classList.remove('d-none'); return; }
      modal.hide();
      global.UI.toast(`Moved ${res.moved} ${res.moved === 1 ? 'person' : 'people'}.`);
      if (onDone) onDone();
    });
  }

  function openRename(dep, onDone) {
    const { modalEl, modal } = global.UI.showModal({
      title: `Rename ${dep.name}`,
      bodyHtml: `
        <label class="form-label fw-semibold" for="depRenameInput">Name*</label>
        <input type="text" class="form-control" id="depRenameInput" value="${esc(dep.name)}">
        <div id="depRenameErr" class="text-danger small mt-1 d-none"></div>
        <div class="form-text">People keep the same department. The name on their record updates.</div>`,
      footerHtml: `<button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancel</button><button type="button" class="btn btn-primary" id="depRenameSave">Rename</button>`
    });
    modalEl.querySelector('#depRenameSave').addEventListener('click', () => {
      const res = RS().renameDepartment(dep.id, modalEl.querySelector('#depRenameInput').value, actor());
      const err = modalEl.querySelector('#depRenameErr');
      if (!res.ok) { err.textContent = res.error; err.classList.remove('d-none'); return; }
      modal.hide();
      global.UI.toast(`Renamed to ${res.department.name}.`);
      if (onDone) onDone();
    });
  }

  global.Router.register('/settings/departments', ({ container }) => {
    function render() {
      const deps = global.StorageService.getAll('departments');
      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Departments',
          subtitle: 'The departments people belong to. General is built in and is only used on a trip or a request.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Settings' }, { label: 'Departments' }]
        })}
        <div class="enterprise-card p-3 mb-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-6">
              <label class="form-label fw-semibold" for="depName">New department</label>
              <input type="text" class="form-control" id="depName" placeholder="Department name">
              <div id="depNameErr" class="text-danger small mt-1 d-none"></div>
            </div>
            <div class="col-md-3"><button type="button" class="btn btn-primary" id="depAdd">Add department</button></div>
          </div>
        </div>
        <div class="enterprise-card"><div class="table-responsive"><table class="table table-enterprise align-middle mb-0">
          <thead><tr><th>Name</th><th>Heads</th><th>People</th><th>Status</th><th></th></tr></thead>
          <tbody>${deps.map(d => {
            const heads = RS().departmentHeads(d.id);
            const n = peopleOf(d.id).length;
            const actions = d.is_system ? '' : `
              <div class="dropdown">
                <button class="btn btn-sm btn-outline-secondary dropdown-toggle" type="button" data-bs-toggle="dropdown">Actions</button>
                <ul class="dropdown-menu dropdown-menu-end shadow-sm small">
                  <li><button type="button" class="dropdown-item dep-rename" data-id="${d.id}">Rename</button></li>
                  <li><button type="button" class="dropdown-item dep-move" data-id="${d.id}">Move people to…</button></li>
                  <li><button type="button" class="dropdown-item dep-off" data-id="${d.id}">${d.status === 'Active' ? 'Deactivate' : 'Activate'}</button></li>
                  <li><hr class="dropdown-divider"></li>
                  <li><button type="button" class="dropdown-item text-danger dep-del" data-id="${d.id}">Delete</button></li>
                </ul>
              </div>`;
            return `<tr>
              <td class="fw-semibold">${esc(d.name)}${d.is_system ? ' <span class="status-badge badge-soft-secondary">Built in</span>' : ''}</td>
              <td class="small">${heads.length ? esc(heads.map(h => (h.first_name + ' ' + (h.last_name || '')).trim()).join(', ')) : '—'}</td>
              <td class="tabular">${n}</td>
              <td>${global.UI.statusBadge(d.status)}</td>
              <td class="text-end">${actions}</td>
            </tr>`;
          }).join('')}</tbody>
        </table></div></div>`;

      container.querySelector('#depAdd').addEventListener('click', () => {
        const input = container.querySelector('#depName');
        const err = container.querySelector('#depNameErr');
        const res = RS().createDepartment(input.value, actor());
        if (!res.ok) { err.textContent = res.error; err.classList.remove('d-none'); return; }
        global.UI.toast(`${res.department.name} added.`);
        render();
      });
      container.querySelectorAll('.dep-rename').forEach(b => b.addEventListener('click', () => openRename(global.StorageService.getById('departments', b.dataset.id), render)));
      container.querySelectorAll('.dep-move').forEach(b => b.addEventListener('click', () => openMove(global.StorageService.getById('departments', b.dataset.id), render)));
      container.querySelectorAll('.dep-off').forEach(b => b.addEventListener('click', () => {
        const dep = global.StorageService.getById('departments', b.dataset.id);
        if (!dep) return;
        if (dep.status !== 'Active') {
          const res = RS().activateDepartment(dep.id, actor());
          if (!res.ok) { global.UI.toast(res.error, 'danger'); return; }
          global.UI.toast(`${dep.name} is active.`);
          render();
          return;
        }
        const res = RS().deactivateDepartment(dep.id, actor());
        if (!res.ok) {
          if (/Move people/.test(res.error || '')) { openMove(dep, render); return; }
          global.UI.toast(res.error, 'danger');
          return;
        }
        global.UI.toast(`${dep.name} is inactive. It no longer appears in the department list when adding a person.`);
        render();
      }));
      container.querySelectorAll('.dep-del').forEach(b => b.addEventListener('click', () => {
        const dep = global.StorageService.getById('departments', b.dataset.id);
        if (!dep) return;
        const gate = RS().canDeleteDepartment(dep.id);
        if (!gate.ok) {
          const { modalEl } = global.UI.showModal({
            title: `Cannot delete ${dep.name}`,
            bodyHtml: `<p class="mb-2">${esc(gate.error)}</p><p class="small text-muted mb-0">Deactivate hides it from the lists. People and old records keep the name.</p>`,
            footerHtml: `<button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Close</button><button type="button" class="btn btn-warning" id="depOfferOff">Deactivate</button>`
          });
          modalEl.querySelector('#depOfferOff').addEventListener('click', () => {
            global.bootstrap.Modal.getInstance(modalEl).hide();
            const res = RS().deactivateDepartment(dep.id, actor());
            if (!res.ok && /Move people/.test(res.error || '')) { openMove(dep, render); return; }
            if (!res.ok) { global.UI.toast(res.error, 'danger'); return; }
            global.UI.toast(`${dep.name} is inactive.`);
            render();
          });
          return;
        }
        global.UI.confirmDialog({
          title: `Delete ${dep.name}`,
          message: `Delete ${dep.name}? It has never been used.`,
          confirmLabel: 'Delete',
          confirmClass: 'btn-danger',
          onConfirm: () => {
            const res = RS().deleteDepartment(dep.id, actor());
            if (!res.ok) { global.UI.toast(res.error, 'danger'); return; }
            global.UI.toast(`${dep.name} deleted.`);
            render();
          }
        });
      }));
    }
    render();
  });
})(window);
