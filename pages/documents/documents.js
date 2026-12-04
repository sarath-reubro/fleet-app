(function (global) {
  'use strict';

  function getOwnerLabel(doc) {
    if (doc.owner_type === 'Vehicle') {
      const v = global.StorageService.getById('vehicles', doc.owner_id);
      return v ? v.registration_number : doc.owner_id;
    }
    const d = global.StorageService.getDriverWithUser(doc.owner_id);
    return d ? d.full_name : doc.owner_id;
  }

  // SCREEN 46: Document Expiry List
  global.Router.register('/documents', ({ container, query }) => {
    let state = {
      ownerType: 'All',
      docType: 'All',
      expiry: (query && query.get('expiry')) || 'All',
      query: '',
      showHistory: false,
      page: 1
    };

    function render() {
      const allDocs = global.StorageService.getAll('vehicleDocuments');
      const enriched = allDocs.map(d => ({
        ...d,
        owner_name: getOwnerLabel(d),
        expiryInfo: global.StorageService.getDocumentExpiryInfo(d)
      }));

      const filtered = enriched.filter(d => {
        if (!state.showHistory && !d.is_current) return false;
        if (state.ownerType !== 'All' && d.owner_type !== state.ownerType) return false;
        if (state.docType !== 'All' && d.document_type !== state.docType) return false;
        if (state.expiry === 'alerts') {
          if (d.expiryInfo.daysLeft === null || d.expiryInfo.daysLeft > 30) return false;
        } else if (state.expiry !== 'All' && d.expiryInfo.status !== state.expiry) {
          return false;
        }
        if (state.query) {
          const q = state.query.toLowerCase();
          if (!`${d.owner_name} ${d.document_number} ${d.document_type}`.toLowerCase().includes(q)) return false;
        }
        return true;
      }).sort((a, b) => (a.expiryInfo.daysLeft ?? 9999) - (b.expiryInfo.daysLeft ?? 9999));

      const paged = global.StorageService.paginate(filtered, state.page, 10);

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: 'Documents & expiry',
          subtitle: 'Vehicle and driver documents with expiry reminders. Document types are set in Settings; an expired document that blocks takes the vehicle or driver off duty.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Document Expiry Management' }],
          actionsHtml: `
            <button type="button" id="exportDocBtn" class="btn btn-outline-secondary btn-sm"><i class="bi bi-file-earmark-excel me-1"></i>Export</button>
            <a href="#/documents/add" class="btn btn-primary btn-sm"><i class="bi bi-plus-lg me-1"></i>Add document</a>
          `
        })}

        <div class="enterprise-card mb-3 p-3">
          <div class="row g-2 align-items-end">
            <div class="col-md-3">
              <label class="form-label small fw-semibold">Search</label>
              <input type="text" id="docSearch" class="form-control form-control-sm" placeholder="Owner name or doc no." value="${global.UI.esc(state.query)}">
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Owner type</label>
              <select id="docOwnerF" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="Vehicle" ${state.ownerType === 'Vehicle' ? 'selected' : ''}>Vehicle</option>
                <option value="Driver" ${state.ownerType === 'Driver' ? 'selected' : ''}>Driver</option>
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Document type</label>
              <select id="docTypeF" class="form-select form-select-sm">
                <option value="All">All</option>
                ${global.StorageService.peek('documentTypes').map(t => `<option value="${global.UI.esc(t.name)}" ${state.docType === t.name ? 'selected' : ''}>${global.UI.esc(t.name)} (${t.applies_to})</option>`).join('')}
              </select>
            </div>
            <div class="col-md-2">
              <label class="form-label small fw-semibold">Expiry status</label>
              <select id="docExpF" class="form-select form-select-sm">
                <option value="All">All</option>
                <option value="alerts" ${state.expiry === 'alerts' ? 'selected' : ''}>Alerts (&le;30 days / Expired)</option>
                <option value="Valid" ${state.expiry === 'Valid' ? 'selected' : ''}>Valid</option>
                <option value="Expiring soon" ${state.expiry === 'Expiring soon' ? 'selected' : ''}>Expiring soon</option>
                <option value="Expiring today" ${state.expiry === 'Expiring today' ? 'selected' : ''}>Expiring today</option>
                <option value="Expired" ${state.expiry === 'Expired' ? 'selected' : ''}>Expired</option>
              </select>
            </div>
            <div class="col-md-2">
              <div class="form-check">
                <input class="form-check-input" type="checkbox" id="docHistChk" ${state.showHistory ? 'checked' : ''}>
                <label class="form-check-label small" for="docHistChk">Include history</label>
              </div>
            </div>
            <div class="col-md-1">
              <button type="button" id="docReset" class="btn btn-outline-secondary btn-sm w-100">Reset</button>
            </div>
          </div>
        </div>

        <div class="enterprise-card">
          <div class="table-responsive">
            <table class="table table-enterprise">
              <thead>
                <tr><th>Owner</th><th>Owner type</th><th>Document</th><th>Number</th><th>Expiry</th><th>Days left</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                ${paged.items.length ? paged.items.map(d => `
                  <tr>
                    <td class="fw-semibold">${global.UI.esc(d.owner_name)}${!d.is_current ? ' <span class="badge bg-secondary-subtle text-secondary">Superseded</span>' : ''}</td>
                    <td>${global.UI.esc(d.owner_type)}</td>
                    <td>${global.UI.esc(d.document_type)}</td>
                    <td><code>${global.UI.esc(d.document_number || '—')}</code></td>
                    <td>${global.ValidationService.formatDateDisplay(d.expiry_date)}</td>
                    <td class="fw-semibold ${d.expiryInfo.daysLeft < 0 ? 'text-danger' : d.expiryInfo.daysLeft <= 30 ? 'text-warning-emphasis' : ''}">${d.is_current ? d.expiryInfo.daysLeft : '—'}</td>
                    <td>${global.UI.statusBadge(d.expiryInfo.status)}</td>
                    <td>
                      <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-secondary view-doc-btn" data-id="${d.id}">View</button>
                        ${d.is_current ? `<a href="#/documents/renew/${d.id}" class="btn btn-outline-primary">Renew</a>` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('') : `<tr><td colspan="8">${global.UI.emptyState()}</td></tr>`}
              </tbody>
            </table>
          </div>
          ${global.UI.renderPagination(paged)}
        </div>
      `;

      container.querySelector('#docSearch').addEventListener('input', e => { state.query = e.target.value; state.page = 1; render(); });
      container.querySelector('#docOwnerF').addEventListener('change', e => { state.ownerType = e.target.value; state.page = 1; render(); });
      container.querySelector('#docTypeF').addEventListener('change', e => { state.docType = e.target.value; state.page = 1; render(); });
      container.querySelector('#docExpF').addEventListener('change', e => { state.expiry = e.target.value; state.page = 1; render(); });
      container.querySelector('#docHistChk').addEventListener('change', e => { state.showHistory = e.target.checked; state.page = 1; render(); });
      container.querySelector('#docReset').addEventListener('click', () => { state = { ownerType: 'All', docType: 'All', expiry: 'All', query: '', showHistory: false, page: 1 }; render(); });
      container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { state.page = Number(b.getAttribute('data-page')); render(); }));

      container.querySelector('#exportDocBtn').addEventListener('click', () => {
        global.ExportService.exportToExcel('fdms_documents.xlsx', 'Documents', filtered, [
          { label: 'Owner', key: 'owner_name' },
          { label: 'Owner Type', key: 'owner_type' },
          { label: 'Document', key: 'document_type' },
          { label: 'Number', key: 'document_number' },
          { label: 'Issue Date', key: 'issue_date' },
          { label: 'Expiry Date', key: 'expiry_date' },
          { label: 'Days Left', value: r => r.expiryInfo.daysLeft },
          { label: 'Status', value: r => r.expiryInfo.status }
        ]);
      });

      container.querySelectorAll('.view-doc-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const d = enriched.find(x => x.id === btn.getAttribute('data-id'));
          if (!d) return;
          global.UI.showModal({
            title: `${d.document_type} — ${d.owner_name}`,
            bodyHtml: `
              <dl class="row small mb-0">
                <dt class="col-4">Owner</dt><dd class="col-8 fw-semibold">${global.UI.esc(d.owner_name)} (${d.owner_type})</dd>
                <dt class="col-4">Document no.</dt><dd class="col-8">${global.UI.esc(d.document_number || '—')}</dd>
                <dt class="col-4">Issue date</dt><dd class="col-8">${global.ValidationService.formatDateDisplay(d.issue_date)}</dd>
                <dt class="col-4">Expiry date</dt><dd class="col-8">${global.ValidationService.formatDateDisplay(d.expiry_date)} (${global.UI.statusBadge(d.expiryInfo.status)})</dd>
                <dt class="col-4">Current</dt><dd class="col-8">${d.is_current ? 'Yes' : 'No (Superseded)'}</dd>
                <dt class="col-4">Attachment</dt><dd class="col-8">${global.UI.esc(d.file_name || '—')}</dd>
                <dt class="col-4">Notes</dt><dd class="col-8">${global.UI.esc(d.notes || '—')}</dd>
              </dl>
            `,
            footerHtml: `${d.is_current ? `<a href="#/documents/renew/${d.id}" class="btn btn-primary btn-sm" data-bs-dismiss="modal">Renew document</a>` : ''} <button class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Close</button>`
          });
        });
      });
    }

    render();
  });

  // SCREENS 47 & 47b: Add / Renew Document
  function renderDocumentForm({ container, params, query }) {
    const isRenew = !!params.id;
    const prevDoc = isRenew ? global.StorageService.getById('vehicleDocuments', params.id) : null;
    if (isRenew && !prevDoc) {
      global.UI.toast('Document not found.', 'danger');
      global.Router.navigate('/documents');
      return;
    }

    const vehicles = global.StorageService.getAll('vehicles');
    const drivers = global.StorageService.getAllDriversWithUsers();
    const vehTypes = [...new Set(vehicles.map(v => v.vehicle_type))];

    const initOwnerType = prevDoc ? prevDoc.owner_type : ((query && (query.get('ownerType') || query.get('owner'))) || 'Vehicle');
    const initOwnerId = prevDoc ? prevDoc.owner_id : ((query && (query.get('ownerId') || query.get('id'))) || '');
    const typesFor = (ot) => global.StorageService.peek('documentTypes').filter(t => t.applies_to === ot && t.status !== 'Inactive').map(t => t.name);
    const initVeh = initOwnerType === 'Vehicle' ? vehicles.find(v => v.id === initOwnerId) : null;

    let form = {
      owner_type: initOwnerType,
      vehicle_type: initVeh ? initVeh.vehicle_type : (vehTypes[0] || 'Bus'),
      owner_id: initOwnerId,
      document_type: prevDoc ? prevDoc.document_type : (initOwnerType === 'Driver' ? 'Driving Licence' : 'Registration'),
      document_number: prevDoc ? prevDoc.document_number : '',
      issue_date: global.StorageService.getRefDate(),
      expiry_date: '',
      file_name: '',
      notes: ''
    };

    function renderForm() {
      const filteredVehicles = vehicles.filter(v => v.vehicle_type === form.vehicle_type);
      if (form.owner_type === 'Vehicle' && !filteredVehicles.some(v => v.id === form.owner_id)) {
        form.owner_id = filteredVehicles[0]?.id || '';
      }

      container.innerHTML = `
        ${global.UI.pageHeader({
          title: isRenew ? `Renew document — ${getOwnerLabel(prevDoc)}` : 'Add document',
          subtitle: isRenew ? 'Saving renewal supersedes the previous document while preserving full history.' : 'Conditional fields adapt to Vehicle vs Driver.',
          breadcrumbs: [{ label: 'Home', hash: '#/dashboard' }, { label: 'Document list', hash: '#/documents' }, { label: isRenew ? 'Renew' : 'Add document' }]
        })}

        <div class="enterprise-card p-4">
          ${isRenew ? `
            <div class="alert alert-info small mb-3">
              <strong>Renewing:</strong> ${global.UI.esc(prevDoc.document_type)} (${global.UI.esc(prevDoc.document_number || '—')}) &middot; Previous expiry ${global.ValidationService.formatDateDisplay(prevDoc.expiry_date)}
            </div>
          ` : ''}
          <div id="docFormErr" class="alert alert-danger py-2 small d-none"></div>

          <div class="row g-3">
            <div class="col-md-4">
              <label class="form-label fw-semibold">Applies to*</label>
              <select id="docAppliesTo" class="form-select" ${isRenew ? 'disabled' : ''}>
                <option value="Vehicle" ${form.owner_type === 'Vehicle' ? 'selected' : ''}>Vehicle</option>
                <option value="Driver" ${form.owner_type === 'Driver' ? 'selected' : ''}>Driver</option>
              </select>
            </div>

            ${form.owner_type === 'Vehicle' ? `
              <div class="col-md-4">
                <label class="form-label fw-semibold">Vehicle type*</label>
                <select id="docVehType" class="form-select" ${isRenew ? 'disabled' : ''}>
                  ${vehTypes.map(t => `<option value="${t}" ${form.vehicle_type === t ? 'selected' : ''}>${global.UI.esc(t)}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-4">
                <label class="form-label fw-semibold">Vehicle* (filtered by type)</label>
                <select id="docOwnerVeh" class="form-select" ${isRenew ? 'disabled' : ''}>
                  ${filteredVehicles.map(v => `<option value="${v.id}" ${form.owner_id === v.id ? 'selected' : ''}>${global.UI.esc(v.registration_number + ' · ' + v.make + ' ' + v.model)}</option>`).join('')}
                </select>
              </div>
              <div class="col-md-4">
                <label class="form-label fw-semibold">Document type*</label>
                <select id="docTypeSel" class="form-select" ${isRenew ? 'disabled' : ''}>
                  ${typesFor('Vehicle').map(t => `<option value="${global.UI.esc(t)}" ${form.document_type === t ? 'selected' : ''}>${global.UI.esc(t)}</option>`).join('')}
                </select>
              </div>
            ` : `
              <div class="col-md-4">
                <label class="form-label fw-semibold">Driver*</label>
                <select id="docOwnerDrv" class="form-select" ${isRenew ? 'disabled' : ''}>
                  <option value="">Select driver...</option>
                  ${drivers.map(d => `<option value="${d.id}" ${form.owner_id === d.id ? 'selected' : ''}>${global.UI.esc(d.full_name)} (${global.UI.esc(d.employee_id)})</option>`).join('')}
                </select>
              </div>
              <div class="col-md-4">
                <label class="form-label fw-semibold">Document type*</label>
                <select id="docTypeDrv" class="form-select" ${isRenew ? 'disabled' : ''}>
                  ${typesFor('Driver').map(t => `<option value="${global.UI.esc(t)}" ${form.document_type === t ? 'selected' : ''}>${global.UI.esc(t)}</option>`).join('')}
                </select>
              </div>
            `}

            <div class="col-md-4">
              <label class="form-label fw-semibold">Document number${form.owner_type === 'Driver' ? '*' : ' (optional)'}</label>
              <input type="text" id="docNumInp" class="form-control" value="${global.UI.esc(form.document_number)}">
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Issue date (optional)</label>
              <input type="date" id="docIssueInp" class="form-control" value="${global.UI.esc(form.issue_date)}">
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Expiry date*</label>
              <input type="date" id="docExpInp" class="form-control" value="${global.UI.esc(form.expiry_date)}">
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Document copy</label>
              <input type="file" id="docFileInp" class="form-control">
              <div class="form-text small" id="docFileTxt">${form.file_name ? global.UI.esc(form.file_name) : 'Optional file preview'}</div>
            </div>
            <div class="col-md-4">
              <label class="form-label fw-semibold">Notes</label>
              <input type="text" id="docNotesInp" class="form-control" value="${global.UI.esc(form.notes)}">
            </div>
          </div>

          <div class="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            <a href="#/documents" class="btn btn-outline-secondary">Cancel</a>
            <button type="button" id="docSaveBtn" class="btn btn-primary">${isRenew ? 'Save renewal' : 'Save'}</button>
          </div>
        </div>
      `;

      const sync = () => {
        if (!isRenew) {
          form.owner_type = container.querySelector('#docAppliesTo').value;
          if (form.owner_type === 'Vehicle') {
            form.vehicle_type = container.querySelector('#docVehType')?.value || form.vehicle_type;
            form.owner_id = container.querySelector('#docOwnerVeh')?.value || '';
            form.document_type = container.querySelector('#docTypeSel')?.value || 'Registration';
          } else {
            form.owner_id = container.querySelector('#docOwnerDrv')?.value || '';
            form.document_type = container.querySelector('#docTypeDrv')?.value || 'Driving Licence';
          }
        }
        form.document_number = container.querySelector('#docNumInp').value;
        form.issue_date = container.querySelector('#docIssueInp').value;
        form.expiry_date = container.querySelector('#docExpInp').value;
        form.notes = container.querySelector('#docNotesInp').value;
      };

      container.querySelector('#docAppliesTo')?.addEventListener('change', () => {
        form.owner_type = container.querySelector('#docAppliesTo').value;
        form.owner_id = '';
        form.document_type = form.owner_type === 'Driver' ? 'Driving Licence' : 'Registration';
        renderForm();
      });
      container.querySelector('#docVehType')?.addEventListener('change', () => { sync(); renderForm(); });
      container.querySelector('#docFileInp').addEventListener('change', e => {
        if (e.target.files[0]) {
          form.file_name = e.target.files[0].name;
          container.querySelector('#docFileTxt').textContent = form.file_name;
        }
      });

      container.querySelector('#docSaveBtn').addEventListener('click', () => {
        sync();
        const errEl = container.querySelector('#docFormErr');
        if (!form.owner_id || !form.expiry_date) {
          errEl.textContent = 'Owner and Expiry date are required.';
          errEl.classList.remove('d-none');
          return;
        }
        if (form.owner_type === 'Driver' && !form.document_number.trim()) {
          errEl.textContent = 'Document number is required for Driving Licence.';
          errEl.classList.remove('d-none');
          return;
        }

        // Supersede previous current documents of same owner + document_type
        global.StorageService.getAll('vehicleDocuments')
          .filter(d => d.owner_type === form.owner_type && d.owner_id === form.owner_id && d.document_type === form.document_type && d.is_current)
          .forEach(d => global.StorageService.update('vehicleDocuments', d.id, { is_current: false }));

        const created = global.StorageService.create('vehicleDocuments', {
          owner_type: form.owner_type,
          owner_id: form.owner_id,
          document_type: form.document_type,
          document_number: form.document_number.trim(),
          issue_date: form.issue_date,
          expiry_date: form.expiry_date,
          is_current: true,
          file_name: form.file_name,
          notes: form.notes.trim()
        }, 'DOC');

        // Sync related Vehicle status or Driver licence info
        const refDate = global.StorageService.getRefDate();
        if (form.owner_type === 'Vehicle') {
          const v = global.StorageService.getById('vehicles', form.owner_id);
          if (v && ['Insurance Expired', 'Registration Expired'].includes(v.status)) {
            const curDocs = global.StorageService.getAll('vehicleDocuments').filter(d => d.owner_type === 'Vehicle' && d.owner_id === v.id && d.is_current);
            const allValid = curDocs.every(d => d.expiry_date >= refDate);
            if (allValid) {
              global.StorageService.update('vehicles', v.id, { status: 'Active' });
            }
          }
        } else if (form.owner_type === 'Driver' && form.document_type === 'Driving Licence') {
          global.StorageService.update('driverProfiles', form.owner_id, {
            licence_number: form.document_number.trim(),
            licence_issue_date: form.issue_date,
            licence_expiry_date: form.expiry_date,
            licence_copy: form.file_name || undefined
          });
        }

        const ownerLbl = getOwnerLabel(created);
        global.ActivityLogService.log('Document Expiry', isRenew ? 'Renew' : 'Create', `${isRenew ? 'Renewed' : 'Added'} ${form.document_type} for ${ownerLbl} (expires ${form.expiry_date})`, 'document', created.id, []);
        global.UI.toast(`${form.document_type} saved for ${ownerLbl}.`);
        global.Router.navigate('/documents');
      });
    }

    renderForm();
  }

  global.Router.register('/documents/add', renderDocumentForm);
  global.Router.register('/documents/renew/:id', renderDocumentForm);
})(window);
