/**
 * @module views/dashboard/DashboardView
 * Story Overview Dashboard (`view === 'dashboard'`): folio sidebar plus the right
 * editorial canvas: initialization banner, story so far, the plan (`PlanSections`),
 * series and serial, secrets and beliefs, pinned facts and pronunciation. The sections
 * live in sibling files; this orchestrator owns shared derived values.
 */

import { DashboardInitializationBanner } from './DashboardInitializationBanner';
import { DashboardStorySoFar } from './DashboardStorySoFar';
import { EditorialSubNav, type EditorialSubNavProps } from '@/components';
import { calculateStoryStats, computeNovelProgressEstimate } from '@/domain/story';
import { DashboardFolioSidebar } from './DashboardFolioSidebar';
import { DashboardSerialPanel } from './DashboardSerialPanel';
import { DashboardSeriesPanel } from './DashboardSeriesPanel';
import { PinnedFacts } from './PinnedFacts';
import { StoryArcSection, StyleSections, ThreadSections } from './PlanSections';
import { PronunciationSection } from './PronunciationList';
import { SecretsAndBeliefs } from './SecretsAndBeliefs';
import type { Story } from '@/types';
import type { DashboardViewProps } from './dashboardTypes';

export function DashboardView({
    view,
    setView,
    story,
    setStory,
    theme,
    isInspectorMode,
    selectedSequence,
    selectedScene,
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
    initializingStoryId,
    continuousAutopilot,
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
    initStory,
    finishCreation,
    generateStoryArc,
    rebuildStorySoFar,
    startNextBook,
    retroactivelyInjectClue,
    openEditModal,
    openFormModal,
    requestConfirm,
    showToast
}: DashboardViewProps) {
    const stats = calculateStoryStats(
        story as unknown as Parameters<typeof calculateStoryStats>[0]
    );
    const totalWords = stats.words;
    const readingTimeMin = stats.readingTimeMin;
    const allScenesCount = stats.totalScenes;
    const progress = computeNovelProgressEstimate(story as unknown as Partial<Story>);

    const readingHours = Math.floor(readingTimeMin / 60);
    const readingMins = readingTimeMin % 60;
    const readingTimeDisplay =
        readingHours > 0 ? `${readingHours}h ${readingMins}m` : `${readingMins}m`;

    return (
        <div className="max-w-7xl mx-auto space-y-8 animate-fade-in pb-16">
            <EditorialSubNav
                activeView={view}
                onSelectView={setView}
                story={story as EditorialSubNavProps['story']}
                isInspectorMode={isInspectorMode}
                selectedSequence={selectedSequence}
                selectedScene={selectedScene}
            />
            {/* Split Layout: Left Column (Book Cover & Folio Stats), Right Column (Editorial Canvas) */}
            <div className="flex flex-col xl:flex-row gap-4 xl:gap-8 items-stretch xl:items-start">
                <DashboardFolioSidebar
                    story={story}
                    setStory={setStory}
                    theme={theme}
                    loadedImages={loadedImages}
                    loadingCover={loadingCover}
                    coverUploadInputRef={coverUploadInputRef}
                    generateCoverImage={generateCoverImage}
                    handleCoverUpload={handleCoverUpload}
                    deleteCoverImage={deleteCoverImage}
                    storyAudioSummary={storyAudioSummary}
                    availableSceneAudioMap={availableSceneAudioMap}
                    readingProgress={readingProgress}
                    enterReaderMode={enterReaderMode}
                    loading={loading}
                    setView={setView}
                    setEditorialScopeSceneId={setEditorialScopeSceneId}
                    handleExportEpub={handleExportEpub}
                    handleDownloadStoryAudio={handleDownloadStoryAudio}
                    handleExportAudioDramaTxt={handleExportAudioDramaTxt}
                    handleExportMarkdown={handleExportMarkdown}
                    handleExportPdf={handleExportPdf}
                    isExportingStoryAudio={isExportingStoryAudio}
                    isExportingSequenceAudio={isExportingSequenceAudio}
                    isExportingSceneAudio={isExportingSceneAudio}
                    isAudioAutopilotRunning={isAudioAutopilotRunning}
                    isAudioAutopilotQueued={isAudioAutopilotQueued}
                    handleToggleAudioAutopilot={handleToggleAudioAutopilot}
                    handleResetStoryStage={handleResetStoryStage}
                    showToast={showToast}
                    progress={progress}
                    allScenesCount={allScenesCount}
                    totalWords={totalWords}
                    readingTimeDisplay={readingTimeDisplay}
                />

                {/* RIGHT COLUMN: Rich Editorial Canvas (Full-Width Stacked Structure) */}
                <div className="contents xl:block flex-1 xl:space-y-6 min-w-0 w-full">
                    <DashboardInitializationBanner
                        story={story}
                        loading={loading}
                        continuousAutopilot={continuousAutopilot}
                        initializingStoryId={initializingStoryId}
                        initStory={initStory}
                        finishCreation={finishCreation}
                    />

                    <DashboardStorySoFar
                        story={story}
                        setStory={setStory}
                        loading={loading}
                        continuousAutopilot={continuousAutopilot}
                        rebuildStorySoFar={rebuildStorySoFar}
                        openEditModal={openEditModal}
                        showToast={showToast}
                        stats={stats}
                    />

                    <StoryArcSection
                        story={story}
                        setStory={setStory}
                        loading={loading}
                        generateStoryArc={generateStoryArc}
                        requestConfirm={requestConfirm}
                        openEditModal={openEditModal}
                    />

                    {/* Series Plan card: only for a series, or to start a sequel */}
                    <DashboardSeriesPanel
                        story={story}
                        setStory={setStory}
                        loading={loading}
                        startNextBook={startNextBook}
                        openEditModal={openEditModal}
                        openFormModal={openFormModal}
                        requestConfirm={requestConfirm}
                    />

                    {/* Serial card: only for a serial */}
                    <DashboardSerialPanel story={story} />

                    <SecretsAndBeliefs
                        story={story}
                        setStory={setStory}
                        isInspectorMode={isInspectorMode}
                        openFormModal={openFormModal}
                        requestConfirm={requestConfirm}
                        retroactivelyInjectClue={retroactivelyInjectClue}
                        loading={loading}
                    />

                    <StyleSections
                        story={story}
                        setStory={setStory}
                        isInspectorMode={isInspectorMode}
                        openEditModal={openEditModal}
                    />

                    <ThreadSections
                        story={story}
                        setStory={setStory}
                        isInspectorMode={isInspectorMode}
                        openEditModal={openEditModal}
                    />

                    <PinnedFacts
                        story={story}
                        setStory={setStory}
                        openEditModal={openEditModal}
                        openFormModal={openFormModal}
                        requestConfirm={requestConfirm}
                    />

                    <PronunciationSection
                        list={story.pronunciations}
                        onChange={(pronunciations) => setStory((prev) => ({ ...prev, pronunciations }))}
                    />
                </div>
            </div>
        </div>
    );
}
