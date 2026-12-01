import { describe, expect, it } from 'vitest';
import { CUSTOM_ORIGIN, originSelection, originsInUse, sharedOrigin } from '../src/utils/coordinateOrigins';
import { allIds, withNewIds } from '../src/utils/checklistDefinition';

describe('coordinate origins come from the project', () => {
  const a = 'Centre of the back wall, floor level';
  const b = 'Front left corner';

  it('lists the origins in use, most used first', () => {
    expect(originsInUse([{ coordinateOrigin: b }, { coordinateOrigin: a }, { coordinateOrigin: ` ${a} ` }, {}])).toEqual([a, b]);
    expect(originsInUse([])).toEqual([]);
  });

  it('a new record takes the origin its mapping shares, else nothing', () => {
    expect(sharedOrigin([{ coordinateOrigin: a }, { coordinateOrigin: a }, { coordinateOrigin: '' }])).toBe(a);
    expect(sharedOrigin([{ coordinateOrigin: a }, { coordinateOrigin: b }])).toBe('');
    expect(sharedOrigin([])).toBe('');
  });

  it('shows a known origin, the typing box for a new one, or nothing', () => {
    expect(originSelection(a, [a, b])).toBe(a);
    expect(originSelection('Something new', [a])).toBe(CUSTOM_ORIGIN);
    expect(originSelection('', [a])).toBe('');
    expect(originSelection(a, [a], CUSTOM_ORIGIN)).toBe(CUSTOM_ORIGIN);
  });
});

describe('copying another project\'s checklist', () => {
  it('gives every group and check a new id, keeping titles, texts and order', () => {
    const current = { groups: [{ id: 'g1', title: 'Mine', items: [{ id: 'vent', text: 'x' }] }] };
    const other = { groups: [{ id: 'g1', title: 'Hall', icon: 'warehouse', items: [{ id: 'vent', text: 'Fan off' }, { id: 'v7', text: 'Valve open' }] }] };
    const copied = withNewIds(other, allIds(current));
    expect(copied.groups[0].title).toBe('Hall');
    expect(copied.groups[0].icon).toBe('warehouse');
    expect(copied.groups[0].items.map((item) => item.text)).toEqual(['Fan off', 'Valve open']);
    const ids = [copied.groups[0].id, ...copied.groups[0].items.map((item) => item.id)];
    expect(new Set(ids).size).toBe(3);
    ids.forEach((id) => expect(allIds(current).has(id)).toBe(false));
  });
});
