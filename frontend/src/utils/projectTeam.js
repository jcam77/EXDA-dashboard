// Helpers for the Project Team section (see backend/modules/project_team.py).
//
// Days on site are recorded per date ("present" / "absent"). A test date with
// no entry is "not confirmed": nobody is assumed to have been there.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 62;  // same limit as the backend

const toUtc = (iso) => {
  if (!DATE_RE.test(String(iso || ''))) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null;
};
const toIso = (date) => date.toISOString().slice(0, 10);

// Campaign dates: every day from Start to Deadline (set-up days included), plus
// any run Schedule Date outside that window. Without a usable Start..Deadline,
// the runs' Schedule Dates and the Start date. Same rules as the backend.
// Returns { dates, source } with source 'campaign' | 'runs' | 'range-too-long' | 'none'.
export const campaignDates = (experiments = [], planMeta = {}) => {
  const found = new Set();
  (experiments || []).forEach((exp) => {
    const date = toUtc(String(exp?.meta?.plannedDate || '').trim());
    if (date) found.add(toIso(date));
  });
  const start = toUtc(String(planMeta?.startDate || '').trim());
  const end = toUtc(String(planMeta?.deadline || '').trim());
  let source = 'runs';
  if (start && end && end >= start) {
    const span = Math.round((end - start) / 86400000) + 1;
    if (span <= MAX_RANGE_DAYS) {
      for (let offset = 0; offset < span; offset += 1) found.add(toIso(new Date(start.getTime() + offset * 86400000)));
      source = 'campaign';
    } else {
      source = 'range-too-long';
    }
  }
  if (source !== 'campaign' && start) found.add(toIso(start));
  if (!found.size) return { dates: [], source: 'none' };
  return { dates: [...found].sort(), source };
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// '2026-06-29' -> 'Mon 2026-06-29': the app's date format (as Start and Deadline), with the weekday.
export const shortDay = (iso) => {
  const date = toUtc(iso);
  if (!date) return String(iso || '');
  return `${WEEKDAYS[date.getUTCDay()]} ${toIso(date)}`;
};

export const newMemberId = (members = [], random = Math.random) => {
  const used = new Set(members.map((item) => item.id));
  for (;;) {
    const id = `member-${random().toString(36).slice(2, 8)}`;
    if (!used.has(id)) return id;
  }
};

// A new member is marked present on every current test date (one action, no typing).
export const newMember = (members = [], dates = [], random = Math.random) => ({
  id: newMemberId(members, random),
  name: '',
  organisation: '',
  roles: [],
  responsibilities: '',
  days: Object.fromEntries(dates.map((date) => [date, 'present'])),
});

// { present, absent, unconfirmed, other } for one member. "other" = recorded
// dates that are no longer test dates (kept, shown greyed).
export const memberDays = (member, dates = []) => {
  const days = member?.days || {};
  const test = new Set(dates);
  const out = { present: [], absent: [], unconfirmed: [], other: [] };
  dates.forEach((date) => {
    const state = days[date];
    out[state === 'present' || state === 'absent' ? state : 'unconfirmed'].push(date);
  });
  out.other = Object.keys(days).filter((date) => !test.has(date)).sort();
  return out;
};

// Badge for the folded row, or null when the member was there every test date.
export const daysBadge = (member, dates = []) => {
  if (!dates.length) return null;
  const days = memberDays(member, dates);
  if (days.unconfirmed.length) {
    const n = days.unconfirmed.length;
    return { tone: 'warning', text: `${n} ${n === 1 ? 'date' : 'dates'} to confirm` };
  }
  if (days.absent.length) return { tone: 'muted', text: `${days.present.length} of ${dates.length} days` };
  return null;
};

// Click on a day: present -> absent; absent or not confirmed -> present.
export const toggleDay = (member, date) => ({
  ...member,
  days: { ...(member.days || {}), [date]: member.days?.[date] === 'present' ? 'absent' : 'present' },
});

export const markAllPresent = (member, dates = []) => ({
  ...member,
  days: { ...(member.days || {}), ...Object.fromEntries(dates.map((date) => [date, 'present'])) },
});

export const moveMember = (members, from, to) => {
  if (from === to || from < 0 || to < 0 || from >= members.length || to >= members.length) return members;
  const next = [...members];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};

const norm = (text) => String(text || '').trim().replace(/\s+/g, ' ');

// What the backend would refuse, as a readable message ('' when fine).
export const teamProblem = (team) => {
  const index = (team?.members || []).findIndex((item) => !norm(item.name));
  return index >= 0 ? `Team member ${index + 1} needs a name.` : '';
};

// Names used by more than one member (a warning only; two people can share a name).
export const duplicateNames = (team) => {
  const seen = new Map();
  (team?.members || []).forEach((item) => {
    const name = norm(item.name);
    if (!name) return;
    const key = name.toLowerCase();
    seen.set(key, { name: seen.get(key)?.name || name, count: (seen.get(key)?.count || 0) + 1 });
  });
  return [...seen.values()].filter((item) => item.count > 1).map((item) => item.name);
};

// Role suggestions: the standard roles first (in their order), then roles used
// in other projects (most used first), then roles only used in this project.
export const roleSuggestions = (standardRoles = [], usedElsewhere = [], members = []) => {
  const out = [];
  const seen = new Set();
  const counts = new Map(usedElsewhere.map((item) => [item.value.toLowerCase(), item]));
  const push = (value, count, note) => {
    const key = value.toLowerCase();
    if (!value || seen.has(key)) return;
    seen.add(key);
    out.push({ value, count, note });
  };
  standardRoles.forEach((role) => push(counts.get(role.toLowerCase())?.value || role,
    counts.get(role.toLowerCase())?.count || 0, 'standard'));
  usedElsewhere.forEach((item) => push(item.value, item.count, ''));
  members.forEach((item) => (item.roles || []).forEach((role) => push(role, 0, 'this project')));
  return out;
};
