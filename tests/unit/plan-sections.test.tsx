import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    CHARACTER_ARC_LABELS,
    GENRE_LABELS,
    PROSE_STYLE_LABELS,
    STORY_ARC_LABELS,
    THREAD_COST_LABEL,
    TONE_LABELS
} from '@/config/storyFieldLabels';
import { commitPinnedFlag, createEmptyUnifiedMemory, resolveOrCreateEntity, stateInWords } from '@/domain/memory';
import { DIRECTIVE_FIELDS, computeSequenceLengthPlan, lengthPlanSentence } from '@/domain/story';
import type { DashboardStory } from '@/views/dashboard/dashboardTypes';
import { PinnedFacts } from '@/views/dashboard/PinnedFacts';
import { StoryArcSection, StyleSections, ThreadSections } from '@/views/dashboard/PlanSections';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let story: DashboardStory;
/** What the edit dialog was opened with, and the text to save in it. */
let opened: string[];
let typed: string;
let asked: Array<{ message: string; onConfirm?: () => void }>;

const setStory = vi.fn((next: unknown) => {
    story = typeof next === 'function' ? next(story) : (next as DashboardStory);
}) as never;
const openEditModal = (title: string, text: string, onSave: (text: string) => void) => {
    opened.push(`${title}|${text}`);
    onSave(typed);
};
const show = (element: ReactElement) => act(() => root.render(element));
const press = (name: string) => {
    const button = [...host.querySelectorAll('button')].find(
        (b) => b.getAttribute('aria-label') === name || b.title === name || b.textContent?.trim() === name
    );
    if (!button) throw new Error(`No button "${name}"`);
    act(() => button.click());
};

beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    opened = [];
    typed = 'Changed';
    asked = [];
    story = { id: 's1' };
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
});

const arcSection = (loading = false, generateStoryArc = vi.fn()) => (
    <StoryArcSection
        story={story}
        setStory={setStory}
        openEditModal={openEditModal}
        loading={loading}
        generateStoryArc={generateStoryArc}
        requestConfirm={(question) => asked.push(question)}
    />
);

describe('story arc', () => {
    it('offers only to plan it while there is none, and not while a step runs', () => {
        const generate = vi.fn();
        show(arcSection(false, generate));
        press('Plan the story arc');
        expect(generate).toHaveBeenCalledOnce();

        show(arcSection(true));
        expect(host.querySelector('button')!.disabled).toBe(true);
    });

    it('edits every part under its own name', () => {
        for (const key of Object.keys(STORY_ARC_LABELS)) story[key] = `Text of ${key}`;
        for (const [key, label] of Object.entries(STORY_ARC_LABELS)) {
            show(arcSection());
            press(`Edit ${label}`);
            expect(opened.at(-1)).toBe(`${label}|Text of ${key}`);
            expect(story[key]).toBe('Changed');
        }
    });
});

it('asks before the arc is planned again, saying what goes', () => {
    const generate = vi.fn();
    story.core_thematic_argument = 'Silence costs';
    show(arcSection(false, generate));
    press('Plan the arc again');
    expect(generate).not.toHaveBeenCalled();
    expect(asked[0].message).toContain('threads, character arcs and secrets');
    asked[0].onConfirm?.();
    expect(generate).toHaveBeenCalledOnce();
});

it('keeps a part that was emptied, so it can be written again', () => {
    story = { id: 's1', core_thematic_argument: 'Silence costs', inciting_incident: 'A key turns' };
    show(arcSection());
    typed = '';
    press(`Edit ${STORY_ARC_LABELS.inciting_incident}`);
    show(arcSection());
    expect(host.textContent).toContain(`${STORY_ARC_LABELS.inciting_incident}Nothing yet`);
    expect(host.textContent).not.toContain(STORY_ARC_LABELS.major_surprises_and_twists);
});

describe('genre, tone and prose style', () => {
    it('saves each part where the prompts read it', () => {
        story.style = {
            genre: 'Heist',
            primary_engine: 'Heist',
            tropes_played_straight: 'Kept',
            tropes_subverted: 'Broken',
            boundaries: 'Rules',
            mood: 'Dry',
            authorial_triangulation: 'Dry',
            sensory_directive: 'Rain',
            writing_guide: 'Rope words',
            thematic_lexicon: 'Rope words',
            focalizer_bias: 'Doors first',
            syntactic_rhythm: 'Short',
            anti_patterns: 'No lists'
        };
        const labels = { ...GENRE_LABELS, ...TONE_LABELS, ...PROSE_STYLE_LABELS };
        for (const [key, label] of Object.entries(labels)) {
            show(<StyleSections story={story} setStory={setStory} isInspectorMode={false} openEditModal={openEditModal} />);
            press(`Edit ${label}`);
            expect(story.style?.[key]).toBe('Changed');
        }
        // Older fields that hold the same text move along.
        expect(story.style).toMatchObject({ genre: 'Changed', mood: 'Changed', writing_guide: 'Changed' });
    });
});

it('invents nothing for a story without a genre or a tone, and calls a bare mood a mood', () => {
    const section = () => (
        <StyleSections story={story} setStory={setStory} isInspectorMode={false} openEditModal={openEditModal} />
    );
    show(section());
    expect(host.textContent).not.toMatch(/Fiction|Dramatic/);
    press('Edit Mood');
    expect(opened).toEqual(['Mood|']);
    show(section());
    expect(host.textContent).toContain('MoodChanged');
    expect(host.textContent).not.toContain(TONE_LABELS.authorial_triangulation);
});

describe('threads and character arcs', () => {
    it('names the character, never the stored id, and edits the right one', () => {
        story = {
            id: 's1',
            cast: [
                { id: 'char_1', name: 'Ida', role: 'Protagonist' },
                { id: 'char_2', name: 'Jo', role: 'Foil', corner_role: 'THE_CHALLENGER' }
            ],
            threads: [
                { id: 'T1', name: 'The key', description: 'Find it', collision_tradeoff: 'Jo stops trusting Ida' },
                { id: 'T2', name: 'The house', description: 'Keep it' }
            ],
            character_arcs: [
                { char_id: 'char_2', description: 'Lets go', lie_believed: 'Alone is safer' },
                { char_id: 'char_1', truth_needed: 'Ask for help' }
            ]
        };
        const section = () => (
            <ThreadSections story={story} setStory={setStory} isInspectorMode={false} openEditModal={openEditModal} />
        );
        show(section());
        expect(host.textContent).toContain('JoFoil');
        expect(host.textContent).not.toMatch(/char_|T1|Challenger/);

        press(`Edit ${CHARACTER_ARC_LABELS.truth_needed}: Ida`);
        press(`Edit ${THREAD_COST_LABEL}: The key`);
        press('Edit thread: The house');
        expect(opened.at(-1)).toBe('Thread: The house|Keep it');
        expect(story.character_arcs?.map((arc) => arc.truth_needed)).toEqual([undefined, 'Changed']);
        expect(story.threads).toEqual([
            { id: 'T1', name: 'The key', description: 'Find it', collision_tradeoff: 'Changed' },
            { id: 'T2', name: 'The house', description: 'Changed' }
        ]);
    });
});

it('a requested change calls the parts what the Overview calls them', () => {
    const names = (kind: string) => Object.fromEntries(DIRECTIVE_FIELDS[kind].map((field) => [field.key, field.label]));
    expect(names('MODIFY_CHARACTER_ARC')).toMatchObject(CHARACTER_ARC_LABELS);
    expect(names('MODIFY_STORY_METADATA').core_thematic_argument).toBe(STORY_ARC_LABELS.core_thematic_argument);
});

describe('pinned facts', () => {
    it('lists what is open with whose it is, and says when it is overdue', () => {
        const memory = createEmptyUnifiedMemory();
        memory.world_clock = { story_day: 7, last_coord: '3.2' };
        const jo = resolveOrCreateEntity(memory, { canonical_name: 'Jo', primitive: 'character_ref' }, '0.0').entity;
        commitPinnedFlag(memory, { entity_id: jo?.id, statement: 'Pay the rent', flag_kind: 'deadline', due_day: 5 }, '1.2');
        commitPinnedFlag(memory, { statement: 'The well is dry' }, '0.0');
        story.memory = memory;
        const section = () => (
            <PinnedFacts
                story={story}
                setStory={setStory}
                openEditModal={openEditModal}
                openFormModal={(form) => form.onSubmit?.({ statement: ' The key is hidden ' })}
                requestConfirm={(question) => question.onConfirm?.()}
            />
        );
        show(section());
        expect(host.textContent).toContain('1 overdue · Pay the rent · The well is dry');
        expect(host.textContent).toContain('Jo · Deadline · Scene 1.2 · Due day 5, now day 7');
        expect(host.textContent).not.toContain('World');

        press('Unpin: Pay the rent');
        press('Pin a fact');
        press('Edit pinned fact: The well is dry');
        expect(story.memory?.pinned_flags.map((flag) => [flag.statement, flag.resolved_at_coord])).toEqual([
            ['Pay the rent', '3.2'],
            ['Changed', null],
            ['The key is hidden', null]
        ]);
        // The story it was shown from is left alone.
        expect(memory.pinned_flags).toHaveLength(2);
    });
});

describe('a state in words', () => {
    it.each([
        ['access_state', 'sealed', 'Sealed'],
        ['ambient_condition', 'power_out', 'Power out'],
        ['charge_or_supply', 'low', 'Supply: low'],
        ['injury_severity', 'severe', 'Injury: severe'],
        ['injury_severity', 'dead', 'Dead'],
        ['alert_level', 'searching', 'Alert: searching'],
        ['access_state', 'open', '']
    ])('%s %s', (slot_key, value, words) => {
        expect(stateInWords({ slot_key, value })).toBe(words);
    });
});

describe('the length of the book', () => {
    const written = (count: number, words: number) =>
        Object.fromEntries(Array.from({ length: count }, (_, i) => [`0-${i}`, { final: 'word '.repeat(words) }]));

    it('says what the next sequence holds while it has no scenes', () => {
        const plan = computeSequenceLengthPlan({ target_word_count: 60000 }, 0);
        const sentence = lengthPlanSentence({ target_word_count: 60000 });
        expect(sentence).toMatch(/^60,000 words planned\. Sequence 1 is next: \d+( to \d+)? scenes of about [\d,]+ words\.$/);
        expect(sentence).toContain(`${plan.rangeMin} to ${plan.rangeMax} scenes`);
    });

    it('speaks of the next scene once there are some, and of nothing more once all is written', () => {
        const scenes = { '0': [{ title: 'A' }, { title: 'B' }] };
        const half = { target_word_count: 60000, scenes, prose: written(1, 1500) } as never;
        expect(lengthPlanSentence(half)).toMatch(/^60,000 words planned\. The next scene gets about [\d,]+ words\.$/);

        const all = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [String(i), [{ title: 'A' }]]));
        const prose = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`${i}-0`, { final: 'word' }]));
        expect(lengthPlanSentence({ target_word_count: 60000, scenes: all, prose } as never)).toBe('60,000 words planned.');
    });
});
