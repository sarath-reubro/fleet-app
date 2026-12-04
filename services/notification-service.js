(function (global) {
  'use strict';

  function notify(title, message, relatedType = null, relatedId = null) {
    const item = {
      title,
      message,
      timestamp: global.StorageService.nowTimestamp(),
      read: false,
      related_type: relatedType,
      related_id: relatedId
    };
    const created = global.StorageService.create('notifications', item, 'NTF');
    if (global.AppUI && global.AppUI.refreshTopbarBadges) {
      global.AppUI.refreshTopbarBadges();
    }
    return created;
  }

  function getUnreadCount() {
    return global.StorageService.getAll('notifications').filter(n => !n.read).length;
  }

  function markRead(id) {
    global.StorageService.update('notifications', id, { read: true });
    if (global.AppUI && global.AppUI.refreshTopbarBadges) {
      global.AppUI.refreshTopbarBadges();
    }
  }

  function markAllRead() {
    const all = global.StorageService.getAll('notifications').map(n => ({ ...n, read: true }));
    global.StorageService.setCollection('notifications', all);
    if (global.AppUI && global.AppUI.refreshTopbarBadges) {
      global.AppUI.refreshTopbarBadges();
    }
  }

  global.NotificationService = {
    notify,
    getUnreadCount,
    markRead,
    markAllRead
  };
})(window);
