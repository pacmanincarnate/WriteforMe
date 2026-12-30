/**
 * @module views/inspector/InspectorView
 * The Memory page: asks the story's facts a question, the way the writer's own look-ups do, and
 * shows the short account of the world that goes with every scene.
 */

import {
    EditorialSubNav,
    FoldedSection,
    Loader2,
    LoreCard,
    Search,
    type EditorialSubNavProps,
    type LoreEntryItem
} from '@/components';
import { VIEW_LABELS } from '@/config';
import type { CanonEntry } from '@/types';
import { parseMarkdown } from '@/utils';

export interface MemorySearchResult {
    score: number;
    entry: LoreEntryItem;
    /** How the search ranked it, for inspector mode. */
    metadata: Record<string, unknown>;
}

export interface InspectorViewProps {
    view: string;
    setView: (viewId: string) => void;
    story: EditorialSubNavProps['story'];
    isInspectorMode: boolean;
    selectedSequence: number | null;
    selectedScene: number | null;
    worldPrimer: string | null;
    ragTestQuery: string;
    setRagTestQuery: (query: string) => void;
    ragTestLoading: boolean;
    /** Null until something was asked and answered. */
    ragTestResults: MemorySearchResult[] | null;
    handleRagTest: () => void | Promise<void>;
    /** Every fact as it is now, so that a found one shows what was changed since the search. */
    facts: readonly CanonEntry[];
    editFact: (fact: Partial<CanonEntry>) => void;
    isRebuilding: boolean;
    rebuildSearch: () => void | Promise<void>;
}

export function InspectorView({
    view,
    setView,
    story,
    isInspectorMode,
    selectedSequence,
    selectedScene,
    worldPrimer,
    ragTestQuery,
    setRagTestQuery,
    ragTestLoading,
    ragTestResults,
    handleRagTest,
    facts,
    editFact,
    isRebuilding,
    rebuildSearch
}: InspectorViewProps) {
    const found = (ragTestResults || []).flatMap(({ entry, ...rest }) => {
        const current = facts.find((fact) => fact.id === entry.id);
        return current ? [{ ...rest, entry: current }] : [];
    });
    const answer =
        found.length === 0
            ? 'Nothing found'
            : found.length === 1
              ? '1 fact found'
              : `${found.length} facts found`;

    return (
        <div className="max-w-7xl mx-auto space-y-6 animate-fade-in pb-24">
            <EditorialSubNav
                activeView={view}
                onSelectView={setView}
                story={story}
                isInspectorMode={isInspectorMode}
                selectedSequence={selectedSequence}
                selectedScene={selectedScene}
            />
            <div className="bg-surface p-6 sm:p-7 rounded-2xl border border-edge shadow-sm">
                <h2 className="text-2xl font-bold font-serif text-ink-900 flex items-center gap-2.5 tracking-tight">
                    <Search className="text-gold-ink" size={22} /> {VIEW_LABELS.inspector}
                </h2>
                {facts.length === 0 ? (
                    <p className="text-sm text-ink-600 mt-3">No facts about the world yet</p>
                ) : (
                    <form
                        className="flex gap-2 mt-5"
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (ragTestQuery.trim() && !ragTestLoading) void handleRagTest();
                        }}
                    >
                        <input
                            type="search"
                            aria-label="Search what the story knows"
                            placeholder="Who may use magic?"
                            value={ragTestQuery}
                            onChange={(event) => setRagTestQuery(event.target.value)}
                            className="flex-1 min-w-0 bg-inset border border-edge-strong rounded-xl px-4 py-2 min-h-11 md:min-h-0 text-sm text-ink-800 focus:border-gold focus:ring-1 focus:ring-gold/30 outline-none"
                        />
                        <button
                            type="submit"
                            disabled={ragTestLoading || !ragTestQuery.trim()}
                            className="shrink-0 bg-btn hover:bg-btn-hover text-btn-ink px-6 py-2 min-h-11 md:min-h-0 rounded-xl font-bold text-xs shadow-sm transition-all disabled:opacity-50"
                        >
                            {ragTestLoading ? (
                                <Loader2 className="animate-spin" size={14} aria-label="Searching" />
                            ) : (
                                'Search'
                            )}
                        </button>
                    </form>
                )}
                <p role="status" className="text-xs text-ink-500 tabular-nums mt-3 empty:mt-0">
                    {ragTestResults && !ragTestLoading ? answer : ''}
                </p>
            </div>

            {found.map(({ score, entry, metadata }) => (
                <div key={entry.id} className="space-y-1">
                    <LoreCard lore={entry} onEdit={() => editFact(entry)} />
                    {isInspectorMode && (
                        <pre className="text-xs text-ink-500 font-mono px-5 whitespace-pre-wrap break-words">
                            {JSON.stringify({ score: Number(score.toFixed(3)), ...metadata })}
                        </pre>
                    )}
                </div>
            ))}

            {worldPrimer && (
                <FoldedSection title="The world in short" summary={worldPrimer}>
                    <div
                        className="prose max-w-none text-sm text-ink-700 font-serif [&_p]:!text-sm [&_p]:!leading-relaxed [&_p:last-child]:!mb-0"
                        dangerouslySetInnerHTML={{ __html: parseMarkdown(worldPrimer) }}
                    />
                </FoldedSection>
            )}

            {facts.length > 0 && (
                <div className="flex justify-end">
                    <button
                        type="button"
                        onClick={() => void rebuildSearch()}
                        disabled={isRebuilding}
                        className="text-xs font-semibold text-ink-500 hover:text-ink-900 min-h-11 md:min-h-0 disabled:opacity-60"
                    >
                        {isRebuilding ? 'Rebuilding the search…' : 'Rebuild the search'}
                    </button>
                </div>
            )}
        </div>
    );
}
