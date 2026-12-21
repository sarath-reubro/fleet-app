(function (global) {
  'use strict';

  function exportToExcel(filename, sheetName, rows, columns) {
    const formattedRows = rows.map(r => {
      const obj = {};
      for (const col of columns) {
        obj[col.label] = typeof col.value === 'function' ? col.value(r) : (r[col.key] ?? '');
      }
      return obj;
    });

    if (global.XLSX) {
      const ws = global.XLSX.utils.json_to_sheet(formattedRows.length ? formattedRows : [Object.fromEntries(columns.map(c => [c.label, '']))]);
      const wb = global.XLSX.utils.book_new();
      global.XLSX.utils.book_append_sheet(wb, ws, (sheetName || 'Data').slice(0, 31));
      global.XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
    } else {
      exportToCsv(filename.replace(/\.xlsx$/i, '') + '.csv', rows, columns);
    }
  }

  function exportToCsv(filename, rows, columns) {
    const header = columns.map(c => `"${String(c.label).replace(/"/g, '""')}"`).join(',');
    const lines = rows.map(r =>
      columns.map(c => {
        const val = typeof c.value === 'function' ? c.value(r) : (r[c.key] ?? '');
        return `"${String(val).replace(/"/g, '""')}"`;
      }).join(',')
    );
    const csv = [header, ...lines].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function printPage(title) {
    const prevTitle = document.title;
    if (title) document.title = title;
    window.print();
    setTimeout(() => { document.title = prevTitle; }, 500);
  }

  function parseSpreadsheetFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = function (e) {
        try {
          if (global.XLSX) {
            const data = new Uint8Array(e.target.result);
            const wb = global.XLSX.read(data, { type: 'array' });
            const firstSheet = wb.SheetNames[0];
            const ws = wb.Sheets[firstSheet];
            const rows = global.XLSX.utils.sheet_to_json(ws, { defval: '' });
            resolve(rows);
          } else {
            reject(new Error('Spreadsheet parser not loaded.'));
          }
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error('Unable to read selected file.'));
      reader.readAsArrayBuffer(file);
    });
  }

  // Plain text for Teams. When the clipboard is refused, a dialog holds the text, already selected.
  function copyText(text) {
    const reveal = () => {
      if (!global.UI || !global.UI.showModal) return;
      const { modalEl } = global.UI.showModal({
        title: 'Copy as text',
        size: 'modal-lg',
        bodyHtml: `<label class="form-label small fw-semibold" for="chShareBox">Text for Teams</label><textarea id="chShareBox" class="form-control r7-share-text" readonly rows="16" aria-label="Text for Teams"></textarea>`,
        footerHtml: `<button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Close</button><button type="button" class="btn btn-primary" id="r7CopyAgain">Copy</button>`
      });
      const area = modalEl.querySelector('#chShareBox');
      area.value = text;
      const select = () => { area.focus(); area.select(); };
      modalEl.addEventListener('shown.bs.modal', () => setTimeout(select, 60));
      modalEl.querySelector('#r7CopyAgain').addEventListener('click', () => {
        const fallback = () => { select(); try { document.execCommand('copy'); } catch (e) { /* leave the selection */ } };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => { if (global.UI) global.UI.toast('Copied. Paste it into Teams.'); }).catch(fallback);
        } else fallback();
      });
    };
    const copied = () => { if (global.UI) global.UI.toast('Copied. Paste it into Teams.'); return true; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(copied).catch(() => {
        reveal();
        if (global.UI) global.UI.toast('Copy is not allowed in this browser. Use the text below.', 'warning');
        return false;
      });
    }
    reveal();
    if (global.UI) global.UI.toast('Copy is not allowed in this browser. Use the text below.', 'warning');
    return Promise.resolve(false);
  }

  global.ExportService = {
    exportToExcel,
    exportToCsv,
    downloadBlob,
    printPage,
    parseSpreadsheetFile,
    copyText
  };
})(window);
