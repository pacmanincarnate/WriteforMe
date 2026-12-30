/**
 * @module domain/story/scenePlan
 * The plan of a scene, part by part. The scene page and the scene reader draw whatever is listed
 * here, so a new planned field needs one entry in `SCENE_PLAN` or `SCENE_DETAILS`.
 */

import { SCENE_LABELS, STATE_LABELS } from '@/config/storyFieldLabels';
import { STRUCTURAL_MODALITIES } from '@/config/narrativeModeRegistry';
import { namedThreads } from './planText';
import {
    listPart,
    long,
    note,
    personName,
    pickOrType,
    relationshipPart,
    select,
    selectPerson,
    selectThread,
    str,
    subjectName,
    textPart,
    type PlanChoicePart,
    type PlanEntry,
    type PlanFormField,
    type PlanNames,
    type PlanPart
} from './planParts';
import { matchesSecretReference } from './secretMatching';

interface SceneThread {
    thread_id: string;
    scene_storyline: string;
}

interface SceneRelationship {
    from?: string;
    to?: string;
    feeling?: string;
    trigger?: string;
}

interface SceneSetup {
    description?: string;
    exact_terms?: string;
    /** The ordinary story around a secret. A planner may repeat it as the exact words. */
    cover?: string;
    consequence?: string;
    kind?: unknown;
    target?: unknown;
}

interface SceneDiscovery {
    holder?: string;
    proposition_id?: string;
    proposition?: string;
    operation?: string;
    to_stance?: string;
    to_confidence?: number;
    trigger_clue?: string;
}

/** What the scene page reads and changes of a scene. */
export interface PlannedScene {
    title?: string;
    objective?: string;
    goal?: string;
    scene_events?: string;
    micro_conflict_and_tactic?: string;
    the_hinge_moment?: string;
    exit_hook?: string;
    active_thread_ids?: string[];
    thread_storylines?: SceneThread[];
    thread_weaving_notes?: string;
    entrance_conditions?: string;
    entrance_condition?: string;
    exit_conditions?: string;
    exit_condition?: string;
    surface_activity?: string;
    main_character_heart?: string;
    other_character_heart?: string;
    atmospheric_overview?: string;
    sensory_palette?: string;
    modality_hand?: string[];
    scene_pacing_tempo?: string;
    character_voice_directives?: string;
    plot_commitments?: Array<string | SceneSetup> | string;
    relationship_changes?: Array<string | SceneRelationship>;
    relationship_shifts?: Array<string | SceneRelationship>;
    target_epistemic_deltas?: SceneDiscovery[];
    epistemic_friction_level?: string;
}

/** What someone comes to think, and how the story's memory stores it. */
export const DISCOVERIES = {
    LEARNS: { operation: 'ACQUIRE', to_stance: 'BELIEVES_TRUE', to_confidence: 0.9 },
    SUSPECTS: { operation: 'ELEVATE_SUSPICION', to_stance: 'SUSPECTS_TRUE', to_confidence: 0.45 },
    DOUBTS: { operation: 'INVALIDATE', to_stance: 'DOUBTS', to_confidence: 0.25 }
} as const;

type Discovery = keyof typeof DISCOVERIES;

const DISCOVERY_WORDS: Record<Discovery, string> = {
    LEARNS: 'learns',
    SUSPECTS: 'starts to suspect',
    DOUBTS: 'starts to doubt'
};

function discoveryOf({ operation, to_stance }: SceneDiscovery): Discovery {
    const change = str(operation).toUpperCase();
    const stance = str(to_stance).toUpperCase();
    if (change === 'ACQUIRE' || stance === 'BELIEVES_TRUE') return 'LEARNS';
    if (change === 'INVALIDATE' || stance === 'DOUBTS' || stance === 'BELIEVES_FALSE') return 'DOUBTS';
    return 'SUSPECTS';
}

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** A stored id, as opposed to words a planner wrote. */
const IS_CODE = /^[a-z]+(?:_[a-z0-9]+)+$/i;

/** What a discovery is about: a secret by its title, a fact by its text. */
function discovered(ref: string, names: PlanNames): string {
    const secret = names.secrets.find((item) => matchesSecretReference(ref, item));
    const known = secret?.title || names.facts?.find(({ id }) => id === ref)?.text;
    return known || (IS_CODE.test(ref) ? 'Something no longer in the story' : ref);
}

/** Every thread in the scene, with what happens to it where the plan says so. */
function sceneThreads({ thread_storylines, active_thread_ids }: PlannedScene): SceneThread[] {
    const told = Array.isArray(thread_storylines) ? thread_storylines : [];
    const others = (Array.isArray(active_thread_ids) ? active_thread_ids : []).filter(
        (id) => !told.some(({ thread_id }) => thread_id === id)
    );
    return [...told, ...others.map((thread_id) => ({ thread_id, scene_storyline: '' }))];
}

const setupsOf = ({ plot_commitments: stored }: PlannedScene): SceneSetup[] =>
    (Array.isArray(stored) ? stored : [stored])
        .filter((item): item is string | SceneSetup => Boolean(item))
        .map((item) => (typeof item === 'string' ? { description: item } : item));

function relationshipsOf(scene: PlannedScene): SceneRelationship[] {
    const stored = scene.relationship_changes?.length
        ? scene.relationship_changes
        : scene.relationship_shifts;
    return (Array.isArray(stored) ? stored : [])
        .filter(Boolean)
        .map((item) => (typeof item === 'string' ? { feeling: item } : item));
}

const STYLES = Object.values(STRUCTURAL_MODALITIES);
const styleOf = (stored: string) =>
    STYLES.find(({ id, name }) => [id, name].some((word) => word.toLowerCase() === stored.toLowerCase()));

/** "Direct Engagement" as the page writes it. */
const styleName = (name: string): string => capital(name.toLowerCase());

const RISK_LEVELS = ['HIGH', 'MODERATE', 'LOW'].map((value) => ({
    value,
    label: capital(value.toLowerCase())
}));

const risk: PlanChoicePart<PlannedScene> = {
    kind: 'choice',
    label: SCENE_LABELS.epistemic_friction_level,
    read: (scene) => {
        const stored = str(scene.epistemic_friction_level);
        return RISK_LEVELS.find(({ value }) => value === stored.toUpperCase())?.label || stored;
    },
    field: (scene) =>
        select(
            'level',
            SCENE_LABELS.epistemic_friction_level,
            [{ value: '', label: 'Not set' }, ...RISK_LEVELS],
            str(scene.epistemic_friction_level)
        ),
    change: (_, value) => ({ epistemic_friction_level: value })
};

/** What the page shows first. */
export const SCENE_PLAN: ReadonlyArray<PlanPart<PlannedScene>> = [
    textPart(SCENE_LABELS.scene_events, 'scene_events', { isWide: true, isKept: true }),
    textPart(SCENE_LABELS.objective, 'objective', {
        isKept: true,
        read: (scene) => str(scene.objective) || str(scene.goal),
        change: (_, text) => ({ objective: text, goal: text })
    }),
    textPart(SCENE_LABELS.micro_conflict_and_tactic, 'micro_conflict_and_tactic'),
    textPart(SCENE_LABELS.the_hinge_moment, 'the_hinge_moment'),
    textPart(SCENE_LABELS.exit_hook, 'exit_hook'),
    listPart<PlannedScene, SceneThread>({
        label: SCENE_LABELS.active_thread_ids,
        noun: 'thread',
        needs: 'threads',
        get: sceneThreads,
        set: (_, threads) => ({
            thread_storylines: threads,
            active_thread_ids: [...new Set(threads.map(({ thread_id }) => thread_id))]
        }),
        show: (thread, names) => ({
            heading: namedThreads(str(thread.thread_id), names.threads),
            text: str(thread.scene_storyline),
            notes: []
        }),
        fields: (thread, names, isNew) => [
            selectThread('thread_id', 'Thread', str(thread.thread_id), names, isNew),
            long('scene_storyline', 'What happens', thread.scene_storyline)
        ],
        save: (values) => ({ thread_id: values.thread_id, scene_storyline: values.scene_storyline })
    })
];

/** The rest of the plan, behind Details. */
export const SCENE_DETAILS: ReadonlyArray<PlanPart<PlannedScene>> = [
    textPart(SCENE_LABELS.entrance_conditions, 'entrance_conditions', {
        read: (scene) => str(scene.entrance_conditions) || str(scene.entrance_condition)
    }),
    textPart(SCENE_LABELS.exit_conditions, 'exit_conditions', {
        read: (scene) => str(scene.exit_conditions) || str(scene.exit_condition)
    }),
    textPart(SCENE_LABELS.surface_activity, 'surface_activity'),
    textPart(SCENE_LABELS.main_character_heart, 'main_character_heart'),
    textPart(SCENE_LABELS.other_character_heart, 'other_character_heart'),
    textPart(SCENE_LABELS.atmospheric_overview, 'atmospheric_overview'),
    textPart(SCENE_LABELS.sensory_palette, 'sensory_palette'),
    textPart(SCENE_LABELS.scene_pacing_tempo, 'scene_pacing_tempo'),
    textPart(SCENE_LABELS.character_voice_directives, 'character_voice_directives'),
    textPart(SCENE_LABELS.thread_weaving_notes, 'thread_weaving_notes'),
    listPart<PlannedScene, string>({
        label: SCENE_LABELS.modality_hand,
        noun: 'style',
        get: (scene) => scene.modality_hand,
        set: (_, styles) => ({ modality_hand: [...new Set(styles)] }),
        show: (stored) => ({
            heading: styleName(styleOf(stored)?.name || stored),
            text: styleOf(stored)?.summary || '',
            notes: []
        }),
        fields: (stored, _, isNew) => [
            select(
                'style',
                'Style',
                STYLES.map(({ name }) => ({ value: name, label: styleName(name) })),
                isNew ? STYLES[0].name : styleOf(String(stored))?.name || String(stored)
            )
        ],
        save: (values) => values.style
    }),
    listPart<PlannedScene, SceneSetup>({
        label: SCENE_LABELS.plot_commitments,
        noun: 'setup',
        get: setupsOf,
        set: (_, plot_commitments) => ({ plot_commitments }),
        show: (setup, names) => ({
            heading: subjectName(str(setup.target), names),
            text: str(setup.description),
            notes: [
                ...note('Exact words', setup.exact_terms),
                ...note('What follows from it', setup.consequence)
            ]
        }),
        fields: (setup) => [
            long('description', 'What happens', setup.description, true),
            long('exact_terms', 'Exact words', setup.exact_terms),
            long('consequence', 'What follows from it', setup.consequence)
        ],
        save: (values, setup) => ({
            ...setup,
            description: values.description,
            exact_terms: values.exact_terms,
            ...(setup.cover && setup.cover === setup.exact_terms ? { cover: values.exact_terms } : {}),
            consequence: values.consequence
        })
    }),
    relationshipPart<PlannedScene, SceneRelationship>({
        get: relationshipsOf,
        set: (_, relationships) => ({
            relationship_changes: relationships,
            relationship_shifts: relationships
        }),
        state: 'feeling',
        cause: 'trigger'
    }),
    risk,
    listPart<PlannedScene, SceneDiscovery>({
        label: SCENE_LABELS.target_epistemic_deltas,
        noun: 'discovery',
        get: (scene) => scene.target_epistemic_deltas,
        set: (_, target_epistemic_deltas) => ({ target_epistemic_deltas }),
        show: (item, names) => ({
            heading: `${personName(item.holder, names) || 'Someone'} ${DISCOVERY_WORDS[discoveryOf(item)]}`,
            text: discovered(str(item.proposition_id) || str(item.proposition), names),
            notes: note('What tells them', item.trigger_clue)
        }),
        fields: (item, names, isNew) => {
            const about = str(item.proposition_id) || str(item.proposition);
            const choices = [
                // A planner may have named a secret in its own way; that stays as it was.
                ...names.secrets.map((secret) => ({
                    value: matchesSecretReference(about, secret) ? about : secret.id,
                    label: secret.title
                })),
                ...(names.facts || []).map(({ id, text }) => ({ value: id, label: text }))
            ];
            return [
                selectPerson('holder', 'Who', item.holder, names, isNew),
                select(
                    'change',
                    'What changes',
                    (Object.keys(DISCOVERIES) as Discovery[]).map((value) => ({
                        value,
                        label: capital(DISCOVERY_WORDS[value])
                    })),
                    isNew ? 'LEARNS' : discoveryOf(item)
                ),
                pickOrType('about', 'What it is about', choices, about, about && discovered(about, names)),
                long('trigger_clue', 'What tells them', item.trigger_clue)
            ];
        },
        save: (values, item) => ({
            ...item,
            holder: values.holder,
            proposition_id: values.about,
            // The same change keeps how sure the planner made them.
            ...(values.change === discoveryOf(item) && item.operation
                ? {}
                : DISCOVERIES[values.change as Discovery] || DISCOVERIES.LEARNS),
            trigger_clue: values.trigger_clue
        })
    })
];

type StateField = keyof typeof STATE_LABELS;
const STATE_FIELDS = Object.entries(STATE_LABELS) as Array<[StateField, string]>;

/** Someone's place, mood and knowledge, as an entry of a list. */
export const stateEntry = (name: string, state: Record<string, unknown>): PlanEntry => ({
    heading: name,
    text: '',
    notes: STATE_FIELDS.flatMap(([field, label]) => note(label, state[field]))
});

export const stateFields = (state: Record<string, unknown>): PlanFormField[] =>
    STATE_FIELDS.map(([field, label]) => long(field, label, state[field]));

/** Fields that hold the same part of the plan as another one. */
const STORED_ALSO_AS: Record<string, string> = {
    goal: 'objective',
    cast_ids: 'characters_present',
    thread_storylines: 'active_thread_ids'
};

/** What changed in a plan since its text was written, by the names the page uses. */
export const changedPartNames = (fields: readonly string[]): string[] => [
    ...new Set(
        fields.flatMap((field) => {
            const name = STORED_ALSO_AS[field] || field;
            return name === 'title' ? ['Title'] : SCENE_LABELS[name as keyof typeof SCENE_LABELS] || [];
        })
    )
];
