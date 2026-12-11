/**
 * @module views/reader/ReaderAudioPlayer
 * Floating unified Novel & Audio Drama mini-player inside ReaderView,
 * including scene-jump popover, timeline scrubber, speed cycle, and error recovery card.
 */

import { useRef, useState } from 'react';
import { READER_AUDIO_KEY_LABELS } from '@/domain/audio';
import { useReaderAudioClearance } from '@/hooks/useReaderAudioClearance';
import { useReaderAudioHotkeys } from '@/hooks/useReaderAudioHotkeys';
import { formatPlaybackTime } from './measureReaderPages';
import { ReaderAudioControls } from './ReaderAudioControls';
import { ReaderAudioErrorCard } from './ReaderAudioErrorCard';
import { ReaderAudioPopover } from './ReaderAudioPopover';
import type { ReaderAudioPlayerProps } from './readerTypes';

export function ReaderAudioPlayer({
    isReaderHudVisible,
    story,
    activeChapterIdx,
    selectedScene,
    currentReaderSceneItem,
    flatStoryScenes = [],
    readerSettings,
    updateReaderSetting,
    playbackSpeed,
    ttsStatus,
    ttsProgress,
    ttsStatusMessage,
    ttsError,
    setTtsError,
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
    audioDramaSettings,
    updateAudioDramaSetting,
    audioDramaActiveSpeaker,
    requestChunkAudio,
    setView,
    setSettingsTab,
    availableSceneAudioMap = {},
    playStoredOrLiveSceneAudio,
    playSceneAudio,
    jumpToReaderScene,
    ttsPlayingScene,
    ttsResolvedSource,
    isFollowingAudio = true,
    returnToActiveAudio,
    skipAudioScene,
    getSceneAudioStatus,
    isPlayingMasterSceneMp3 = false,
    ttsAudioRef,
    isAuditioningVoice = false,
    stopAllAudioPlayback,
    onClearanceChange
}: ReaderAudioPlayerProps) {
    const [isAudioSettingsOpen, setIsAudioSettingsOpen] = useState(false);
    const barRef = useRef<HTMLDivElement | null>(null);
    useReaderAudioClearance(barRef, true, isAudioSettingsOpen, onClearanceChange);

    const activeQueueItem = ttsQueue[ttsCurrentChunkIndex] || null;
    const playingSeq = ttsPlayingScene?.seqIdx ?? activeChapterIdx;
    const playingScIdx = ttsPlayingScene?.sceneIdx ?? (selectedScene || 0);
    const playableScenes = (flatStoryScenes || []).filter((sc) => sc.hasProse);
    const playingPlayableIdx = playableScenes.findIndex(
        (sc) => sc.seqIdx === playingSeq && sc.sceneIdx === playingScIdx
    );
    const playingFlatIdx = (flatStoryScenes || []).findIndex(
        (sc) => sc.seqIdx === playingSeq && sc.sceneIdx === playingScIdx
    );
    const playingSceneObj = (flatStoryScenes || [])[playingFlatIdx] || currentReaderSceneItem;
    const playingTitle =
        playingSceneObj?.scene?.title || `Chapter ${playingSeq + 1} · Scene ${playingScIdx + 1}`;

    const isBusy =
        ttsStatus === 'loading-library' ||
        ttsStatus === 'loading-model' ||
        ttsStatus === 'generating';
    const isStoredAudio = isPlayingMasterSceneMp3 || ttsResolvedSource?.mode === 'stored';
    const tierIdx = ttsResolvedSource?.tier ?? (audioDramaSettings?.pipelineTier ?? 4);
    const defaultTierLabel =
        tierIdx === 4
            ? 'Drama-3'
            : tierIdx === 3
              ? 'Drama-3 Per-Line'
              : tierIdx === 2
                ? 'Breeze 2'
                : tierIdx === 1
                  ? 'Kokoro'
                  : 'Device Voice';
    const engineLabel = ttsResolvedSource?.engineLabel || defaultTierLabel;
    const activeSpeaker =
        activeQueueItem?.speaker ||
        (audioDramaActiveSpeaker && audioDramaActiveSpeaker !== 'Narrator'
            ? audioDramaActiveSpeaker
            : null);

    const statusSubtitle =
        ttsStatus === 'loading-library' || ttsStatus === 'loading-model'
            ? ttsStatusMessage || `Loading voice model · ${ttsProgress}%`
            : ttsStatus === 'generating'
              ? `Generating audio${ttsGeneratingElapsedSec > 0 ? ` · ${ttsGeneratingElapsedSec}s` : '...'}`
              : isStoredAudio
                ? `Saved Audio · ${formatPlaybackTime(ttsCurrentTime)} / ${formatPlaybackTime(ttsDuration)}`
                : `Live · ${engineLabel}${activeSpeaker ? ` · ${activeSpeaker}` : ''}${
                      ttsDuration > 0
                          ? ` · ${formatPlaybackTime(ttsCurrentTime)} / ${formatPlaybackTime(ttsDuration)}`
                          : ttsQueue.length > 1
                            ? ` · ${ttsCurrentChunkIndex + 1}/${ttsQueue.length}`
                            : ''
                  }`;

    const jumpToRelativeScene = (delta: number) => {
        if (skipAudioScene) {
            skipAudioScene(delta);
            return;
        }
        if (!playableScenes.length) return;
        const baseIdx = playingPlayableIdx >= 0 ? playingPlayableIdx : 0;
        const target = playableScenes[baseIdx + delta];
        if (!target) return;
        if (playSceneAudio) {
            playSceneAudio(target.seqIdx, target.sceneIdx, { autoplay: true, follow: true });
        } else if (playStoredOrLiveSceneAudio) {
            jumpToReaderScene?.(target.seqIdx, target.sceneIdx);
            playStoredOrLiveSceneAudio(target.seqIdx, target.sceneIdx, 'story');
        }
    };

    // A deliberate audio action brings the page back to the voice.
    const rejoinAudio = () => {
        if (!isFollowingAudio && readerSettings.ttsAutoFollow !== false) returnToActiveAudio?.();
    };
    const seekStored = (deltaSec: number) => {
        const audio = ttsAudioRef?.current;
        if (!audio) return;
        const limit = Number.isFinite(ttsDuration) && ttsDuration > 0 ? ttsDuration : 99999;
        const nextT = Math.min(limit, Math.max(0, (audio.currentTime || 0) + deltaSec));
        audio.currentTime = nextT;
        setTtsCurrentTime?.(nextT);
    };
    const canStepBack = isStoredAudio || ttsCurrentChunkIndex > 0;
    const canStepForward =
        isStoredAudio || (ttsQueue.length > 0 && ttsCurrentChunkIndex < ttsQueue.length - 1);
    const step = (direction: -1 | 1) => {
        if (!(direction < 0 ? canStepBack : canStepForward)) return;
        if (isStoredAudio) seekStored(direction * 15);
        else skipTtsChunk(direction);
        rejoinAudio();
    };
    const stepBack = () => step(-1);
    const stepForward = () => step(1);
    const togglePlayback = () => {
        if (isAuditioningVoice && stopAllAudioPlayback) {
            stopAllAudioPlayback();
            return;
        }
        toggleTtsPlayPause();
    };
    // The arrows belong to the page until the voice is running.
    const arrowsSeek = ttsStatus === 'playing';
    useReaderAudioHotkeys({
        toggle: togglePlayback,
        back: arrowsSeek ? stepBack : undefined,
        forward: arrowsSeek ? stepForward : undefined
    });
    const backKey = arrowsSeek ? ` (${READER_AUDIO_KEY_LABELS.back})` : '';
    const forwardKey = arrowsSeek ? ` (${READER_AUDIO_KEY_LABELS.forward})` : '';

    const hasPrevScene = playingPlayableIdx > 0;
    const hasNextScene =
        playingPlayableIdx >= 0
            ? playingPlayableIdx < playableScenes.length - 1
            : playableScenes.some(
                  (sc) =>
                      sc.seqIdx > playingSeq ||
                      (sc.seqIdx === playingSeq && sc.sceneIdx > playingScIdx)
              );

    return (
        <div
            ref={barRef}
            className={`reader-tts-floating-bar rounded-2xl p-2.5 sm:px-3.5 sm:py-2.5 shadow-xl space-y-2 animate-fade-in ${
                !isReaderHudVisible ? 'opacity-95 hover:opacity-100' : ''
            }`}
            onClick={(e) => e.stopPropagation()}
        >
            {isAudioSettingsOpen && (
                <ReaderAudioPopover
                    story={story}
                    readerSettings={readerSettings}
                    updateReaderSetting={updateReaderSetting}
                    changeTtsVoice={changeTtsVoice}
                    setView={setView}
                    setSettingsTab={setSettingsTab}
                    availableSceneAudioMap={availableSceneAudioMap}
                    playStoredOrLiveSceneAudio={playStoredOrLiveSceneAudio}
                    playSceneAudio={playSceneAudio}
                    jumpToReaderScene={jumpToReaderScene}
                    getSceneAudioStatus={getSceneAudioStatus}
                    hasNextScene={hasNextScene}
                    hasPrevScene={hasPrevScene}
                    jumpToRelativeScene={jumpToRelativeScene}
                    playableScenes={playableScenes}
                    playingPlayableIdx={playingPlayableIdx}
                    playingScIdx={playingScIdx}
                    playingSeq={playingSeq}
                    setIsAudioSettingsOpen={setIsAudioSettingsOpen}
                    tierIdx={tierIdx}
                />
            )}

            <ReaderAudioControls
                isAuditioningVoice={isAuditioningVoice}
                isFollowingAudio={isFollowingAudio}
                playbackSpeed={playbackSpeed}
                returnToActiveAudio={returnToActiveAudio}
                stopTtsPlayback={stopTtsPlayback}
                ttsStatus={ttsStatus}
                updateReaderSetting={updateReaderSetting}
                arrowsSeek={arrowsSeek}
                backKey={backKey}
                canStepBack={canStepBack}
                canStepForward={canStepForward}
                forwardKey={forwardKey}
                hasNextScene={hasNextScene}
                hasPrevScene={hasPrevScene}
                isAudioSettingsOpen={isAudioSettingsOpen}
                isBusy={isBusy}
                isStoredAudio={isStoredAudio}
                jumpToRelativeScene={jumpToRelativeScene}
                playingTitle={playingTitle}
                setIsAudioSettingsOpen={setIsAudioSettingsOpen}
                statusSubtitle={statusSubtitle}
                stepBack={stepBack}
                stepForward={stepForward}
                togglePlayback={togglePlayback}
            />

            {isStoredAudio && Number.isFinite(ttsDuration) && ttsDuration > 0 ? (
                <div className="flex items-center gap-2">
                    <span className="text-[0.59375rem] font-mono opacity-60 w-8 text-right shrink-0">
                        {formatPlaybackTime(ttsCurrentTime)}
                    </span>
                    <input
                        type="range"
                        min={0}
                        max={ttsDuration}
                        value={Math.min(
                            ttsDuration,
                            Number.isFinite(ttsCurrentTime) ? ttsCurrentTime : 0
                        )}
                        step="0.5"
                        onChange={(e) => {
                            const val = Number(e.target.value);
                            if (ttsAudioRef?.current) {
                                ttsAudioRef.current.currentTime = val;
                            }
                            if (setTtsCurrentTime) setTtsCurrentTime(val);
                        }}
                        className="flex-1 h-1 bg-wash rounded cursor-pointer accent-gold"
                        title="Scrub audio timeline"
                        aria-label="Audio scrubber"
                    />
                    <span className="text-[0.59375rem] font-mono opacity-60 w-8 shrink-0">
                        {formatPlaybackTime(ttsDuration)}
                    </span>
                </div>
            ) : ttsStatus === 'generating' ? (
                <div className="w-full bg-wash h-1 rounded-full overflow-hidden">
                    <div className="h-full bg-gold/80 animate-pulse w-1/3 rounded-full" />
                </div>
            ) : ttsQueue.length > 0 ? (
                <div className="w-full bg-wash h-1 rounded-full overflow-hidden">
                    <div
                        className="h-full bg-gold transition-all duration-150"
                        style={{
                            width: `${Math.min(100, ((ttsCurrentChunkIndex + 1) / ttsQueue.length) * 100)}%`
                        }}
                    />
                </div>
            ) : null}

            {ttsError && (
                <ReaderAudioErrorCard
                    ttsError={ttsError}
                    setTtsError={setTtsError}
                    ttsQueue={ttsQueue}
                    ttsCurrentChunkIndex={ttsCurrentChunkIndex}
                    skipTtsChunk={skipTtsChunk}
                    showToast={showToast}
                    audioDramaSettings={audioDramaSettings}
                    updateAudioDramaSetting={updateAudioDramaSetting}
                    requestChunkAudio={requestChunkAudio}
                    setView={setView}
                    setSettingsTab={setSettingsTab}
                    playSceneAudio={playSceneAudio}
                    playingSeq={playingSeq}
                    playingScIdx={playingScIdx}
                    jumpToRelativeScene={jumpToRelativeScene}
                />
            )}
        </div>
    );
}
