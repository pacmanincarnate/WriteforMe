/**
 * @module views/lore/LoreView
 * The World page: where people, places and things stand, the facts the story keeps to, and the ways
 * to bring facts in. The forms are in `useCanonEditors`.
 */

import {
    EditorialSubNav,
    Globe,
    LoreCard,
    Plus,
    Search,
    Upload,
    type EditorialSubNavProps,
    type LoreEntryItem
} from '@/components';
import { VIEW_LABELS } from '@/config';
import { cloneUnifiedMemory, storyMemoryOf } from '@/domain/memory';
import type { CanonEntry, UnifiedStoryMemory } from '@/types';
import { StoryNow } from './StoryNow';
import { WorldBuilderPanel, type WorldBuilderPanelProps } from './WorldBuilderPanel';

export interface LoreItemRecord extends LoreEntryItem {
    related_to?: string[];
    description?: string;
    [key: string]: unknown;
}

export interface LoreStory {
    acts?: unknown[];
    lore?: LoreItemRecord[];
    memory?: UnifiedStoryMemory;
    cast?: unknown[];
    sequences?: Array<{ number?: number }>;
    [key: string]: unknown;
}

const IMPORT_ACCEPT = '.txt,.md,.markdown,.docx,.pdf,.epub,.json,.csv,.lorebook,.png,.charx';
const SECONDARY =
    'text-xs bg-surface hover:bg-wash border border-edge-strong text-ink-700 font-semibold px-3.5 py-2.5 min-h-11 md:min-h-0 rounded-xl flex items-center gap-1.5 transition-colors disabled:opacity-50';
const PAGE_STEP =
    'px-2.5 py-1 min-h-11 md:min-h-0 rounded-lg bg-surface border border-edge-strong text-ink-700 hover:bg-wash disabled:opacity-40 font-semibold';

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
    filteredLore: LoreItemRecord[];
    paginatedLore: LoreItemRecord[];
    totalLorePages: number;
    isDraggingLoreTab: boolean;
    setIsDraggingLoreTab: (dragging: boolean) => void;
    ragStatus: string;
    handlePostGenLoreImport: (files: File[]) => void | Promise<void>;
    buildWorld?: WorldBuilderPanelProps['buildWorld'];
    addFact: () => void;
    editFact: (fact: Partial<CanonEntry>) => void;
    showToast: (msg: string, type?: string) => void;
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
    filteredLore,
    paginatedLore,
    totalLorePages,
    isDraggingLoreTab,
    setIsDraggingLoreTab,
    ragStatus,
    handlePostGenLoreImport,
    buildWorld,
    addFact,
    editFact,
    showToast
}: LoreViewProps) {
    const memory = storyMemoryOf(story);
    const hasFacts = memory.canon_entries.some((entry) => entry.status === 'active');
    const isFiling = ragStatus === 'indexing';
    const countLine =
        filteredLore.length === 0
            ? 'No facts match'
            : filteredLore.length === 1
              ? '1 fact'
              : `${filteredLore.length} facts`;
    const chooseFiles = () => document.getElementById('postGenLoreFileInput')?.click();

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
                isDraggingLoreTab ? 'ring-2 ring-gold/40 p-2' : ''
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
                className={`bg-surface p-6 sm:p-7 rounded-2xl border transition-all shadow-sm flex flex-wrap justify-between items-center gap-4 ${
                    isDraggingLoreTab ? 'border-dashed border-2 border-gold' : 'border-edge'
                }`}
            >
                <h2 className="text-2xl font-bold font-serif text-ink-900 flex items-center gap-2.5 tracking-tight">
                    <Globe className="text-gold-ink" size={22} /> {VIEW_LABELS.lore}
                </h2>
                <div className="flex items-center gap-2 flex-wrap">
                    <input
                        type="file"
                        id="postGenLoreFileInput"
                        accept={IMPORT_ACCEPT}
                        multiple
                        className="hidden"
                        onChange={(e) => {
                            if (e.target.files?.length) {
                                handlePostGenLoreImport(Array.from(e.target.files));
                                e.target.value = '';
                            }
                        }}
                    />
                    {hasFacts && (
                        <>
                            <button
                                type="button"
                                onClick={chooseFiles}
                                disabled={isFiling}
                                className={SECONDARY}
                            >
                                <Upload size={14} /> Import
                            </button>
                            <button type="button" onClick={addFact} className={SECONDARY}>
                                <Plus size={14} /> Add fact
                            </button>
                        </>
                    )}
                </div>
            </div>

            <StoryNow
                memory={memory}
                isInspectorMode={isInspectorMode}
                changeMemory={(edit) =>
                    setStory((prev) => {
                        const next = cloneUnifiedMemory(storyMemoryOf(prev));
                        edit(next);
                        return { ...prev, memory: next };
                    })
                }
            />

            {!hasFacts ? (
                <div className="text-center py-14 border border-dashed border-edge-strong rounded-2xl bg-surface p-8 space-y-4 shadow-sm">
                    <Globe size={28} className="mx-auto text-gold-ink" />
                    <h3 className="text-lg font-bold font-serif text-ink-900">
                        No facts about the world yet
                    </h3>
                    <div className="flex flex-wrap justify-center gap-2">
                        <button
                            type="button"
                            onClick={chooseFiles}
                            disabled={isFiling}
                            className="text-xs bg-btn hover:bg-btn-hover text-btn-ink font-bold px-5 py-2.5 min-h-11 md:min-h-0 rounded-xl inline-flex items-center gap-2 transition-all shadow-sm disabled:opacity-50"
                        >
                            <Upload size={14} /> Import a document or lorebook
                        </button>
                        <button type="button" onClick={addFact} className={SECONDARY}>
                            <Plus size={14} /> Add fact
                        </button>
                    </div>
                </div>
            ) : (
                <div className="space-y-4">
                    <div className="flex flex-wrap justify-between items-center gap-3">
                        <div className="relative w-full sm:w-80">
                            <input
                                type="search"
                                value={loreSearch}
                                onChange={(e) => setLoreSearch(e.target.value)}
                                aria-label="Search facts"
                                placeholder="Search facts"
                                className="w-full bg-surface border border-edge-strong rounded-lg pl-8 pr-3 py-2 min-h-11 md:min-h-0 text-xs text-ink-900 focus:border-gold outline-none"
                            />
                            <Search
                                size={13}
                                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none"
                            />
                        </div>
                        <div className="flex items-center gap-3 text-xs tabular-nums text-ink-500">
                            <span role="status">{isFiling ? 'Filing…' : countLine}</span>
                            {totalLorePages > 1 && (
                                <span className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        disabled={lorePage <= 1}
                                        onClick={() => setLorePage((p) => Math.max(1, p - 1))}
                                        className={PAGE_STEP}
                                    >
                                        Previous
                                    </button>
                                    <span className="text-ink-700 px-1">
                                        {lorePage} of {totalLorePages}
                                    </span>
                                    <button
                                        type="button"
                                        disabled={lorePage >= totalLorePages}
                                        onClick={() => setLorePage((p) => Math.min(totalLorePages, p + 1))}
                                        className={PAGE_STEP}
                                    >
                                        Next
                                    </button>
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="grid lg:grid-cols-2 gap-4">
                        {paginatedLore.map((entry, index) => (
                            <LoreCard
                                key={entry.id || `${entry.topic}-${index}`}
                                lore={entry}
                                onEdit={() => editFact(entry)}
                            />
                        ))}
                    </div>
                </div>
            )}
            {buildWorld && <WorldBuilderPanel buildWorld={buildWorld} showToast={showToast} />}
        </div>
    );
}
