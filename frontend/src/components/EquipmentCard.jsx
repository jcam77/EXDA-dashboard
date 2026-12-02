import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import ChecklistGroupIcon from './ChecklistGroupIcon';
import CopyFromProject from './CopyFromProject';
import { moveInArray, newId } from '../utils/checklistDefinition';
import {
  blankItem, cleanForSave, cloneList, copyFromOther, currentStep, groupProgress, ICON_CHOICES, itemDone, listProblem, progress,
  removedTickedItems, startingList, TRAVEL_TICKS, usedIds,
} from '../utils/equipment';

// Equipment & Setup: what to bring and set up for the campaign. Checked once
// per campaign or trip, so it is never reset with the safety checks and does
// not count for READY. Travel mode shows Packed / On site / Returned.

const BUTTON = 'inline-flex items-center gap-1 rounded border border-sidebar-border bg-muted/30 px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/60 disabled:opacity-50';
const PRIMARY = 'inline-flex items-center gap-1 rounded border border-primary/40 bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20 disabled:opacity-50';
const ICON_BUTTON = 'inline-flex h-7 w-7 items-center justify-center rounded border border-sidebar-border bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground disabled:opacity-30';
const INPUT = 'w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none focus:border-ring';
// Same tick boxes as the safety checks.
const CHECKBOX = 'mt-1 h-4 w-4 rounded border-border bg-background ![accent-color:hsl(var(--primary))] focus:ring-primary';

// data (useEquipment) and the open state come from the page, which also shows
// the list's progress in the Checklist Progress card.
const EquipmentCard = ({ apiBaseUrl, projectPath, readOnly = false, showConfirm, data, cardOpen, setCardOpen }) => {
  // Ticks show at once (pending) and are saved in order; quick clicks are queued, never lost.
  const [pending, setPending] = useState(null);
  const queued = useRef(null);
  const saving = useRef(false);
  const list = pending || data.equipment;
  const [draft, setDraft] = useState(null);       // non-null while editing
  const [copiedFrom, setCopiedFrom] = useState('');
  const [message, setMessage] = useState('');
  const [manualFold, setManualFold] = useState({});

  const editing = Boolean(draft);
  // A saved list without groups is shown like no list, so it can be started again.
  const hasGroups = Boolean(list?.groups?.length);
  const open = editing || cardOpen;
  const travel = Boolean(list?.travelMode);

  const startEditing = (next, fromName = '') => {
    setCardOpen(true);
    setDraft(next);
    setCopiedFrom(fromName);
    setMessage('');
  };
  const cancelEditing = () => { setDraft(null); setCopiedFrom(''); setMessage(''); };

  const copyFrom = async (project) => {
    const res = await fetch(`${apiBaseUrl}/get_equipment?projectPath=${encodeURIComponent(project.path)}`);
    const other = await res.json();
    if (!res.ok || !other.success) throw new Error(other.error || 'Could not read that equipment list');
    if (!other.equipment) throw new Error(`${project.name} has no equipment list yet.`);
    startEditing(copyFromOther(other.equipment, usedIds(list)), project.name);
  };

  const saveList = async (next, { quiet = false } = {}) => {
    const result = await data.save(next);
    if (!result.ok) {
      setMessage(result.conflict ? `${result.error} Reload the project to see the other version.` : result.error);
      return false;
    }
    if (!quiet) setMessage('');
    return true;
  };

  const saveEditing = async () => {
    const problem = listProblem(draft);
    if (problem) { setMessage(problem); return; }
    const cleaned = cleanForSave(draft);
    if (copiedFrom && list) {
      const ok = await showConfirm({
        title: 'Replace the equipment list?',
        content: `This project's list (${progress(list).items} items) is replaced by the one copied from ${copiedFrom}, with your edits. The current version is kept in History/. The copied items start unticked.`,
        confirmLabel: 'Replace list', confirmVariant: 'primary', type: 'warning',
      });
      if (!ok) return;
    } else {
      const removed = removedTickedItems(list, cleaned);
      if (removed.length) {
        const ok = await showConfirm({
          title: 'Remove ticked items?',
          content: `${removed.length} ticked item(s) will be removed: ${removed.map((item) => `"${item.text}"`).join(', ')}.`,
          confirmLabel: 'Save list', confirmVariant: 'primary', type: 'warning',
        });
        if (!ok) return;
      }
    }
    if (await saveList(cleaned)) cancelEditing();
  };

  const queueSave = async (next) => {
    queued.current = next;
    setPending(next);
    if (saving.current) return;
    saving.current = true;
    while (queued.current) {
      const toSave = queued.current;
      queued.current = null;
      if (!(await saveList(toSave, { quiet: true }))) {
        queued.current = null;
        setPending(null);
        saving.current = false;
        data.reload();
        return;
      }
    }
    saving.current = false;
    setPending(null);
  };

  const toggleTick = (groupId, itemId, key) => {
    if (readOnly) return;
    const next = cloneList(list);
    const item = next.groups.find((g) => g.id === groupId)?.items.find((i) => i.id === itemId);
    if (!item) return;
    item[key] = !item[key];
    queueSave(next);
  };

  const setTravelMode = (value) => {
    if (readOnly || !list) return;
    queueSave({ ...cloneList(list), travelMode: value });
  };

  // ---- editor helpers ----
  const updateGroups = (fn) => setDraft((prev) => ({ ...prev, groups: fn(prev.groups) }));
  const updateGroup = (gIdx, patch) => updateGroups((gs) => gs.map((g, i) => (i === gIdx ? { ...g, ...patch } : g)));
  const updateItems = (gIdx, fn) => updateGroups((gs) => gs.map((g, i) => (i === gIdx ? { ...g, items: fn(g.items) } : g)));
  const updateItem = (gIdx, iIdx, patch) => updateItems(gIdx, (items) => items.map((it, i) => (i === iIdx ? { ...it, ...patch } : it)));

  const counts = progress(list);
  const step = currentStep(list);
  const progressText = travel
    ? `Packed ${counts.packed}/${counts.items} · On site ${counts.onSite}/${counts.items} · Returned ${counts.returned}/${counts.items}`
    : `${counts.ready}/${counts.items} checked`;

  return (
    <section id="equipment-setup" aria-label="Equipment & Setup" className="mb-8 w-full scroll-mt-4 rounded-xl border border-sidebar-border bg-card/60 p-4">
      <div className={`flex flex-wrap items-center justify-between gap-3 ${open ? 'mb-4 border-b border-border pb-3' : ''}`}>
        <button
          type="button"
          onClick={() => !editing && setCardOpen(!cardOpen)}
          aria-expanded={open}
          title={editing ? undefined : (cardOpen ? 'Fold the equipment list' : 'Show the equipment list')}
          className="flex items-center gap-3 rounded text-left"
        >
          <Package size={22} className="text-primary" />
          <div>
            <h2 className="text-lg font-bold uppercase tracking-tight text-foreground">{editing ? 'Editing Equipment & Setup' : 'Equipment & Setup'}</h2>
            <p className="text-[11px] text-muted-foreground">
              What to bring and set up for this campaign. Checked once per campaign or trip; not reset with the safety checks.
              {!open && <span className="ml-2 font-semibold text-foreground">{hasGroups ? progressText : 'No list yet'}</span>}
            </p>
          </div>
          {!editing && <ChevronDown size={16} className={`shrink-0 text-muted-foreground transition-transform ${cardOpen ? '' : '-rotate-90'}`} />}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <CopyFromProject apiBaseUrl={apiBaseUrl} projectPath={projectPath} label="Copy from another project" onPick={copyFrom} disabled={data.saving} />
              <button type="button" onClick={cancelEditing} className={BUTTON} disabled={data.saving}>Cancel</button>
              <button type="button" onClick={saveEditing} className={PRIMARY} disabled={data.saving}>{data.saving ? 'Saving…' : 'Save list'}</button>
            </>
          ) : hasGroups && (
            <>
              {open && <span className="text-[11px] text-muted-foreground">{progressText}</span>}
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground" title="Show Packed / On site / Returned for each item">
                <input type="checkbox" checked={travel} disabled={readOnly} onChange={(e) => setTravelMode(e.target.checked)} />
                Travel mode
              </label>
              {!readOnly && (
                <button type="button" onClick={() => startEditing(cloneList(list))} className={BUTTON} disabled={Boolean(pending)}>
                  <Pencil size={12} /> Edit list
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {open && (<>
      {(message || data.error) && (
        <div className="mb-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">{message || data.error}</div>
      )}
      {editing && !data.equipment && !copiedFrom && (
        <div className="mb-3 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-[12px] text-foreground">
          New list: type what to bring in each group (item, quantity, note), then click <span className="font-semibold">Save list</span>.
          The tick boxes and the progress line appear after saving.
        </div>
      )}
      {editing && copiedFrom && (
        <div className="mb-3 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-[12px] text-foreground">
          Copied from <span className="font-semibold">{copiedFrom}</span> (items and quantities, no ticks). Adjust it for this campaign, then click Save list. Cancel keeps the current list.
        </div>
      )}
      {data.loading && !list && <p className="text-sm text-muted-foreground">Loading the equipment list…</p>}

      {!data.loading && !data.error && !hasGroups && !editing && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {list ? 'The equipment list is empty.' : 'This project has no equipment list yet.'} Nothing is saved until you click Save list.
          </p>
          {!readOnly && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => startEditing(startingList(data.standardGroups))} className={PRIMARY}>
                <Plus size={12} /> Start with the standard groups
              </button>
              <CopyFromProject apiBaseUrl={apiBaseUrl} projectPath={projectPath} label="Copy from another project" onPick={copyFrom} />
            </div>
          )}
        </div>
      )}

      {editing && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            {draft.groups.map((group, gIdx) => (
              <div key={group.id} className="rounded-xl border border-primary/30 bg-card/50 p-4">
                <div className="mb-3 flex items-center gap-2">
                  <ChecklistGroupIcon name={group.icon} size={20} />
                  <input className={`${INPUT} font-semibold`} value={group.title} maxLength={120} placeholder="Group name"
                    aria-label={`Name of group ${gIdx + 1}`} onChange={(e) => updateGroup(gIdx, { title: e.target.value })} />
                  <select className="rounded-lg border border-border bg-background px-1 py-1.5 text-[11px]" value={group.icon}
                    aria-label={`Icon of group ${gIdx + 1}`} onChange={(e) => updateGroup(gIdx, { icon: e.target.value })}>
                    {ICON_CHOICES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                  <button type="button" className={ICON_BUTTON} title="Move group up" disabled={gIdx === 0} onClick={() => updateGroups((gs) => moveInArray(gs, gIdx, -1))}><ArrowUp size={14} /></button>
                  <button type="button" className={ICON_BUTTON} title="Move group down" disabled={gIdx === draft.groups.length - 1} onClick={() => updateGroups((gs) => moveInArray(gs, gIdx, 1))}><ArrowDown size={14} /></button>
                  <button type="button" className={ICON_BUTTON} title="Delete group" onClick={() => updateGroups((gs) => gs.filter((_, i) => i !== gIdx))}><Trash2 size={14} /></button>
                </div>
                <div className="space-y-2">
                  {group.items.map((item, iIdx) => (
                    <div key={item.id} className="grid grid-cols-[minmax(0,3fr)_4.5rem_minmax(0,2fr)_auto_auto_auto] items-center gap-1.5">
                      <input className={INPUT} value={item.text} maxLength={200} placeholder="Item, e.g. BNC cable 5 m"
                        aria-label={`Item ${gIdx + 1}.${iIdx + 1}`} onChange={(e) => updateItem(gIdx, iIdx, { text: e.target.value })} />
                      <input className={INPUT} value={item.quantity} maxLength={30} placeholder="Qty"
                        aria-label={`Quantity of item ${gIdx + 1}.${iIdx + 1}`} onChange={(e) => updateItem(gIdx, iIdx, { quantity: e.target.value })} />
                      <input className={INPUT} value={item.note} maxLength={300} placeholder="Note"
                        aria-label={`Note of item ${gIdx + 1}.${iIdx + 1}`} onChange={(e) => updateItem(gIdx, iIdx, { note: e.target.value })} />
                      <button type="button" className={ICON_BUTTON} title="Move up" disabled={iIdx === 0} onClick={() => updateItems(gIdx, (items) => moveInArray(items, iIdx, -1))}><ArrowUp size={14} /></button>
                      <button type="button" className={ICON_BUTTON} title="Move down" disabled={iIdx === group.items.length - 1} onClick={() => updateItems(gIdx, (items) => moveInArray(items, iIdx, 1))}><ArrowDown size={14} /></button>
                      <button type="button" className={ICON_BUTTON} title="Delete item" onClick={() => updateItems(gIdx, (items) => items.filter((_, i) => i !== iIdx))}><Trash2 size={14} /></button>
                    </div>
                  ))}
                  <button type="button" className={BUTTON} onClick={() => updateItems(gIdx, (items) => [...items, blankItem(usedIds(draft))])}>
                    <Plus size={12} /> Add item
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={BUTTON} onClick={() => {
              const used = usedIds(draft);
              const id = newId('group', used);
              used.add(id);
              updateGroups((gs) => [...gs, { id, title: '', icon: 'package', items: [blankItem(used)] }]);
            }}>
              <Plus size={12} /> Add group
            </button>
            <p className="text-[11px] text-muted-foreground">
              Type the items, then click Save list: the tick boxes and the progress line appear after saving. Empty rows are left out.
            </p>
          </div>
        </div>
      )}

      {!editing && hasGroups && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {list.groups.map((group) => {
              const { done, label: stepLabel } = groupProgress(group, list);
              const complete = group.items.length > 0 && done === group.items.length;
              const folded = manualFold[group.id] ?? complete;
              return (
                <div key={group.id} className={`rounded-xl border border-sidebar-border bg-card/50 transition hover:border-primary/50 ${folded ? 'self-start px-5 py-3' : 'p-5'}`}>
                  <button type="button" aria-expanded={!folded}
                    title={folded ? 'Show the items in this group' : 'Fold this group'}
                    onClick={() => setManualFold((prev) => ({ ...prev, [group.id]: !folded }))}
                    className={`flex w-full items-center gap-3 text-left ${folded ? 'mb-2' : 'mb-4'}`}>
                    <ChecklistGroupIcon name={group.icon} />
                    <h3 className="min-w-0 truncate text-sm font-black" title={group.title}>{group.title}</h3>
                    <span className={`ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest ${
                      complete ? 'border-primary/30 bg-primary/10 text-primary' : 'border-border bg-muted/40 text-muted-foreground'
                    }`}>
                      {complete && <Check size={11} />}{stepLabel ? `${stepLabel} ` : ''}{done}/{group.items.length}
                    </span>
                    <ChevronDown size={16} className={`shrink-0 text-muted-foreground transition-transform ${folded ? '-rotate-90' : ''}`} />
                  </button>
                  <div className={`h-1.5 w-full overflow-hidden rounded-full bg-muted/60 ${folded ? '' : 'mb-3'}`}>
                    <div className="h-full rounded-full bg-info transition-all"
                      style={{ width: `${group.items.length ? Math.round((done / group.items.length) * 100) : 0}%` }} />
                  </div>
                  {!folded && (
                    <div className="space-y-1">
                      {group.items.length === 0 && <div className="px-3 py-2 text-xs italic text-muted-foreground">No items yet. Click Edit list to add some.</div>}
                      {travel && group.items.length > 0 && (
                        <div className="flex justify-end gap-1 px-3 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                          {TRAVEL_TICKS.map((tick) => (
                            <span key={tick.key} className={`w-20 whitespace-nowrap text-center ${tick.key === step.key ? 'text-primary' : ''}`}
                              title={tick.key === step.key ? 'The step of the trip the list is at now' : undefined}>{tick.label}</span>
                          ))}
                        </div>
                      )}
                      {group.items.map((item) => {
                        const isDone = itemDone(item, list);
                        const body = (
                          <div className="min-w-0 flex-1">
                            <span className={`text-sm transition-all ${isDone ? 'text-foreground' : 'text-muted-foreground'}`}>{item.text}</span>
                            {item.quantity && (
                              <span className="ml-2 rounded border border-sidebar-border px-1.5 py-px text-[11px] text-muted-foreground">× {item.quantity}</span>
                            )}
                            {item.note && <div className="text-[11px] text-muted-foreground">{item.note}</div>}
                          </div>
                        );
                        return travel ? (
                          <div key={item.id} className="flex items-start gap-1 rounded-xl border border-transparent p-3 transition-colors hover:border-border hover:bg-muted/60">
                            {body}
                            {TRAVEL_TICKS.map((tick) => (
                              <span key={tick.key} className="flex w-20 justify-center">
                                <input type="checkbox" className={CHECKBOX} checked={Boolean(item[tick.key])} disabled={readOnly}
                                  aria-label={`${tick.label}: ${item.text}`} onChange={() => toggleTick(group.id, item.id, tick.key)} />
                              </span>
                            ))}
                          </div>
                        ) : (
                          <label key={item.id} className="group flex cursor-pointer items-start gap-3 rounded-xl border border-transparent p-3 transition-colors hover:border-border hover:bg-muted/60">
                            <input type="checkbox" className={CHECKBOX} checked={Boolean(item.ready)} disabled={readOnly}
                              aria-label={`Checked: ${item.text}`} onChange={() => toggleTick(group.id, item.id, 'ready')} />
                            {body}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
      )}
      </>)}
    </section>
  );
};

export default EquipmentCard;
