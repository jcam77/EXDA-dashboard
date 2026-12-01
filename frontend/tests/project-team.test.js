import { describe, expect, it } from 'vitest';
import { cloneDescription, descriptionProblem } from '../src/utils/projectDescription';
import {
  campaignDates, daysBadge, duplicateNames, markAllPresent, memberDays, moveMember, newMember, roleSuggestions,
  shortDay, teamProblem, toggleDay,
} from '../src/utils/projectTeam';

const run = (plannedDate) => ({ meta: { plannedDate } });

describe('campaign dates', () => {
  it('lists every day from Start to Deadline, set-up day included', () => {
    const result = campaignDates([run('2026-07-01'), run('2026-06-30'), run('2026-07-03'), run(''), {}],
      { startDate: '2026-06-29', deadline: '2026-07-03' });
    expect(result).toEqual({
      dates: ['2026-06-29', '2026-06-30', '2026-07-01', '2026-07-02', '2026-07-03'], source: 'campaign',
    });
  });

  it('adds runs outside the window; without a Deadline uses the runs and the Start date', () => {
    expect(campaignDates([run('2026-07-06')], { startDate: '2026-06-29', deadline: '2026-06-30' }).dates)
      .toEqual(['2026-06-29', '2026-06-30', '2026-07-06']);
    expect(campaignDates([run('2026-07-01'), run('2026-06-30'), run('2026-07-01')], { startDate: '2026-06-29' }))
      .toEqual({ dates: ['2026-06-29', '2026-06-30', '2026-07-01'], source: 'runs' });
  });

  it('handles missing, reversed, long and invalid dates', () => {
    expect(campaignDates([], {})).toEqual({ dates: [], source: 'none' });
    expect(campaignDates([], { startDate: '2026-07-03', deadline: '2026-06-29' })).toEqual({ dates: ['2026-07-03'], source: 'runs' });
    expect(campaignDates([], { startDate: '2026-01-01', deadline: '2026-12-31' }))
      .toEqual({ dates: ['2026-01-01'], source: 'range-too-long' });
    expect(campaignDates([run('2026-02-30')], {}).source).toBe('none');
  });

  it('shows short dates with the weekday', () => {
    expect(shortDay('2026-06-29')).toBe('Mon 2026-06-29');
    expect(shortDay('2026-07-03')).toBe('Fri 2026-07-03');
  });
});

describe('days on site', () => {
  const dates = ['2026-06-29', '2026-06-30', '2026-07-01'];

  it('a new member is present on every current test date', () => {
    const member = newMember([], dates, () => 0.5);
    expect(member.days).toEqual({ '2026-06-29': 'present', '2026-06-30': 'present', '2026-07-01': 'present' });
    expect(member.id).toMatch(/^member-/);
    expect(daysBadge(member, dates)).toBeNull();
  });

  it('a new test date is not confirmed, never assumed', () => {
    const member = { days: { '2026-06-29': 'present', '2026-06-30': 'absent' } };
    const days = memberDays(member, [...dates, '2026-07-06']);
    expect(days.unconfirmed).toEqual(['2026-07-01', '2026-07-06']);
    expect(daysBadge(member, dates)).toEqual({ tone: 'warning', text: '1 date to confirm' });
  });

  it('counts the days present and keeps dates that are no longer test dates', () => {
    const member = { days: { '2026-06-29': 'present', '2026-06-30': 'absent', '2026-07-01': 'present', '2026-05-01': 'present' } };
    expect(daysBadge(member, dates)).toEqual({ tone: 'muted', text: '2 of 3 days' });
    expect(memberDays(member, dates).other).toEqual(['2026-05-01']);
  });

  it('a click switches present and absent; not confirmed becomes present', () => {
    const member = { days: { '2026-06-29': 'present' } };
    expect(toggleDay(member, '2026-06-29').days['2026-06-29']).toBe('absent');
    expect(toggleDay(toggleDay(member, '2026-06-29'), '2026-06-29').days['2026-06-29']).toBe('present');
    expect(toggleDay(member, '2026-07-01').days['2026-07-01']).toBe('present');
    expect(markAllPresent({ days: { '2026-06-30': 'absent', '2026-05-01': 'absent' } }, dates).days)
      .toEqual({ '2026-06-29': 'present', '2026-06-30': 'present', '2026-07-01': 'present', '2026-05-01': 'absent' });
  });
});

describe('team list', () => {
  it('moves members and ignores moves out of range', () => {
    const members = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(moveMember(members, 2, 0).map((m) => m.id)).toEqual(['c', 'a', 'b']);
    expect(moveMember(members, 0, 1).map((m) => m.id)).toEqual(['b', 'a', 'c']);
    expect(moveMember(members, 0, 5)).toBe(members);
  });

  it('a member needs a name; the same name twice is only a warning', () => {
    const team = { members: [{ id: 'a', name: 'A. Hansen' }, { id: 'b', name: ' a.  hansen ' }, { id: 'c', name: '' }] };
    expect(teamProblem(team)).toBe('Team member 3 needs a name.');
    expect(duplicateNames(team)).toEqual(['A. Hansen']);
    expect(descriptionProblem({ extra: [], team })).toBe('Team member 3 needs a name.');
    expect(descriptionProblem({ extra: [], team: { members: [{ id: 'a', name: 'X' }] } })).toBe('');
  });

  it('old descriptions without a team have no team problem', () => {
    expect(descriptionProblem(cloneDescription({ standard: {}, extra: [] }))).toBe('');
  });

  it('suggests standard roles first, then other projects\' roles, then this project\'s own', () => {
    const options = roleSuggestions(
      ['Test lead', 'First aider'],
      [{ value: 'test lead', count: 3 }, { value: 'Hot-wire vent operator', count: 1 }],
      [{ roles: ['Visitor', 'First aider'] }],
    );
    expect(options).toEqual([
      { value: 'test lead', count: 3, note: 'standard' },
      { value: 'First aider', count: 0, note: 'standard' },
      { value: 'Hot-wire vent operator', count: 1, note: '' },
      { value: 'Visitor', count: 0, note: 'this project' },
    ]);
  });
});
