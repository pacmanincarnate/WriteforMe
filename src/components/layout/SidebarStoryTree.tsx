/**
 * @module components/layout/SidebarStoryTree
 * Story hierarchy tree: acts, sequences, and scenes with audio status and inline navigation.
 */

import { ChevronDown, ChevronRight, Headphones } from '@/components/icons';
import { actForSequence, formOf, parseActNumber } from '@/domain/story';
import type { Act, ProseEntry, SceneBlueprint, Sequence } from '@/types';
import type { StudioSidebarProps } from './StudioSidebar';

type SidebarStoryTreeProps = Pick<
    StudioSidebarProps,
    | 'view'
    | 'setView'
    | 'story'
    | 'selectedSequence'
    | 'setSelectedSequence'
    | 'selectedScene'
    | 'setSelectedScene'
    | 'setIsSidebarOpen'
    | 'collapsedActs'
    | 'toggleAct'
    | 'getSceneProseText'
    | 'getSceneAudioStatus'
>;

export function SidebarStoryTree({
    view,
    setView,
    story,
    selectedSequence,
    setSelectedSequence,
    selectedScene,
    setSelectedScene,
    setIsSidebarOpen,
    collapsedActs,
    toggleAct,
    getSceneProseText,
    getSceneAudioStatus,
}: SidebarStoryTreeProps) {
    const displayActs: Act[] =
        story.acts && story.acts.length > 0
            ? story.acts
            : story.sequences && story.sequences.length > 0
              ? [
                    { number: 1, title: 'Act I: Setup & Departure', description: 'Beginning' },
                    { number: 2, title: 'Act II: Confrontation & Midpoint', description: 'Middle' },
                    { number: 3, title: 'Act III: Climax & Resolution', description: 'End' }
                ]
              : [];

    const hasTree =
        ((story.acts && story.acts.length > 0) || (story.sequences && story.sequences.length > 0)) &&
        displayActs.length > 0;

    return (
        <>
                    {/* SECTION 4: STORY HIERARCHY TREE */}
                    {hasTree && (
                        <div className="sidebar-tree space-y-1 pt-2 border-t border-edge">

                            {displayActs.map((act, actIdx) => {
                                const actNum = parseActNumber(
                                    act.number != null ? act.number : actIdx + 1,
                                    actIdx + 1
                                );
                                const actSequences: Array<Sequence & { origIdx: number }> = (story.sequences || [])
                                    .map((seq, sIdx) => ({ ...seq, origIdx: sIdx }))
                                    .filter((seq) => {
                                        const parentAct = parseActNumber(
                                            seq.parent_act != null
                                                ? seq.parent_act
                                                : actForSequence(seq.number != null ? seq.number : seq.origIdx + 1, formOf(story)),
                                            actForSequence(seq.origIdx + 1, formOf(story))
                                        );
                                        return parentAct === actNum;
                                    });
                                const cleanTitle = act.title
                                    ? act.title.replace(/^Act\s+[0-9IVXLCDM]+[:\s-]*/i, '').trim()
                                    : '';
                                const displayTitle = cleanTitle
                                    ? `Act ${actNum}: ${cleanTitle}`
                                    : act.title
                                      ? /^Act\s+/i.test(act.title)
                                          ? act.title
                                          : `Act ${actNum}: ${act.title}`
                                      : `Act ${actNum}`;

                                return (
                                    <div key={actIdx} className="ml-1">
                                        <button
                                            onClick={() => toggleAct(actIdx)}
                                            className="w-full flex items-center justify-between text-xs text-ink-800 font-bold px-2 py-1.5 rounded-lg hover:bg-wash transition-colors"
                                        >
                                            <span className="truncate">{displayTitle}</span>
                                            <div className="text-ink-400 shrink-0">
                                                {collapsedActs[actIdx] ? (
                                                    <ChevronRight size={12} />
                                                ) : (
                                                    <ChevronDown size={12} />
                                                )}
                                            </div>
                                        </button>
                                        {!collapsedActs[actIdx] && (
                                            <div className="ml-2 pl-2 border-l border-edge-300 space-y-1 mt-0.5">
                                                {actSequences.map((sequence) => {
                                                    const seqIdx = sequence.origIdx;
                                                    const sceneList: SceneBlueprint[] =
                                                        (story.scenes &&
                                                            (story.scenes[`${seqIdx}`] || story.scenes[seqIdx])) ||
                                                        (Array.isArray(story.scenes) ? story.scenes[seqIdx] : []) ||
                                                        [];
                                                    let seqReadyCount = 0;
                                                    let seqDraftedCount = 0;
                                                    sceneList.forEach((_, si) => {
                                                        if (getSceneProseText(story, seqIdx, si)) seqDraftedCount++;
                                                        if (getSceneAudioStatus(seqIdx, si).status === 'ready') {
                                                            seqReadyCount++;
                                                        }
                                                    });

                                                    return (
                                                        <div key={seqIdx} className="mt-0.5">
                                                            <button
                                                                onClick={() => {
                                                                    setSelectedSequence(seqIdx);
                                                                    setView('sequence_dashboard');
                                                                    setIsSidebarOpen(false);
                                                                }}
                                                                className={`w-full flex items-center justify-between text-xs font-semibold px-2 py-1 rounded text-left transition-colors ${
                                                                    (view === 'sequence_dashboard' ||
                                                                        view === 'chapter_dashboard') &&
                                                                    selectedSequence === seqIdx
                                                                        ? 'text-gold-ink bg-gold-tint font-bold'
                                                                        : 'text-ink-600 hover:text-ink-900 hover:bg-wash'
                                                                }`}
                                                            >
                                                                <span className="truncate">
                                                                    Seq {sequence.number || seqIdx + 1}:{' '}
                                                                    {sequence.title || `Sequence ${seqIdx + 1}`}
                                                                </span>
                                                                <div className="flex items-center gap-1 shrink-0 ml-1">
                                                                    {seqReadyCount > 0 && (
                                                                        <span
                                                                            className="text-[0.59375rem] font-mono px-1 rounded bg-sage-tint text-sage-800 border border-sage-edge"
                                                                            title={`${seqReadyCount} of ${
                                                                                seqDraftedCount || sceneList.length
                                                                            } scenes have saved offline audio`}
                                                                        >
                                                                            {seqReadyCount}/
                                                                            {seqDraftedCount || sceneList.length}
                                                                        </span>
                                                                    )}
                                                                    <span className="text-xs font-mono text-ink-400 font-medium">
                                                                        {sceneList.length}
                                                                    </span>
                                                                </div>
                                                            </button>

                                                            {sceneList.map((scene, sIdx) => {
                                                                const sceneKey = `${seqIdx}-${sIdx}`;
                                                                const isSelected =
                                                                    selectedSequence === seqIdx &&
                                                                    selectedScene === sIdx;
                                                                const hasBeats =
                                                                    Array.isArray(story.beats?.[sceneKey]) &&
                                                                    story.beats[sceneKey].length > 0;
                                                                const proseObj = story.prose?.[sceneKey] as
                                                                    | ProseEntry
                                                                    | string
                                                                    | undefined;
                                                                const hasProse =
                                                                    typeof proseObj === 'string'
                                                                        ? Boolean(proseObj.trim())
                                                                        : Boolean(
                                                                              proseObj &&
                                                                                  (proseObj.final || proseObj.draft)
                                                                          );
                                                                const scAudio = getSceneAudioStatus(seqIdx, sIdx);
                                                                const seqNum = sequence.number || seqIdx + 1;
                                                                const sceneDisplayNum = `${seqNum}.${sIdx + 1}`;
                                                                if (scene && scene.number !== sceneDisplayNum) {
                                                                    scene.number = sceneDisplayNum;
                                                                    scene.id = sceneDisplayNum;
                                                                }

                                                                return (
                                                                    <button
                                                                        key={sIdx}
                                                                        onClick={() => {
                                                                            setSelectedSequence(seqIdx);
                                                                            setSelectedScene(sIdx);
                                                                            setView('writer');
                                                                            setIsSidebarOpen(false);
                                                                        }}
                                                                        className={`w-full text-left pl-3 pr-2 py-1 rounded text-xs flex items-center justify-between gap-1 group transition-colors ${
                                                                            isSelected
                                                                                ? 'bg-gold-tint text-gold-ink font-semibold'
                                                                                : 'text-ink-500 hover:text-ink-800 hover:bg-wash'
                                                                        }`}
                                                                    >
                                                                        <div className="flex items-center gap-1.5 truncate min-w-0">
                                                                            {hasProse ? (
                                                                                <span
                                                                                    className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                                                                                    title="Prose written"
                                                                                />
                                                                            ) : hasBeats ? (
                                                                                <span
                                                                                    className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
                                                                                    title="Beats planned"
                                                                                />
                                                                            ) : (
                                                                                <span
                                                                                    className="w-1.5 h-1.5 rounded-full bg-mist-300 shrink-0"
                                                                                    title="Outlined only"
                                                                                />
                                                                            )}
                                                                            <span className="truncate text-xs">
                                                                                {sceneDisplayNum}.{' '}
                                                                                {scene.title || `Scene ${sIdx + 1}`}
                                                                            </span>
                                                                        </div>
                                                                        {scAudio.status === 'ready' ? (
                                                                            <span
                                                                                className="inline-flex shrink-0"
                                                                                title="Saved offline audio ready"
                                                                            >
                                                                                <Headphones
                                                                                    size={11}
                                                                                    className="text-sage-600 shrink-0"
                                                                                />
                                                                            </span>
                                                                        ) : scAudio.status === 'stale' ? (
                                                                            <span
                                                                                className="inline-flex shrink-0"
                                                                                title="Saved audio outdated vs edited text"
                                                                            >
                                                                                <Headphones
                                                                                    size={11}
                                                                                    className="text-amber-500 shrink-0"
                                                                                />
                                                                            </span>
                                                                        ) : null}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
        </>
    );
}
