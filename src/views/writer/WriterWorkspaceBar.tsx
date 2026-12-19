/**
 * @module views/writer/WriterWorkspaceBar
 * Workspace card top bar: pane switcher, split-view toggle, auto-write, and the stale-prose bar.
 */

import { AlertTriangle, Compass, FileText, Layers, RefreshCw, Wand2, X } from '@/components';
import { countWords } from '@/utils';
import type { WriterProseRecord, WriterViewProps } from './writerTypes';

type WriterWorkspaceBarProps = Pick<
    WriterViewProps,
    | 'setActiveSceneDropdown'
    | 'sceneWorkspaceTab'
    | 'setSceneWorkspaceTab'
    | 'isSceneSplitView'
    | 'setIsSceneSplitView'
    | 'loading'
    | 'handleAutoGenerateScene'
    | 'handleCascadeSceneToProse'
    | 'handleDismissStaleProse'
> & {
    hasSceneProse: boolean;
    currentProseObj: WriterProseRecord | null;
    currentProseRaw: unknown;
    selectedSequence: number;
    selectedScene: number;
};

export function WriterWorkspaceBar({
    setActiveSceneDropdown,
    sceneWorkspaceTab,
    setSceneWorkspaceTab,
    isSceneSplitView,
    setIsSceneSplitView,
    loading,
    handleAutoGenerateScene,
    handleCascadeSceneToProse,
    handleDismissStaleProse,
    hasSceneProse,
    currentProseObj,
    currentProseRaw,
    selectedSequence,
    selectedScene,
}: WriterWorkspaceBarProps) {
    const proseStaleRaw = currentProseObj?.stale;
    const proseStale =
        proseStaleRaw && typeof proseStaleRaw === 'object'
            ? (proseStaleRaw as { reason?: string; changedFields?: string[] })
            : proseStaleRaw
              ? currentProseObj?.staleInfo || {}
              : null;

    const rawProsePreview =
        typeof currentProseRaw === 'string'
            ? currentProseRaw
            : currentProseObj?.final || currentProseObj?.draft || currentProseObj?.prose || '';
    const sceneWordCount = rawProsePreview ? countWords(rawProsePreview) : 0;
    const formattedWordBadge =
        sceneWordCount >= 1000
            ? `${(sceneWordCount / 1000).toFixed(1).replace(/\.0$/, '')}k`
            : sceneWordCount > 0
              ? String(sceneWordCount)
              : null;


    return (
        <>
                {/* Top Workspace Switcher Bar */}
                <div className="px-2 sm:px-3 bg-inset border-b border-edge flex items-center justify-between gap-2">
                    <div className="flex items-stretch flex-1 lg:flex-none">
                        <button
                            type="button"
                            onClick={() => {
                                setActiveSceneDropdown(null);
                                setSceneWorkspaceTab('blueprint');
                                setIsSceneSplitView(false);
                            }}
                            className={`flex-1 lg:flex-none px-3 sm:px-4 py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                                sceneWorkspaceTab === 'blueprint' && !isSceneSplitView
                                    ? 'text-gold-ink border-gold'
                                    : 'text-ink-500 hover:text-ink-900 border-transparent'
                            }`}
                        >
                            <Compass size={14} className="w-3.5 h-3.5 shrink-0" />
                            <span>Blueprint</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setActiveSceneDropdown(null);
                                setSceneWorkspaceTab('manuscript');
                                setIsSceneSplitView(false);
                            }}
                            className={`flex-1 lg:flex-none px-3 sm:px-4 py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                                sceneWorkspaceTab === 'manuscript' && !isSceneSplitView
                                    ? 'text-gold-ink border-gold'
                                    : 'text-ink-500 hover:text-ink-900 border-transparent'
                            }`}
                        >
                            <FileText size={14} className="w-3.5 h-3.5 shrink-0" />
                            <span>Manuscript</span>
                            {formattedWordBadge && (
                                <span
                                    className={`text-[0.625rem] font-mono px-1.5 py-0.2 rounded-full ${
                                        sceneWorkspaceTab === 'manuscript' && !isSceneSplitView
                                            ? 'bg-gold-tint text-gold-ink'
                                            : 'bg-mist-200 text-ink-600'
                                    }`}
                                >
                                    {formattedWordBadge}
                                </span>
                            )}
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            setActiveSceneDropdown(null);
                            setIsSceneSplitView((prev) => !prev);
                        }}
                        className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer shrink-0 ${
                            isSceneSplitView
                                ? 'bg-gold-tint border-gold-edge text-gold-ink'
                                : 'bg-surface hover:bg-lift border-edge-strong text-ink-700'
                        }`}
                        title="View Scene Blueprint and Manuscript Prose side by side"
                    >
                        <Layers size={13} className="w-3.5 h-3.5 shrink-0" />
                        <span>Split View</span>
                    </button>
                </div>

                {/* Integrated Stale-Blueprint Bar */}
                {proseStale && hasSceneProse && (
                    <div className="bg-ember-tint border-b border-ember-edge px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ember-900 animate-fade-in">
                        <div className="flex items-center gap-2 font-semibold min-w-0">
                            <AlertTriangle size={14} className="w-3.5 h-3.5 text-ember-700 shrink-0" />
                            <span
                                className="truncate"
                                title={
                                    proseStale.reason || 'Your blueprint edits are not yet reflected in the scene prose.'
                                }
                            >
                                Blueprint edited since draft
                                {Array.isArray(proseStale.changedFields) && proseStale.changedFields.length > 0
                                    ? ` (${proseStale.changedFields.slice(0, 3).join(', ')})`
                                    : ''}
                            </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => handleCascadeSceneToProse(selectedSequence, selectedScene)}
                                disabled={loading}
                                className="bg-surface hover:bg-lift border border-ember-edge text-ink-900 px-2.5 py-1 rounded-lg text-[0.6875rem] font-bold flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                            >
                                <Wand2 size={11} className="w-3 h-3 text-gold-ink" /> Patch Prose
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    handleAutoGenerateScene(selectedSequence, selectedScene, {
                                        forceFullRewrite: true
                                    })
                                }
                                disabled={loading}
                                className="bg-surface hover:bg-lift border border-ember-edge text-ink-900 px-2.5 py-1 rounded-lg text-[0.6875rem] font-bold flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                            >
                                <RefreshCw size={11} className="w-3 h-3" /> Re-Write
                            </button>
                            <button
                                type="button"
                                onClick={() => handleDismissStaleProse(selectedSequence, selectedScene)}
                                className="text-ember-800 hover:text-ember-950 p-1 rounded-lg hover:bg-ember-edge/20 cursor-pointer"
                                aria-label="Dismiss stale prose alert"
                                title="Dismiss"
                            >
                                <X size={13} className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    </div>
                )}

        </>
    );
}
