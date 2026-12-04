(function (global) {
  'use strict';

  function log(module, action, description, relatedType = null, relatedId = null, changes = []) {
    const currentAdmin = global.AuthService ? global.AuthService.getCurrentAdmin() : null;
    const adminName = currentAdmin
      ? `${currentAdmin.first_name} ${currentAdmin.last_name}`.trim()
      : 'Demo Admin';

    // Strip any accidental sensitive field names
    const safeChanges = (changes || []).filter(c => {
      const f = String(c.field || '').toLowerCase();
      return !f.includes('password') && !f.includes('otp') && !f.includes('token');
    });

    const entry = {
      time: global.StorageService.nowTimestamp(),
      admin_name: adminName,
      module,
      action,
      description,
      related_type: relatedType,
      related_id: relatedId,
      changes: safeChanges
    };
    return global.StorageService.create('activityLogs', entry, 'ACT');
  }

  global.ActivityLogService = { log };
})(window);
