// Helpers for the Equipment & Setup list (see backend/modules/equipment.py).
import { newId } from './checklistDefinition';

export const TRAVEL_TICKS = [
  { key: 'packed', label: 'Packed', short: 'P' },
  { key: 'onSite', label: 'On site', short: 'S' },
  { key: 'returned', label: 'Returned', short: 'R' },
];
const ALL_TICKS = ['ready', 'packed', 'onSite', 'returned'];

export const ICON_CHOICES = [
  ['gauge', 'Gauge'], ['plug', 'Plug'], ['camera', 'Camera'], ['flask', 'Flask'], ['zap', 'Spark'],
  ['wrench', 'Tools'], ['hard-drive', 'Drive'], ['package', 'Box'], ['list-checks', 'List'],
];

const clean = (value) => String(value || '').trim();

export const usedIds = (list) => {
  const ids = new Set();
  (list?.groups || []).forEach((group) => {
    ids.add(group.id);
    (group.items || []).forEach((item) => ids.add(item.id));
  });
  return ids;
};

export const blankItem = (used) => ({ id: newId('item', used), text: '', quantity: '', note: '' });

// A deep copy for editing.
export const cloneList = (list) => JSON.parse(JSON.stringify(list || { travelMode: false, groups: [] }));

// The starting groups, each with one empty row to type into.
export const startingList = (standardGroups = []) => {
  const used = new Set();
  return {
    travelMode: false,
    groups: standardGroups.map((group) => {
      used.add(group.id);
      const item = blankItem(used);
      used.add(item.id);
      return { id: group.id, title: group.title, icon: group.icon, items: [item] };
    }),
  };
};

// Another project's list with new ids and no ticks (they belong to that campaign).
export const copyFromOther = (other, taken = new Set(), random = Math.random) => {
  const used = new Set(taken);
  const fresh = (prefix) => {
    const id = newId(prefix, used, random);
    used.add(id);
    return id;
  };
  return {
    travelMode: Boolean(other?.travelMode),
    groups: (other?.groups || []).map((group) => ({
      id: fresh('group'),
      title: group.title,
      icon: group.icon,
      items: (group.items || []).map((item) => ({
        id: fresh('item'), text: item.text, quantity: item.quantity || '', note: item.note || '',
      })),
    })),
  };
};

// Rows left completely empty are dropped; ticks are kept for existing items.
export const cleanForSave = (list) => ({
  travelMode: Boolean(list?.travelMode),
  groups: (list?.groups || []).map((group) => ({
    id: group.id,
    title: clean(group.title),
    icon: group.icon,
    items: (group.items || [])
      .filter((item) => clean(item.text) || clean(item.quantity) || clean(item.note))
      .map((item) => ({
        id: item.id,
        text: clean(item.text),
        quantity: clean(item.quantity),
        note: clean(item.note),
        ...Object.fromEntries(ALL_TICKS.map((tick) => [tick, Boolean(item[tick])])),
      })),
  })),
});

// What the backend would refuse, as a readable message ('' when fine).
export const listProblem = (list) => {
  const cleaned = cleanForSave(list);
  for (const [gIdx, group] of cleaned.groups.entries()) {
    if (!group.title) return `Group ${gIdx + 1} needs a name.`;
    const missing = group.items.findIndex((item) => !item.text);
    if (missing >= 0) return `Item ${gIdx + 1}.${missing + 1} in "${group.title}" needs a name (it has a quantity or note).`;
  }
  return '';
};

// Is an item done in the current mode?
export const itemDone = (item, travelMode) => (travelMode
  ? TRAVEL_TICKS.every(({ key }) => item[key])
  : Boolean(item.ready));

export const progress = (list) => {
  const items = (list?.groups || []).flatMap((group) => group.items || []);
  const count = (key) => items.filter((item) => item[key]).length;
  return { items: items.length, ready: count('ready'), packed: count('packed'), onSite: count('onSite'), returned: count('returned') };
};

// Items whose ticks would be lost when the edited list is saved.
export const removedTickedItems = (before, after) => {
  const kept = usedIds(after);
  return (before?.groups || []).flatMap((group) => group.items || [])
    .filter((item) => !kept.has(item.id) && ALL_TICKS.some((tick) => item[tick]));
};
