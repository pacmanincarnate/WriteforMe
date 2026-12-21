/**
 * @module views/lore/LoreView
 * World & Archives view: unified `story.memory.canon_entries` browser with ID-based
 * editing/deletion, authority badges (`User Canon` vs `Prose-Derived`), document/lorebook
 * import, per-story vector sync, and collapsible Tracked Entities & World State overview.
 */

import {
    EditorialSubNav,
    Globe,
    LoreCard,
    Plus,
    RefreshCw,
    Search,
    Upload,
    type EditorialSubNavProps,
    type LoreActOption,
    type LoreEntryItem,
    type LoreSceneOption,
    type StudioFormField
} from '@/components';
import { VIEW_LABELS } from '@/config';
import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import {
    cloneUnifiedMemory,
    linkTextToEntityIds,
    migrateLegacyStoryToUnifiedMemory,
    type LegacyMigratableStory
} from '@/domain/memory';
import type { CanonEntry, UnifiedStoryMemory } from '@/types';
import { TrackedEntitiesOverview } from './TrackedEntitiesOverview';
import { WorldBuilderPanel, type WorldBuilderPanelProps } from './WorldBuilderPanel';

export interface LoreItemRecord extends LoreEntryItem {
    id?: string;
    related_to?: string[];
    description?: string;
    [key: string]: unknown;
}

export interface LoreStory {
    acts?: LoreActOption[];
    lore?: LoreItemRecord[];
    memory?: UnifiedStoryMemory;
    cast?: unknown[];
    sequences?: Array<{ number?: number }>;
    [key: string]: unknown;
}

export interface LoreOpenFormOptions {
    title: string;
    subtitle?: string;
    submitLabel?: string;
    cancelLabel?: string;
    fields: StudioFormField[];
    onSubmit?: (data: Record<string, string>) => void;
}

const LOREBOOK_ACCEPT = '.json,.lorebook,.png,.charx';

export interface LoreViewProps {
    view: string;
    setView: (viewId: string) => void;
    story: LoreStory;
    setStory: (updaterOrValue: LoreStory | ((prev: LoreStory) => LoreStory)) => void;
    isInspectorMode: boolean;
    selectedSequence: number | null;
    selectedScene: number | null;
    loreSearch: string;
    setLoreSearch: (query: string) => void;
    lorePage: number;
    setLorePage: (nextOrUpdater: number | ((prev: number) => number)) => void;
    lorePageSize: number;
    filteredLore: LoreItemRecord[];
    paginatedLore: LoreItemRecord[];
    totalLorePages: number;
    scenesByAct: Record<number, LoreSceneOption[]>;
    isDraggingLoreTab: boolean;
    setIsDraggingLoreTab: (dragging: boolean) => void;
    ragStatus: string;
    isRebuildingRag: boolean;
    rebuildRagIndex: () => void | Promise<void>;
    handlePostGenLoreImport: (files: File[]) => void | Promise<void>;
    handleLorebookImport?: (file: File) => void | Promise<void>;
    buildWorld?: WorldBuilderPanelProps['buildWorld'];
    syncStoryCanon?: (story: never, opts?: { clearStory?: boolean; compilePrimer?: boolean; forcePrimerWhenEmpty?: boolean }) => Promise<unknown>;
    handleDeleteLore: (idOrIndex: number | string) => void | Promise<void>;
    openEditModal: (title: string, currentVal: string, onSave: (val: string) => void) => void;
    openFormModal: (opts: LoreOpenFormOptions) => unknown;
    showToast: (msg: string, type?: string) => void;
}

function cloneMemory(prev: LoreStory): UnifiedStoryMemory {
    if (prev.memory?.version === 1) return cloneUnifiedMemory(prev.memory);
    return migrateLegacyStoryToUnifiedMemory({ ...prev } as LegacyMigratableStory);
}

export function LoreView({
    view,
    setView,
    story,
    setStory,
    isInspectorMode,
    selectedSequence,
    selectedScene,
    loreSearch,
    setLoreSearch,
    lorePage,
    setLorePage,
    lorePageSize,
    filteredLore,
    paginatedLore,
    totalLorePages,
    scenesByAct,
    isDraggingLoreTab,
    setIsDraggingLoreTab,
    ragStatus,
    isRebuildingRag,
    rebuildRagIndex,
    handlePostGenLoreImport,
    handleLorebookImport,
    buildWorld,
    syncStoryCanon,
    handleDeleteLore,
    openEditModal,
    openFormModal,
    showToast
}: LoreViewProps) {
    const activeMemory: UnifiedStoryMemory =
        story.memory?.version === 1
            ? story.memory
            : migrateLegacyStoryToUnifiedMemory({ ...story } as LegacyMigratableStory);
    const activeEntries = activeMemory.canon_entries.filter((c) => c.status === 'active');

    const mutateCanonById = (canonId: string, patch: Partial<CanonEntry>) => {
        let updated: LoreStory | null = null;
        setStory((prev) => {
            const nextMem = cloneMemory(prev);
            const idx = nextMem.canon_entries.findIndex((c) => c.id === canonId);
            if (idx === -1) return prev;
            nextMem.canon_entries[idx] = { ...nextMem.canon_entries[idx], ...patch };
            updated = { ...prev, memory: nextMem };
            return updated;
        });
        if (updated && syncStoryCanon) void syncStoryCanon(updated as never);
    };

    const handleAddFactClick = () => {
        openFormModal({
            title: 'Add World Canon Entry',
            subtitle: 'Record permanent world rules, history, factions, or setting facts.',
            submitLabel: 'Add Canon',
            fields: [
                {
                    key: 'topic',
                    label: 'Topic / Title',
                    placeholder: 'e.g. The Treaty of 1842, The Gilded Spire',
                    type: 'text',
                    required: true
                },
                {
                    key: 'category',
                    label: 'Category',
                    type: 'select',
                    defaultValue: 'general',
                    options: ['world_rule', 'system', 'faction', 'history', 'culture', 'geography', 'general']
                },
                {
                    key: 'detail',
                    label: 'Canonical Fact',
                    placeholder: 'Objective world fact, constraint, or history...',
                    type: 'textarea',
                    rows: 4,
                    required: true
                }
            ],
            onSubmit: (data) => {
                const topic = String(data.topic || '').trim();
                const statement = String(data.detail || '').trim();
                if (!topic || !statement) return;
                const entry: CanonEntry = {
                    id: `canon_ui_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                    topic,
                    statement,
                    entity_ids: [WORLD_SINGLETON_ID],
                    category: String(data.category || 'general'),
                    scope: 'global',
                    authority: 'user_canon',
                    salience: 0.85,
                    created_coord: '0.0',
                    valid_from_coord: '0.0',
                    parent_canon_id: null,
                    status: 'active'
                };
                let updated: LoreStory | null = null;
                setStory((prev) => {
                    const nextMem = cloneMemory(prev);
                    const linkedIds = linkTextToEntityIds(nextMem, `${topic} ${statement}`);
                    nextMem.canon_entries.push({ ...entry, entity_ids: linkedIds });
                    updated = { ...prev, memory: nextMem };
                    return updated;
                });
                if (updated && syncStoryCanon) void syncStoryCanon(updated as never, { compilePrimer: true, forcePrimerWhenEmpty: true });
                showToast(`Added canon entry "${topic}"`, 'success');
            }
        });
    };

    return (
        <div
            onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingLoreTab(true);
            }}
            onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingLoreTab(true);
            }}
            onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingLoreTab(false);
            }}
            onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingLoreTab(false);
                const files = Array.from(e.dataTransfer?.files || []);
                if (files.length) handlePostGenLoreImport(files);
            }}
            className={`max-w-7xl mx-auto space-y-6 animate-fade-in pb-24 transition-all rounded-2xl ${
                isDraggingLoreTab ? 'ring-2 ring-gold/40 bg-gold-tint/10 p-2' : ''
            }`}
        >
            <EditorialSubNav
                activeView={view}
                onSelectView={setView}
                story={story as EditorialSubNavProps['story']}
                isInspectorMode={isInspectorMode}
                selectedSequence={selectedSequence}
                selectedScene={selectedScene}
            />
            <div
                className={`bg-surface p-6 sm:p-7 rounded-2xl border transition-all shadow-sm flex flex-col xl:flex-row justify-between xl:items-center gap-4 ${
                    isDraggingLoreTab ? 'border-dashed border-2 border-gold bg-gold-tint/20' : 'border-edge'
                }`}
            >
                <div>
                    <h2 className="text-2xl font-bold font-serif text-ink-900 flex items-center gap-2.5 tracking-tight">
                        <Globe className="text-gold-ink" size={22} /> {VIEW_LABELS.lore}
                        {ragStatus === 'indexing' && (
                            <span className="text-xs font-mono bg-gold-tint border border-gold-edge text-gold-ink px-2.5 py-0.5 rounded-full animate-pulse">
                                Syncing...
                            </span>
                        )}
                    </h2>
                </div>
                <div className="flex items-center gap-2 flex-wrap xl:flex-nowrap">
                    <input
                        type="file"
                        id="postGenLoreFileInput"
                        accept=".txt,.md,.markdown,.docx,.pdf,.epub,.json,.csv"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                            if (e.target.files?.length) {
                                handlePostGenLoreImport(Array.from(e.target.files));
                                e.target.value = '';
                            }
                        }}
                    />
                    <button
                        onClick={() => document.getElementById('postGenLoreFileInput')?.click()}
                        disabled={ragStatus === 'indexing'}
                        className="text-xs bg-btn hover:bg-btn-hover text-btn-ink font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 transition-all shadow-sm disabled:opacity-50 active:scale-95 cursor-pointer"
                    >
                        <Upload size={14} /> Import Document
                    </button>
                    {handleLorebookImport && (
                        <>
                            <input
                                type="file"
                                id="lorebookFileInput"
                                accept={LOREBOOK_ACCEPT}
                                className="hidden"
                                onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (file) void handleLorebookImport(file);
                                }}
                            />
                            <button
                                onClick={() => document.getElementById('lorebookFileInput')?.click()}
                                disabled={ragStatus === 'indexing'}
                                className="text-xs bg-surface hover:bg-lift border border-edge-strong text-ink-700 font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 transition-all shadow-2xs disabled:opacity-50 cursor-pointer"
                            >
                                <Upload size={14} /> Import Lorebook
                            </button>
                        </>
                    )}
                    <button
                        onClick={handleAddFactClick}
                        disabled={ragStatus === 'indexing'}
                        className="text-xs bg-surface hover:bg-lift border border-edge-strong text-ink-700 font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
                    >
                        <Plus size={14} /> Add Fact
                    </button>
                    <button
                        onClick={rebuildRagIndex}
                        disabled={isRebuildingRag || ragStatus === 'indexing'}
                        className="text-xs bg-surface hover:bg-lift border border-edge-strong text-ink-700 font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-1.5 transition-all shadow-2xs disabled:opacity-50 cursor-pointer"
                    >
                        <RefreshCw size={12} className={isRebuildingRag ? 'animate-spin text-gold-ink' : ''} /> Rebuild RAG index
                    </button>
                </div>
            </div>

            {buildWorld && <WorldBuilderPanel buildWorld={buildWorld} showToast={showToast} />}
            <TrackedEntitiesOverview memory={activeMemory} />

            {activeEntries.length === 0 ? (
                <div className="text-center py-14 border border-dashed border-edge-strong rounded-2xl bg-surface p-8 space-y-4 shadow-sm">
                    <div className="w-14 h-14 rounded-2xl bg-gold-tint border border-gold-edge flex items-center justify-center mx-auto text-gold-ink">
                        <Globe size={28} />
                    </div>
                    <div className="space-y-1.5">
                        <h3 className="text-lg font-bold font-serif text-ink-900">No World Canon Yet</h3>
                        <p className="text-xs text-ink-500 max-w-md mx-auto leading-relaxed">
                            Import documents or add facts to build this story&apos;s searchable canon.
                        </p>
                    </div>
                    <button
                        onClick={() => document.getElementById('postGenLoreFileInput')?.click()}
                        className="text-xs bg-btn hover:bg-btn-hover text-btn-ink font-bold px-5 py-2.5 rounded-xl flex items-center gap-2 transition-all shadow-sm mx-auto active:scale-95 cursor-pointer"
                    >
                        <Upload size={14} /> Import Document
                    </button>
                </div>
            ) : (
                <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row justify-between items-center gap-3 bg-surface p-4 rounded-xl border border-edge shadow-2xs">
                        <div className="relative w-full sm:w-80">
                            <input
                                type="text"
                                value={loreSearch}
                                onChange={(e) => setLoreSearch(e.target.value)}
                                placeholder="Search canon"
                                className="w-full bg-inset border border-edge-strong rounded-lg pl-8 pr-3 py-1.5 text-xs text-ink-900 focus:border-gold outline-none font-mono"
                            />
                            <Search size={13} className="absolute left-2.5 top-2.5 text-ink-400" />
                        </div>
                        <div className="flex items-center gap-3 text-xs font-mono">
                            <span className="text-ink-500">
                                {filteredLore.length} entr{filteredLore.length === 1 ? 'y' : 'ies'}
                                {loreSearch ? ` matching "${loreSearch}"` : ''}
                            </span>
                            {totalLorePages > 1 && (
                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        disabled={lorePage <= 1}
                                        onClick={() => setLorePage((p) => Math.max(1, p - 1))}
                                        className="px-2.5 py-1 rounded bg-inset border border-edge hover:bg-wash disabled:opacity-40 cursor-pointer font-bold"
                                    >
                                        Prev
                                    </button>
                                    <span className="text-ink-700 px-1">
                                        {lorePage} / {totalLorePages}
                                    </span>
                                    <button
                                        type="button"
                                        disabled={lorePage >= totalLorePages}
                                        onClick={() => setLorePage((p) => Math.min(totalLorePages, p + 1))}
                                        className="px-2.5 py-1 rounded bg-inset border border-edge hover:bg-wash disabled:opacity-40 cursor-pointer font-bold"
                                    >
                                        Next
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="grid gap-4">
                        {paginatedLore.map((l, localIdx) => {
                            const globalIdx = (lorePage - 1) * lorePageSize + localIdx;
                            const actNum = l.valid_from_act || 1;
                            return (
                                <LoreCard
                                    key={l.id || `${l.topic}-${globalIdx}`}
                                    lore={l}
                                    index={globalIdx}
                                    acts={story.acts || []}
                                    scenesForAct={scenesByAct[actNum] || []}
                                    onUpdateAct={(_idx, newAct) => {
                                        if (l.id) mutateCanonById(l.id, { valid_from_coord: `${newAct}.1` });
                                    }}
                                    onUpdateScene={(_idx, newScene) => {
                                        if (l.id) mutateCanonById(l.id, { valid_from_coord: `${actNum}.${newScene}` });
                                    }}
                                    onEditTopic={(curTopic) => {
                                        openEditModal(`Canon Topic: ${curTopic || ''}`, curTopic || '', (val) => {
                                            if (l.id) mutateCanonById(l.id, { topic: val.trim() });
                                        });
                                    }}
                                    onEditDetail={(curDetail) => {
                                        openEditModal(`Canon Detail: ${l.topic || ''}`, curDetail, (val) => {
                                            if (l.id) mutateCanonById(l.id, { statement: val.trim() });
                                        });
                                    }}
                                    onDelete={handleDeleteLore}
                                    onDeleteById={(id) => void handleDeleteLore(id)}
                                />
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}
