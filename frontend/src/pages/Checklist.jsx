import React, { useState } from 'react';
import { AlertTriangle, Check, ChevronDown, ClipboardList, ListChecks, Pencil, UserCheck } from 'lucide-react';
import ProceduresPanel, { ProceduresBadge } from '../components/ProceduresPanel';
import ChecklistEditor from '../components/ChecklistEditor';
import CopyFromProject from '../components/CopyFromProject';
import EquipmentCard from '../components/EquipmentCard';
import PageHeader from '../components/PageHeader';
import ChecklistGroupIcon from '../components/ChecklistGroupIcon';
import UnifiedModal from '../components/UnifiedModal';
import { useProcedures } from '../hooks/useProcedures';
import { useChecklistDefinition } from '../hooks/useChecklistDefinition';
import { useAppDialog } from '../hooks/useAppDialog';
import { useStoredOpen } from '../hooks/useStoredOpen';
import { useEquipment } from '../hooks/useEquipment';
import { progress as equipmentProgress } from '../utils/equipment';
import { allIds, checklistProblem, cleanForSave, cloneChecklist, itemLabel, removedItems, withNewIds } from '../utils/checklistDefinition';

const SMALL_BUTTON = 'inline-flex items-center gap-1 rounded border border-sidebar-border bg-muted/30 px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/60 disabled:opacity-50';

const ChecklistPage = ({
    checklistState = {},
    setChecklistState = () => {},
    apiBaseUrl = '',
    projectPath = '',
    readOnly = false,
}) => {
    const procedures = useProcedures(apiBaseUrl, projectPath);
    // Cards of this tab fold to their title line; open by default, remembered per project.
    const [proceduresOpen, setProceduresOpenSaved] = useStoredOpen(`exda-procedures-open:${projectPath || ''}`);
    const [checksOpen, setChecksOpen] = useStoredOpen(`exda-safety-checks-open:${projectPath || ''}`);
    const [equipmentOpen, setEquipmentOpen] = useStoredOpen(`exda-equipment-open:${projectPath || ''}`);
    // Equipment & Setup list: shown as its own line in the progress card; never part of READY.
    const equipment = useEquipment(apiBaseUrl, projectPath);
    const scrollToEquipment = () => {
        setEquipmentOpen(true);
        setTimeout(() => {
            document.getElementById('equipment-setup')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 0);
    };

    const scrollToProcedures = () => {
        setProceduresOpenSaved(true);
        setTimeout(() => {
            document.getElementById('safety-procedures')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 0);
    };


    const toggleItem = (id) => {
        setChecklistState(prev => ({ ...prev, [id]: !prev[id] }));
    };

    const handleInputChange = (field, value) => {
        setChecklistState(prev => ({ ...prev, [field]: value }));
    };

    // Groups and checks of this project (Reports/checklist.json, or EXDA's
    // built-in checklist for older projects). Ticks are stored per item id.
    const definition = useChecklistDefinition(apiBaseUrl, projectPath);
    const checklistGroups = definition.checklist?.groups || [];
    const [editing, setEditing] = useState(false);
    // Safety checklist: a complete group folds to one line, an incomplete group
    // stays open. Clicking a group header overrides this for this visit only
    // (not remembered), so every test day starts with all open checks visible.
    const [manualFold, setManualFold] = useState({});
    const [draft, setDraft] = useState(null);
    const [editMessage, setEditMessage] = useState('');
    // Set when the draft was copied from another project: { name, groups, checks, builtin }.
    const [copiedFrom, setCopiedFrom] = useState(null);
    const { dialogModal, setDialogModal, showConfirm } = useAppDialog();

    const startEditing = () => {
        setChecksOpen(true);
        setDraft(cloneChecklist(definition.checklist));
        setEditMessage('');
        setEditing(true);
    };

    const cancelEditing = () => {
        setEditing(false);
        setDraft(null);
        setEditMessage('');
        setCopiedFrom(null);
    };

    // Load another project's checklist into the editor (new ids, so no ticks
    // carry over). Nothing is saved until Save checklist.
    const copyChecklistFrom = async (project) => {
        const res = await fetch(`${apiBaseUrl}/get_checklist?projectPath=${encodeURIComponent(project.path)}`);
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Could not read that checklist');
        const copied = withNewIds(data.checklist, allIds(definition.checklist));
        setDraft(copied);
        setEditMessage('');
        setCopiedFrom({
            name: project.name,
            groups: copied.groups.length,
            checks: copied.groups.reduce((sum, group) => sum + group.items.length, 0),
            builtin: data.source !== 'project',
        });
    };

    const confirmDeleteGroup = (group) => showConfirm({
        title: 'Delete this group?',
        content: `"${group.title || 'Untitled group'}" and its ${group.items.length} check(s) are removed when you save. Until then, Cancel undoes it.`,
        confirmLabel: 'Delete group',
    });

    const saveEditing = async () => {
        const problem = checklistProblem(draft);
        if (problem) {
            setEditMessage(problem);
            return;
        }
        const cleaned = cleanForSave(draft);
        const removed = removedItems(definition.checklist, cleaned);
        if (copiedFrom) {
            const current = (definition.checklist?.groups || []).reduce((sum, group) => sum + group.items.length, 0);
            const ok = await showConfirm({
                title: 'Replace this project\'s checklist?',
                content: `The current checklist (${current} checks) is replaced by the one copied from ${copiedFrom.name}, with your edits. The current version is kept in History/. Ticks of the current checks no longer count; the copied checks start unticked.`,
                confirmLabel: 'Replace checklist',
                confirmVariant: 'primary',
                type: 'warning',
            });
            if (!ok) return;
        } else if (removed.length) {
            const ok = await showConfirm({
                title: 'Save the checklist?',
                content: `${removed.length} check(s) will be removed: ${removed.map((item) => `"${item.text}"`).join(', ')}. Their ticks are kept in the project but no longer count.`,
                confirmLabel: 'Save checklist',
                confirmVariant: 'primary',
                type: 'warning',
            });
            if (!ok) return;
        }
        const result = await definition.save(cleaned);
        if (!result.ok) {
            setEditMessage(result.conflict
                ? `${result.error} Your changes are still here; Cancel and reload the project to see the other version.`
                : result.error);
            return;
        }
        cancelEditing();
    };

    const allItemIds = checklistGroups.flatMap(group => group.items.map(item => item.id));
    const totalItems = allItemIds.length;
    const completedItems = allItemIds.filter(id => checklistState[id]).length;
    const completionPercent = totalItems ? Math.round((completedItems / totalItems) * 100) : 0;
    const hasResponsible = Boolean((checklistState['resp_name'] || '').trim()) && Boolean((checklistState['inst_init'] || '').trim());
    const isAllChecked = completedItems === totalItems && totalItems > 0;
    const isReady = isAllChecked && checklistState['final_confirm'] && hasResponsible;
    // The editor always shows; otherwise the checks follow the fold state.
    const showChecks = editing || checksOpen;

    const setAllItems = (value) => {
        setChecklistState(prev => {
            const next = { ...prev };
            allItemIds.forEach(id => {
                next[id] = value;
            });
            return next;
        });
    };

    const setGroupItems = (items, value) => {
        setChecklistState(prev => {
            const next = { ...prev };
            items.forEach(item => {
                next[item.id] = value;
            });
            return next;
        });
    };

    return (
        <div className="flex flex-col h-full w-full animate-in fade-in duration-500 overflow-y-auto custom-scrollbar bg-background text-foreground">
            <PageHeader icon={ClipboardList} title="Pre-Experiment Checklist" subtitle="Safety and readiness checks to complete before each test.">
                <ProceduresBadge
                    count={procedures.documents.length}
                    missingSections={procedures.missingSections}
                    loading={procedures.loading}
                    onClick={scrollToProcedures}
                />
            </PageHeader>


            {/* Progress + sign-off */}
            <div className="mb-4 grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 rounded-xl border border-sidebar-border bg-card/60 p-5">
                    <div className="flex items-center justify-between gap-4">
                        <div>
                            <div className="text-[11px] uppercase tracking-widest text-muted-foreground font-bold">Checklist Progress</div>
                            <div className="mt-2 flex items-center gap-3">
                                <span className="text-2xl font-bold text-foreground">{completionPercent}%</span>
                                <span className="text-xs text-muted-foreground">{completedItems}/{totalItems} complete</span>
                                {isReady ? (
                                    <span className="ml-2 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest text-primary">
                                        Ready
                                    </span>
                                ) : (
                                    <span className="ml-2 rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest text-warning">
                                        Pending
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                onClick={() => setAllItems(true)}
                                className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-[11px] font-bold uppercase tracking-widest text-primary hover:border-primary/60 hover:bg-primary/20 transition"
                            >
                                Mark All
                            </button>
                            <button
                                type="button"
                                onClick={() => setAllItems(false)}
                                className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-[11px] font-bold uppercase tracking-widest text-muted-foreground hover:text-foreground hover:border-ring transition"
                            >
                                Reset All
                            </button>
                        </div>
                    </div>
                    <div className="mt-4 h-2 w-full rounded-full bg-muted/60 overflow-hidden">
                        <div
                            className="h-full rounded-full bg-primary transition-all"
                            style={{ width: `${completionPercent}%` }}
                        />
                    </div>
                    {!hasResponsible && (
                        <div className="mt-3 text-[11px] text-warning">
                            Add responsible name and initials to enable final sign-off.
                        </div>
                    )}
                    {equipment.equipment && equipmentProgress(equipment.equipment).items > 0 && (() => {
                        const counts = equipmentProgress(equipment.equipment);
                        const travel = Boolean(equipment.equipment.travelMode);
                        const bars = travel
                            ? [['Packed', counts.packed], ['On site', counts.onSite], ['Returned', counts.returned]]
                            : [['Checked', counts.ready]];
                        const pct = (n) => (counts.items ? Math.round((n / counts.items) * 100) : 0);
                        return (
                            <button
                                type="button"
                                onClick={scrollToEquipment}
                                title="Show the Equipment & Setup list (not part of READY)"
                                className="mt-4 block w-full rounded-lg text-left hover:bg-muted/30"
                            >
                                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                    <span className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Equipment &amp; Setup</span>
                                    <span className="text-[11px] text-muted-foreground">
                                        {bars.map(([label, n]) => `${label} ${n}/${counts.items}`).join(' · ')}
                                    </span>
                                </div>
                                <div className={`mt-1.5 grid gap-2 ${travel ? 'grid-cols-3' : 'grid-cols-1'}`}>
                                    {bars.map(([label, n]) => (
                                        <div key={label} className="h-1.5 w-full overflow-hidden rounded-full bg-muted/60" aria-label={`${label} ${n} of ${counts.items}`}>
                                            <div className="h-full rounded-full bg-info transition-all" style={{ width: `${pct(n)}%` }} />
                                        </div>
                                    ))}
                                </div>
                            </button>
                        );
                    })()}
                </div>

                {/* Responsible Sign-off */}
                <div className="bg-card/60 border border-sidebar-border rounded-xl p-5 flex flex-col gap-3">
                    <div className="flex items-center gap-2 text-muted-foreground">
                        <UserCheck size={18} className="text-primary" />
                        <span className="text-[11px] font-black uppercase tracking-widest">Responsible Sign-off</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                            type="text"
                            placeholder="Responsible Name"
                            className="w-full bg-background border border-border rounded-lg p-2 text-xs outline-none focus:border-ring"
                            value={checklistState['resp_name'] || ''}
                            onChange={(e) => handleInputChange('resp_name', e.target.value)}
                        />
                        <input
                            type="text"
                            placeholder="University / Institute Initials"
                            className="w-full bg-background border border-border rounded-lg p-2 text-xs outline-none focus:border-ring"
                            value={checklistState['inst_init'] || ''}
                            onChange={(e) => handleInputChange('inst_init', e.target.value)}
                        />
                    </div>
                    <div className="flex items-center gap-3">
                        <input
                            type="checkbox"
                            id="final-lock"
                            className="w-4 h-4 rounded border-border bg-background ![accent-color:hsl(var(--primary))]"
                            checked={checklistState['final_confirm'] || false}
                            onChange={() => toggleItem('final_confirm')}
                        />
                        <label htmlFor="final-lock" className="text-[11px] text-muted-foreground uppercase font-bold tracking-tighter">I confirm safety readiness</label>
                    </div>
                </div>
            </div>

            {/* Emergency reminder: general for every project; the project's own
                emergency actions are in its procedures (RAMS, SOPs) below. */}
            <div className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3">
                <span className="flex items-center gap-2 text-destructive">
                    <AlertTriangle size={18} />
                    <span className="text-xs font-bold uppercase tracking-wider">Emergency Action Cards</span>
                </span>
                <span className="text-sm text-warning italic">
                    Before each test, review the emergency action cards and safety procedures of this project with the team.
                </span>
                <button
                    type="button"
                    onClick={scrollToProcedures}
                    className="ml-auto inline-flex items-center gap-1 rounded border border-sidebar-border bg-muted/30 px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted/60"
                >
                    See Safety Procedures ↓
                </button>
            </div>

            {/* Checks: header with Edit, then the groups (or the editor) */}
            <div className={`flex flex-wrap items-center justify-between gap-3 ${showChecks ? 'mb-4 border-b border-border pb-3' : 'mb-8 rounded-xl border border-sidebar-border bg-card/60 p-4'}`}>
                <button
                    type="button"
                    onClick={() => !editing && setChecksOpen(!checksOpen)}
                    aria-expanded={showChecks}
                    title={editing ? undefined : (checksOpen ? 'Fold the safety checks' : 'Show the safety checks')}
                    className="flex items-center gap-3 rounded text-left"
                >
                    <ListChecks size={22} className="text-primary" />
                    <div>
                        <h2 className="text-lg font-bold tracking-tight uppercase">{editing ? 'Editing Safety Checks' : 'Safety Checks'}</h2>
                        <p className="text-[11px] text-muted-foreground">
                            {editing
                                ? 'Rename, add, move or remove groups and checks. Nothing is saved until you click Save checklist.'
                                : 'Tick each check before the test. Numbers follow the order of the list.'}
                            {!showChecks && totalItems > 0 && (
                                <span className={`ml-2 font-semibold ${completedItems === totalItems ? 'text-primary' : 'text-warning'}`}>
                                    {completedItems === totalItems ? `${completedItems}/${totalItems} ticked` : `${totalItems - completedItems} open`}
                                </span>
                            )}
                        </p>
                    </div>
                    {!editing && <ChevronDown size={16} className={`shrink-0 text-muted-foreground transition-transform ${checksOpen ? '' : '-rotate-90'}`} />}
                </button>
                <div className="flex items-center gap-2">
                    {editing ? (
                        <>
                            <CopyFromProject
                                apiBaseUrl={apiBaseUrl}
                                projectPath={projectPath}
                                label="Copy checklist from another project"
                                onPick={copyChecklistFrom}
                                disabled={definition.saving}
                            />
                            <button type="button" onClick={cancelEditing} className={SMALL_BUTTON} disabled={definition.saving}>Cancel</button>
                            <button type="button" onClick={saveEditing} disabled={definition.saving}
                                className="inline-flex items-center gap-1 rounded border border-primary/40 bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20 disabled:opacity-50">
                                {definition.saving ? 'Saving…' : 'Save checklist'}
                            </button>
                        </>
                    ) : (
                        <button type="button" onClick={startEditing} className={SMALL_BUTTON}
                            disabled={readOnly || !definition.checklist}
                            title={readOnly ? 'Read-only: this project is open for editing elsewhere' : 'Add, rename, move or remove groups and checks'}>
                            <Pencil size={12} /> Edit checklist
                        </button>
                    )}
                </div>
            </div>
            {editMessage && <div className="mb-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">{editMessage}</div>}
            {editing && copiedFrom && (
                <div className="mb-3 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-[12px] text-foreground">
                    Copied from <span className="font-semibold">{copiedFrom.name}</span>: {copiedFrom.groups} groups, {copiedFrom.checks} checks
                    {copiedFrom.builtin ? ' (that project uses the checklist EXDA had built in before checklists became editable)' : ''}.
                    {' '}Check and edit it for this project, then click Save checklist. Cancel keeps the current checklist.
                </div>
            )}
            {definition.loading && !definition.checklist && (
                <div className="mb-8 text-sm text-muted-foreground">Loading checklist…</div>
            )}
            {definition.error && (
                <div className="mb-8 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
                    {definition.error} The checklist file was left unchanged.
                </div>
            )}

            {editing && draft ? (
                <>
                    <ChecklistEditor draft={draft} setDraft={setDraft} confirmDeleteGroup={confirmDeleteGroup} />
                    <div className="mb-8 flex justify-end gap-2">
                        <button type="button" onClick={cancelEditing} className={SMALL_BUTTON} disabled={definition.saving}>Cancel</button>
                        <button type="button" onClick={saveEditing} disabled={definition.saving}
                            className="inline-flex items-center gap-1 rounded border border-primary/40 bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20 disabled:opacity-50">
                            {definition.saving ? 'Saving…' : 'Save checklist'}
                        </button>
                    </div>
                </>
            ) : showChecks && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
                {checklistGroups.map((group, gIdx) => {
                    const groupDone = group.items.filter(item => checklistState[item.id]).length;
                    const groupTotal = group.items.length;
                    const groupPercent = groupTotal ? Math.round((groupDone / groupTotal) * 100) : 0;
                    const groupComplete = groupDone === groupTotal && groupTotal > 0;
                    const groupOpenCount = groupTotal - groupDone;
                    const folded = manualFold[group.id] ?? groupComplete;

                    return (
                    <div key={group.id} className={`rounded-xl border border-sidebar-border bg-card/50 hover:border-primary/50 transition ${folded ? 'self-start px-5 py-3' : 'p-5'}`}>
                        <button
                            type="button"
                            onClick={() => setManualFold((prev) => ({ ...prev, [group.id]: !folded }))}
                            aria-expanded={!folded}
                            title={folded ? 'Show the checks in this group' : 'Fold this group'}
                            className={`flex w-full items-center gap-3 text-left ${folded ? 'mb-2' : 'mb-4'}`}
                        >
                            <ChecklistGroupIcon name={group.icon} />
                            <h2 className="text-sm font-black uppercase whitespace-nowrap">Group {gIdx + 1}:</h2>
                            <h2 className="min-w-0 truncate text-sm font-black" title={group.title}>{group.title}</h2>
                            {folded && !groupComplete && groupOpenCount > 0 && (
                                <span className="shrink-0 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[11px] font-bold text-warning">
                                    {groupOpenCount} open
                                </span>
                            )}
                            <span className={`ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest ${
                                groupComplete
                                    ? 'border-primary/30 bg-primary/10 text-primary'
                                    : 'border-border bg-muted/40 text-muted-foreground'
                            }`}>
                                {groupComplete && <Check size={11} />}
                                {groupDone}/{groupTotal}
                            </span>
                            <ChevronDown
                                size={16}
                                className={`shrink-0 text-muted-foreground transition-transform ${folded ? '-rotate-90' : ''}`}
                            />
                        </button>
                        <div className={`h-1.5 w-full rounded-full bg-muted/60 overflow-hidden ${folded ? '' : 'mb-3'}`}>
                            <div
                                className="h-full rounded-full bg-primary transition-all"
                                style={{ width: `${groupPercent}%` }}
                            />
                        </div>
                        {!folded && (<>
                        <div className="mb-3 flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setGroupItems(group.items, true)}
                                className="rounded-md border border-primary/30 bg-primary/10 px-2 py-1 text-[11px] font-bold uppercase tracking-widest text-primary hover:border-primary/60 hover:bg-primary/20 transition"
                            >
                                Mark Group
                            </button>
                            <button
                                type="button"
                                onClick={() => setGroupItems(group.items, false)}
                                className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-bold uppercase tracking-widest text-muted-foreground hover:text-foreground hover:border-ring transition"
                            >
                                Reset
                            </button>
                        </div>
                        <div className="space-y-1">
                            {group.items.length === 0 && (
                                <div className="px-3 py-2 text-xs italic text-muted-foreground">No checks yet.</div>
                            )}
                            {group.items.map((item, iIdx) => (
                                <label key={item.id} className="flex items-start gap-3 p-3 rounded-xl hover:bg-muted/60 cursor-pointer group transition-colors border border-transparent hover:border-border">
                                    <input 
                                        type="checkbox" 
                                        className="mt-1 w-4 h-4 rounded border-border bg-background ![accent-color:hsl(var(--primary))] focus:ring-primary"
                                        checked={checklistState[item.id] || false}
                                        onChange={() => toggleItem(item.id)}
                                    />
                                    <span className={`text-sm transition-all ${checklistState[item.id] ? 'text-foreground' : 'text-muted-foreground'}`}>
                                        {itemLabel(gIdx, iIdx)}: {item.text}
                                    </span>
                                </label>
                            ))}
                        </div>
                        </>)}
                    </div>
                    );
                })}
            </div>
            )}

            {/* Safety procedures from Procedures/ (RAMS, appendices, SOPs); the header badge scrolls here */}
            <ProceduresPanel
                apiBaseUrl={apiBaseUrl}
                projectPath={projectPath}
                procedures={procedures}
                open={proceduresOpen}
                onToggle={() => setProceduresOpenSaved(!proceduresOpen)}
            />
            <EquipmentCard
                apiBaseUrl={apiBaseUrl}
                projectPath={projectPath}
                readOnly={readOnly}
                showConfirm={showConfirm}
                data={equipment}
                cardOpen={equipmentOpen}
                setCardOpen={setEquipmentOpen}
            />
            <UnifiedModal modal={dialogModal} setModal={setDialogModal} />
        </div>
    );
};

export default ChecklistPage;
