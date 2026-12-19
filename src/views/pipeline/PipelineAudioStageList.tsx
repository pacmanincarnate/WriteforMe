/**
 * @module views/pipeline/PipelineAudioStageList
 * The five unique audio production stages with live status badges and chunk progress.
 */

import React from 'react';
import { CheckCircle2, ChevronRight, FileText, Mic, Save, Sliders, Volume2 } from '@/components';
import type { PipelineAudioModeProps } from './pipelineTypes';

function audioStageBadgeInfo(stageState: string): { text: string; cls: string } {
    if (stageState === 'active') return { text: 'Running', cls: 'bg-gold-tint border-gold-edge text-gold-ink animate-pulse' };
    if (stageState === 'done') return { text: 'Complete', cls: 'bg-sage-tint border-sage-edge text-sage-800' };
    if (stageState === 'in_progress') return { text: 'In Progress', cls: 'bg-gold-tint border-gold-edge text-gold-ink' };
    if (stageState === 'pending') return { text: 'Queued', cls: 'bg-mist-100 border-edge text-ink-500' };
    return { text: 'Standby', cls: 'bg-mist-100 border-edge text-ink-500' };
}

type PipelineAudioStageListProps = Pick<
    PipelineAudioModeProps,
    | 'story'
    | 'audioProgress'
    | 'isAudioAutopilotRunning'
    | 'audioAutopilotProgress'
    | 'enterReaderMode'
    | 'setSettingsTab'
    | 'setView'
>;

export const PipelineAudioStageList: React.FC<PipelineAudioStageListProps> = ({
    story,
    audioProgress,
    isAudioAutopilotRunning,
    audioAutopilotProgress,
    enterReaderMode,
    setSettingsTab,
    setView,
}) => {
    const audioStagesMeta = [
        {
            id: 'parsing',
            num: 1,
            title: 'Script Parsing & Dialogue Cues',
            icon: FileText,
            desc:
                story.writing_mode === 'audio_drama'
                    ? 'Mode: Audio Drama Script — speaker turns, breath units, and inline acting cues.'
                    : 'Mode: Novel Prose — dialogue vs. narrator segmentation and cue extraction.',
            footerLeft: story.writing_mode === 'audio_drama' ? 'Audio Drama Format' : 'Novel Prose Format',
            actionLabel: 'Story Structure',
            onAction: () => setView('structure')
        },
        {
            id: 'casting',
            num: 2,
            title: 'Voice Casting & Master Anchors',
            icon: Mic,
            desc: `${audioProgress.voicedCastCount} of ${audioProgress.castCount} cast voice profile(s) configured${
                audioProgress.narratorReady ? ' · Narrator voice anchored.' : ' · Narrator standing by.'
            }`,
            footerLeft: `${audioProgress.voicedCastCount}/${audioProgress.castCount} Cast Voiced`,
            actionLabel: 'Cast Bible',
            onAction: () => setView('cast')
        },
        {
            id: 'synthesis',
            num: 3,
            title: 'Multi-Voice Neural Synthesis',
            icon: Volume2,
            desc: `Engine: ${audioProgress.backendLabel}. Synthesizing character dialogue and narration chunks.`,
            footerLeft:
                isAudioAutopilotRunning && audioAutopilotProgress?.activeSpeaker
                    ? `Speaker: ${audioAutopilotProgress.activeSpeaker}`
                    : audioProgress.backendLabel,
            actionLabel: 'Audio Settings',
            onAction: () => {
                setSettingsTab('audio_drama');
                setView('settings');
            }
        },
        {
            id: 'mastering',
            num: 4,
            title: 'Studio Mastering & Broadcast Encoding',
            icon: Sliders,
            desc: '75Hz high-pass cleanup, LUFS loudness leveling, room-tone bed, peak limiter, and 128kbps MP3 assembly.',
            footerLeft: '128kbps Master DSP',
            actionLabel: null,
            onAction: null
        },
        {
            id: 'archiving',
            num: 5,
            title: 'Offline Audio Library & Cue Sync',
            icon: Save,
            desc: 'Persists mastered scene audio and word/turn cue timelines into IndexedDB for instant offline playback and EPUB bundling.',
            footerLeft: `${audioProgress.readyCount}/${audioProgress.totalDrafted} Scenes Cached`,
            actionLabel: 'Reading Room',
            onAction: () => enterReaderMode()
        }
    ];

    return (
                <div className="lg:col-span-5 space-y-4">
                    <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-bold font-mono uppercase tracking-wider text-ink-500">
                            Audio Production Pipeline
                        </span>
                        <span className="text-xs font-mono font-semibold text-gold-ink">5 Audio Stages</span>
                    </div>

                    {audioStagesMeta.map((st) => {
                        const stState = audioProgress.stages[st.id] || 'standby';
                        const badge = audioStageBadgeInfo(stState);
                        const IconComp = st.icon;
                        const isActive = stState === 'active';
                        const chunkPct =
                            isActive &&
                            st.id === 'synthesis' &&
                            audioAutopilotProgress?.chunkCurrent &&
                            audioAutopilotProgress?.chunkTotal
                                ? Math.round(
                                      (audioAutopilotProgress.chunkCurrent / audioAutopilotProgress.chunkTotal) * 100
                                  )
                                : null;

                        return (
                            <div
                                key={st.id}
                                className={`p-4 rounded-2xl border transition-all shadow-2xs ${
                                    isActive
                                        ? 'border-gold bg-gold-tint/20 ring-2 ring-gold/20'
                                        : stState === 'done'
                                          ? 'bg-surface border-sage-edge/70'
                                          : 'bg-surface border-edge'
                                }`}
                            >
                                <div className="flex items-start justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span
                                            className={`w-6 h-6 rounded-full font-mono font-bold text-xs flex items-center justify-center border shrink-0 ${
                                                stState === 'done'
                                                    ? 'bg-sage-tint text-sage-800 border-sage-edge'
                                                    : 'bg-gold-tint text-gold-ink border-gold-edge'
                                            }`}
                                        >
                                            {stState === 'done' ? <CheckCircle2 size={13} /> : st.num}
                                        </span>
                                        <IconComp size={14} className="text-gold-ink shrink-0" />
                                        <h4 className="font-serif font-bold text-sm text-ink-900 truncate">
                                            {st.title}
                                        </h4>
                                    </div>
                                    <span
                                        className={`text-[0.625rem] font-mono uppercase px-2 py-0.5 rounded-full font-bold border shrink-0 ${badge.cls}`}
                                    >
                                        {badge.text}
                                    </span>
                                </div>

                                <p className="text-xs text-ink-600 mb-2.5 leading-relaxed">{st.desc}</p>

                                {chunkPct !== null && audioAutopilotProgress && (
                                    <div className="space-y-1 mb-2.5">
                                        <div className="flex items-center justify-between text-[0.6875rem] font-mono text-ink-500">
                                            <span>
                                                Chunk {audioAutopilotProgress.chunkCurrent}/
                                                {audioAutopilotProgress.chunkTotal}
                                            </span>
                                            <span className="text-gold-ink font-bold">{chunkPct}%</span>
                                        </div>
                                        <div className="w-full h-1.5 bg-mist-200 rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-gold rounded-full transition-all duration-300"
                                                style={{ width: `${chunkPct}%` }}
                                            />
                                        </div>
                                    </div>
                                )}

                                {st.id === 'archiving' && audioProgress.totalDrafted > 0 && (
                                    <div className="w-full h-1.5 bg-mist-200 rounded-full overflow-hidden mb-2.5">
                                        <div
                                            className={`h-full rounded-full transition-all duration-500 ${
                                                audioProgress.allAudioComplete ? 'bg-emerald-500' : 'bg-gold'
                                            }`}
                                            style={{ width: `${audioProgress.overallPct}%` }}
                                        />
                                    </div>
                                )}

                                <div className="flex items-center justify-between text-xs pt-2 border-t border-edge-subtle/50">
                                    <span className="text-ink-400 font-mono text-[0.6875rem] truncate">
                                        {st.footerLeft}
                                    </span>
                                    {st.actionLabel && st.onAction && (
                                        <button
                                            type="button"
                                            onClick={st.onAction}
                                            className="text-gold-ink hover:underline font-semibold flex items-center gap-1 text-[0.6875rem] cursor-pointer shrink-0"
                                        >
                                            <span>{st.actionLabel}</span>
                                            <ChevronRight size={11} />
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
    );
};
