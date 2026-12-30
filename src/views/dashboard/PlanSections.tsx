/**
 * @module views/dashboard/PlanSections
 * The plan of the book on the Overview: story arc, genre, tone, prose style, threads and character arcs. Every part is a `PlanField`; the names are in `config/storyFieldLabels`.
 */

import { FoldedSection, PLAN_GRID, PlanField } from '@/components';
import { cornerRoleLabel } from '@/config/castPresets';
import {
    CHARACTER_ARC_LABELS,
    GENRE_LABELS,
    MOOD_LABEL,
    PROSE_STYLE_LABELS,
    STORY_ARC_LABELS,
    THREAD_COST_LABEL,
    TONE_LABELS
} from '@/config/storyFieldLabels';
import {
    isArcPlanned,
    lengthPlanSentence,
    narrationSummary,
    parseStructuredGenre,
    parseStructuredStyle,
    parseStructuredTone,
    resolveCharacter
} from '@/domain/story';
import type { Story } from '@/types';
import { NarrationPicker } from './NarrationPicker';
import type { DashboardCharacterArc, DashboardThreadItem, DashboardViewProps } from './dashboardTypes';

type SectionProps = Pick<DashboardViewProps, 'story' | 'setStory' | 'openEditModal'>;

const entries = <T extends object>(labels: T) => Object.entries(labels) as Array<[keyof T & string, string]>;

/** The parts of the arc that are read side by side; the rest take the whole row. */
const PAIRED = new Set(['starting_value_state', 'ending_value_state', 'counterforce_engine', 'foundational_payoffs']);

export function StoryArcSection({
    story,
    setStory,
    openEditModal,
    loading,
    generateStoryArc,
    requestConfirm
}: SectionProps & Pick<DashboardViewProps, 'loading' | 'generateStoryArc' | 'requestConfirm'>) {
    const isPlanned = isArcPlanned(story);
    const plan = () => {
        if (!isPlanned) return void generateStoryArc();
        requestConfirm({
            title: 'Plan the arc again?',
            message:
                'The arc, threads, character arcs and secrets are written anew. History keeps the ones you have now.',
            confirmLabel: 'Plan again',
            onConfirm: () => void generateStoryArc()
        });
    };
    return (
        <FoldedSection title="Story arc" summary={story.core_thematic_argument || story.heart_of_the_dilemma || 'Not planned yet'}>
            {(isPlanned || story.heart_of_the_dilemma) && (
                <div className={PLAN_GRID}>
                    {entries(STORY_ARC_LABELS).map(([key, label]) => (
                        <PlanField
                            key={key}
                            label={label}
                            text={story[key]}
                            isWide={!PAIRED.has(key)}
                            isKept={isPlanned && story[key] === ''}
                            openEditModal={openEditModal}
                            onSave={(text) => setStory((prev) => ({ ...prev, [key]: text }))}
                        />
                    ))}
                </div>
            )}
            <button
                type="button"
                onClick={plan}
                disabled={loading}
                className={`min-h-11 md:min-h-0 px-4 py-2 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 ${
                    isPlanned
                        ? 'border border-edge-strong bg-surface hover:bg-wash text-ink-800'
                        : 'bg-btn hover:bg-btn-hover text-btn-ink'
                }`}
            >
                {isPlanned ? 'Plan the arc again' : 'Plan the story arc'}
            </button>
        </FoldedSection>
    );
}

type StyleSectionProps = SectionProps & Pick<DashboardViewProps, 'isInspectorMode'>;

/** Genre, tone and prose style: what a new story is given once, and every scene is written by. */
export function StyleSections({ story, setStory, isInspectorMode, openEditModal }: StyleSectionProps) {
    const { style } = story;
    const genre = parseStructuredGenre(style?.genre, style);
    const tone = parseStructuredTone(style?.mood, style);
    const prose = parseStructuredStyle(style?.writing_guide, style);
    const length = lengthPlanSentence(story as unknown as Partial<Story> & Record<string, unknown>);
    const tier = isInspectorMode ? ' (Tier 0.1)' : '';

    const genreText = genre.primaryEngine || style?.genre || '';
    const toneText = tone.authorialTriangulation || style?.mood || '';
    const tonePart = style?.authorial_triangulation ? 'authorial_triangulation' : 'mood';

    /** `mirrors` are older fields that hold the same text; a section's `isFirst` part is always there. */
    const field = (label: string, text: string, key: string, mirrors: string[] = [], isFirst = false) => (
        <PlanField
            key={key}
            label={label}
            text={text}
            isWide
            isKept={isFirst || style?.[key] === ''}
            openEditModal={openEditModal}
            onSave={(next) =>
                setStory((prev) => ({
                    ...prev,
                    style: { ...prev.style, ...Object.fromEntries([key, ...mirrors].map((name) => [name, next])) }
                }))
            }
        />
    );

    return (
        <>
            <FoldedSection title={`Genre${tier}`} summary={genreText || 'Not planned yet'}>
                <div className={PLAN_GRID}>
                    {field(GENRE_LABELS.primary_engine, genreText, 'primary_engine', ['genre'], true)}
                    {field(GENRE_LABELS.tropes_played_straight, genre.playedStraight, 'tropes_played_straight')}
                    {field(GENRE_LABELS.tropes_subverted, genre.ruthlesslySubverted, 'tropes_subverted')}
                    {field(GENRE_LABELS.boundaries, genre.boundaries, 'boundaries')}
                </div>
            </FoldedSection>

            <FoldedSection title={`Tone${tier}`} summary={toneText || 'Not planned yet'}>
                <div className={PLAN_GRID}>
                    {field(
                        tonePart === 'mood' ? MOOD_LABEL : TONE_LABELS.authorial_triangulation,
                        toneText,
                        tonePart,
                        ['mood'],
                        true
                    )}
                    {field(TONE_LABELS.sensory_directive, tone.sensoryDirective, 'sensory_directive')}
                </div>
            </FoldedSection>

            <FoldedSection title={`Prose style${tier}`} summary={narrationSummary(style)}>
                <NarrationPicker
                    style={style}
                    onChange={(change) =>
                        setStory((prev) => ({
                            ...prev,
                            style: {
                                ...prev.style,
                                ...change,
                                ...(change.pov !== undefined ? { pov_note: '' } : {})
                            }
                        }))
                    }
                />
                <div className={PLAN_GRID}>
                    {field(PROSE_STYLE_LABELS.focalizer_bias, prose.focalizerBias, 'focalizer_bias')}
                    {field(PROSE_STYLE_LABELS.thematic_lexicon, prose.thematicLexicon, 'thematic_lexicon', ['writing_guide'])}
                    {field(PROSE_STYLE_LABELS.syntactic_rhythm, prose.syntacticRhythm, 'syntactic_rhythm')}
                    {field(PROSE_STYLE_LABELS.anti_patterns, prose.antiPatterns, 'anti_patterns')}
                </div>
                <p className="text-sm text-ink-700">{length}</p>
            </FoldedSection>
        </>
    );
}

export function ThreadSections({
    story,
    setStory,
    isInspectorMode,
    openEditModal
}: StyleSectionProps) {
    const threads = story.threads || [];
    const arcs = story.character_arcs || [];

    const saveThread = (index: number, change: Partial<DashboardThreadItem>) =>
        setStory((prev) => ({
            ...prev,
            threads: (prev.threads || []).map((thread, i) => (i === index ? { ...thread, ...change } : thread))
        }));
    const saveArc = (index: number, change: Partial<DashboardCharacterArc>) =>
        setStory((prev) => ({
            ...prev,
            character_arcs: (prev.character_arcs || []).map((arc, i) => (i === index ? { ...arc, ...change } : arc))
        }));
    const personOf = (arc: DashboardCharacterArc, index: number) => {
        const cast = story.cast || [];
        return resolveCharacter(arc.char_id || '', cast as unknown as Parameters<typeof resolveCharacter>[1]) || cast[index];
    };

    return (
        <>
            <FoldedSection title="Threads" summary={threads.map((thread) => thread.name).join(', ') || 'Not planned yet'}>
                {threads.length === 0 ? (
                    <p className="text-sm text-ink-500">Comes with the story arc</p>
                ) : (
                    <ul className="divide-y divide-edge">
                        {threads.map((thread, index) => (
                            <li key={thread.id} className="py-5 first:pt-0 last:pb-0 space-y-3">
                                <PlanField
                                    label={thread.name}
                                    note={isInspectorMode ? thread.id : ''}
                                    text={thread.description}
                                    headingOf="Thread"
                                    openEditModal={openEditModal}
                                    onSave={(description) => saveThread(index, { description })}
                                />
                                <PlanField
                                    label={THREAD_COST_LABEL}
                                    about={thread.name}
                                    text={thread.collision_tradeoff}
                                    isKept={thread.collision_tradeoff === ''}
                                    openEditModal={openEditModal}
                                    onSave={(collision_tradeoff) => saveThread(index, { collision_tradeoff })}
                                />
                            </li>
                        ))}
                    </ul>
                )}
            </FoldedSection>

            <FoldedSection
                title={isInspectorMode ? 'Character arcs (Tier 1.1)' : 'Character arcs'}
                summary={arcs.map((arc, index) => personOf(arc, index)?.name || arc.char_id).filter(Boolean).join(', ') || 'Not planned yet'}
            >
                {arcs.length === 0 ? (
                    <p className="text-sm text-ink-500">Comes with the story arc</p>
                ) : (
                    <ul className="divide-y divide-edge">
                        {arcs.map((arc, index) => {
                            const person = personOf(arc, index);
                            const name = person?.name || arc.char_id || `Character ${index + 1}`;
                            return (
                                <li key={`${arc.char_id}-${index}`} className="py-5 first:pt-0 last:pb-0 space-y-4">
                                    <PlanField
                                        label={name}
                                        note={person?.role || cornerRoleLabel(arc.corner_role || person?.corner_role)}
                                        text={arc.description}
                                        headingOf="Arc"
                                        openEditModal={openEditModal}
                                        onSave={(description) => saveArc(index, { description })}
                                    />
                                    <div className={PLAN_GRID}>
                                        {entries(CHARACTER_ARC_LABELS).map(([key, label]) => (
                                            <PlanField
                                                key={key}
                                                label={label}
                                                about={name}
                                                text={arc[key]}
                                                isKept={arc[key] === ''}
                                                openEditModal={openEditModal}
                                                onSave={(text) => saveArc(index, { [key]: text })}
                                            />
                                        ))}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </FoldedSection>
        </>
    );
}
