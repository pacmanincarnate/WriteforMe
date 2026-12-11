/**
 * @module views/reader/ReaderAudioPopover
 * Scene-jump + Kokoro voice-picker popover inside the floating audio bar.
 */

import type { Dispatch, SetStateAction } from 'react';
import { Settings, SkipBack, SkipForward, X } from '@/components/icons';
import { KOKORO_VOICE_GROUPS } from '@/config';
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
> & {
    hasNextScene: boolean;
    hasPrevScene: boolean;
    jumpToRelativeScene: (delta: number) => void;
    playableScenes: ReaderSceneEntry[];
    playingPlayableIdx: number;
    playingScIdx: number;
    playingSeq: number;
    setIsAudioSettingsOpen: Dispatch<SetStateAction<boolean>>;
    tierIdx: number;
};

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
    hasNextScene,
    hasPrevScene,
    jumpToRelativeScene,
    playableScenes,
    playingPlayableIdx,
    playingScIdx,
    playingSeq,
    setIsAudioSettingsOpen,
    tierIdx,
}: ReaderAudioPopoverProps) {
    return (
                <div className="pb-2.5 mb-1 border-b reader-ui-border text-xs space-y-2.5 max-h-[52vh] overflow-y-auto animate-fade-in">
                    <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[0.625rem] font-bold uppercase tracking-wider text-ink-500">
                            Jump &amp; Fast-Forward
                        </span>
                        <button
                            type="button"
                            onClick={() => setIsAudioSettingsOpen(false)}
                            className="text-ink-400 hover:text-ink-800 p-1 rounded-lg cursor-pointer"
                            aria-label="Close playback popover"
                        >
                            <X size={13} />
                        </button>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 bg-wash p-1 rounded-xl border reader-ui-border">
                        <button
                            type="button"
                            onClick={() => jumpToRelativeScene(-1)}
                            disabled={!hasPrevScene}
                            className="px-2.5 py-1 rounded-lg text-[0.6875rem] font-semibold flex items-center gap-1 bg-surface border reader-ui-border hover:bg-lift disabled:opacity-35 cursor-pointer transition-colors"
                            title="Play previous scene"
                        >
                            <SkipBack size={12} />
                            <span>Prev Scene</span>
                        </button>
                        <span className="text-[0.625rem] font-mono font-bold text-ink-600 px-1.5 truncate">
                            {playingPlayableIdx >= 0
                                ? `Scene ${playingPlayableIdx + 1} of ${playableScenes.length}`
                                : `${playableScenes.length} Scenes`}
                        </span>
                        <button
                            type="button"
                            onClick={() => jumpToRelativeScene(1)}
                            disabled={!hasNextScene}
                            className="px-2.5 py-1 rounded-lg text-[0.6875rem] font-semibold flex items-center gap-1 bg-surface border reader-ui-border hover:bg-lift disabled:opacity-35 cursor-pointer transition-colors"
                            title="Fast-forward to next scene"
                        >
                            <span>Next Scene</span>
                            <SkipForward size={12} />
                        </button>
                    </div>

                    {playableScenes.length > 0 && (
                        <div className="max-h-40 overflow-y-auto rounded-xl border reader-ui-border bg-wash/70 divide-y divide-edge/50">
                            {playableScenes.map((sc) => {
                                const isCurrent =
                                    sc.seqIdx === playingSeq && sc.sceneIdx === playingScIdx;
                                const scAudioState = getSceneAudioStatus
                                    ? getSceneAudioStatus(sc.seqIdx, sc.sceneIdx)
                                    : {
                                          status: availableSceneAudioMap?.[
                                              `${sc.seqIdx}-${sc.sceneIdx}`
                                          ]
                                              ? 'ready'
                                              : 'none'
                                      };
                                return (
                                    <button
                                        key={`jump-${sc.seqIdx}-${sc.sceneIdx}`}
                                        type="button"
                                        onClick={() => {
                                            setIsAudioSettingsOpen(false);
                                            if (playSceneAudio) {
                                                playSceneAudio(sc.seqIdx, sc.sceneIdx, {
                                                    autoplay: true,
                                                    follow: true
                                                });
                                            } else if (playStoredOrLiveSceneAudio) {
                                                jumpToReaderScene?.(sc.seqIdx, sc.sceneIdx);
                                                playStoredOrLiveSceneAudio(
                                                    sc.seqIdx,
                                                    sc.sceneIdx,
                                                    'story'
                                                );
                                            }
                                        }}
                                        className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 text-[0.6875rem] transition-colors cursor-pointer ${
                                            isCurrent
                                                ? 'bg-gold-tint text-gold-ink font-bold'
                                                : 'hover:bg-surface/80 text-ink-800'
                                        }`}
                                    >
                                        <div className="flex items-center gap-2 min-w-0 flex-1">
                                            <span
                                                className={`w-2 h-2 rounded-full shrink-0 ${
                                                    scAudioState.status === 'ready'
                                                        ? 'bg-emerald-500'
                                                        : scAudioState.status === 'stale'
                                                          ? 'bg-amber-500'
                                                          : 'border border-ink-400/50'
                                                }`}
                                                title={
                                                    scAudioState.status === 'ready'
                                                        ? 'Saved offline audio'
                                                        : scAudioState.status === 'stale'
                                                          ? 'Audio outdated'
                                                          : 'Live narration'
                                                }
                                            />
                                            <span className="font-mono text-[0.625rem] opacity-65 shrink-0">
                                                Ch {sc.seqIdx + 1}.{sc.sceneIdx + 1}
                                            </span>
                                            <span className="truncate">
                                                {sc.scene?.title || `Scene ${sc.sceneIdx + 1}`}
                                            </span>
                                        </div>
                                        {isCurrent && (
                                            <span className="text-[0.59375rem] font-mono uppercase tracking-wider text-gold-ink shrink-0">
                                                Playing
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <label className="flex items-center gap-2 cursor-pointer select-none text-[0.6875rem] font-medium text-ink-700">
                            <input
                                type="checkbox"
                                checked={readerSettings.ttsAutoFollow !== false}
                                onChange={() =>
                                    updateReaderSetting(
                                        'ttsAutoFollow',
                                        readerSettings.ttsAutoFollow === false
                                    )
                                }
                                className="rounded accent-gold cursor-pointer"
                            />
                            <span>Auto-turn pages</span>
                        </label>

                        <button
                            type="button"
                            onClick={() => {
                                setIsAudioSettingsOpen(false);
                                setView('settings');
                                if (setSettingsTab) setSettingsTab('audio_drama');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-surface hover:bg-lift border reader-ui-border text-[0.6875rem] font-semibold text-ink-700 flex items-center gap-1.5 cursor-pointer"
                        >
                            <Settings size={11} className="text-gold-ink" />
                            <span>Audio Settings…</span>
                        </button>
                    </div>

                    {tierIdx === 1 && story?.writing_mode !== 'audio_drama' && (
                        <div className="space-y-1">
                            <label className="text-[0.625rem] font-mono font-bold uppercase text-ink-400 block">
                                Kokoro Narrator Voice
                            </label>
                            <select
                                value={
                                    !readerSettings.ttsVoice ||
                                    readerSettings.ttsVoice === 'system_native'
                                        ? 'af_heart'
                                        : readerSettings.ttsVoice
                                }
                                onChange={(e) =>
                                    changeTtsVoice
                                        ? changeTtsVoice(e.target.value)
                                        : updateReaderSetting('ttsVoice', e.target.value)
                                }
                                className="w-full bg-surface border reader-ui-border rounded-xl px-2.5 py-1.5 text-xs text-ink-800 font-serif outline-none cursor-pointer"
                                aria-label="Kokoro Narrator Voice"
                            >
                                {KOKORO_VOICE_GROUPS.map((grp) => {
                                    const kokoroVoices = (grp.voices || []).filter(
                                        (v) => v.id !== 'system_native'
                                    );
                                    if (kokoroVoices.length === 0) return null;
                                    return (
                                        <optgroup key={grp.label} label={grp.label}>
                                            {kokoroVoices.map((v) => (
                                                <option key={v.id} value={v.id}>
                                                    {v.name}
                                                </option>
                                            ))}
                                        </optgroup>
                                    );
                                })}
                            </select>
                        </div>
                    )}
                </div>
    );
}
