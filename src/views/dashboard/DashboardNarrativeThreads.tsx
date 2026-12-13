/**
 * @module views/dashboard/DashboardNarrativeThreads
 * Active Narrative Threads, Central Human Dilemma banner, and Character
 * Psychological Arcs cards.
 */

import { FoldedSection, EditButton } from '@/components';
import { resolveCharacter } from '@/domain/story';
import { parseMarkdown } from '@/utils';
import type { DashboardViewProps } from './dashboardTypes';

type DashboardNarrativeThreadsProps = Pick<
    DashboardViewProps,
    | 'story'
    | 'setStory'
    | 'isInspectorMode'
    | 'initializingStoryId'
    | 'openEditModal'
>;

export function DashboardNarrativeThreads({
    story,
    setStory,
    isInspectorMode,
    initializingStoryId,
    openEditModal
}: DashboardNarrativeThreadsProps) {
    return (
        <>
                    {/* Active Narrative Threads Card */}
                    <FoldedSection
                        title="Threads"
                        summary={(story.threads || []).map((t) => t.name).join(', ') || 'None yet'}
                    >
                        <div className="space-y-3.5">
                            {(story.threads || []).map((t, i) => (
                                <div
                                    key={t.id}
                                    className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2 hover:border-gold-edge transition-colors"
                                >
                                    <div className="font-bold font-serif text-ink-900 text-sm flex justify-between items-center pb-2 border-b border-edge-strong">
                                        <div className="flex items-center gap-2">
                                            <span className="w-2 h-2 rounded-full bg-gold" />
                                            <span>{t.name}</span>
                                            <span className="text-xs font-mono text-ink-400 font-bold px-1.5 py-0.5 rounded bg-mist-100">
                                                {t.id}
                                            </span>
                                        </div>
                                        <EditButton
                                            title={`Thread: ${t.name}`}
                                            value={t.description}
                                            onSave={() =>
                                                openEditModal(
                                                    `Thread: ${t.name}`,
                                                    t.description,
                                                    (val) => {
                                                        setStory((prev) => {
                                                            const newThreads = [
                                                                ...(prev.threads || [])
                                                            ];
                                                            newThreads[i] = {
                                                                ...newThreads[i],
                                                                description: val
                                                            };
                                                            return {
                                                                ...prev,
                                                                threads: newThreads
                                                            };
                                                        });
                                                    }
                                                )
                                            }
                                        />
                                    </div>
                                    <div
                                        className="text-xs sm:text-sm text-ink-700 prose max-w-none leading-relaxed font-serif"
                                        dangerouslySetInnerHTML={{
                                            __html: parseMarkdown(t.description)
                                        }}
                                    />
                                    {typeof t.collision_tradeoff === 'string' && t.collision_tradeoff.trim() && (
                                        <p className="text-xs text-ink-600 font-serif pt-2 border-t border-edge-strong/60 leading-relaxed">
                                            <span className="font-mono font-semibold uppercase text-[0.6875rem] text-gold-ink mr-1.5">
                                                Collision trade-off:
                                            </span>
                                            {t.collision_tradeoff}
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>
                    </FoldedSection>

                    {/* Central Human Dilemma Banner (Truby Four-Corner Character Web) */}
                    {story.heart_of_the_dilemma && (
                        <FoldedSection
                            title={
                                isInspectorMode
                                    ? 'Central dilemma (Four-Corner Web)'
                                    : 'Central dilemma'
                            }
                            summary={story.heart_of_the_dilemma}
                        >
                            <div className="flex justify-end items-center pb-2 border-b border-gold-edge/60">
                                <EditButton
                                    title="Central Human Dilemma"
                                    value={story.heart_of_the_dilemma}
                                    onSave={() =>
                                        openEditModal(
                                            'Central Human Dilemma',
                                            story.heart_of_the_dilemma || '',
                                            (val) =>
                                                setStory((prev) => ({
                                                    ...prev,
                                                    heart_of_the_dilemma: val
                                                }))
                                        )
                                    }
                                />
                            </div>
                            <p className="text-sm sm:text-base text-ink-900 font-serif leading-relaxed italic">
                                &quot;{story.heart_of_the_dilemma}&quot;
                            </p>
                        </FoldedSection>
                    )}

                    {/* Character Psychological Arcs Card (Tier 1.1) */}
                    <FoldedSection
                        title={isInspectorMode ? 'Character arcs (Tier 1.1)' : 'Character arcs'}
                        summary={
                            story.character_arcs?.length
                                ? `${story.character_arcs.length} characters`
                                : 'Not developed yet'
                        }
                    >
                        {!story.character_arcs || story.character_arcs.length === 0 ? (
                            <div className="text-center py-6 px-4 bg-ember-tint border border-dashed border-ember-edge rounded-xl">
                                <p className="text-xs text-ink-600">
                                    {initializingStoryId === story.id
                                        ? 'Character psychological arcs will appear here once the Story Arc Agent finishes.'
                                        : 'No character arcs generated yet. Run the Story Arc Agent to build psychological arcs.'}
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                {story.character_arcs.map((ca, cIdx) => {
                                    const charObj =
                                        resolveCharacter(
                                            ca.char_id || '',
                                            (story.cast || []) as unknown as Parameters<
                                                typeof resolveCharacter
                                            >[1]
                                        ) || (story.cast || [])[cIdx];
                                    const charDisplayName = charObj
                                        ? charObj.name
                                        : ca.char_id || `Character ${cIdx + 1}`;
                                    const cornerBadge = String(
                                        ca.corner_role || charObj?.corner_role || ''
                                    );
                                    return (
                                        <div
                                            key={cIdx}
                                            className="p-5 bg-inset rounded-xl border border-edge-strong space-y-3"
                                        >
                                            <div className="flex justify-between items-center pb-2 border-b border-edge-strong">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="text-base font-bold font-serif text-ink-900">
                                                        {charDisplayName}
                                                    </span>
                                                    {Boolean(charObj?.role) && (
                                                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-mist-200/70 text-ink-700">
                                                            {String(charObj.role)}
                                                        </span>
                                                    )}
                                                    {cornerBadge && (
                                                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-gold-tint border border-gold-edge text-gold-ink">
                                                            {cornerBadge.replace(/_/g, ' ')}
                                                        </span>
                                                    )}
                                                </div>
                                                <EditButton
                                                    title={`Arc: ${charDisplayName}`}
                                                    value={ca.description || ''}
                                                    onSave={() =>
                                                        openEditModal(
                                                            `Arc: ${charDisplayName}`,
                                                            ca.description || '',
                                                            (val) => {
                                                                setStory((prev) => {
                                                                    const newArcs = [
                                                                        ...(prev.character_arcs ||
                                                                            [])
                                                                    ];
                                                                    newArcs[cIdx] = {
                                                                        ...newArcs[cIdx],
                                                                        description: val
                                                                    };
                                                                    return {
                                                                        ...prev,
                                                                        character_arcs: newArcs
                                                                    };
                                                                });
                                                            }
                                                        )
                                                    }
                                                />
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1 text-xs">
                                                {ca.lie_believed && (
                                                    <div className="p-2.5 bg-blush-tint/40 border border-blush-edge/60 rounded-lg">
                                                        <div className="flex justify-between items-center mb-1">
                                                            <span className="font-bold text-blush-800 font-mono text-xs uppercase">
                                                                🔴 Safety Habit / Outlook:
                                                            </span>
                                                            <EditButton
                                                                title={`Safety Habit: ${charDisplayName}`}
                                                                value={ca.lie_believed}
                                                                onSave={() =>
                                                                    openEditModal(
                                                                        `Safety Habit: ${charDisplayName}`,
                                                                        ca.lie_believed || '',
                                                                        (val) => {
                                                                            setStory((prev) => {
                                                                                const newArcs = [
                                                                                    ...(prev.character_arcs ||
                                                                                        [])
                                                                                ];
                                                                                newArcs[cIdx] = {
                                                                                    ...newArcs[
                                                                                        cIdx
                                                                                    ],
                                                                                    lie_believed:
                                                                                        val
                                                                                };
                                                                                return {
                                                                                    ...prev,
                                                                                    character_arcs:
                                                                                        newArcs
                                                                                };
                                                                            });
                                                                        }
                                                                    )
                                                                }
                                                            />
                                                        </div>
                                                        <span className="text-ink-800 font-serif leading-snug">
                                                            {ca.lie_believed}
                                                        </span>
                                                    </div>
                                                )}
                                                {ca.truth_needed && (
                                                    <div className="p-2.5 bg-sage-tint/40 border border-sage-edge/60 rounded-lg">
                                                        <div className="flex justify-between items-center mb-1">
                                                            <span className="font-bold text-sage-800 font-mono text-xs uppercase">
                                                                🟢 Realization / Truth:
                                                            </span>
                                                            <EditButton
                                                                title={`Realization / Truth: ${charDisplayName}`}
                                                                value={ca.truth_needed}
                                                                onSave={() =>
                                                                    openEditModal(
                                                                        `Realization / Truth: ${charDisplayName}`,
                                                                        ca.truth_needed || '',
                                                                        (val) => {
                                                                            setStory((prev) => {
                                                                                const newArcs = [
                                                                                    ...(prev.character_arcs ||
                                                                                        [])
                                                                                ];
                                                                                newArcs[cIdx] = {
                                                                                    ...newArcs[
                                                                                        cIdx
                                                                                    ],
                                                                                    truth_needed:
                                                                                        val
                                                                                };
                                                                                return {
                                                                                    ...prev,
                                                                                    character_arcs:
                                                                                        newArcs
                                                                                };
                                                                            });
                                                                        }
                                                                    )
                                                                }
                                                            />
                                                        </div>
                                                        <span className="text-ink-800 font-serif leading-snug">
                                                            {ca.truth_needed}
                                                        </span>
                                                    </div>
                                                )}
                                                {ca.arc_catalyst && (
                                                    <div className="p-2.5 bg-amber-tint/40 border border-amber-edge/60 rounded-lg">
                                                        <div className="flex justify-between items-center mb-1">
                                                            <span className="font-bold text-amber-800 font-mono text-xs uppercase">
                                                                ⚡ Catalyst:
                                                            </span>
                                                            <EditButton
                                                                title={`Catalyst: ${charDisplayName}`}
                                                                value={ca.arc_catalyst}
                                                                onSave={() =>
                                                                    openEditModal(
                                                                        `Catalyst: ${charDisplayName}`,
                                                                        ca.arc_catalyst || '',
                                                                        (val) => {
                                                                            setStory((prev) => {
                                                                                const newArcs = [
                                                                                    ...(prev.character_arcs ||
                                                                                        [])
                                                                                ];
                                                                                newArcs[cIdx] = {
                                                                                    ...newArcs[
                                                                                        cIdx
                                                                                    ],
                                                                                    arc_catalyst:
                                                                                        val
                                                                                };
                                                                                return {
                                                                                    ...prev,
                                                                                    character_arcs:
                                                                                        newArcs
                                                                                };
                                                                            });
                                                                        }
                                                                    )
                                                                }
                                                            />
                                                        </div>
                                                        <span className="text-ink-800 font-serif leading-snug">
                                                            {ca.arc_catalyst}
                                                        </span>
                                                    </div>
                                                )}
                                                {ca.web_pressure && (
                                                    <div className="p-2.5 bg-gold-tint/40 border border-gold-edge/60 rounded-lg md:col-span-3">
                                                        <div className="flex justify-between items-center mb-1">
                                                            <span className="font-bold text-gold-ink font-mono text-xs uppercase">
                                                                ⚖️ Four-Corner Web Reflection:
                                                            </span>
                                                            <EditButton
                                                                title={`Four-Corner Dynamic: ${charDisplayName}`}
                                                                value={ca.web_pressure}
                                                                onSave={() =>
                                                                    openEditModal(
                                                                        `Four-Corner Dynamic: ${charDisplayName}`,
                                                                        ca.web_pressure || '',
                                                                        (val) => {
                                                                            setStory((prev) => {
                                                                                const newArcs = [
                                                                                    ...(prev.character_arcs ||
                                                                                        [])
                                                                                ];
                                                                                newArcs[cIdx] = {
                                                                                    ...newArcs[
                                                                                        cIdx
                                                                                    ],
                                                                                    web_pressure:
                                                                                        val
                                                                                };
                                                                                return {
                                                                                    ...prev,
                                                                                    character_arcs:
                                                                                        newArcs
                                                                                };
                                                                            });
                                                                        }
                                                                    )
                                                                }
                                                            />
                                                        </div>
                                                        <span className="text-ink-800 font-serif leading-snug">
                                                            {ca.web_pressure}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>

                                            {ca.description && (
                                                <div
                                                    className="text-xs sm:text-sm text-ink-700 leading-relaxed font-serif prose max-w-none pt-1"
                                                    dangerouslySetInnerHTML={{
                                                        __html: parseMarkdown(ca.description)
                                                    }}
                                                />
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </FoldedSection>
        </>
    );
}
