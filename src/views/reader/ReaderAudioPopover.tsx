/**
 * @module views/reader/ReaderAudioPopover
 * What opens above the audio bar: the scenes to listen to, whether the page follows the voice, the
 * voice where one reads everything, and on a phone the speed, which has no room on the bar.
 */

import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { RecordedMark, Switch } from '@/components';
import { ChevronRight } from '@/components/icons';
import { KOKORO_VOICE_GROUPS } from '@/config';
import { nextTtsSpeed } from '@/domain/audio';
import type { ReaderAudioPlayerProps, ReaderSceneEntry } from './readerTypes';

type ReaderAudioPopoverProps = Pick<
    ReaderAudioPlayerProps,
    | 'story'
    | 'readerSettings'
    | 'updateReaderSetting'
    | 'changeTtsVoice'
    | 'setView'
    | 'setSettingsTab'
    | 'availableSceneAudioMap'
    | 'playStoredOrLiveSceneAudio'
    | 'playSceneAudio'
    | 'jumpToReaderScene'
    | 'getSceneAudioStatus'
    | 'playbackSpeed'
> & {
    playableScenes: ReaderSceneEntry[];
    playingScIdx: number;
    playingSeq: number;
    setIsAudioSettingsOpen: Dispatch<SetStateAction<boolean>>;
    tierIdx: number;
};

const KOKORO_TIER = 1;
const ROW = 'flex items-center justify-between gap-3 min-h-11 md:min-h-[2.5rem]';
const PRESSED_ROW = `${ROW} -mx-2.5 px-2.5 w-[calc(100%+1.25rem)] rounded-lg text-left hover:bg-wash cursor-pointer transition-colors`;

export function ReaderAudioPopover({
    story,
    readerSettings,
    updateReaderSetting,
    changeTtsVoice,
    setView,
    setSettingsTab,
    availableSceneAudioMap = {},
    playStoredOrLiveSceneAudio,
    playSceneAudio,
    jumpToReaderScene,
    getSceneAudioStatus,
    playbackSpeed,
    playableScenes,
    playingScIdx,
    playingSeq,
    setIsAudioSettingsOpen,
    tierIdx
}: ReaderAudioPopoverProps) {
    const listRef = useRef<HTMLUListElement | null>(null);
    // In a long book the scene being read is far down the list.
    useEffect(() => {
        const list = listRef.current;
        const current = list?.querySelector<HTMLElement>('[aria-current]');
        if (list && current) list.scrollTop = current.offsetTop - list.clientHeight / 3;
    }, []);

    const statusOf = ({ seqIdx, sceneIdx }: ReaderSceneEntry): string =>
        getSceneAudioStatus
            ? getSceneAudioStatus(seqIdx, sceneIdx).status
            : availableSceneAudioMap?.[`${seqIdx}-${sceneIdx}`]
              ? 'ready'
              : 'none';
    const listenTo = ({ seqIdx, sceneIdx }: ReaderSceneEntry) => {
        setIsAudioSettingsOpen(false);
        if (playSceneAudio) {
            playSceneAudio(seqIdx, sceneIdx, { autoplay: true, follow: true });
        } else if (playStoredOrLiveSceneAudio) {
            jumpToReaderScene?.(seqIdx, sceneIdx);
            playStoredOrLiveSceneAudio(seqIdx, sceneIdx, 'story');
        }
    };
    const isFollowing = readerSettings.ttsAutoFollow !== false;
    const voice =
        !readerSettings.ttsVoice || readerSettings.ttsVoice === 'system_native'
            ? 'af_heart'
            : readerSettings.ttsVoice;

    return (
        <div className="pb-2 border-b reader-ui-border max-h-[60vh] overflow-y-auto flex flex-col animate-fade-in">
            {playableScenes.length > 0 && (
                <ul ref={listRef} className="relative max-h-60 min-h-[5.5rem] overflow-y-auto pb-1">
                    {playableScenes.map((entry) => {
                        const isCurrent = entry.seqIdx === playingSeq && entry.sceneIdx === playingScIdx;
                        return (
                            <li key={`${entry.seqIdx}-${entry.sceneIdx}`}>
                                <button
                                    type="button"
                                    onClick={() => listenTo(entry)}
                                    aria-current={isCurrent || undefined}
                                    className={`w-full min-h-11 md:min-h-[2rem] px-2.5 rounded-lg text-left flex items-center gap-2 text-sm transition-colors cursor-pointer ${
                                        isCurrent
                                            ? 'bg-gold-tint text-gold-ink font-semibold'
                                            : 'hover:bg-wash'
                                    }`}
                                >
                                    <span className="tabular-nums text-xs shrink-0">
                                        {entry.seqIdx + 1}.{entry.sceneIdx + 1}
                                    </span>
                                    <span className="flex-1 min-w-0 truncate">
                                        {entry.scene?.title || `Scene ${entry.sceneIdx + 1}`}
                                    </span>
                                    <RecordedMark status={statusOf(entry)} hasRoom />
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}

            <div className="px-2.5 pt-2 border-t reader-ui-border text-sm shrink-0">
                <button
                    type="button"
                    onClick={() => updateReaderSetting('ttsSpeed', nextTtsSpeed(playbackSpeed))}
                    className={`${PRESSED_ROW} md:hidden`}
                >
                    <span>Speed</span>
                    <span className="tabular-nums font-bold">{playbackSpeed}×</span>
                </button>
                <label className={`${ROW} cursor-pointer`}>
                    <span>Follow the voice</span>
                    <Switch
                        name="Follow the voice"
                        checked={isFollowing}
                        onChange={(next) => updateReaderSetting('ttsAutoFollow', next)}
                    />
                </label>
                {tierIdx === KOKORO_TIER && story?.writing_mode !== 'audio_drama' && (
                    <label className={ROW}>
                        <span>Voice</span>
                        <select
                            value={voice}
                            onChange={(e) =>
                                changeTtsVoice
                                    ? changeTtsVoice(e.target.value)
                                    : updateReaderSetting('ttsVoice', e.target.value)
                            }
                            className="min-w-0 min-h-11 md:min-h-[2.25rem] bg-surface border reader-ui-border rounded-xl px-2.5 text-sm max-md:text-base text-ink-800 outline-none cursor-pointer"
                        >
                            {KOKORO_VOICE_GROUPS.map((group) => {
                                const voices = group.voices.filter((one) => one.id !== 'system_native');
                                return voices.length === 0 ? null : (
                                    <optgroup key={group.label} label={group.label}>
                                        {voices.map((one) => (
                                            <option key={one.id} value={one.id}>
                                                {one.name}
                                            </option>
                                        ))}
                                    </optgroup>
                                );
                            })}
                        </select>
                    </label>
                )}
                <button
                    type="button"
                    onClick={() => {
                        setIsAudioSettingsOpen(false);
                        setView('settings');
                        setSettingsTab?.('audio_drama');
                    }}
                    className={PRESSED_ROW}
                >
                    <span>Audio settings</span>
                    <ChevronRight size={15} />
                </button>
            </div>
        </div>
    );
}
