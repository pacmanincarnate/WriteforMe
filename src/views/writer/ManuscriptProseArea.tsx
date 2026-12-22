/**
 * @module views/writer/ManuscriptProseArea
 * Manuscript prose area: utility bar, slop audit drawer, scene illustrations, and the inline serif editor canvas.
 */

import { useRef } from 'react';
import { AlertTriangle, Check, CheckCircle2, Edit3, Feather, Highlighter, Image, Loader2, PenTool, RefreshCw, Trash2 } from '@/components';
import { withSceneProseEdited } from '@/domain/story';
import { useSceneChanges } from '@/hooks/useSceneChanges';
import { storyStore } from '@/services/storage';
import { countWords, formatReaderProse, readingMinutes } from '@/utils';
import { ManuscriptReviewDrawer } from './ManuscriptReviewDrawer';
import { PassageRewriteBar } from './PassageRewriteBar';
import { PassageSelectionPopover } from './PassageSelectionPopover';
import { SecretLeakBanner } from './SecretLeakBanner';
import { SelectionEcho } from './SelectionEcho';
import type { WriterManuscriptPaneProps, WriterProseRecord } from './writerTypes';

type ManuscriptProseAreaProps = Pick<
    WriterManuscriptPaneProps,
    | 'story'
    | 'writerBeatKey'
    | 'selectedSequence'
    | 'selectedScene'
    | 'setStory'
    | 'storyRef'
    | 'isEditingProseInline'
    | 'setIsEditingProseInline'
    | 'inlineProseDraft'
    | 'setInlineProseDraft'
    | 'loading'
    | 'loadingImages'
    | 'loadedImages'
    | 'writerSlopAudit'
    | 'slopAuditFilter'
    | 'setSlopAuditDrawerOpen'
    | 'generateSceneImage'
    | 'handleRewritePassage'
    | 'handleAutoGenerateScene'
    | 'deleteSceneImage'
    | 'isRunningManualSlopClean'
    | 'slopAuditDrawerOpen'
    | 'setSlopAuditFilter'
    | 'slopAllowlistExpanded'
    | 'setSlopAllowlistExpanded'
    | 'handleRunManualSlopClean'
    | 'handleAddStoryAllowlistItem'
    | 'handleRemoveStoryAllowlistItem'
    | 'openCritiqueModal'
    | 'showToast'
>;

/** The full editor's text box; SelectionEcho lies under it with the same box so their lines agree. */
const INLINE_PROSE_BOX_CLASS =
    'w-full font-serif text-[1.125rem] leading-[1.85] text-ink-900 bg-surface/90 border-l-2 border-gold-edge pl-6 pr-4 py-4 rounded-r-xl border-y border-r border-edge-soft shadow-inner';

export function ManuscriptProseArea({
    story,
    writerBeatKey,
    selectedSequence,
    selectedScene,
    setStory,
    storyRef,
    isEditingProseInline,
    setIsEditingProseInline,
    inlineProseDraft,
    setInlineProseDraft,
    loading,
    loadingImages,
    loadedImages,
    writerSlopAudit,
    slopAuditFilter,
    setSlopAuditDrawerOpen,
    generateSceneImage,
    handleRewritePassage,
    handleAutoGenerateScene,
    deleteSceneImage,
    isRunningManualSlopClean,
    slopAuditDrawerOpen,
    setSlopAuditFilter,
    slopAllowlistExpanded,
    setSlopAllowlistExpanded,
    handleRunManualSlopClean,
    handleAddStoryAllowlistItem,
    handleRemoveStoryAllowlistItem,
    openCritiqueModal,
    showToast,
}: ManuscriptProseAreaProps) {
    const inlineProseBoxRef = useRef<HTMLTextAreaElement | null>(null);
    const rawSceneProse = story.prose?.[writerBeatKey];
    const sceneProseObj: WriterProseRecord | null =
        rawSceneProse && typeof rawSceneProse === 'object'
            ? (rawSceneProse as WriterProseRecord)
            : typeof rawSceneProse === 'string' && rawSceneProse.trim()
              ? { final: rawSceneProse }
              : null;

    const sceneChanges = useSceneChanges(
        (sceneProseObj as { before_edits?: unknown } | null)?.before_edits,
        isEditingProseInline ? '' : String(sceneProseObj?.final || sceneProseObj?.draft || '')
    );

    const saveSceneProse = (text: string) => {
        setStory((prev) => {
            const nextState = withSceneProseEdited(prev, writerBeatKey, text);
            storyRef.current = nextState;
            if (storyStore?.saveStory && prev.id) {
                storyStore.saveStory(prev.id, nextState).catch(console.warn);
            }
            return nextState;
        });
        setIsEditingProseInline(false);
        showToast('Scene prose updated and saved.', 'success');
    };
    const commitInlineProse = () => saveSceneProse(inlineProseDraft);

    return (
        <>
                {/* Manuscript Prose Area */}
                <div className="w-full min-w-0">
                    {sceneProseObj && (sceneProseObj.final || sceneProseObj.draft) ? (
                        (() => {
                            const proseText = sceneProseObj.final || sceneProseObj.draft || '';
                            const wordCount = countWords(proseText);
                            const readingTime = readingMinutes(wordCount);

                            const rawHits = Array.isArray(writerSlopAudit?.allHits)
                                ? writerSlopAudit.allHits
                                : [];

                            const hCount = writerSlopAudit?.summary?.hardCount || 0;
                            const cCount = writerSlopAudit?.summary?.closerCount || 0;
                            const fCount = rawHits.filter((h) => h.severity === 'flag').length;
                            const pillClass =
                                hCount > 0 || cCount > 0
                                    ? 'bg-blush-tint border-blush-edge text-blush-700 hover:bg-blush-tint-strong'
                                    : fCount > 0
                                      ? 'bg-surface border-gold/50 text-gold-ink hover:bg-lift'
                                      : 'bg-sage-tint border-sage-edge text-sage-800 hover:opacity-90';
                            const pillLabel =
                                hCount > 0 || cCount > 0
                                    ? `${hCount + cCount} Hard${fCount > 0 ? ` · ${fCount} Flag` : ''}`
                                    : fCount > 0
                                      ? `${fCount} Flag${fCount === 1 ? '' : 's'}`
                                      : 'Slop Clean';

                            return (
                                <div className="relative animate-fade-in min-h-[55vh]">
                                    {/* Clean Manuscript Utility Bar */}
                                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-2.5 border-b border-edge bg-inset text-xs">
                                        <div className="flex items-center gap-2.5 font-mono text-[0.6875rem] text-ink-500 whitespace-nowrap">
                                            <span className="font-bold text-ink-800">
                                                {wordCount.toLocaleString()} words
                                            </span>
                                            <span className="hidden sm:inline text-ink-300">·</span>
                                            <span className="hidden sm:inline">~{readingTime} min read</span>
                                            {sceneProseObj.final && (
                                                <span className="hidden md:inline-flex px-2 py-0.2 rounded-full bg-sage-tint border border-sage-edge text-sage-800 text-[0.625rem] font-bold uppercase tracking-wider">
                                                    Final Polish
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                            {writerSlopAudit && (
                                                <button
                                                    type="button"
                                                    data-testid="writer-slop-badge"
                                                    onClick={() => setSlopAuditDrawerOpen((v) => !v)}
                                                    className={`px-2.5 py-1 rounded-lg text-[0.6875rem] font-bold border flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap ${pillClass}`}
                                                    title="Inspect live AI Slop Audit details & run surgical clean"
                                                >
                                                    {hCount > 0 || cCount > 0 || fCount > 0 ? (
                                                        <AlertTriangle size={12} className="w-3 h-3 shrink-0" />
                                                    ) : (
                                                        <CheckCircle2 size={12} className="w-3 h-3 shrink-0" />
                                                    )}
                                                    <span>{pillLabel}</span>
                                                </button>
                                            )}
                                            {sceneChanges.available && (
                                                <button
                                                    type="button"
                                                    data-testid="writer-changes-toggle"
                                                    aria-pressed={sceneChanges.shown}
                                                    aria-label="Edits"
                                                    aria-keyshortcuts="E"
                                                    onClick={sceneChanges.toggle}
                                                    className={`px-2.5 py-1 rounded-lg text-[0.6875rem] font-bold border flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap ${sceneChanges.shown ? 'bg-btn border-transparent text-btn-ink' : 'bg-surface hover:bg-lift border-edge-strong hover:border-gold/50 text-ink-800'}`}
                                                    title="Show edits (E)"
                                                >
                                                    <Highlighter
                                                        size={12}
                                                        className={`w-3 h-3 shrink-0 ${sceneChanges.shown ? '' : 'text-gold-ink'}`}
                                                    />
                                                    <span className="hidden sm:inline">Edits</span>
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setInlineProseDraft(proseText);
                                                    setIsEditingProseInline(true);
                                                }}
                                                className="px-2.5 py-1 rounded-lg text-[0.6875rem] font-bold bg-surface hover:bg-lift border border-edge-strong hover:border-gold/50 text-ink-800 flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
                                                title="Edit Prose inline"
                                            >
                                                <Edit3 size={12} className="w-3 h-3 text-gold-ink shrink-0" />
                                                <span className="sm:hidden">Edit</span>
                                                <span className="hidden sm:inline">Edit Prose</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => generateSceneImage(selectedSequence, selectedScene)}
                                                disabled={Boolean(loadingImages[`scene_${writerBeatKey}`] || loading)}
                                                className="px-2.5 py-1 rounded-lg text-[0.6875rem] font-bold bg-surface hover:bg-lift border border-edge-strong hover:border-gold/50 text-ink-800 flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 disabled:opacity-45 whitespace-nowrap"
                                                title={
                                                    loadedImages[`scene_${writerBeatKey}`]
                                                        ? 'Regenerate Scene Illustration'
                                                        : 'Generate Scene Illustration'
                                                }
                                            >
                                                {loadingImages[`scene_${writerBeatKey}`] ? (
                                                    <Loader2
                                                        size={12}
                                                        className="w-3 h-3 animate-spin text-gold-ink shrink-0"
                                                    />
                                                ) : (
                                                    <Image size={12} className="w-3 h-3 text-ink-500 shrink-0" />
                                                )}
                                                <span>Art</span>
                                            </button>
                                        </div>
                                    </div>

                                    {/* Inline Scene Slop Audit Drawer */}
                                    <ManuscriptReviewDrawer
                                        selectedSequence={selectedSequence}
                                        selectedScene={selectedScene}
                                        story={story}
                                        isRunningManualSlopClean={isRunningManualSlopClean}
                                        writerSlopAudit={writerSlopAudit}
                                        slopAuditDrawerOpen={slopAuditDrawerOpen}
                                        setSlopAuditDrawerOpen={setSlopAuditDrawerOpen}
                                        slopAuditFilter={slopAuditFilter}
                                        setSlopAuditFilter={setSlopAuditFilter}
                                        slopAllowlistExpanded={slopAllowlistExpanded}
                                        setSlopAllowlistExpanded={setSlopAllowlistExpanded}
                                        handleRunManualSlopClean={handleRunManualSlopClean}
                                        handleAddStoryAllowlistItem={handleAddStoryAllowlistItem}
                                        handleRemoveStoryAllowlistItem={handleRemoveStoryAllowlistItem}
                                    />

                                    <div className="p-5 sm:p-8">
                                        <SecretLeakBanner
                                            story={story}
                                            proseEntry={sceneProseObj as Record<string, unknown>}
                                            proseText={proseText}
                                            writerBeatKey={writerBeatKey}
                                            selectedSequence={selectedSequence}
                                            selectedScene={selectedScene}
                                            storyRef={storyRef}
                                            setStory={setStory}
                                            handleRewritePassage={handleRewritePassage}
                                            onSaveProse={saveSceneProse}
                                            showToast={showToast}
                                        />
                                        {sceneProseObj.failed && (
                                            <button
                                                onClick={() =>
                                                    openCritiqueModal('Scene', String(sceneProseObj.critique || ''))
                                                }
                                                className="mb-6 text-xs bg-blush-tint border border-blush-edge text-blush-700 hover:bg-blush-tint-strong px-3 py-1 rounded-full font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                                                title="View Reviewer Critique"
                                            >
                                                <AlertTriangle size={12} /> Review Validation Warning: View Objections
                                            </button>
                                        )}

                                        {/* Scene Illustration Preview Card */}
                                        {loadedImages[`scene_${writerBeatKey}`] && (
                                            <div className="mb-8 group relative rounded-2xl overflow-hidden border border-edge-strong shadow-md bg-surface/50 max-w-3xl mx-auto">
                                                <div className="relative aspect-video w-full overflow-hidden bg-inset/40">
                                                    <img
                                                        src={loadedImages[`scene_${writerBeatKey}`]}
                                                        alt="Scene Illustration"
                                                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.01]"
                                                    />
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-4">
                                                        <span className="text-xs font-mono text-white/90 bg-black/50 backdrop-blur-xs px-2.5 py-1 rounded-md">
                                                            Scene Illustration (16:9)
                                                        </span>
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                onClick={() =>
                                                                    generateSceneImage(selectedSequence, selectedScene)
                                                                }
                                                                disabled={Boolean(
                                                                    loadingImages[`scene_${writerBeatKey}`] || loading
                                                                )}
                                                                className="bg-black/60 hover:bg-black/80 text-white backdrop-blur-xs p-2 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 shadow-sm"
                                                                title="Regenerate Illustration"
                                                            >
                                                                <RefreshCw
                                                                    size={13}
                                                                    className={
                                                                        loadingImages[`scene_${writerBeatKey}`]
                                                                            ? 'animate-spin'
                                                                            : ''
                                                                    }
                                                                />
                                                            </button>
                                                            <button
                                                                onClick={() =>
                                                                    deleteSceneImage(selectedSequence, selectedScene)
                                                                }
                                                                className="bg-rose-950/70 hover:bg-rose-900 text-rose-200 backdrop-blur-xs p-2 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 shadow-sm"
                                                                title="Delete Illustration"
                                                            >
                                                                <Trash2 size={13} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="px-4 py-2 border-t border-edge-subtle bg-surface/80 flex items-center justify-between text-xs text-ink-500 font-serif italic">
                                                    <span>Embedded into EPUB chapter header</span>
                                                    <span className="font-mono text-xs text-ink-400">
                                                        16:9 • High-Fidelity
                                                    </span>
                                                </div>
                                            </div>
                                        )}

                                        {/* Illustration Generating Pulse Indicator */}
                                        {loadingImages[`scene_${writerBeatKey}`] &&
                                            !loadedImages[`scene_${writerBeatKey}`] && (
                                                <div className="mb-8 rounded-2xl border border-dashed border-gold-edge/60 bg-gold-tint/20 p-8 text-center max-w-3xl mx-auto animate-pulse flex flex-col items-center justify-center gap-3">
                                                    <Loader2 size={24} className="animate-spin text-gold-ink" />
                                                    <div className="text-xs font-serif font-medium text-ink-700">
                                                        Drafting image prompt from narrative prose &amp; rendering 16:9
                                                        scene illustration...
                                                    </div>
                                                    <div className="text-xs font-mono text-ink-400">
                                                        Scene Image Prompt Agent • Image Generation API
                                                    </div>
                                                </div>
                                            )}

                                        {/* Publication-Grade Manuscript Canvas & Inline Serif Editor */}
                                        {isEditingProseInline ? (
                                            <div className="space-y-4 max-w-3xl mx-auto animate-fade-in py-2">
                                                <div className="flex items-center justify-between pb-2 border-b border-gold-edge/60 text-xs">
                                                    <span className="font-mono text-gold-ink font-bold flex items-center gap-1.5">
                                                        <Edit3 size={13} /> Inline Serif Editor &mdash; Manuscript Draft
                                                    </span>
                                                    <div className="flex items-center gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setIsEditingProseInline(false);
                                                                setInlineProseDraft('');
                                                            }}
                                                            className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-surface hover:bg-lift border border-edge-strong text-ink-600 cursor-pointer"
                                                        >
                                                            Cancel (Esc)
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={commitInlineProse}
                                                            className="px-3 py-1 rounded-lg text-xs font-bold bg-btn hover:bg-btn-hover text-btn-ink shadow-2xs cursor-pointer flex items-center gap-1"
                                                        >
                                                            <Check size={12} /> Save Changes
                                                        </button>
                                                    </div>
                                                </div>
<div className="relative">
                                                    <SelectionEcho boxRef={inlineProseBoxRef} text={inlineProseDraft} className={INLINE_PROSE_BOX_CLASS} />
                                                    <textarea
                                                        ref={inlineProseBoxRef}
                                                        value={inlineProseDraft}
                                                        onChange={(e) => setInlineProseDraft(e.target.value)}
                                                        onKeyDown={(e) => {
                                                            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                                                e.preventDefault();
                                                                commitInlineProse();
                                                            } else if (e.key === 'Escape') {
                                                                setIsEditingProseInline(false);
                                                            }
                                                        }}
                                                        rows={Math.max(16, (inlineProseDraft.split('\n').length || 1) + 2)}
                                                        className={`${INLINE_PROSE_BOX_CLASS} relative block !bg-transparent outline-none focus:ring-1 focus:ring-gold-edge transition-all resize-y`}
                                                        placeholder="Draft or polish prose directly in publication serif..."
                                                        autoFocus
                                                    />
                                                </div>
                                                {handleRewritePassage && (
                                                    <PassageRewriteBar
                                                        seqIdx={selectedSequence}
                                                        sceneIdx={selectedScene}
                                                        draft={inlineProseDraft}
                                                        setDraft={setInlineProseDraft}
                                                        textareaRef={inlineProseBoxRef}
                                                        onRewrite={handleRewritePassage}
                                                        disabled={loading}
                                                    />
                                                )}
                                                <div className="flex justify-between items-center text-xs text-ink-400 font-mono">
                                                    <span>{countWords(inlineProseDraft).toLocaleString()} words</span>
                                                    <span>Ctrl + Enter to save &bull; Esc to cancel</span>
                                                </div>
                                            </div>
                                        ) : (
                                            <PassageSelectionPopover
                                                seqIdx={selectedSequence}
                                                sceneIdx={selectedScene}
                                                text={proseText}
                                                html={formatReaderProse(proseText)}
                                                onSave={saveSceneProse}
                                                onRewrite={handleRewritePassage}
                                                rewriteDisabled={loading}
                                                changes={sceneChanges.spans}
                                                onDoubleClick={() => {
                                                    setInlineProseDraft(proseText);
                                                    setIsEditingProseInline(true);
                                                }}
                                            />
                                        )}
                                    </div>
                                </div>
                            );
                        })()
                    ) : (
                        <div className="p-10 text-center min-h-[45vh] flex flex-col justify-center items-center">
                            <div className="w-14 h-14 rounded-2xl bg-gold-tint border border-gold-edge text-gold-ink flex items-center justify-center mb-4">
                                <PenTool className="w-6 h-6" />
                            </div>
                            <h3 className="text-xl font-bold font-serif text-ink-900 mb-2">Manuscript Canvas Empty</h3>
                            <p className="text-ink-500 text-sm max-w-md mx-auto mb-6">
                                Trigger the AI novelist engine to draft publication-ready prose for this scene.
                            </p>
                            <div className="flex gap-3">
                                <button
                                    onClick={() => handleAutoGenerateScene(selectedSequence, selectedScene)}
                                    disabled={loading}
                                    className="px-5 py-2.5 bg-btn hover:bg-btn-hover text-btn-ink rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                                >
                                    <Feather size={14} className="text-[#C9A96E]" /> Auto-Write Scene Prose
                                </button>
                            </div>
                        </div>
                    )}
                </div>
        </>
    );
}
