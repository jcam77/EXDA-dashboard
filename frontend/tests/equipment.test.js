import { describe, expect, it } from 'vitest';
import {
  cleanForSave, copyFromOther, itemDone, listProblem, progress, removedTickedItems, startingList, usedIds,
} from '../src/utils/equipment';

const standard = [{ id: 'daq-sensors', title: 'DAQ & Sensors', icon: 'gauge' }, { id: 'tools', title: 'Tools', icon: 'wrench' }];

describe('equipment list helpers', () => {
  it('starts with the standard groups, one empty row each', () => {
    const list = startingList(standard);
    expect(list.groups.map((g) => g.title)).toEqual(['DAQ & Sensors', 'Tools']);
    expect(list.groups.every((g) => g.items.length === 1 && g.items[0].text === '')).toBe(true);
    expect(cleanForSave(list).groups.every((g) => g.items.length === 0)).toBe(true);
    expect(listProblem(list)).toBe('');
  });

  it('copies another list without its ticks and with new ids', () => {
    const other = { travelMode: true, groups: [{ id: 'g', title: 'Cables', icon: 'plug', items: [{ id: 'i', text: 'BNC', quantity: '4', note: 'spare', packed: true, ready: true }] }] };
    const copy = copyFromOther(other, new Set(['g', 'i']));
    const item = copy.groups[0].items[0];
    expect(item).toMatchObject({ text: 'BNC', quantity: '4', note: 'spare' });
    expect(item.packed || item.ready).toBeFalsy();
    expect(['g', 'i']).not.toContain(copy.groups[0].id);
    expect(copy.travelMode).toBe(true);
  });

  it('asks for names, counts progress and finds removed ticked items', () => {
    expect(listProblem({ groups: [{ title: '', items: [] }] })).toBe('Group 1 needs a name.');
    expect(listProblem({ groups: [{ title: 'G', items: [{ text: '', quantity: '2' }] }] })).toMatch(/needs a name/);
    const list = { groups: [{ id: 'g', title: 'G', items: [
      { id: 'a', text: 'A', ready: true }, { id: 'b', text: 'B', packed: true, onSite: true, returned: true },
    ] }] };
    expect(progress(list)).toEqual({ items: 2, ready: 1, packed: 1, onSite: 1, returned: 1 });
    expect(itemDone(list.groups[0].items[1], true)).toBe(true);
    expect(itemDone(list.groups[0].items[1], false)).toBe(false);
    const after = { groups: [{ id: 'g', title: 'G', items: [{ id: 'b', text: 'B' }] }] };
    expect(removedTickedItems(list, after).map((i) => i.id)).toEqual(['a']);
    expect(usedIds(list).has('b')).toBe(true);
  });
});
