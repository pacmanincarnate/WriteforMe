/**
 * @module views/dashboard/DashboardGenreTone
 * Genre Architecture and Tone/Atmosphere cards: structured genre & tone dials
 * with parsed previews and inline editing.
 */

import { FoldedSection, EditButton } from '@/components';
import { parseStructuredGenre, parseStructuredTone } from '@/domain/story';
import { parseMarkdown } from '@/utils';
import type { DashboardViewProps } from './dashboardTypes';

type DashboardGenreToneProps = Pick<
    DashboardViewProps,
    | 'story'
    | 'setStory'
    | 'isInspectorMode'
    | 'openEditModal'
>;

export function DashboardGenreTone({
    story,
    setStory,
    isInspectorMode,
    openEditModal
}: DashboardGenreToneProps) {
    const parsedGenre = parseStructuredGenre(story.style?.genre, story.style);
    const parsedTone = parseStructuredTone(story.style?.mood, story.style);

    return (
        <>
                    {/* Genre Architecture & Universe Rules Card (Tier 0.1) */}
                    <FoldedSection
                        title={isInspectorMode ? 'Genre (Tier 0.1)' : 'Genre'}
                        summary={parsedGenre.primaryEngine || undefined}
                    >
                        <div className="space-y-4">
                            {/* Primary Narrative Engine */}
                            <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                <div className="flex justify-between items-center">
                                    <span className="text-xs font-bold text-ink-400 uppercase tracking-wider font-mono">
                                        Primary Narrative Engine / Sub-Genre
                                    </span>
                                    <EditButton
                                        title="Genre / Narrative Engine"
                                        value={
                                            parsedGenre.primaryEngine || story.style?.genre || ''
                                        }
                                        onSave={() =>
                                            openEditModal(
                                                'Genre / Narrative Engine',
                                                parsedGenre.primaryEngine ||
                                                    story.style?.genre ||
                                                    '',
                                                (val) =>
                                                    setStory((prev) => ({
                                                        ...prev,
                                                        style: {
                                                            ...prev.style,
                                                            genre: val,
                                                            primary_engine: val
                                                        }
                                                    }))
                                            )
                                        }
                                    />
                                </div>
                                <div
                                    className="text-sm text-ink-800 leading-relaxed font-serif prose max-w-none"
                                    dangerouslySetInnerHTML={{
                                        __html: parseMarkdown(
                                            parsedGenre.primaryEngine ||
                                                story.style?.genre ||
                                                'Fiction'
                                        )
                                    }}
                                />
                            </div>

                            {/* Tropes: Played Straight vs Ruthlessly Subverted */}
                            {(parsedGenre.playedStraight || parsedGenre.ruthlesslySubverted) && (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {parsedGenre.playedStraight && (
                                        <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                            <div className="flex justify-between items-center">
                                                <span className="text-xs font-bold text-sage-700 uppercase tracking-wider font-mono flex items-center gap-1.5">
                                                    🎯 Convention Played Straight
                                                </span>
                                                <EditButton
                                                    title="Convention Played Straight"
                                                    value={parsedGenre.playedStraight}
                                                    onSave={() =>
                                                        openEditModal(
                                                            'Convention Played Straight',
                                                            parsedGenre.playedStraight,
                                                            (val) =>
                                                                setStory((prev) => ({
                                                                    ...prev,
                                                                    style: {
                                                                        ...prev.style,
                                                                        tropes_played_straight: val
                                                                    }
                                                                }))
                                                        )
                                                    }
                                                />
                                            </div>
                                            <div
                                                className="text-xs sm:text-sm text-ink-700 leading-relaxed font-serif prose max-w-none"
                                                dangerouslySetInnerHTML={{
                                                    __html: parseMarkdown(
                                                        parsedGenre.playedStraight
                                                    )
                                                }}
                                            />
                                        </div>
                                    )}
                                    {parsedGenre.ruthlesslySubverted && (
                                        <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                            <div className="flex justify-between items-center">
                                                <span className="text-xs font-bold text-amber-700 uppercase tracking-wider font-mono flex items-center gap-1.5">
                                                    ⚡ Convention Ruthlessly Subverted
                                                </span>
                                                <EditButton
                                                    title="Convention Ruthlessly Subverted"
                                                    value={parsedGenre.ruthlesslySubverted}
                                                    onSave={() =>
                                                        openEditModal(
                                                            'Convention Ruthlessly Subverted',
                                                            parsedGenre.ruthlesslySubverted,
                                                            (val) =>
                                                                setStory((prev) => ({
                                                                    ...prev,
                                                                    style: {
                                                                        ...prev.style,
                                                                        tropes_subverted: val
                                                                    }
                                                                }))
                                                        )
                                                    }
                                                />
                                            </div>
                                            <div
                                                className="text-xs sm:text-sm text-ink-700 leading-relaxed font-serif prose max-w-none"
                                                dangerouslySetInnerHTML={{
                                                    __html: parseMarkdown(
                                                        parsedGenre.ruthlesslySubverted
                                                    )
                                                }}
                                            />
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Universe Rules & Constraints */}
                            {parsedGenre.boundaries && (
                                <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                    <div className="flex justify-between items-center">
                                        <span className="text-xs font-bold text-blush-700 uppercase tracking-wider font-mono flex items-center gap-1.5">
                                            📐 Universe Rules &amp; Inviolable Constraints
                                        </span>
                                        <EditButton
                                            title="Universe Rules & Constraints"
                                            value={parsedGenre.boundaries}
                                            onSave={() =>
                                                openEditModal(
                                                    'Universe Rules & Constraints',
                                                    parsedGenre.boundaries,
                                                    (val) =>
                                                        setStory((prev) => ({
                                                            ...prev,
                                                            style: {
                                                                ...prev.style,
                                                                boundaries: val
                                                            }
                                                        }))
                                                )
                                            }
                                        />
                                    </div>
                                    <div
                                        className="text-xs sm:text-sm text-ink-700 leading-relaxed font-serif prose max-w-none"
                                        dangerouslySetInnerHTML={{
                                            __html: parseMarkdown(parsedGenre.boundaries)
                                        }}
                                    />
                                </div>
                            )}
                        </div>
                    </FoldedSection>

                    {/* Tone, Atmosphere & Sensory Lens Card (Tier 0.1) */}
                    <FoldedSection
                        title={isInspectorMode ? 'Tone (Tier 0.1)' : 'Tone'}
                        summary={parsedTone.authorialTriangulation || undefined}
                    >
                        <div className="space-y-4">
                            {/* Authorial Triangulation */}
                            <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                <div className="flex justify-between items-center">
                                    <span className="text-xs font-bold text-ink-400 uppercase tracking-wider font-mono">
                                        Authorial Triangulation (Stylistic Blend)
                                    </span>
                                    <EditButton
                                        title="Authorial Triangulation / Mood"
                                        value={
                                            parsedTone.authorialTriangulation ||
                                            story.style?.mood ||
                                            ''
                                        }
                                        onSave={() =>
                                            openEditModal(
                                                'Authorial Triangulation / Mood',
                                                parsedTone.authorialTriangulation ||
                                                    story.style?.mood ||
                                                    '',
                                                (val) =>
                                                    setStory((prev) => ({
                                                        ...prev,
                                                        style: {
                                                            ...prev.style,
                                                            mood: val,
                                                            authorial_triangulation: val
                                                        }
                                                    }))
                                            )
                                        }
                                    />
                                </div>
                                <div
                                    className="text-sm text-ink-800 leading-relaxed font-serif prose max-w-none"
                                    dangerouslySetInnerHTML={{
                                        __html: parseMarkdown(
                                            parsedTone.authorialTriangulation ||
                                                story.style?.mood ||
                                                'Dramatic'
                                        )
                                    }}
                                />
                            </div>

                            {/* Sensory Directive */}
                            {parsedTone.sensoryDirective && (
                                <div className="p-4 sm:p-5 bg-inset rounded-xl border border-edge-strong space-y-2">
                                    <div className="flex justify-between items-center">
                                        <span className="text-xs font-bold text-ink-400 uppercase tracking-wider font-mono">
                                            Sensory Directive &amp; Performer&apos;s Lens
                                        </span>
                                        <EditButton
                                            title="Sensory Directive"
                                            value={parsedTone.sensoryDirective}
                                            onSave={() =>
                                                openEditModal(
                                                    'Sensory Directive',
                                                    parsedTone.sensoryDirective,
                                                    (val) =>
                                                        setStory((prev) => ({
                                                            ...prev,
                                                            style: {
                                                                ...prev.style,
                                                                sensory_directive: val
                                                            }
                                                        }))
                                                )
                                            }
                                        />
                                    </div>
                                    <div
                                        className="text-xs sm:text-sm text-ink-700 leading-relaxed font-serif prose max-w-none"
                                        dangerouslySetInnerHTML={{
                                            __html: parseMarkdown(parsedTone.sensoryDirective)
                                        }}
                                    />
                                </div>
                            )}
                        </div>
                    </FoldedSection>
        </>
    );
}
