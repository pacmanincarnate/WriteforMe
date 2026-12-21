/**
 * @module views/dashboard/DashboardView
 * Story Overview Dashboard (`view === 'dashboard'`): folio sidebar plus the right
 * editorial canvas — initialization banner, Story So Far, Macro Story Arc,
 * series/serial/GESM cards, Genre/Tone/Prose style controls, narrative threads,
 * character arcs, and the Continuity Ledger. Card sections live in sibling
 * Dashboard* products; this orchestrator owns shared derived values.
 */

import { DashboardInitializationBanner } from './DashboardInitializationBanner';
import { DashboardStorySoFar } from './DashboardStorySoFar';
import { DashboardMacroArc } from './DashboardMacroArc';
import { DashboardGenreTone } from './DashboardGenreTone';
import { DashboardProseEngineering } from './DashboardProseEngineering';
import { DashboardNarrativeThreads } from './DashboardNarrativeThreads';
import { DashboardContinuityLedger } from './DashboardContinuityLedger';
import { EditorialSubNav, type EditorialSubNavProps } from '@/components';
import { calculateStoryStats } from '@/domain/story';
import { DashboardEpistemicPanel } from './DashboardEpistemicPanel';
import { DashboardFolioSidebar } from './DashboardFolioSidebar';
import { DashboardSerialPanel } from './DashboardSerialPanel';
import { DashboardSeriesPanel } from './DashboardSeriesPanel';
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
    loadingStep,
    initializingStoryId,
    continuousAutopilot,
    isRunningEditorialHarness,
    setEditorialScopeSceneId,
    runAutonomousEditorialHarness,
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
    generateStoryArc,
    rebuildStorySoFar,
    startNextBook,
    epistemicViewTab,
    setEpistemicViewTab,
    epistemicScrubberCoord,
    setEpistemicScrubberCoord,
    epistemicFilterChar,
    setEpistemicFilterChar,
    epistemicSearchQuery,
    setEpistemicSearchQuery,
    setEditingPropModal,
    setEditingBeliefModal,
    handleDeleteProposition,
    handleInvalidateBelief,
    retroactivelyInjectClue,
    openEditModal,
    openFormModal,
    requestConfirm,
    showToast,
    memoryHealthOptions
}: DashboardViewProps) {
    const stats = calculateStoryStats(
        story as unknown as Parameters<typeof calculateStoryStats>[0]
    );
    const totalWords = stats.words;
    const readingTimeMin = stats.readingTimeMin;
    const allScenesCount = stats.totalScenes;
    const draftedScenesCount = stats.completedScenes + stats.draftedScenes;
    const progressPercent =
        allScenesCount > 0
            ? Math.min(100, Math.round((draftedScenesCount / allScenesCount) * 100))
            : 0;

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
                    isInspectorMode={isInspectorMode}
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
                    isRunningEditorialHarness={isRunningEditorialHarness}
                    setView={setView}
                    setEditorialScopeSceneId={setEditorialScopeSceneId}
                    runAutonomousEditorialHarness={runAutonomousEditorialHarness}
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
                    progressPercent={progressPercent}
                    draftedScenesCount={draftedScenesCount}
                    allScenesCount={allScenesCount}
                    totalWords={totalWords}
                    readingTimeDisplay={readingTimeDisplay}
                />

                {/* RIGHT COLUMN: Rich Editorial Canvas (Full-Width Stacked Structure) */}
                <div className="contents xl:block flex-1 xl:space-y-6 min-w-0 w-full">
                    <DashboardInitializationBanner
                        setView={setView}
                        story={story}
                        loading={loading}
                        loadingStep={loadingStep}
                        initializingStoryId={initializingStoryId}
                        continuousAutopilot={continuousAutopilot}
                        initStory={initStory}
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

                    <DashboardMacroArc
                        story={story}
                        setStory={setStory}
                        loading={loading}
                        initializingStoryId={initializingStoryId}
                        generateStoryArc={generateStoryArc}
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

                    {/* Secret Vault & Epistemic State Machine (GESM) Card */}
                    <DashboardEpistemicPanel
                        story={story}
                        setStory={setStory}
                        isInspectorMode={isInspectorMode}
                        epistemicViewTab={epistemicViewTab}
                        setEpistemicViewTab={setEpistemicViewTab}
                        epistemicScrubberCoord={epistemicScrubberCoord}
                        setEpistemicScrubberCoord={setEpistemicScrubberCoord}
                        epistemicFilterChar={epistemicFilterChar}
                        setEpistemicFilterChar={setEpistemicFilterChar}
                        epistemicSearchQuery={epistemicSearchQuery}
                        setEpistemicSearchQuery={setEpistemicSearchQuery}
                        setEditingPropModal={setEditingPropModal}
                        setEditingBeliefModal={setEditingBeliefModal}
                        handleDeleteProposition={handleDeleteProposition}
                        handleInvalidateBelief={handleInvalidateBelief}
                        retroactivelyInjectClue={retroactivelyInjectClue}
                        openEditModal={openEditModal}
                    />

                    <DashboardGenreTone
                        story={story}
                        setStory={setStory}
                        isInspectorMode={isInspectorMode}
                        openEditModal={openEditModal}
                    />

                    <DashboardProseEngineering
                        story={story}
                        setStory={setStory}
                        isInspectorMode={isInspectorMode}
                        openEditModal={openEditModal}
                        totalWords={totalWords}
                    />

                    <DashboardNarrativeThreads
                        story={story}
                        setStory={setStory}
                        isInspectorMode={isInspectorMode}
                        initializingStoryId={initializingStoryId}
                        openEditModal={openEditModal}
                    />

                    <DashboardContinuityLedger
                        story={story}
                        setStory={setStory}
                        openEditModal={openEditModal}
                        openFormModal={openFormModal}
                        requestConfirm={requestConfirm}
                        showToast={showToast}
                        memoryHealthOptions={memoryHealthOptions}
                    />
                </div>
            </div>
        </div>
    );
}
