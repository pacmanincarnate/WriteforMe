/**
 * @module views/areas/ReaderAreaView
 * Phase 7b: the reader view branch, lifted verbatim out of src/App.tsx.
 *
 * Pure props forwarding: every value arrives inside the domain composer
 * results; no stores are read and no globals are published here.
 */

import { handOff } from '@/compat/shellBoundary';
import type { UseAudioDomainResult, UseReaderDomainResult, UseShellDomainResult, UseStoryDomainResult } from '@/hooks';
import { ReaderView } from '../reader/ReaderView';

export interface ReaderAreaViewProps {
    storyDomain: UseStoryDomainResult;
    shellDomain: UseShellDomainResult;
    readerDomain: UseReaderDomainResult;
    audioDomain: UseAudioDomainResult;
}

export function ReaderAreaView(props: ReaderAreaViewProps) {
    const { story, setStory } = props.storyDomain;
    const { isFollowingAudio, returnToAudioNonce, selectedScene, selectedSequence, setIsFollowingAudio, setSettingsTab, setView, showToast } = props.shellDomain;
    const {
        currentChapter, currentChapterIndex, currentFlatSceneIndex, currentReaderSceneItem, flatStoryScenes,
        goToNextReaderChapter, goToNextReaderScene, goToPrevReaderChapter, handleReaderTouchEnd,
        handleReaderTouchMove, handleReaderTouchStart, isAppearanceOpen, isFullscreen, isProgrammaticScrollRef,
        isReaderHudVisible, isSceneTransitioning, isTocOpen, isTouchDragging, jumpToReaderChapter,
        jumpToReaderScene, justTappedRef, pageSlideDirection, readerColumnsContainerRef, readerContainerWidth,
        readerPageIndex, readerPageIndexRef, readerScrollContainerRef, readerSettings, readerTotalPages,
        readingProgress, resetReaderHudTimer, returnToActiveAudio, saveReadingProgress, scrollReaderToElement,
        setIsAppearanceOpen, setIsTocOpen, setTocSearchQuery, setVisibleScrollChapter, storyChapters,
        tocSearchQuery, toggleFullscreen, toggleReaderHud, touchDragOffset, touchHasDraggedRef, turnReaderPage,
        updateReaderSetting, visibleScrollChapter, visibleScrollSceneRef
    } = props.readerDomain;
    const {
        audioDramaActiveEmotion, audioDramaActiveSpeaker, audioDramaSettings, availableSceneAudioMap,
        changeTtsVoice, getSceneAudioStatus, handleDownloadSceneAudio, handleDownloadSequenceAudio,
        handleToggleAudioAutopilot, initTtsEngine, isAnyAudioPlaying, isAudioAutopilotQueued,
        isAudioAutopilotRunning, isAudioDramaModeActive, isAuditioningVoice, isExportingSceneAudio,
        isExportingSequenceAudio, isPlayingMasterSceneMp3, playSceneAudio, playStoredOrLiveSceneAudio,
        requestChunkAudio, setTtsCurrentTime, setTtsError, setTtsIsMiniPlayerVisible, skipAudioScene,
        skipTtsChunk, startTtsFromProse, stopAllAudioPlayback, stopTtsPlayback, storyAudioSummary,
        toggleTtsPlayPause, ttsActiveDevice, ttsAudioRef, ttsCurrentChunkIndex, ttsCurrentTime, ttsDuration,
        ttsError, ttsGeneratingElapsedSec, ttsIsMiniPlayerVisible, ttsPlayingScene, ttsProgress, ttsQueue,
        ttsResolvedSource, ttsStatus, ttsStatusMessage, updateAudioDramaSetting
    } = props.audioDomain;

    return (
        <ReaderView
            story={story}
            selectedSequence={selectedSequence}
            selectedScene={selectedScene}
            currentReaderSceneItem={currentReaderSceneItem}
            flatStoryScenes={flatStoryScenes}
            currentFlatSceneIndex={currentFlatSceneIndex}
            storyChapters={storyChapters}
            currentChapterIndex={currentChapterIndex}
            currentChapter={currentChapter}
            visibleScrollChapter={visibleScrollChapter}
            setVisibleScrollChapter={setVisibleScrollChapter}
            jumpToReaderChapter={handOff(jumpToReaderChapter)}
            goToNextReaderChapter={goToNextReaderChapter}
            goToPrevReaderChapter={goToPrevReaderChapter}
            readerSettings={handOff(readerSettings)}
            updateReaderSetting={handOff(updateReaderSetting)}
            readerPageIndex={readerPageIndex}
            readerPageIndexRef={readerPageIndexRef}
            readerTotalPages={readerTotalPages}
            readerContainerWidth={readerContainerWidth}
            readingProgress={handOff(readingProgress)}
            saveReadingProgress={saveReadingProgress}
            isReaderHudVisible={isReaderHudVisible}
            toggleReaderHud={toggleReaderHud}
            resetReaderHudTimer={resetReaderHudTimer}
            isTocOpen={isTocOpen}
            setIsTocOpen={setIsTocOpen}
            isAppearanceOpen={isAppearanceOpen}
            setIsAppearanceOpen={setIsAppearanceOpen}
            tocSearchQuery={tocSearchQuery}
            setTocSearchQuery={setTocSearchQuery}
            isFullscreen={isFullscreen}
            toggleFullscreen={toggleFullscreen}
            pageSlideDirection={pageSlideDirection}
            isSceneTransitioning={isSceneTransitioning}
            readerColumnsContainerRef={readerColumnsContainerRef}
            readerScrollContainerRef={readerScrollContainerRef}
            handleReaderTouchStart={handleReaderTouchStart}
            handleReaderTouchMove={handleReaderTouchMove}
            handleReaderTouchEnd={handleReaderTouchEnd}
            touchDragOffset={touchDragOffset}
            isTouchDragging={isTouchDragging}
            touchHasDraggedRef={touchHasDraggedRef}
            justTappedRef={justTappedRef}
            turnReaderPage={turnReaderPage}
            jumpToReaderScene={handOff(jumpToReaderScene)}
            goToNextReaderScene={goToNextReaderScene}
            setView={setView}
            ttsStatus={ttsStatus}
            ttsProgress={ttsProgress}
            ttsStatusMessage={ttsStatusMessage}
            ttsActiveDevice={handOff(ttsActiveDevice)}
            ttsError={ttsError}
            setTtsError={handOff(setTtsError)}
            startTtsFromProse={startTtsFromProse}
            requestChunkAudio={requestChunkAudio}
            setSettingsTab={setSettingsTab}
            ttsIsMiniPlayerVisible={ttsIsMiniPlayerVisible}
            setTtsIsMiniPlayerVisible={setTtsIsMiniPlayerVisible}
            ttsQueue={ttsQueue}
            ttsCurrentChunkIndex={ttsCurrentChunkIndex}
            ttsCurrentTime={ttsCurrentTime}
            ttsDuration={ttsDuration}
            setTtsCurrentTime={setTtsCurrentTime}
            toggleTtsPlayPause={toggleTtsPlayPause}
            stopTtsPlayback={stopTtsPlayback}
            skipTtsChunk={skipTtsChunk}
            initTtsEngine={initTtsEngine}
            showToast={showToast}
            changeTtsVoice={changeTtsVoice}
            scrollReaderToElement={scrollReaderToElement}
            visibleScrollSceneRef={visibleScrollSceneRef}
            isProgrammaticScrollRef={isProgrammaticScrollRef}
            audioDramaSettings={audioDramaSettings}
            updateAudioDramaSetting={updateAudioDramaSetting}
            audioDramaActiveSpeaker={audioDramaActiveSpeaker}
            audioDramaActiveEmotion={audioDramaActiveEmotion}
            isAudioDramaModeActive={isAudioDramaModeActive}
            handleDownloadSceneAudio={handleDownloadSceneAudio}
            isExportingSceneAudio={isExportingSceneAudio}
            handleDownloadSequenceAudio={handleDownloadSequenceAudio}
            isExportingSequenceAudio={isExportingSequenceAudio}
            ttsGeneratingElapsedSec={ttsGeneratingElapsedSec}
            availableSceneAudioMap={availableSceneAudioMap}
            playStoredOrLiveSceneAudio={handOff(playStoredOrLiveSceneAudio)}
            playSceneAudio={playSceneAudio}
            ttsPlayingScene={ttsPlayingScene}
            ttsResolvedSource={handOff(ttsResolvedSource)}
            isFollowingAudio={isFollowingAudio}
            setIsFollowingAudio={setIsFollowingAudio}
            returnToActiveAudio={returnToActiveAudio}
            returnToAudioNonce={returnToAudioNonce}
            skipAudioScene={skipAudioScene}
            getSceneAudioStatus={getSceneAudioStatus}
            storyAudioSummary={storyAudioSummary}
            isPlayingMasterSceneMp3={isPlayingMasterSceneMp3}
            ttsAudioRef={ttsAudioRef}
            isAudioAutopilotRunning={isAudioAutopilotRunning}
            isAudioAutopilotQueued={isAudioAutopilotQueued}
            handleToggleAudioAutopilot={handleToggleAudioAutopilot}
            setStory={setStory}
            isAuditioningVoice={isAuditioningVoice}
            isAnyAudioPlaying={isAnyAudioPlaying}
            stopAllAudioPlayback={stopAllAudioPlayback}
        />
    );
}