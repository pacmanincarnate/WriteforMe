/**
 * @module views/dashboard/DashboardProseEngineering
 * Prose Engineering card: style guide, thematic lexicon, length control with
 * per-scene/sequence word targets, and narration picker.
 */

import { FoldedSection, EditButton } from '@/components';
import {
    LENGTH_CONTROL,
    computeSceneWordTarget,
    computeSequenceLengthPlan,
    storySequenceCount,
    parseStructuredStyle,
    narrationSummary
} from '@/domain/story';
import { parseMarkdown } from '@/utils';
import { NarrationPicker } from './NarrationPicker';
import type { DashboardViewProps } from './dashboardTypes';

type DashboardProseEngineeringProps = Pick<
    DashboardViewProps,
    | 'story'
    | 'setStory'
    | 'isInspectorMode'
    | 'openEditModal'
> & {
    totalWords: number;
};

export function DashboardProseEngineering({
    story,
    setStory,
    isInspectorMode,
    openEditModal,
    totalWords
}: DashboardProseEngineeringProps) {
    const parsedStyle = parseStructuredStyle(story.style?.writing_guide, story.style);
    const thematicLexicon =
        (parsedStyle as unknown as { thematicLexicon?: string }).thematicLexicon || '';

    return (
        <>
                    {/* Prose Engineering & Stylistic Mechanics Card (Tier 0.1) */}
                    <FoldedSection
                        title={isInspectorMode ? 'Prose style (Tier 0.1)' : 'Prose style'}
                        summary={narrationSummary(story.style)}
                    >
                        <div className="space-y-4">
                            <NarrationPicker
                                style={story.style}
                                onChange={(change) =>
                                    setStory((prev) => ({ ...prev, style: { ...prev.style, ...change } }))
                                }
                            />
                            {/* Focalizer Bias */}
                            {parsedStyle.focalizerBias && (
                                <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                    <div className="flex justify-between items-center">
                                        <span className="text-xs font-bold text-ink-400 uppercase tracking-wider font-mono">
                                            Focalizer Bias (Protagonist Camera Filter &amp; Blind
                                            Spots)
                                        </span>
                                        <EditButton
                                            title="Focalizer Bias"
                                            value={parsedStyle.focalizerBias}
                                            onSave={() =>
                                                openEditModal(
                                                    'Focalizer Bias',
                                                    parsedStyle.focalizerBias,
                                                    (val) =>
                                                        setStory((prev) => ({
                                                            ...prev,
                                                            style: {
                                                                ...prev.style,
                                                                focalizer_bias: val
                                                            }
                                                        }))
                                                )
                                            }
                                        />
                                    </div>
                                    <div
                                        className="text-xs sm:text-sm text-ink-700 leading-relaxed font-serif prose max-w-none"
                                        dangerouslySetInnerHTML={{
                                            __html: parseMarkdown(parsedStyle.focalizerBias)
                                        }}
                                    />
                                </div>
                            )}

                            {/* Thematic Lexicon */}
                            {thematicLexicon && (
                                <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                    <div className="flex justify-between items-center">
                                        <span className="text-xs font-bold text-ink-400 uppercase tracking-wider font-mono">
                                            Thematic Lexicon (Required Prose Vocabulary Domain)
                                        </span>
                                        <EditButton
                                            title="Thematic Lexicon"
                                            value={thematicLexicon}
                                            onSave={() =>
                                                openEditModal(
                                                    'Thematic Lexicon',
                                                    thematicLexicon,
                                                    (val) =>
                                                        setStory((prev) => ({
                                                            ...prev,
                                                            style: {
                                                                ...prev.style,
                                                                thematic_lexicon: val,
                                                                writing_guide: val
                                                            }
                                                        }))
                                                )
                                            }
                                        />
                                    </div>
                                    <div
                                        className="text-xs sm:text-sm text-ink-700 leading-relaxed font-serif prose max-w-none"
                                        dangerouslySetInnerHTML={{
                                            __html: parseMarkdown(thematicLexicon)
                                        }}
                                    />
                                </div>
                            )}

                            {/* Syntactic Rhythm */}
                            {parsedStyle.syntacticRhythm && (
                                <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                    <div className="flex justify-between items-center">
                                        <span className="text-xs font-bold text-ink-400 uppercase tracking-wider font-mono">
                                            Syntactic Rhythm (Sentence Structure &amp; Cadence)
                                        </span>
                                        <EditButton
                                            title="Syntactic Rhythm"
                                            value={parsedStyle.syntacticRhythm}
                                            onSave={() =>
                                                openEditModal(
                                                    'Syntactic Rhythm',
                                                    parsedStyle.syntacticRhythm,
                                                    (val) =>
                                                        setStory((prev) => ({
                                                            ...prev,
                                                            style: {
                                                                ...prev.style,
                                                                syntactic_rhythm: val
                                                            }
                                                        }))
                                                )
                                            }
                                        />
                                    </div>
                                    <div
                                        className="text-xs sm:text-sm text-ink-700 leading-relaxed font-serif prose max-w-none"
                                        dangerouslySetInnerHTML={{
                                            __html: parseMarkdown(parsedStyle.syntacticRhythm)
                                        }}
                                    />
                                </div>
                            )}

                            {/* Anti-Patterns */}
                            {parsedStyle.antiPatterns && (
                                <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                    <div className="flex justify-between items-center">
                                        <span className="text-xs font-bold text-blush-700 uppercase tracking-wider font-mono flex items-center gap-1.5">
                                            ⚠️ Prose Anti-Patterns (Stylistic Habits to Avoid)
                                        </span>
                                        <EditButton
                                            title="Prose Anti-Patterns"
                                            value={parsedStyle.antiPatterns}
                                            onSave={() =>
                                                openEditModal(
                                                    'Prose Anti-Patterns',
                                                    parsedStyle.antiPatterns,
                                                    (val) =>
                                                        setStory((prev) => ({
                                                            ...prev,
                                                            style: {
                                                                ...prev.style,
                                                                anti_patterns: val
                                                            }
                                                        }))
                                                )
                                            }
                                        />
                                    </div>
                                    <div
                                        className="text-xs sm:text-sm text-ink-700 leading-relaxed font-serif prose max-w-none"
                                        dangerouslySetInnerHTML={{
                                            __html: parseMarkdown(parsedStyle.antiPatterns)
                                        }}
                                    />
                                </div>
                            )}

                            {/* Novel Length Control & Pacing Ranges */}
                            {(() => {
                                const targetTotalWords = story.target_word_count || 80000;
                                const bookTypeKey = (story.book_type ||
                                    'popular') as keyof typeof LENGTH_CONTROL.BOOK_TYPES;
                                const bookTypeConfig = LENGTH_CONTROL.BOOK_TYPES[bookTypeKey] || {
                                    label: 'Custom',
                                    words: targetTotalWords,
                                    sceneFloor: 3
                                };
                                const bookTypeLabel = bookTypeConfig.label;

                                let activeSeqIdx = 0;
                                for (let i = 0; i < storySequenceCount(story); i++) {
                                    const sScenes = story?.scenes?.[String(i)] || [];
                                    const hasUnwritten = sScenes.some((sc, scIdx) => {
                                        const e1 = story?.prose?.[`${i}-${scIdx}`];
                                        const e2 = story?.prose?.[`${i}-0-${scIdx}`];
                                        const e3 = sc.id ? story?.prose?.[sc.id] : undefined;
                                        const hasF = (
                                            entry: string | { final?: string } | null | undefined
                                        ) => Boolean(typeof entry === 'object' && entry?.final);
                                        return !hasF(e1) && !hasF(e2) && !hasF(e3);
                                    });
                                    if (sScenes.length === 0 || hasUnwritten) {
                                        activeSeqIdx = i;
                                        break;
                                    }
                                }
                                const lengthStoryArg = story as unknown as Parameters<
                                    typeof computeSequenceLengthPlan
                                >[0];
                                const activePlan =
                                    story?.length_control?.sequences?.[activeSeqIdx] ||
                                    computeSequenceLengthPlan(lengthStoryArg, activeSeqIdx);
                                const nextSceneTarget = computeSceneWordTarget(
                                    story as unknown as Parameters<
                                        typeof computeSceneWordTarget
                                    >[0],
                                    activeSeqIdx,
                                    0
                                );

                                return (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                                        <div className="bg-inset p-4 rounded-xl border border-edge-strong space-y-1.5">
                                            <div className="flex justify-between items-center">
                                                <span className="text-xs font-bold text-ink-400 uppercase font-mono block">
                                                    Scenes Per Sequence
                                                </span>
                                                <span className="text-xs font-mono text-ink-400">
                                                    Seq {activeSeqIdx + 1} Target
                                                </span>
                                            </div>
                                            <span className="text-sm font-bold font-serif text-ink-900 block">
                                                {activePlan
                                                    ? `${activePlan.rangeMin} – ${activePlan.rangeMax} scenes (${activePlan.floor} floor)`
                                                    : `${story.generation_ranges?.scenes_per_sequence?.min || 3} – ${story.generation_ranges?.scenes_per_sequence?.max || 8} scenes`}
                                            </span>
                                            {activePlan?.justification ? (
                                                <p className="text-xs text-ink-500 italic pt-1.5 border-t border-edge-strong leading-relaxed">
                                                    {activePlan.justification}
                                                </p>
                                            ) : story.generation_ranges?.scenes_per_sequence
                                                  ?.justification ? (
                                                <p className="text-xs text-ink-500 italic pt-1.5 border-t border-edge-strong leading-relaxed">
                                                    {
                                                        story.generation_ranges.scenes_per_sequence
                                                            .justification
                                                    }
                                                </p>
                                            ) : null}
                                        </div>
                                        <div className="bg-inset p-4 rounded-xl border border-edge-strong space-y-1.5">
                                            <div className="flex justify-between items-center">
                                                <span className="text-xs font-bold text-ink-400 uppercase font-mono block">
                                                    Novel Length &amp; Pacing
                                                </span>
                                                <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-gold-tint text-gold-ink">
                                                    {bookTypeLabel}
                                                </span>
                                            </div>
                                            <div className="flex items-baseline justify-between">
                                                <span className="text-sm font-bold font-serif text-ink-900">
                                                    {totalWords.toLocaleString()}{' '}
                                                    <span className="text-xs font-normal text-ink-500">
                                                        / {targetTotalWords.toLocaleString()} words
                                                    </span>
                                                </span>
                                                <span
                                                    className={`text-xs font-semibold ${activePlan?.driftState?.includes('expansive') ? 'text-amber-600' : activePlan?.driftState?.includes('lean') ? 'text-blue-600' : 'text-emerald-600'}`}
                                                >
                                                    {activePlan?.driftState || 'On track'}
                                                </span>
                                            </div>
                                            <div className="pt-1.5 border-t border-edge-strong flex items-center justify-between text-xs text-ink-500">
                                                <span>
                                                    Next Scene Target:{' '}
                                                    <strong className="font-semibold text-ink-800">
                                                        ~
                                                        {nextSceneTarget.targetWords.toLocaleString()}{' '}
                                                        words
                                                    </strong>
                                                </span>
                                                <span className="font-mono text-xs uppercase font-bold text-ink-600">
                                                    [{nextSceneTarget.register.name}]
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}
                        </div>
                    </FoldedSection>
        </>
    );
}
