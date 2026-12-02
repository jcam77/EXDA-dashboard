import { describe, expect, it } from 'vitest';
import { campaignWindow, dayNumber, filterCounts, hasRequiredMetadata, runMatchesFilter, runsOutsideWindow } from '../src/utils/planView';

const run = (name, plannedDate, extra = {}) => ({ id: name, name, ...extra, meta: { plannedDate, ...(extra.meta || {}) } });

describe('campaign window of the schedule (9a)', () => {
  it('uses Start and Deadline from Project Description', () => {
    const window = campaignWindow({ startDate: '2026-12-01', deadline: '2026-12-05' });
    expect(window.end - window.start).toBe(4);
    expect(window.startRaw).toBe('2026-12-01');
    expect(campaignWindow({ startDate: '', deadline: '2026-12-05' })).toBeNull();
    // A deadline before the start is ignored (no end), never swapped.
    expect(campaignWindow({ startDate: '2026-12-05', deadline: '2026-12-01' }).end).toBeNull();
  });

  it('finds the runs dated outside the campaign; undated runs stay in', () => {
    const runs = [run('A', '2025-06-10'), run('B', '2026-12-02'), run('C', ''), run('D', '2026-12-09')];
    const window = campaignWindow({ startDate: '2026-12-01', deadline: '2026-12-05' });
    expect(runsOutsideWindow(runs, window).map((r) => r.name)).toEqual(['A', 'D']);
    // Start only: everything from the start on is inside.
    expect(runsOutsideWindow(runs, campaignWindow({ startDate: '2026-12-01' })).map((r) => r.name)).toEqual(['A']);
    expect(runsOutsideWindow(runs, null)).toEqual([]);
    expect(dayNumber('2026-13-01')).toBeNull();
    expect(dayNumber('2026-02-30')).toBeNull();
    expect(dayNumber('1 Dec')).toBeNull();
  });
});

describe('run filters (9b)', () => {
  const complete = { h2: '16', ignition: 'Back Wall', vent: 'Thin film', dataFiles: ['R/DAQ-1/a.tpc5'] };
  const runs = [
    run('done', '', { done: true, meta: complete }),
    run('open-complete', '', { meta: complete }),
    run('open-missing', '', { meta: { h2: '16' } }),
    run('error', '', { done: true, meta: { ...complete, hasError: true } }),
    run('canceled', '', { meta: { ...complete, isCanceled: true } }),
    run('prep', '', { meta: { isPreparation: true } }),
  ];

  it('open = not done and not canceled', () => {
    expect(runs.filter((r) => runMatchesFilter(r, 'open')).map((r) => r.name)).toEqual(['open-complete', 'open-missing', 'prep']);
  });

  it('errors and missing metadata', () => {
    expect(runs.filter((r) => runMatchesFilter(r, 'errors')).map((r) => r.name)).toEqual(['error']);
    expect(runs.filter((r) => runMatchesFilter(r, 'missing')).map((r) => r.name)).toEqual(['open-missing']);
    expect(hasRequiredMetadata(runs[5])).toBe(true); // preparation runs need nothing
  });

  it('counts every filter', () => {
    expect(filterCounts(runs)).toEqual({ all: 6, open: 3, errors: 1, missing: 1 });
  });
});
