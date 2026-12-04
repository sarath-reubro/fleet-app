(function (global) {
  'use strict';

  function isEmail(val) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(val || '').trim());
  }

  function isStrongPassword(pwd) {
    const s = String(pwd || '');
    return s.length >= 8 && /[A-Z]/.test(s) && /[a-z]/.test(s) && /[0-9]/.test(s) && /[^A-Za-z0-9]/.test(s);
  }

  function timeToMinutes(hhmm) {
    if (!hhmm || !/^\d{2}:\d{2}/.test(hhmm)) return null;
    const [h, m] = hhmm.slice(0, 5).split(':').map(Number);
    return h * 60 + m;
  }

  // 1530 -> "01:30" (+1 day handled by caller)
  function minutesToTime(min) {
    if (min === null || min === undefined || isNaN(min)) return '—';
    const m = ((Math.round(min) % 1440) + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }

  function dateTimesOverlap(startA, endA, startB, endB) {
    return startA < endB && startB < endA;
  }

  function timesOverlap(s1, e1, s2, e2) {
    return s1 < e2 && s2 < e1;
  }

  function isUnique(collection, field, value, excludeId = null) {
    const norm = String(value || '').trim().toLowerCase();
    return !global.StorageService.peek(collection).some(item => item.id !== excludeId && String(item[field] || '').trim().toLowerCase() === norm);
  }

  // Local calendar date (never UTC), so Dubai and India browsers keep the right day.
  function toLocalDateStr(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function addDaysToDate(dateStr, days) {
    if (!dateStr) return dateStr;
    const d = new Date(dateStr + 'T00:00:00');
    d.setDate(d.getDate() + Number(days || 0));
    return toLocalDateStr(d);
  }

  // Every date from..to inclusive, as YYYY-MM-DD strings.
  function eachDate(fromDate, toDate, maxDays = 400) {
    const out = [];
    if (!fromDate || !toDate || toDate < fromDate) return out;
    let cur = fromDate;
    while (cur <= toDate && out.length < maxDays) {
      out.push(cur);
      cur = addDaysToDate(cur, 1);
    }
    return out;
  }

  function formatDateDisplay(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr.includes('T') ? dateStr : dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // "Thu 03 Dec"
  function formatDayShort(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
  }

  // "Thursday, 03 December 2026"
  function formatDayLong(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  }

  function formatDateTimeDisplay(dtStr) {
    if (!dtStr) return '—';
    const d = new Date(dtStr);
    if (isNaN(d.getTime())) return dtStr;
    const datePart = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    return `${datePart} ${d.toTimeString().slice(0, 5)}`;
  }

  function formatTimeOnly(dtStr) {
    if (!dtStr) return '—';
    if (/^\d{2}:\d{2}/.test(dtStr)) return dtStr.slice(0, 5);
    const idx = dtStr.indexOf('T');
    if (idx !== -1) return dtStr.slice(idx + 1, idx + 6);
    return dtStr;
  }

  function formatHours(minutes) {
    if (!minutes) return '0 h';
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    return m ? `${h} h ${m} min` : `${h} h`;
  }

  function validateCoordinatePair(latRaw, lngRaw) {
    const latStr = String(latRaw ?? '').trim();
    const lngStr = String(lngRaw ?? '').trim();
    if (!latStr && !lngStr) return { valid: true, latitude: null, longitude: null };
    if (!latStr || !lngStr) return { valid: false, message: 'If you enter coordinates, enter both latitude and longitude.' };
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) return { valid: false, message: 'Latitude must be a number between -90 and 90.' };
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) return { valid: false, message: 'Longitude must be a number between -180 and 180.' };
    return { valid: true, latitude: lat, longitude: lng };
  }

  // Ordered stop times; allows one midnight crossing (e.g. 23:30 -> 00:15).
  function computeOrderedStopTimings(stops) {
    let dayWrap = 0;
    let prevRawMin = null;
    const result = [];
    for (let i = 0; i < stops.length; i++) {
      const s = stops[i];
      const rawMin = timeToMinutes(s.planned_time);
      if (rawMin === null) return { valid: false, message: `Stop ${i + 1} needs a time (HH:MM).`, items: [] };
      if (prevRawMin !== null && rawMin < prevRawMin) {
        if (dayWrap >= 1) return { valid: false, message: `Stop ${i + 1} (${s.planned_time}): a timetable can cross midnight only once.`, items: [] };
        if (prevRawMin < 12 * 60 || rawMin > 12 * 60) {
          return { valid: false, message: `Stop ${i + 1} (${s.planned_time}) is earlier than stop ${i} (${stops[i - 1].planned_time}). Enter times in order.`, items: [] };
        }
        dayWrap += 1;
      }
      prevRawMin = rawMin;
      result.push({ ...s, _internal_day_offset: dayWrap, _abs_minutes: dayWrap * 1440 + rawMin });
    }
    return { valid: true, items: result, crossesMidnight: dayWrap > 0 };
  }

  global.ValidationService = {
    isEmail, isStrongPassword, timeToMinutes, minutesToTime, dateTimesOverlap, timesOverlap, isUnique,
    toLocalDateStr, addDaysToDate, eachDate, formatDateDisplay, formatDayShort, formatDayLong, formatDateTimeDisplay, formatTimeOnly, formatHours,
    validateCoordinatePair, computeOrderedStopTimings
  };
})(window);
