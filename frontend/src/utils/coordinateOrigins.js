// Coordinate origins of sensor and camera positions. They describe the rig of
// a campaign, so they come from the project's own records, never from the app.

const clean = (value) => String(value || '').trim();

// Origins already used in the given records, most used first.
export const originsInUse = (records = []) => {
  const counts = new Map();
  records.forEach((record) => {
    const origin = clean(record?.coordinateOrigin);
    if (origin) counts.set(origin, (counts.get(origin) || 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([origin]) => origin);
};

// The origin shared by every record of one mapping that has one, or '' when
// none is set or they differ (then the user chooses).
export const sharedOrigin = (records = []) => {
  const origins = new Set(records.map((record) => clean(record?.coordinateOrigin)).filter(Boolean));
  return origins.size === 1 ? [...origins][0] : '';
};

export const CUSTOM_ORIGIN = '__custom_coordinate_origin__';

// Which option the origin select shows: '' (none), a known origin, or custom.
export const originSelection = (origin, known = [], mode = '') => {
  if (mode === CUSTOM_ORIGIN) return CUSTOM_ORIGIN;
  const value = clean(origin);
  if (!value) return '';
  return known.includes(value) ? value : CUSTOM_ORIGIN;
};
