// dateUtils.js
// Helper functions for dealing with dates and times.  These were extracted
// from the original TaskApp component to make the codebase modular.  Each
// function behaves exactly as before.

// Check if two timestamps fall on the same calendar day.
export const isSameDay = (aTs, bTs) => {
  const a = new Date(aTs), b = new Date(bTs);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
};

// Determine if a timestamp includes a non‑midnight time.  If `allDayFlag` is
// true the clock time is ignored.
export const hasClockTimeTs = (ts, allDayFlag) => {
  if (!ts || allDayFlag) return false;
  const d = new Date(ts);
  return !(d.getHours() === 0 && d.getMinutes() === 0);
};

// Format a timestamp as HH:MM.  Uses the device locale for leading zeros.
export const hhmm = (ts) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// Return a short weekday string (Mon, Tue, …) for a timestamp.
export const weekdayShortTs = (ts) => new Date(ts).toLocaleDateString(undefined, { weekday: 'short' });

// Compute the next occurrence of a weekday at an optional time.  Weekdays
// are numbers 0–6 (Sun=0).  If `timeObj` has {h, m}, those hours/minutes
// are applied; otherwise the time is set to midnight.  The result is a
// Unix timestamp in milliseconds.
export const nextWeeklyAt = (weekday, timeObj /* {h,m} or null */, from = new Date()) => {
  const base = new Date(from);
  const t = new Date(base);
  let delta = (weekday - base.getDay() + 7) % 7;
  if (delta === 0 && timeObj) {
    const after = base.getHours() > timeObj.h || (base.getHours() === timeObj.h && base.getMinutes() >= timeObj.m);
    if (after) delta = 7;
  }
  t.setDate(base.getDate() + delta);
  if (timeObj) t.setHours(timeObj.h, timeObj.m, 0, 0); else t.setHours(0, 0, 0, 0);
  return t.getTime();
};

// Format a timestamp as DD MMM YYYY.  Returns an empty string for invalid
// dates.
export const formatDate = (ts) => {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d)) return '';
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
};

// Format a timestamp as "DD MMM YYYY • HH:MM".  Returns an empty string
// for invalid dates.
export const formatDateTime = (ts) => {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d)) return '';
  const date = d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return `${date} • ${time}`;
};

// True if a timestamp represents today.
export const isToday = (ts) => {
  const a = new Date(ts);
  const b = new Date();
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
};

// Return the start of the day (midnight) for a Date object as a timestamp.
export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

// Add n days to a Date and return a new Date.
export const addDays = (d, n) => {
  const dt = new Date(d);
  dt.setDate(dt.getDate() + n);
  return dt;
};

// Compute the next occurrence of a weekday name starting from `from`.
export const nextWeekdayFrom = (weekdayName, from = new Date()) => {
  const WEEKDAYS = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  const targetIdx = WEEKDAYS.indexOf(weekdayName.toLowerCase());
  if (targetIdx < 0) return null;
  const curr = from.getDay();
  let delta = targetIdx - curr;
  if (delta <= 0) delta += 7; // next upcoming
  return startOfDay(addDays(from, delta));
};

// Quick target presets for scheduling tasks.  Each returns a timestamp
// (start of the day) appropriate for the chosen shortcut.
export const quickTarget = {
  today: () => startOfDay(new Date()),
  tomorrow: () => startOfDay(addDays(new Date(), 1)),
  nextMon: () => nextWeekdayFrom('monday'),
  nextThu: () => nextWeekdayFrom('thursday'),
};

// Infer a target date and allDay flag from free text.  Returns an
// object { ts, allDay } where ts may be null if no target is detected.
export const inferTargetDateFromText = (text) => {
  if (!text) return { ts: null, allDay: null };
  const raw = String(text);
  // Normalize ordinal dates: "1st January" -> "1 January"
  const t = raw.toLowerCase().replace(/\b(\d{1,2})(st|nd|rd|th)\b/g, '$1');

  const now = new Date();

  const MONTHS = {
    jan:0, january:0,
    feb:1, february:1,
    mar:2, march:2,
    apr:3, april:3,
    may:4,
    jun:5, june:5,
    jul:6, july:6,
    aug:7, august:7,
    sep:8, sept:8, september:8,
    oct:9, october:9,
    nov:10, november:10,
    dec:11, december:11,
  };

  // Parse a time token.
  // - If no am/pm is present, assume PM (human bias).
  // - Validate ranges so we don't treat day numbers like "25" as "25:00".
  const parseTime = (s) => {
    if (!s) return null;
    const x = String(s).toLowerCase().replace(/\./g,'').trim();
    const m = x.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const mins = m[2] ? parseInt(m[2], 10) : 0;
    const ampm = m[3] || null;

    // Basic validation first.
    if (Number.isNaN(h) || Number.isNaN(mins)) return null;
    if (mins < 0 || mins > 59) return null;
    if (ampm) {
      // 12h clock
      if (h < 1 || h > 12) return null;
    } else {
      // 24h-ish (but we later bias PM for 1..11)
      if (h < 0 || h > 23) return null;
    }

    if (ampm) {
      if (ampm === 'pm' && h < 12) h += 12;
      if (ampm === 'am' && h === 12) h = 0;
    } else {
      // default PM (but keep 12 as 12:00)
      if (h >= 1 && h <= 11) h += 12;
    }
    return { h, m: mins };
  };

  // Parse explicit calendar date: "25 january", "january 25", "24jan", "24 jan", "25/01", "25-01"
  const parseCalendarDate = () => {
    // 25 January / 25 Jan / 25 january 2026
    let m = t.match(/\b(\d{1,2})\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*(\d{4}))?\b/i);
    if (m) {
      const day = parseInt(m[1],10);
      const monKey = m[2].toLowerCase();
      const mon = MONTHS[monKey.slice(0,3)] ?? MONTHS[monKey];
      const year = m[3] ? parseInt(m[3],10) : now.getFullYear();
      return { year, mon, day };
    }
    // January 25
    m = t.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*(\d{1,2})(?:\s*(\d{4}))?\b/i);
    if (m) {
      const monKey = m[1].toLowerCase();
      const mon = MONTHS[monKey.slice(0,3)] ?? MONTHS[monKey];
      const day = parseInt(m[2],10);
      const year = m[3] ? parseInt(m[3],10) : now.getFullYear();
      return { year, mon, day };
    }
    // 24jan (no space)
    m = t.match(/\b(\d{1,2})(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)\b/i);
    if (m) {
      const day = parseInt(m[1],10);
      const key = m[2].toLowerCase();
      const mon = MONTHS[key === 'sept' ? 'sep' : key];
      const year = now.getFullYear();
      return { year, mon, day };
    }
    // 25/01 or 25-01 (assume DD/MM)
    m = t.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
    if (m) {
      const day = parseInt(m[1],10);
      const mon = parseInt(m[2],10) - 1;
      let year = now.getFullYear();
      if (m[3]) {
        let y = parseInt(m[3],10);
        if (y < 100) y += 2000;
        year = y;
      }
      return { year, mon, day };
    }
    return null;
  };

  const weekday = () => {
    const days = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
    for (const d of days) if (t.includes(d)) return d;
    return null;
  };

  const computeNextWeekday = (dayName) => {
    const days = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
    const target = days.indexOf(dayName);
    if (target === -1) return null;
    const d = new Date(now);
    const diff = (target - d.getDay() + 7) % 7;
    d.setDate(d.getDate() + diff);
    d.setHours(0,0,0,0);
    return d;
  };

  // If the text explicitly says "next <weekday>", treat it as the weekday in
  // the *next* week when that weekday is still ahead in the current week.
  // Example: on Wednesday, "next Thursday" should be 8 days ahead (not tomorrow).
  // But on Friday, "next Thursday" is already the following week (6 days ahead),
  // so we do NOT add an extra week.
  const nextWeekdayExplicit = () => {
    const m = t.match(/\bnext\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i);
    if (!m) return null;
    const dayName = m[1].toLowerCase();
    const days = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
    const target = days.indexOf(dayName);
    if (target === -1) return null;
    const curr = now.getDay();

    // Base diff to the next occurrence (could be 0..6)
    let diff = (target - curr + 7) % 7;

    // If the target weekday is still ahead in the same week (no wrap), push it one week out.
    if (target > curr) diff += 7;
    if (diff === 0) diff = 7; // safety: "next Monday" on Monday -> next week

    const d = new Date(now);
    d.setDate(d.getDate() + diff);
    d.setHours(0, 0, 0, 0);
    return d;
  };

  // Find an explicit time mention. IMPORTANT: avoid treating day numbers like "25" as a time.
  // Accept:
  //  - 6pm / 6 pm / 6:30pm
  //  - 18:30
  //  - "at 6" / "by 6" (defaults PM)
  const findTimeToken = (s) => {
    const str = String(s || '').toLowerCase();
    // explicit am/pm (preferred)
    let m = str.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
    if (m) return m[0];
    // 24h time with colon
    m = str.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (m) return m[0];
    // contextual bare hour, only when preceded by at/by.
    // Extra guard: if the token is immediately followed by a month name, it's almost certainly a DAY ("by 25 december").
    m = str.match(/\b(?:at|by)\s*(\d{1,2})(?::(\d{2}))?\b/);
    if (m) {
      const token = m[0].replace(/^(at|by)\s*/, '');
      const rest = str.slice((m.index || 0) + m[0].length);
      const monthAfter = /^\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)/i;
      // If it's followed by a month, it's a day-of-month, not a time.
      if (monthAfter.test(rest)) return null;
      // Also refuse obviously invalid hours (25, 30, etc.).
      const h = parseInt(m[1], 10);
      if (Number.isNaN(h) || h < 0 || h > 23) return null;
      return token;
    }
    return null;
  };
  const timeToken = findTimeToken(t);
  const time = parseTime(timeToken);

  // Handle today/tomorrow presets
  if (t.includes('tomorrow')) {
    const d = new Date(now);
    d.setDate(d.getDate()+1);
    d.setHours(0,0,0,0);
    if (time) d.setHours(time.h, time.m, 0, 0);
    return { ts: d.getTime(), allDay: !time };
  }
  if (t.includes('today') || t.includes('tonight')) {
    const d = new Date(now);
    d.setHours(0,0,0,0);
    if (time) d.setHours(time.h, time.m, 0, 0);
    return { ts: d.getTime(), allDay: !time };
  }

  // Calendar date beats weekday
  const cal = parseCalendarDate();
  if (cal) {
    let d = new Date(cal.year, cal.mon, cal.day, 0,0,0,0);
    if (time) d.setHours(time.h, time.m, 0, 0);
    // if date is in the past and no explicit year, roll to next year
    if (!/\b\d{4}\b/.test(t) && d.getTime() < now.getTime() - 3600*1000) {
      const rolled = new Date(cal.year+1, cal.mon, cal.day, 0,0,0,0);
      if (time) rolled.setHours(time.h, time.m, 0, 0);
      d = rolled;
    }
    return { ts: d.getTime(), allDay: !time };
  }

  // Weekday
  const dNextExplicit = nextWeekdayExplicit();
  const wd = weekday();
  if (dNextExplicit || wd) {
    const d0 = dNextExplicit || computeNextWeekday(wd);
    if (!d0) return { ts: null, allDay: null };
    if (time) {
      const d = new Date(d0);
      d.setHours(time.h, time.m, 0, 0);
      if (d.getTime() <= now.getTime()) d.setDate(d.getDate()+7);
      return { ts: d.getTime(), allDay: false };
    }
    return { ts: d0.getTime(), allDay: true };
  }

  // Time only: assume today at that time (PM default) but if already passed, tomorrow
  if (time) {
    const d = new Date(now);
    d.setHours(time.h, time.m, 0, 0);
    if (d.getTime() <= now.getTime()) d.setDate(d.getDate()+1);
    return { ts: d.getTime(), allDay: false };
  }

  return { ts: null, allDay: null };
};

// Extract a local clause around a title mention so dates don't smear across the whole message.
export const extractLocalClauseForTitle = (fullText, title) => {
  if (!fullText || !title) return '';
  const ft = String(fullText);
  const lo = ft.toLowerCase();
  const tl = String(title).toLowerCase();
  const idx = lo.indexOf(tl);
  if (idx === -1) return '';
  const bounds = ['.', '\n', ';', ','];
  let l = idx;
  while (l > 0 && !bounds.includes(lo[l])) l--;
  let r = idx + tl.length;
  while (r < lo.length && !bounds.includes(lo[r])) r++;
  const clause = ft.slice(Math.max(0, l), Math.min(ft.length, r + 1)).trim();
  if (clause.length < 8) {
    return ft.slice(Math.max(0, idx - 80), Math.min(ft.length, idx + tl.length + 80)).trim();
  }
  return clause;
};

// Infer whether the user meant "target date" vs "complete by" from wording.
export const inferDateDirectiveFromText = (text) => {
  const base = inferTargetDateFromText(text);
  if (!text) return { ...base, kind: null };
  const t = String(text).toLowerCase();
  const hasBy = /\b(by|deadline|complete by)\b/.test(t);
  const hasOnAtFor = /\b(on|at|for)\b/.test(t);
  const kind = hasBy ? 'completeBy' : (hasOnAtFor ? 'targetDate' : null);
  return { ...base, kind };
};

