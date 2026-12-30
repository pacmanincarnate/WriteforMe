/**
 * @module views/dashboard/DashboardFolioSidebar
 * Left sticky folio column on the Dashboard view: book cover artwork & upload/generate
 * actions, manuscript stats telemetry, reading mode launcher, editorial review launcher,
 * the Export menu, Audio Autopilot status bar (FolioSidebarAudioStatus), and Story
 * Reset dropdown.
 */

import { FolioSidebarAudioStatus } from './FolioSidebarAudioStatus';
import React, { useState } from 'react';
import {
    BookCoverAudioArt,
    BookOpen,
    Globe,
    Image,
    Loader2,
    RefreshCw,
    StoryResetDropdown,
    StylizedBlankCover,
    Trash2,
    Upload,
    type StylizedBlankCoverProps
} from '@/components';
import type { StoryResetStageKey } from '@/domain/lifecycle';
import {
    describeWrittenScenes,
    findNextUnwrittenScene,
    getCoverStyleIndex,
    type NovelProgressEstimate
} from '@/domain/story';
import { VIEW_LABELS } from '@/config';
import { useUiStore } from '@/stores';
import { storyStore } from '@/services/storage';
import { ExportMenu } from './ExportMenu';
import { GeneratedWorldModal } from './GeneratedWorldModal';
import { StoryHistoryButton } from './StoryHistoryDialog';
import type { DashboardAudioSummary, DashboardStory } from './dashboardTypes';

export interface DashboardFolioSidebarProps {
    story: DashboardStory;
    setStory: (updaterOrValue: DashboardStory | ((prev: DashboardStory) => DashboardStory)) => void;
    theme: string;
    loadedImages: {
        cover?: string | null;
        [key: string]: unknown;
    };
    loadingCover: boolean;
    coverUploadInputRef: React.RefObject<HTMLInputElement>;
    generateCoverImage: () => void | Promise<void>;
    handleCoverUpload: (e: React.ChangeEvent<HTMLInputElement>) => void | Promise<void>;
    deleteCoverImage: () => void | Promise<void>;
    storyAudioSummary: DashboardAudioSummary;
    availableSceneAudioMap: Record<string, unknown>;
    readingProgress: {
        sequenceIndex?: number;
        [key: string]: unknown;
    };
    enterReaderMode: () => void;
    loading: boolean;
    setView: (viewId: string) => void;
    setEditorialScopeSceneId: (sceneId: string) => void;
    handleExportEpub: (appendix?: boolean) => void | Promise<void>;
    handleDownloadStoryAudio: () => void | Promise<void>;
    handleExportAudioDramaTxt: () => void | Promise<void>;
    handleExportMarkdown: () => void;
    handleExportPdf: () => void;
    isExportingStoryAudio: boolean;
    isExportingSequenceAudio: boolean;
    isExportingSceneAudio: boolean;
    isAudioAutopilotRunning: boolean;
    isAudioAutopilotQueued: boolean;
    handleToggleAudioAutopilot: () => void;
    handleResetStoryStage: (stage: StoryResetStageKey) => void;
    showToast: (msg: string, type?: string) => void;
    progress: NovelProgressEstimate;
    allScenesCount: number;
    totalWords: number;
    readingTimeDisplay: string;
}

export function DashboardFolioSidebar({
    story,
    setStory,
    theme,
    loadedImages,
    loadingCover,
    coverUploadInputRef,
    generateCoverImage,
    handleCoverUpload,
    deleteCoverImage,
    storyAudioSummary,
    availableSceneAudioMap,
    readingProgress,
    enterReaderMode,
    loading,
    setView,
    setEditorialScopeSceneId,
    handleExportEpub,
    handleDownloadStoryAudio,
    handleExportAudioDramaTxt,
    handleExportMarkdown,
    handleExportPdf,
    isExportingStoryAudio,
    isExportingSequenceAudio,
    isExportingSceneAudio,
    isAudioAutopilotRunning,
    isAudioAutopilotQueued,
    handleToggleAudioAutopilot,
    handleResetStoryStage,
    showToast,
    progress,
    allScenesCount,
    totalWords,
    readingTimeDisplay
}: DashboardFolioSidebarProps) {
    const setSelectedSequence = useUiStore((s) => s.setSelectedSequence);
    const setSelectedScene = useUiStore((s) => s.setSelectedScene);
    const [showGeneratedWorldModal, setShowGeneratedWorldModal] = useState(false);
    const nextScene = findNextUnwrittenScene(
        story as unknown as Parameters<typeof findNextUnwrittenScene>[0]
    );

    return (
        <div className="contents xl:block xl:w-[22.5rem] xl:w-[25rem] shrink-0 xl:space-y-6 xl:sticky xl:top-24">
            {/* Tactile Book Cover Frame */}
            <div className="-order-5 xl:order-none bg-surface p-4 pb-1 sm:p-5 rounded-2xl border border-edge shadow-sm">
                <div className="book-cover-frame mx-auto max-w-[10.5rem] sm:max-w-[13.75rem] xl:max-w-[17.5rem]">
                    {/* Spine crease & shading overlays */}
                    <div className="book-spine-shadow" />
                    <div className="book-spine-crease" />
                    <div className="book-edge-trim" />

                    {loadedImages.cover ? (
                        <div className="relative group w-full h-full">
                            <img
                                src={loadedImages.cover}
                                className="w-full h-full object-cover"
                                alt="Novel Cover"
                            />
                            <div className="absolute inset-0 bg-stone-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3 backdrop-blur-xs">
                                <button
                                    onClick={generateCoverImage}
                                    disabled={loadingCover}
                                    className="bg-surface/90 hover:bg-surface text-ink-900 p-2.5 rounded-full shadow-lg transition-transform hover:scale-105"
                                    title="Regenerate Cover"
                                >
                                    <RefreshCw
                                        size={15}
                                        className={
                                            loadingCover
                                                ? 'animate-spin text-gold-ink'
                                                : 'text-ink-800'
                                        }
                                    />
                                </button>
                                <button
                                    onClick={() => coverUploadInputRef.current?.click()}
                                    className="bg-surface/90 hover:bg-surface text-ink-900 p-2.5 rounded-full shadow-lg transition-transform hover:scale-105"
                                    title="Upload Custom Image"
                                >
                                    <Upload size={15} className="text-ink-800" />
                                </button>
                                <button
                                    onClick={deleteCoverImage}
                                    className="bg-surface/90 hover:bg-surface text-blush-600 p-2.5 rounded-full shadow-lg transition-transform hover:scale-105"
                                    title="Remove Cover"
                                >
                                    <Trash2 size={15} />
                                </button>
                            </div>
                        </div>
                    ) : (
                        <StylizedBlankCover
                            story={story as StylizedBlankCoverProps['story']}
                            theme={theme}
                            isLarge={true}
                            onCycleStyle={(e) => {
                                e.stopPropagation();
                                const currentStyle =
                                    typeof story.coverStyle === 'number'
                                        ? story.coverStyle
                                        : getCoverStyleIndex(story.id || story.title);
                                const nextStyle = (currentStyle + 1) % 8;
                                setStory((prev) => ({ ...prev, coverStyle: nextStyle }));
                                storyStore.saveStory(story.id, {
                                    ...story,
                                    coverStyle: nextStyle
                                } as unknown as Parameters<typeof storyStore.saveStory>[1]);
                            }}
                        />
                    )}

                    {/* Compositional Cover Art: Audio Drama Rings + Offline Audio Progress Arc */}
                    <BookCoverAudioArt
                        story={story}
                        audioCount={storyAudioSummary.readyCount}
                        totalScenes={storyAudioSummary.totalDrafted || allScenesCount}
                    />
                </div>

                <input
                    type="file"
                    ref={coverUploadInputRef}
                    onChange={handleCoverUpload}
                    className="hidden"
                    accept="image/*"
                />

                {/* Action Controls for Cover */}
                <div className="flex justify-center gap-5 mt-3">
                    <button
                        onClick={generateCoverImage}
                        disabled={loadingCover}
                        className="min-h-[2.75rem] xl:min-h-0 text-ink-500 hover:text-ink-900 px-1 text-xs flex items-center gap-1.5 transition-colors font-semibold disabled:opacity-50"
                    >
                        {loadingCover ? (
                            <>
                                <Loader2 size={13} className="animate-spin text-gold-ink" />{' '}
                                Generating…
                            </>
                        ) : (
                            <>
                                <Image size={13} /> Generate cover
                            </>
                        )}
                    </button>
                    <button
                        onClick={() => coverUploadInputRef.current?.click()}
                        disabled={loadingCover}
                        className="min-h-[2.75rem] xl:min-h-0 text-ink-500 hover:text-ink-900 px-1 text-xs flex items-center gap-1.5 transition-colors font-semibold disabled:opacity-50"
                    >
                        <Upload size={13} /> Upload cover
                    </button>
                </div>
            </div>

            {/* Progress card: on a phone it sits right under the title once scenes exist */}
            <div
                className={`${allScenesCount > 0 ? '-order-2' : ''} xl:order-none bg-surface p-5 rounded-2xl border border-edge shadow-sm space-y-4`}
            >
                <div className="text-sm text-ink-600">
                    <strong className="text-ink-900">{progress.writtenPct}%</strong> written ·{' '}
                    {describeWrittenScenes(progress)}
                </div>

                <div className="w-full bg-mist-100 h-2 rounded-full overflow-hidden">
                    <div
                        className="h-full bg-gold rounded-full transition-all duration-500"
                        style={{ width: `${progress.writtenPct}%` }}
                    />
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem] text-ink-600">
                    {totalWords > 0 && (
                        <>
                            <span>
                                <strong className="text-ink-900">{totalWords.toLocaleString()}</strong> words
                            </span>
                            <span>
                                <strong className="text-ink-900">{readingTimeDisplay}</strong> to read
                            </span>
                        </>
                    )}
                    <span>
                        <strong className="text-ink-900">{story.cast?.length || 0}</strong> cast
                    </span>
                </div>

                {totalWords > 0 && (
                    <button
                        onClick={() => enterReaderMode()}
                        className="w-full min-h-[2.75rem] py-2.5 px-4 rounded-xl bg-btn hover:bg-btn-hover text-btn-ink font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
                    >
                        <BookOpen size={14} className="text-btn-accent" />
                        <span>
                            {readingProgress.sequenceIndex !== undefined
                                ? 'Resume reading'
                                : 'Start reading'}
                        </span>
                    </button>
                )}

                {story.generated_world?.draft && (
                    <>
                        <button
                            type="button"
                            onClick={() => setShowGeneratedWorldModal(true)}
                            data-testid="view-generated-world-btn"
                            className="w-full min-h-[2.75rem] py-2 px-4 rounded-xl bg-surface hover:bg-lift border border-edge-strong hover:border-gold/50 text-ink-800 font-bold text-xs shadow-2xs flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
                        >
                            <Globe size={14} className="text-gold-ink" />
                            <span>View Generated World</span>
                        </button>
                        <GeneratedWorldModal
                            isOpen={showGeneratedWorldModal}
                            generatedWorld={story.generated_world}
                            onClose={() => setShowGeneratedWorldModal(false)}
                        />
                    </>
                )}

                {nextScene && (
                    <div className="pt-4 border-t border-edge-soft space-y-3">
                        <div>
                            <span className="block text-[0.8125rem] text-ink-500">Next</span>
                            <span className="block text-base leading-snug font-bold font-serif text-ink-900">
                                Scene {nextScene.label}
                                {nextScene.title ? ` · ${nextScene.title}` : ''}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                setSelectedSequence(nextScene.sequenceIndex);
                                setSelectedScene(nextScene.sceneIndex);
                                setView('writer');
                            }}
                            className="w-full min-h-[2.75rem] py-2.5 px-4 rounded-xl bg-surface hover:bg-lift border border-edge-strong text-ink-800 font-bold text-xs shadow-2xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
                        >
                            Continue writing
                        </button>
                    </div>
                )}

                {progress.writtenPct === 100 && (
                    <button
                        type="button"
                        onClick={() => {
                            setEditorialScopeSceneId('ALL');
                            setView('editorial');
                        }}
                        className="w-full min-h-[2.75rem] py-2.5 px-4 rounded-xl bg-surface hover:bg-lift border border-edge-strong text-ink-800 font-bold text-xs shadow-2xs flex items-center justify-center transition-all active:scale-95 cursor-pointer"
                    >
                        {VIEW_LABELS.editorial}
                    </button>
                )}

                {/* Manuscript & Audio Export Actions */}
                <div className="pt-2 border-t border-edge-soft space-y-2.5">
                    <ExportMenu
                        items={[
                            { id: 'epub', label: 'EPUB', onSelect: () => handleExportEpub() },
                            ...(story.cast?.length || story.memory?.canon_entries.length
                                ? [
                                      {
                                          id: 'epub-appendix',
                                          label: 'EPUB with cast and lore',
                                          onSelect: () => handleExportEpub(true)
                                      }
                                  ]
                                : []),
                            { id: 'pdf', label: 'PDF', onSelect: handleExportPdf },
                            { id: 'markdown', label: 'Markdown', onSelect: handleExportMarkdown },
                            {
                                id: 'mp3',
                                label: 'MP3',
                                onSelect: handleDownloadStoryAudio,
                                busy: isExportingStoryAudio,
                                disabled: isExportingSequenceAudio || isExportingSceneAudio,
                                testId: 'export-story-mp3-btn'
                            },
                            ...(story.writing_mode === 'audio_drama'
                                ? [
                                      {
                                          id: 'script',
                                          label: 'Script',
                                          onSelect: handleExportAudioDramaTxt
                                      }
                                  ]
                                : [])
                        ]}
                    />

                    <FolioSidebarAudioStatus
                        storyAudioSummary={storyAudioSummary}
                        isAudioAutopilotRunning={isAudioAutopilotRunning}
                        isAudioAutopilotQueued={isAudioAutopilotQueued}
                        handleToggleAudioAutopilot={handleToggleAudioAutopilot}
                    />
                </div>

                {/* Going back: a stage, on the far left, or the whole story */}
                <div className="pt-2 border-t border-edge-soft flex flex-wrap items-center justify-between gap-2">
                    <StoryResetDropdown
                        story={story}
                        onResetStage={handleResetStoryStage}
                        availableSceneAudioMap={availableSceneAudioMap}
                        disabled={loading}
                        align="left"
                        fullWidth={false}
                        dropUp={true}
                    />
                    <StoryHistoryButton
                        story={story}
                        setStory={setStory}
                        showToast={showToast}
                        loading={loading}
                    />
                </div>
            </div>
        </div>
    );
}
