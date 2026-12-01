import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronRight, GripVertical, Plus, Trash2, Users } from 'lucide-react';
import TagInput from './TagInput';
import {
  daysBadge, duplicateNames, markAllPresent, memberDays, moveMember, newMember, shortDay, toggleDay,
} from '../utils/projectTeam';

const INPUT = 'w-full rounded-md border border-sidebar-border bg-input px-3 py-2 text-sm text-foreground outline-none focus:border-primary/60 disabled:opacity-60';
const ICON_BUTTON = 'rounded p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent';
const FIELD_LABEL = 'text-[11px] font-bold uppercase text-muted-foreground';

const DAY_STYLE = {
  present: { mark: '✓', label: 'there', className: 'border-primary/40 bg-primary/10 text-primary' },
  absent: { mark: '–', label: 'not there', className: 'border-border bg-transparent text-muted-foreground' },
  unconfirmed: { mark: '?', label: 'not confirmed', className: 'border-warning/50 bg-warning/10 text-warning' },
};

const foldKey = (projectPath) => `exda-team-open:${projectPath || ''}`;

const readOpen = (projectPath) => {
  try {
    const saved = JSON.parse(localStorage.getItem(foldKey(projectPath)) || '[]');
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
};

const datesHint = (source) => {
  if (source === 'none') return 'Set a Start and Deadline above, or Schedule Dates on the runs in the Plan, to record the days on site.';
  if (source === 'range-too-long') return 'Start to Deadline is longer than 62 days, so only the Start date and the runs\' Schedule Dates are listed.';
  if (source === 'runs') return 'Set a Deadline above to list every campaign day, not only the days with runs.';
  return '';
};

// The project team: members (folded rows with name and roles), their days on
// site, and notes for role changes. `onChange(updater)` gets the current team.
const ProjectTeam = ({
  team, onChange, dates = [], datesSource = 'none', roleOptions = [], disabled = false, projectPath = '',
}) => {
  const members = team?.members || [];
  const [open, setOpen] = useState(() => readOpen(projectPath));
  const [armed, setArmed] = useState(null);      // member id whose grip is pressed (drag allowed)
  const [dragging, setDragging] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [focusId, setFocusId] = useState(null);  // newly added member: focus its name
  const nameRefs = useRef({});

  useEffect(() => { setOpen(readOpen(projectPath)); }, [projectPath]);
  useEffect(() => {
    try {
      localStorage.setItem(foldKey(projectPath), JSON.stringify([...open]));
    } catch {
      // Storage full or blocked: folding still works for this visit.
    }
  }, [open, projectPath]);
  useEffect(() => {
    if (focusId && nameRefs.current[focusId]) {
      nameRefs.current[focusId].focus();
      setFocusId(null);
    }
  }, [focusId, team]);

  const update = (change) => onChange((current) => {
    const base = current || { members: [], notes: '' };
    return change({ members: [...(base.members || [])], notes: base.notes || '' });
  });
  const updateMember = (id, change) => update((next) => ({
    ...next, members: next.members.map((item) => (item.id === id ? change(item) : item)),
  }));
  const move = (from, to) => update((next) => ({ ...next, members: moveMember(next.members, from, to) }));
  const toggleOpen = (id) => setOpen((previous) => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const addMember = () => {
    const created = newMember(members, dates);
    update((next) => ({ ...next, members: [...next.members, created] }));
    setOpen((previous) => new Set(previous).add(created.id));
    setFocusId(created.id);
  };

  const removeMember = (id) => update((next) => ({ ...next, members: next.members.filter((item) => item.id !== id) }));

  const onDrop = (targetId) => {
    const from = members.findIndex((item) => item.id === dragging);
    const to = members.findIndex((item) => item.id === targetId);
    if (from >= 0 && to >= 0) move(from, to);
    setDragging(null);
    setDropTarget(null);
    setArmed(null);
  };

  const duplicates = duplicateNames(team);
  const hint = datesHint(datesSource);

  return (
    <section aria-label="Project team" className="rounded-xl border border-sidebar-border bg-card/60 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-primary">
          <Users size={18} /> Project Team
          <span className="font-semibold text-muted-foreground">({members.length})</span>
        </div>
        <button
          type="button"
          onClick={addMember}
          disabled={disabled}
          className="inline-flex items-center gap-1 rounded border border-sidebar-border bg-muted/30 px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/60 disabled:opacity-50"
        >
          <Plus size={12} /> Add member
        </button>
      </div>
      <p className="mb-3 text-[11px] text-muted-foreground">
        Who took part, their roles and the days they were on site. Drag a row by its handle, or use the arrows, to change the order.
      </p>

      {duplicates.length > 0 && (
        <p className="mb-3 rounded border border-warning/40 bg-warning/10 px-2 py-1 text-[11px] text-warning">
          Listed more than once: {duplicates.join(', ')}. Fine if these are different people.
        </p>
      )}

      {members.length === 0 ? (
        <p className="text-sm text-muted-foreground">No team members yet. Use Add member to list who takes part and their roles.</p>
      ) : (
        <ul className="space-y-2">
          {members.map((item, index) => {
            const isOpen = open.has(item.id);
            const badge = daysBadge(item, dates);
            const days = memberDays(item, dates);
            const displayName = item.name?.trim() || '';
            return (
              <li
                key={item.id}
                draggable={!disabled && armed === item.id}
                onDragStart={(event) => { setDragging(item.id); event.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(event) => { if (dragging) { event.preventDefault(); setDropTarget(item.id); } }}
                onDragLeave={() => setDropTarget((current) => (current === item.id ? null : current))}
                onDrop={(event) => { event.preventDefault(); onDrop(item.id); }}
                onDragEnd={() => { setDragging(null); setDropTarget(null); setArmed(null); }}
                className={`group rounded-lg border bg-background/40 transition-colors ${
                  dropTarget === item.id && dragging !== item.id ? 'border-primary/70' : 'border-sidebar-border'
                } ${dragging === item.id ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center gap-1.5 px-2 py-1.5">
                  {!disabled && (
                    <span
                      onMouseDown={() => setArmed(item.id)}
                      onMouseUp={() => setArmed(null)}
                      title="Drag to change the order"
                      aria-hidden="true"
                      className="cursor-grab text-muted-foreground active:cursor-grabbing"
                    >
                      <GripVertical size={14} />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleOpen(item.id)}
                    aria-expanded={isOpen}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded py-0.5 text-left"
                  >
                    <ChevronRight size={14} className={`shrink-0 text-muted-foreground transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                    <span className={`shrink-0 text-sm ${displayName ? 'font-semibold text-foreground' : 'italic text-muted-foreground'}`}>
                      {displayName || 'New member'}
                    </span>
                    <span className="flex min-w-0 flex-wrap gap-1">
                      {(item.roles || []).map((role) => (
                        <span key={role} className="rounded border border-primary/30 bg-primary/10 px-1.5 py-px text-[11px] font-medium text-primary">
                          {role}
                        </span>
                      ))}
                    </span>
                  </button>
                  {badge && (
                    <span className={`shrink-0 rounded-full border px-2 py-px text-[11px] ${
                      badge.tone === 'warning' ? 'border-warning/50 text-warning' : 'border-sidebar-border text-muted-foreground'
                    }`}
                    >
                      {badge.text}
                    </span>
                  )}
                  {!disabled && (
                    <span className="flex shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <button type="button" className={ICON_BUTTON} disabled={index === 0} onClick={() => move(index, index - 1)}
                        title="Move up" aria-label={`Move ${displayName || 'member'} up`}><ArrowUp size={14} /></button>
                      <button type="button" className={ICON_BUTTON} disabled={index === members.length - 1} onClick={() => move(index, index + 1)}
                        title="Move down" aria-label={`Move ${displayName || 'member'} down`}><ArrowDown size={14} /></button>
                    </span>
                  )}
                </div>

                {isOpen && (
                  <div className="space-y-3 border-t border-sidebar-border px-3 pb-3 pt-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className={FIELD_LABEL}>Name</span>
                        <input
                          ref={(element) => { nameRefs.current[item.id] = element; }}
                          value={item.name || ''}
                          onChange={(event) => { const { value } = event.target; updateMember(item.id, (m) => ({ ...m, name: value })); }}
                          placeholder="Name (required)"
                          disabled={disabled}
                          className={`${INPUT} mt-1`}
                        />
                      </label>
                      <label className="block">
                        <span className={FIELD_LABEL}>Organisation</span>
                        <input
                          value={item.organisation || ''}
                          onChange={(event) => { const { value } = event.target; updateMember(item.id, (m) => ({ ...m, organisation: value })); }}
                          placeholder="e.g. university, institute or company"
                          disabled={disabled}
                          className={`${INPUT} mt-1`}
                        />
                      </label>
                    </div>

                    <div>
                      <span className={FIELD_LABEL}>Roles</span>
                      <div className="mt-1">
                        <TagInput
                          label={`Roles of ${displayName || 'new member'}`}
                          value={item.roles || []}
                          onChange={(roles) => updateMember(item.id, (m) => ({ ...m, roles }))}
                          suggestions={roleOptions}
                          placeholder="Pick a role or type your own"
                          disabled={disabled}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={FIELD_LABEL}>Days on site</span>
                        {!disabled && dates.length > 0 && days.present.length < dates.length && (
                          <button
                            type="button"
                            onClick={() => updateMember(item.id, (m) => markAllPresent(m, dates))}
                            className="rounded border border-sidebar-border px-2 py-0.5 text-[11px] font-semibold text-foreground hover:bg-muted/60"
                          >
                            Mark all present
                          </button>
                        )}
                      </div>
                      {dates.length === 0 && days.other.length === 0 ? (
                        <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>
                      ) : (
                        <>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {dates.map((date) => {
                              const state = item.days?.[date] === 'present' || item.days?.[date] === 'absent' ? item.days[date] : 'unconfirmed';
                              const style = DAY_STYLE[state];
                              return (
                                <button
                                  key={date}
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => updateMember(item.id, (m) => toggleDay(m, date))}
                                  title={`${shortDay(date)}: ${style.label}. Click to change.`}
                                  aria-label={`${shortDay(date)}: ${style.label}`}
                                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${style.className} disabled:cursor-default`}
                                >
                                  <span aria-hidden="true" className="font-bold">{style.mark}</span>
                                  {shortDay(date)}
                                </button>
                              );
                            })}
                            {days.other.map((date) => {
                              const style = DAY_STYLE[item.days[date]] || DAY_STYLE.unconfirmed;
                              return (
                                <button
                                  key={date}
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => updateMember(item.id, (m) => toggleDay(m, date))}
                                  title={`${shortDay(date)}: ${style.label}. No runs on this date any more; kept as recorded.`}
                                  aria-label={`${shortDay(date)}: ${style.label}, no runs on this date any more`}
                                  className="inline-flex items-center gap-1 rounded border border-dashed border-sidebar-border px-2 py-0.5 text-[11px] text-muted-foreground opacity-70"
                                >
                                  <span aria-hidden="true" className="font-bold">{style.mark}</span>
                                  {shortDay(date)}
                                </button>
                              );
                            })}
                          </div>
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            ✓ there · – not there · ? not confirmed. Click a day to change it.
                            {hint ? ` ${hint}` : ''}
                          </p>
                        </>
                      )}
                    </div>

                    <label className="block">
                      <span className={FIELD_LABEL}>Responsibilities</span>
                      <textarea
                        rows={2}
                        value={item.responsibilities || ''}
                        onChange={(event) => { const { value } = event.target; updateMember(item.id, (m) => ({ ...m, responsibilities: value })); }}
                        placeholder="What this person normally does, e.g. pressure DAQ, sign-off"
                        disabled={disabled}
                        className={`${INPUT} mt-1 resize-y`}
                      />
                    </label>

                    {!disabled && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => removeMember(item.id)}
                          className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-destructive/50 hover:text-destructive"
                        >
                          <Trash2 size={12} /> Remove member
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <label className="mt-4 block">
        <span className={FIELD_LABEL}>Team notes (role changes, visitors)</span>
        <textarea
          rows={3}
          value={team?.notes || ''}
          onChange={(event) => { const { value } = event.target; update((next) => ({ ...next, notes: value })); }}
          placeholder="e.g. 2026-07-02: A. Hansen absent; M. Larsen covered Safety officer."
          disabled={disabled}
          className={`${INPUT} mt-1 resize-y`}
        />
      </label>
    </section>
  );
};

export default ProjectTeam;
