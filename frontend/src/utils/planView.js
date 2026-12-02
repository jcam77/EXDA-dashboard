// View helpers for the Plan tab: the campaign window of the schedule (9a) and
// the run filters above the run groups (9b). Display only: nothing here
// changes the plan.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

// 'YYYY-MM-DD' -> day number (UTC days since 1970), or null (also for
// impossible dates such as 2026-13-01 or 2026-02-30).
export const dayNumber = (raw) => {
  const match = String(raw || '').trim().match(ISO_DATE);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const value = Date.UTC(year, month - 1, day);
  const check = new Date(value);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return Math.floor(value / 86400000);
};

// The campaign window from Project Description (Start, Deadline), or null when
// there is no valid Start. A Deadline before the Start is ignored (no end).
export const campaignWindow = (planMeta) => {
  const startRaw = String(planMeta?.startDate || '').trim();
  const start = dayNumber(startRaw);
  if (start === null) return null;
  const endRaw = String(planMeta?.deadline || '').trim();
  const end = dayNumber(endRaw);
  return end !== null && end >= start
    ? { start, end, startRaw, endRaw }
    : { start, end: null, startRaw, endRaw: '' };
};

// Runs outside the window (a Schedule Date before Start or after Deadline).
// Runs without a Schedule Date are never "outside".
export const runsOutsideWindow = (experiments, window) => {
  if (!window) return [];
  return (experiments || []).filter((exp) => {
    const day = dayNumber(exp?.meta?.plannedDate);
    if (day === null) return false;
    return day < window.start || (window.end !== null && day > window.end);
  });
};

// ---- run filters (9b) ----

export const isPreparation = (exp) => !!exp?.meta?.isPreparation;

// Same rule as the run card: preparation runs need nothing; other runs need
// H2 %, ignition, vent and at least one data file before they can be marked done.
export const hasRequiredMetadata = (exp) => {
  if (isPreparation(exp)) return true;
  const meta = exp?.meta || {};
  return Boolean(meta.h2 && meta.ignition && meta.vent && Array.isArray(meta.dataFiles) && meta.dataFiles.length > 0);
};

export const RUN_FILTERS = [
  { key: 'all', label: 'All', title: 'All runs' },
  { key: 'open', label: 'Open', title: 'Runs not done and not canceled: what is left' },
  { key: 'errors', label: 'Errors', title: 'Runs marked with an error' },
  { key: 'missing', label: 'Missing metadata', title: 'Runs without H2 %, ignition, vent or a data file' },
];

export const runMatchesFilter = (exp, filterKey) => {
  switch (filterKey) {
    case 'open':
      return !exp?.done && !exp?.meta?.isCanceled;
    case 'errors':
      return !!exp?.meta?.hasError;
    case 'missing':
      return !hasRequiredMetadata(exp);
    default:
      return true;
  }
};

export const filterCounts = (experiments) => Object.fromEntries(
  RUN_FILTERS.map(({ key }) => [key, (experiments || []).filter((exp) => runMatchesFilter(exp, key)).length]),
);
