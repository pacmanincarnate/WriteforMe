/**
 * @module views/reader/ReaderView
 * Full-screen immersive ebook reader view supporting multi-column paginated reading,
 * continuous infinite chapter scroll, Web CSS Custom Highlight API karaoke sync,
 * auto-hiding HUDs, and the composed audio mini-player + TOC/Appearance drawers.
 */

import { useEffect, useRef, useState } from 'react';
import { useReaderAudioFollow, type SpokenLocationState } from '@/hooks/useReaderAudioFollow';
import { DEFAULT_AUDIO_BAR_CLEARANCE } from './measureReaderPages';
import { loadOpenDyslexic } from '@/services/fonts';
import { ReaderAudioPlayer } from './ReaderAudioPlayer';
import { ReaderBottomChrome } from './ReaderBottomChrome';
import { ReaderBreadcrumb } from './ReaderBreadcrumb';
import { ReaderPaginatedView } from './ReaderPaginatedView';
import { ReaderScrollView } from './ReaderScrollView';
import { ReaderTapZones } from './ReaderTapZones';
import { ReaderTopHud } from './ReaderTopHud';
import type { ReaderViewProps } from './readerTypes';
import { ReaderZenProgress } from './ReaderZenProgress';
import { useReaderTtsHighlight } from './useReaderTtsHighlight';

export function ReaderView({
    story,
    selectedSequence,
    selectedScene,
    currentReaderSceneItem,
    flatStoryScenes = [],
    storyChapters = [],
    currentChapterIndex = 0,
    currentChapter = null,
    visibleScrollChapter = 0,
    setVisibleScrollChapter,
    jumpToReaderChapter,
    goToNextReaderChapter,
    readerSettings,
    updateReaderSetting,
    readerPageIndex,
    readerPageIndexRef,
    readerTotalPages,
    readerContainerWidth,
    readingProgress,
    saveReadingProgress,
    isReaderHudVisible,
    toggleReaderHud,
    isTocOpen,
    setIsTocOpen,
    isAppearanceOpen,
    setIsAppearanceOpen,
    tocSearchQuery,
    setTocSearchQuery,
    isFullscreen,
    toggleFullscreen,
    pageSlideDirection,
    isSceneTransitioning,
    readerColumnsContainerRef,
    readerScrollContainerRef,
    handleReaderTouchStart,
    handleReaderTouchMove,
    handleReaderTouchEnd,
    touchDragOffset,
    isTouchDragging,
    touchHasDraggedRef,
    justTappedRef,
    turnReaderPage,
    jumpToReaderScene,
    setView,
    ttsStatus,
    ttsProgress,
    ttsStatusMessage,
    ttsError,
    setTtsError,
    ttsIsMiniPlayerVisible,
    ttsQueue,
    ttsCurrentChunkIndex,
    ttsCurrentTime,
    ttsDuration,
    setTtsCurrentTime,
    ttsGeneratingElapsedSec = 0,
    toggleTtsPlayPause,
    stopTtsPlayback,
    skipTtsChunk,
    showToast,
    changeTtsVoice,
    scrollReaderToElement,
    visibleScrollSceneRef,
    isProgrammaticScrollRef,
    audioDramaSettings,
    updateAudioDramaSetting,
    audioDramaActiveSpeaker,
    requestChunkAudio,
    setSettingsTab,
    availableSceneAudioMap = {},
    playStoredOrLiveSceneAudio,
    playSceneAudio,
    ttsPlayingScene,
    ttsResolvedSource,
    isFollowingAudio = true,
    setIsFollowingAudio,
    returnToActiveAudio,
    returnToAudioNonce = 0,
    skipAudioScene,
    getSceneAudioStatus,
    isPlayingMasterSceneMp3 = false,
    ttsAudioRef,
    isAuditioningVoice = false,
    isAnyAudioPlaying = false,
    stopAllAudioPlayback
}: ReaderViewProps) {
    const activeChapter =
        currentChapter || storyChapters[currentChapterIndex] || storyChapters[0] || null;
    const activeChapterIdx = activeChapter ? activeChapter.chapterIndex : selectedSequence || 0;
    const activeChapterScenes = activeChapter?.scenes || [];
    const hasAnyChapterProse = activeChapterScenes.some((sc) => sc.hasProse);
    const displayChapter =
        readerSettings.readingMode === 'scroll' && storyChapters[visibleScrollChapter]
            ? storyChapters[visibleScrollChapter]
            : activeChapter;

    const [scrollProgressPct, setScrollProgressPct] = useState(0);
    const [audioClearancePx, setAudioClearancePx] = useState<number | null>(null);

    const audioBottomClearance = ttsIsMiniPlayerVisible
        ? audioClearancePx !== null
            ? `${audioClearancePx}px`
            : DEFAULT_AUDIO_BAR_CLEARANCE
        : undefined;

    const playbackSpeed = readerSettings.ttsSpeed || 1.0;
    const activeSpokenLocationRef = useRef<SpokenLocationState | null>(null);
    const [spokenFollowTick, setSpokenFollowTick] = useState(0);

    useEffect(() => {
        (window as Window & { _ellipsisTtsPlaybackRate?: number })._ellipsisTtsPlaybackRate =
            playbackSpeed;
        if (ttsAudioRef?.current) {
            try {
                ttsAudioRef.current.playbackRate = playbackSpeed;
            } catch (e) {
                console.warn('Could not set audio playback rate:', e);
            }
        }
    }, [playbackSpeed, ttsAudioRef]);




    const overallProgressPct =
        storyChapters.length > 0
            ? Math.min(
                  100,
                  Math.round(
                      ((activeChapterIdx +
                          (readerPageIndex + 1) / Math.max(1, readerTotalPages)) /
                          storyChapters.length) *
                          100
                  )
              )
            : 0;




    const themeClass =
        readerSettings.readerTheme === 'sepia'
            ? 'reader-theme-sepia'
            : readerSettings.readerTheme === 'dark'
              ? 'reader-theme-dark'
              : readerSettings.readerTheme === 'oled'
                ? 'reader-theme-oled'
                : 'reader-theme-light';


    // OpenDyslexic ships with the app but is only loaded once someone picks it.
    useEffect(() => {
        if (readerSettings.fontFamily === 'OpenDyslexic') void loadOpenDyslexic();
    }, [readerSettings.fontFamily]);

    useReaderTtsHighlight({
        story,
        selectedScene,
        readerSettings,
        readerTotalPages,
        readerContainerWidth,
        readerColumnsContainerRef,
        readerScrollContainerRef,
        ttsStatus,
        ttsQueue,
        ttsCurrentChunkIndex,
        ttsPlayingScene,
        ttsIsMiniPlayerVisible,
        ttsCurrentTime,
        ttsDuration,
        activeChapterIdx,
        activeSpokenLocationRef,
        setSpokenFollowTick,
        audioClearancePx,
    });

    const { noteManualScroll } = useReaderAudioFollow({
        ttsStatus,
        isFollowingAudio,
        setIsFollowingAudio,
        autoFollow: readerSettings.ttsAutoFollow !== false,
        readingMode: readerSettings.readingMode,
        activeChapterIdx,
        readerTotalPages,
        readerPageIndex,
        readerPageIndexRef,
        turnReaderPage,
        readerScrollContainerRef,
        isProgrammaticScrollRef,
        activeSpokenLocationRef,
        spokenFollowTick,
        returnToAudioNonce,
        audioClearancePx
    });

    return (
        <div
            className={`fixed inset-0 z-50 flex flex-col select-none ${themeClass} transition-colors duration-300 overflow-hidden`}
            onTouchStart={handleReaderTouchStart}
            onTouchMove={handleReaderTouchMove}
            onTouchEnd={handleReaderTouchEnd}
            style={{ touchAction: readerSettings.readingMode === 'paginated' ? 'none' : 'pan-y' }}
        >
            {(readerSettings.readerTheme === 'light' || readerSettings.readerTheme === 'sepia') && (
                <div className="reader-paper-texture" aria-hidden="true" />
            )}

            {/* AMBIENT STICKY CHAPTER BREADCRUMB (Scroll Mode - Visible when HUD is hidden) */}
            <ReaderBreadcrumb
                isReaderHudVisible={isReaderHudVisible}
                readerSettings={readerSettings}
                toggleReaderHud={toggleReaderHud}
                visibleScrollChapter={visibleScrollChapter}
                storyChapters={storyChapters}
                displayChapter={displayChapter}
                scrollProgressPct={scrollProgressPct}
            />

            {/* TOP FLOATING HUD (Auto-Hides) */}
            <ReaderTopHud
                availableSceneAudioMap={availableSceneAudioMap}
                getSceneAudioStatus={getSceneAudioStatus}
                isAppearanceOpen={isAppearanceOpen}
                isAuditioningVoice={isAuditioningVoice}
                isFullscreen={isFullscreen}
                isReaderHudVisible={isReaderHudVisible}
                isTocOpen={isTocOpen}
                readerPageIndex={readerPageIndex}
                readerSettings={readerSettings}
                saveReadingProgress={saveReadingProgress}
                selectedScene={selectedScene}
                selectedSequence={selectedSequence}
                setIsAppearanceOpen={setIsAppearanceOpen}
                setIsTocOpen={setIsTocOpen}
                setView={setView}
                stopAllAudioPlayback={stopAllAudioPlayback}
                story={story}
                toggleFullscreen={toggleFullscreen}
                toggleTtsPlayPause={toggleTtsPlayPause}
                ttsGeneratingElapsedSec={ttsGeneratingElapsedSec}
                ttsPlayingScene={ttsPlayingScene}
                ttsProgress={ttsProgress}
                ttsStatus={ttsStatus}
                ttsStatusMessage={ttsStatusMessage}
                updateReaderSetting={updateReaderSetting}
                visibleScrollChapter={visibleScrollChapter}
                visibleScrollSceneRef={visibleScrollSceneRef}
                activeChapterIdx={activeChapterIdx}
                displayChapter={displayChapter}
            />

            {/* MAIN READING SURFACE */}
            <div
                data-reader-surface="true"
                className={`flex-1 min-h-0 relative w-full h-full overflow-hidden ${
                    readerSettings.readingMode === 'paginated'
                        ? 'flex flex-col justify-center items-center'
                        : 'block'
                }`}
                style={audioBottomClearance ? { paddingBottom: audioBottomClearance } : undefined}
            >
                {readerSettings.readingMode === 'paginated' && (
                    <ReaderTapZones
                        justTappedRef={justTappedRef}
                        touchHasDraggedRef={touchHasDraggedRef}
                        turnReaderPage={turnReaderPage}
                        toggleReaderHud={toggleReaderHud}
                    />
                )}

                {readerSettings.readingMode === 'paginated' ? (
                    <ReaderPaginatedView
                        story={story}
                        goToNextReaderChapter={goToNextReaderChapter}
                        isSceneTransitioning={isSceneTransitioning}
                        isTouchDragging={isTouchDragging}
                        pageSlideDirection={pageSlideDirection}
                        readerColumnsContainerRef={readerColumnsContainerRef}
                        readerContainerWidth={readerContainerWidth}
                        readerPageIndex={readerPageIndex}
                        readerSettings={readerSettings}
                        setView={setView}
                        storyChapters={storyChapters}
                        touchDragOffset={touchDragOffset}
                        ttsIsMiniPlayerVisible={ttsIsMiniPlayerVisible}
                        activeChapter={activeChapter}
                        activeChapterIdx={activeChapterIdx}
                        activeChapterScenes={activeChapterScenes}
                        hasAnyChapterProse={hasAnyChapterProse}
                    />
                ) : (
                    <ReaderScrollView
                        story={story}
                        storyChapters={storyChapters}
                        isProgrammaticScrollRef={isProgrammaticScrollRef}
                        isReaderHudVisible={isReaderHudVisible}
                        isTocOpen={isTocOpen}
                        isAppearanceOpen={isAppearanceOpen}
                        justTappedRef={justTappedRef}
                        readerScrollContainerRef={readerScrollContainerRef}
                        readerSettings={readerSettings}
                        saveReadingProgress={saveReadingProgress}
                        setView={setView}
                        toggleReaderHud={toggleReaderHud}
                        touchHasDraggedRef={touchHasDraggedRef}
                        ttsIsMiniPlayerVisible={ttsIsMiniPlayerVisible}
                        ttsStatus={ttsStatus}
                        visibleScrollChapter={visibleScrollChapter}
                        setVisibleScrollChapter={setVisibleScrollChapter}
                        visibleScrollSceneRef={visibleScrollSceneRef}
                        noteManualScroll={noteManualScroll}
                        setScrollProgressPct={setScrollProgressPct}
                    />
                )}
            </div>

            {/* FLOATING COMPACT AUDIO MINI-PLAYER */}
            {ttsIsMiniPlayerVisible && (
                <ReaderAudioPlayer
                    isReaderHudVisible={isReaderHudVisible}
                    story={story}
                    activeChapterIdx={activeChapterIdx}
                    selectedScene={selectedScene}
                    currentReaderSceneItem={currentReaderSceneItem}
                    flatStoryScenes={flatStoryScenes}
                    readerSettings={readerSettings}
                    updateReaderSetting={updateReaderSetting}
                    playbackSpeed={playbackSpeed}
                    ttsStatus={ttsStatus}
                    ttsProgress={ttsProgress}
                    ttsStatusMessage={ttsStatusMessage}
                    ttsError={ttsError}
                    setTtsError={setTtsError}
                    ttsQueue={ttsQueue}
                    ttsCurrentChunkIndex={ttsCurrentChunkIndex}
                    ttsCurrentTime={ttsCurrentTime}
                    ttsDuration={ttsDuration}
                    setTtsCurrentTime={setTtsCurrentTime}
                    ttsGeneratingElapsedSec={ttsGeneratingElapsedSec}
                    toggleTtsPlayPause={toggleTtsPlayPause}
                    stopTtsPlayback={stopTtsPlayback}
                    skipTtsChunk={skipTtsChunk}
                    showToast={showToast}
                    changeTtsVoice={changeTtsVoice}
                    audioDramaSettings={audioDramaSettings}
                    updateAudioDramaSetting={updateAudioDramaSetting}
                    audioDramaActiveSpeaker={audioDramaActiveSpeaker}
                    requestChunkAudio={requestChunkAudio}
                    setView={setView}
                    setSettingsTab={setSettingsTab}
                    availableSceneAudioMap={availableSceneAudioMap}
                    playStoredOrLiveSceneAudio={playStoredOrLiveSceneAudio}
                    playSceneAudio={playSceneAudio}
                    jumpToReaderScene={jumpToReaderScene}
                    ttsPlayingScene={ttsPlayingScene}
                    ttsResolvedSource={ttsResolvedSource}
                    isFollowingAudio={isFollowingAudio}
                    returnToActiveAudio={returnToActiveAudio}
                    skipAudioScene={skipAudioScene}
                    getSceneAudioStatus={getSceneAudioStatus}
                    isPlayingMasterSceneMp3={isPlayingMasterSceneMp3}
                    ttsAudioRef={ttsAudioRef}
                    isAuditioningVoice={isAuditioningVoice}
                    stopAllAudioPlayback={stopAllAudioPlayback}
                    onClearanceChange={setAudioClearancePx}
                />
            )}

            {/* ZEN AMBIENT PROGRESS LINE */}
            <ReaderZenProgress
                isReaderHudVisible={isReaderHudVisible}
                readerSettings={readerSettings}
                overallProgressPct={overallProgressPct}
                scrollProgressPct={scrollProgressPct}
            />

            {/* BOTTOM FLOATING HUD & PROGRESS BAR */}
            <ReaderBottomChrome
                availableSceneAudioMap={availableSceneAudioMap}
                flatStoryScenes={flatStoryScenes}
                getSceneAudioStatus={getSceneAudioStatus}
                isAnyAudioPlaying={isAnyAudioPlaying}
                isAppearanceOpen={isAppearanceOpen}
                isReaderHudVisible={isReaderHudVisible}
                isTocOpen={isTocOpen}
                jumpToReaderChapter={jumpToReaderChapter}
                jumpToReaderScene={jumpToReaderScene}
                playSceneAudio={playSceneAudio}
                playStoredOrLiveSceneAudio={playStoredOrLiveSceneAudio}
                readerPageIndex={readerPageIndex}
                readerSettings={readerSettings}
                readerTotalPages={readerTotalPages}
                readingProgress={readingProgress}
                saveReadingProgress={saveReadingProgress}
                setIsAppearanceOpen={setIsAppearanceOpen}
                setIsTocOpen={setIsTocOpen}
                setTocSearchQuery={setTocSearchQuery}
                setVisibleScrollChapter={setVisibleScrollChapter}
                stopAllAudioPlayback={stopAllAudioPlayback}
                story={story}
                storyChapters={storyChapters}
                tocSearchQuery={tocSearchQuery}
                updateReaderSetting={updateReaderSetting}
                visibleScrollChapter={visibleScrollChapter}
                scrollReaderToElement={scrollReaderToElement}
                readerScrollContainerRef={readerScrollContainerRef}
                isProgrammaticScrollRef={isProgrammaticScrollRef}
                activeChapter={activeChapter}
                activeChapterIdx={activeChapterIdx}
                displayChapter={displayChapter}
                overallProgressPct={overallProgressPct}
                scrollProgressPct={scrollProgressPct}
            />
        </div>
    );
}
