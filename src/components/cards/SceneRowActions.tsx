/**
 * @module components/cards/SceneRowActions
 * What can be done with a scene in a list: delete, move, add one after it, listen, save its audio
 * and open it.
 */

import { ChevronDown, ChevronUp, Download, Loader2, Pause, Play, Plus, Trash2 } from '@/components/icons';
import type { SceneRowProps } from './SceneRow';

type SceneRowActionsProps = SceneRowProps & {
    totalScenes: number;
    openWriter: (sceneIdx: number) => void;
};

const ICON =
    'w-8 h-8 max-md:w-11 max-md:h-11 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed';
const PLAIN =
    'min-h-8 max-md:min-h-11 flex items-center gap-1.5 px-3 rounded-xl border border-edge-strong bg-surface hover:bg-lift text-xs font-bold text-ink-700 hover:text-ink-900 shadow-2xs transition-colors disabled:opacity-40 cursor-pointer';

export function SceneRowActions(props: SceneRowActionsProps) {
    const { seqIdx, sceneIdx, totalScenes, scene, onMoveScene, onAddSceneAfter } = props;
    const { handleDownloadSceneAudio, playStoredOrLiveSceneAudio, stopAllAudioPlayback } = props;
    const { hasProse, isAnyAudioPlaying, isExportingSceneAudio } = props;
    const stored = props.getSceneAudioStatus
        ? props.getSceneAudioStatus(seqIdx, sceneIdx)
        : props.availableSceneAudioMap?.[`${seqIdx}-${sceneIdx}`]
          ? 'ready'
          : 'none';
    const isSoundOld = (typeof stored === 'string' ? stored : stored?.status) === 'stale';
    const soundNote = isSoundOld ? ' (recorded before the text changed)' : '';
    const name = scene.title || `scene ${sceneIdx + 1}`;

    return (
        <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 max-xl:w-full max-xl:justify-end shrink-0">
            <button
                type="button"
                onClick={() => props.handleDeleteScene(seqIdx, sceneIdx)}
                className={`${ICON} max-xl:mr-auto rounded-lg text-ink-400 hover:text-blush-700 hover:bg-blush-tint`}
                title="Delete scene"
                aria-label={`Delete scene: ${name}`}
            >
                <Trash2 size={15} />
            </button>
            {onMoveScene && totalScenes > 1 && (
                <div className="inline-flex items-center rounded-xl border border-edge-strong bg-surface overflow-hidden">
                    <button
                        type="button"
                        onClick={() => onMoveScene(seqIdx, sceneIdx, -1)}
                        disabled={sceneIdx === 0}
                        className={`${ICON} text-ink-500 hover:text-ink-900 hover:bg-lift border-r border-edge`}
                        title="Move up"
                        aria-label={`Move up: ${name}`}
                    >
                        <ChevronUp size={14} />
                    </button>
                    <button
                        type="button"
                        onClick={() => onMoveScene(seqIdx, sceneIdx, 1)}
                        disabled={sceneIdx >= totalScenes - 1}
                        className={`${ICON} text-ink-500 hover:text-ink-900 hover:bg-lift`}
                        title="Move down"
                        aria-label={`Move down: ${name}`}
                    >
                        <ChevronDown size={14} />
                    </button>
                </div>
            )}
            {onAddSceneAfter && (
                <button
                    type="button"
                    onClick={() => onAddSceneAfter(seqIdx, sceneIdx + 1)}
                    className={`${ICON} rounded-xl border border-edge-strong bg-surface hover:bg-lift text-ink-600 hover:text-ink-900`}
                    title="Add a scene after this one"
                    aria-label={`Add a scene after: ${name}`}
                >
                    <Plus size={14} />
                </button>
            )}
            {hasProse && handleDownloadSceneAudio && (
                <button
                    type="button"
                    onClick={() => handleDownloadSceneAudio(seqIdx, sceneIdx)}
                    disabled={isExportingSceneAudio}
                    className={`${PLAIN} max-sm:hidden`}
                    title={`Save the scene as an MP3${soundNote}`}
                >
                    {isExportingSceneAudio ? (
                        <Loader2 size={12} className="animate-spin text-gold-ink" />
                    ) : (
                        <Download size={12} className="text-gold-ink" />
                    )}
                    MP3
                </button>
            )}
            {hasProse && playStoredOrLiveSceneAudio && (
                <button
                    type="button"
                    onClick={() =>
                        isAnyAudioPlaying && stopAllAudioPlayback
                            ? stopAllAudioPlayback()
                            : playStoredOrLiveSceneAudio(seqIdx, sceneIdx, {
                                  enterReader: true,
                                  syncView: true
                              })
                    }
                    className={PLAIN}
                    title={`${isAnyAudioPlaying ? 'Pause' : 'Listen'}${isAnyAudioPlaying ? '' : soundNote}`}
                >
                    {isAnyAudioPlaying ? (
                        <Pause size={12} className="fill-current text-gold-ink" />
                    ) : (
                        <Play size={12} className="fill-current text-gold-ink" />
                    )}
                    <span className="max-sm:hidden">{isAnyAudioPlaying ? 'Pause' : 'Listen'}</span>
                </button>
            )}
            <button
                type="button"
                onClick={() => props.openWriter(sceneIdx)}
                className={PLAIN}
                aria-label={`Open scene: ${name}`}
            >
                Open
            </button>
        </div>
    );
}
