/**
 * @module domain/story/sceneFill
 * Planning around the author's own scenes. A scene started on the Story Board with a title and
 * nothing else is filled in, keeping its title, place, narrator and thread. When Autopilot
 * reaches a sequence the author began by hand, the scenes it still needs are added between
 * theirs. This module says which scenes those are, what the model is told about one sequence,
 * and how its reply is read back. No scene of the author's is ever replaced.
 * Pure; the call itself is `pipeline/sceneFill`. See `docs/STORY_BOARD.md`.
 */
import { decodeXmlEntities, escapeXml, extractTag } from '@/utils';
import { formatMacroContentLimitsXml } from './actPromptContext';
import { formatAudioDramaPlanningBlock } from './audioDramaPlanning';
import { formOf, formSequences } from './form';
import { formatScenePlannerCraftXml } from './formPrompt';
import { computeSequenceLengthPlan } from './novelLengthCalculator';
import { applySceneBlueprintUpdate, insertSceneAt } from './sceneEditing';
import type { SceneEditableStory } from './editableStory';
import { buildGenreToneBlocks, getAuthorNoteXml } from './storyStyleBlocks';

type Rec = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const list = (value: unknown): Rec[] =>
    Array.isArray(value) ? (value.filter((v) => v && typeof v === 'object') as Rec[]) : [];
const scenesOf = (story: Rec, seqIdx: number): Rec[] =>
    list(((story.scenes || {}) as Rec)[String(seqIdx)]);

/** The plan fields that make a scene more than a title. */
const PLAN_FIELDS = ['scene_events', 'synopsis', 'objective', 'goal', 'description', 'summary'];

/** A scene with a title and nothing planned under it. */
export function isSceneUnplanned(scene: object | null | undefined): boolean {
    const rec = (scene || {}) as Rec;
    return !PLAN_FIELDS.some((field) => text(rec[field]));
}

/** The fields a fill may set. Nothing else in the reply is read. */
export const SCENE_FILL_FIELDS = [
    'setting',
    'characters_present',
    'transition_jump',
    'scene_events',
    'goal',
    'atmospheric_overview',
    'micro_conflict_and_tactic',
    'the_hinge_moment',
    'value_shift',
    'exit_hook'
] as const;

const SCENE_FILL_TAG_ALIASES: Readonly<Record<string, string[]>> = {
    transition_jump: ['opening_bridge', 'transition_jump'],
    atmospheric_overview: ['staging_and_atmosphere', 'atmospheric_overview'],
    micro_conflict_and_tactic: ['immediate_friction', 'micro_conflict_and_tactic'],
    the_hinge_moment: ['turning_point', 'the_hinge_moment'],
    value_shift: ['stakes_shift', 'value_shift']
};

/** Sequence indexes that hold a scene with a title and no plan, with how many each holds. */
export function unplannedSceneCounts(story: object | null | undefined): Map<number, number> {
    const s = (story || {}) as Rec;
    const counts = new Map<number, number>();
    for (const key of Object.keys((s.scenes || {}) as Rec)) {
        const seqIdx = Number(key);
        const empty = scenesOf(s, seqIdx).filter(isSceneUnplanned).length;
        if (Number.isInteger(seqIdx) && empty > 0) counts.set(seqIdx, empty);
    }
    return new Map([...counts.entries()].sort((a, b) => a[0] - b[0]));
}

/**
 * How many scenes to add to a sequence the author started by hand. 0 when it holds none (it is
 * woven whole), when it is long enough, when it has text, or once it has been planned to
 * length: scenes the author deletes after that are not put back.
 */
export function missingSceneCount(story: object, seqIdx: number): number {
    const s = story as Rec;
    const have = scenesOf(s, seqIdx).length;
    const planned = ((s.length_control || {}) as Rec).sequences as Rec | undefined;
    if (have === 0 || planned?.[String(seqIdx)]) return 0;
    const written = Object.entries((s.prose || {}) as Rec).some(
        ([key, value]) => key.startsWith(`${seqIdx}-`) && Boolean(value)
    );
    if (written) return 0;
    const plan = computeSequenceLengthPlan(s, seqIdx);
    return have < plan.floor ? Math.max(plan.floor, plan.idealScenes) - have : 0;
}

const line = (tag: string, value: unknown): string => {
    const body = text(value);
    return body ? `  <${tag}>${escapeXml(body)}</${tag}>\n` : '';
};

function sceneXml(scene: Rec, number: string, threads: Map<string, string>): string {
    const empty = isSceneUnplanned(scene);
    const thread = (Array.isArray(scene.active_thread_ids) ? scene.active_thread_ids : [])
        .map((id) => threads.get(String(id)) || String(id))
        .join(', ');
    return `<scene number="${number}"${empty ? ' fill="true"' : ''}>
${line('title', scene.title)}${line('pov_character', scene.pov_character)}${line('plot_threads', thread)}${empty ? '' : line('scene_events', scene.scene_events || scene.goal || scene.objective)}${empty ? '' : line('exit_hook', scene.exit_hook)}</scene>`;
}

/** What the model is told to add scenes between the author's. */
const newScenesXml = (count: number, seqNumber: number): string => `
<new_scenes count="${count}">
The scenes above are the author's and stay as they are. The sequence needs ${count} more. Place each one where the story calls for it: before, between or after the author's scenes. Return each as:
<scene after="${seqNumber}.1">
  <title>A short, concrete title.</title>
  <pov_character>Who tells it, from the cast roster.</pov_character>
  <plot_threads>The threads it carries, by name, separated by commas.</plot_threads>
  ...then the same fields as any other scene...
</scene>
The "after" value is the number of the author's scene it follows, or "start" when it opens the sequence. Give new scenes that follow the same scene in story order.
</new_scenes>
`;

/**
 * What the model is told to fill the title-only scenes of one sequence, and to add
 * `addScenes` new ones around them.
 */
export function buildSceneFillPrompt(story: object, seqIdx: number, addScenes = 0): string {
    const s = story as Rec;
    const form = formOf(s);
    const sequences = list(s.sequences);
    const sequence = sequences[seqIdx];
    const beat = formSequences(form)[seqIdx];
    const number = seqIdx + 1;
    const threads = new Map(list(s.threads).map((t) => [text(t.id), text(t.name) || text(t.id)]));
    const scenes = scenesOf(s, seqIdx);
    const cast = list(s.cast)
        .map((c) => `- ${text(c.name)}${text(c.role) ? `: ${text(c.role)}` : ''}`)
        .filter((row) => row.length > 2)
        .join('\n');
    const before = scenesOf(s, seqIdx - 1).slice(-1)[0];
    const after = scenesOf(s, seqIdx + 1)[0];

    const styleRec = (s.style && typeof s.style === 'object' ? s.style : {}) as Rec;
    const hasStyle = Boolean(
        text(styleRec.genre_raw) ||
            text(styleRec.genre) ||
            text(styleRec.tone_raw) ||
            text(styleRec.mood)
    );
    const genreToneBlock = hasStyle ? `\n${buildGenreToneBlocks(styleRec)}\n` : '';
    const avoidText = text(s.strict_anti_patterns);
    const authorNote = text(s.author_note);
    const macroLimits = formatMacroContentLimitsXml(s.content_dial);
    const boundaryParts = [
        avoidText ? `<avoid>\n${avoidText}\n</avoid>` : '',
        authorNote ? `<author_note>\n${authorNote}\n</author_note>` : '',
        macroLimits
    ].filter(Boolean);
    const boundariesBlock = boundaryParts.length
        ? `<story_boundaries>\n${boundaryParts.join('\n')}\n</story_boundaries>`
        : getAuthorNoteXml(s);
    const worldPrimer = text(s.world_primer);
    const worldPrimerBlock = worldPrimer ? `<world_primer>${worldPrimer}</world_primer>\n\n` : '';
    const audioDramaBlock = formatAudioDramaPlanningBlock(s, 'scene');
    const threadList = list(s.threads)
        .map((t) => {
            const desc = text(t.description);
            const tradeoff = text(t.collision_tradeoff);
            return `- ${text(t.name) || text(t.id)}${desc ? `: ${desc}` : ''}${tradeoff ? ` (Trade-off: ${tradeoff})` : ''}`;
        })
        .filter(Boolean)
        .join('\n');
    const threadsBlock = threadList ? `<narrative_threads>\n${threadList}\n</narrative_threads>\n\n` : '';

    return `<story_bible_context>
Concept: ${text(s.concept)}
Synthesized Authorial Persona: ${text(s.synthesized_authorial_persona)}
Genre Pacing & Rules: ${text(s.genre_pacing_and_dialogue_rules)}
World Bible: ${text(s.status_quo)}
</story_bible_context>
${genreToneBlock}${boundariesBlock}${audioDramaBlock ? `\n\n${audioDramaBlock}` : ''}

${worldPrimerBlock}${threadsBlock}<cast_roster>
${cast}
</cast_roster>

${formatScenePlannerCraftXml(form, seqIdx, sequences, sequence)}

<sequence number="${number}">
${line('title', sequence?.title || beat?.title)}${line('description', sequence?.description || beat?.guidance)}${line('dramatic_question', sequence?.dramatic_question)}${line('sequence_climax', sequence?.sequence_climax)}${line('ending_hook', sequence?.ending_hook)}</sequence>
${before ? `\n<scene_before_this_sequence>\n${line('title', before.title)}${line('exit_hook', before.exit_hook || before.scene_events)}</scene_before_this_sequence>\n` : ''}${after ? `\n<scene_after_this_sequence>\n${line('title', after.title)}${line('scene_events', after.scene_events)}</scene_after_this_sequence>\n` : ''}
<scenes_of_this_sequence>
${scenes.map((scene, idx) => sceneXml(scene, `${number}.${idx + 1}`, threads)).join('\n')}
</scenes_of_this_sequence>
${addScenes > 0 ? newScenesXml(addScenes, number) : ''}
${[
    scenes.some(isSceneUnplanned) ? 'FILL IN THE SCENES MARKED fill="true"' : '',
    addScenes > 0 ? `ADD ${addScenes} NEW ${addScenes === 1 ? 'SCENE' : 'SCENES'}` : ''
]
    .filter(Boolean)
    .join(' AND ')}`;
}

/**
 * One field of a scene block. A model sometimes closes a long field with the wrong tag, so a
 * field with no closing tag of its own runs to the next line that opens a tag.
 */
function fieldOf(body: string, field: string): string {
    const strict = text(extractTag(body, field));
    if (strict) return strict;
    const open = new RegExp(`<${field}>([\\s\\S]*?)(?=\\n\\s*<[a-z_]+>|$)`, 'i').exec(body);
    return open ? decodeXmlEntities(open[1].replace(/<\/[a-z_]+>\s*$/i, '').trim()) : '';
}

/** Every plan field a scene block carries. */
function fieldsOf(body: string): Record<string, string> {
    const fields: Record<string, string> = {};
    for (const field of SCENE_FILL_FIELDS) {
        for (const tag of SCENE_FILL_TAG_ALIASES[field] || [field]) {
            const value = fieldOf(body, tag);
            if (value) {
                fields[field] = value;
                break;
            }
        }
    }
    return fields;
}

/** The scene blocks of a reply that carry `attribute`, as [its value, the block's body]. */
function sceneBlocks(reply: string, attribute: 'number' | 'after'): Array<[string, string]> {
    const block = new RegExp(
        `<scene\\s+[^>]*\\b${attribute}\\s*=\\s*"([^"]*)"[^>]*>([\\s\\S]*?)<\\/scene>`,
        'gi'
    );
    return [...String(reply || '').matchAll(block)].map(([, value, body]) => [value.trim(), body]);
}

/** The reply, read into fields per scene number ("2.3"). Scenes with no events are dropped. */
export function parseSceneFill(reply: string): Map<string, Record<string, string>> {
    const fills = new Map<string, Record<string, string>>();
    for (const [number, body] of sceneBlocks(reply, 'number')) {
        const fields = fieldsOf(body);
        if (number && fields.scene_events) fills.set(number, fields);
    }
    return fills;
}

export interface NewScene {
    /** How many of the author's scenes come before it. */
    afterCount: number;
    fields: Record<string, string>;
}

/** The new scenes of a reply, in the order given. Scenes with no title or events are dropped. */
export function parseNewScenes(reply: string): NewScene[] {
    return sceneBlocks(reply, 'after')
        .map(([after, body]) => ({
            afterCount: Number(/(\d+)\s*$/.exec(after)?.[1]) || 0,
            fields: {
                ...fieldsOf(body),
                title: fieldOf(body, 'title'),
                pov_character: fieldOf(body, 'pov_character'),
                plot_threads: fieldOf(body, 'plot_threads')
            } as Record<string, string>
        }))
        .filter(({ fields }) => fields.title && fields.scene_events);
}

/**
 * Puts a reply onto the title-only scenes of a sequence. A scene the author planned meanwhile,
 * or one the reply does not cover, is left alone. Returns the story and how many were filled.
 */
export function applySceneFill<T extends SceneEditableStory>(
    story: T,
    seqIdx: number,
    fills: Map<string, Record<string, string>>
): { story: T; filled: number } {
    let next = story;
    let filled = 0;
    scenesOf(story as Rec, seqIdx).forEach((scene, sceneIdx) => {
        const fields = fills.get(`${seqIdx + 1}.${sceneIdx + 1}`);
        if (!fields || !isSceneUnplanned(scene)) return;
        next = applySceneBlueprintUpdate(next, seqIdx, sceneIdx, fields, {
            markStale: false
        }).story;
        filled += 1;
    });
    return { story: next, filled };
}

/**
 * Adds up to `limit` new scenes to a sequence, between the scenes it holds. `movedTo` gives the
 * new place of each scene that was there before.
 */
export function applyNewScenes<T extends SceneEditableStory>(
    story: T,
    seqIdx: number,
    newScenes: readonly NewScene[],
    limit: number
): { story: T; added: number; movedTo: number[] } {
    const had = scenesOf(story as Rec, seqIdx).length;
    const threads = list((story as Rec).threads);
    const placed = newScenes
        .slice(0, Math.max(0, limit))
        .map((scene) => ({ ...scene, afterCount: Math.min(scene.afterCount, had) }))
        .sort((a, b) => a.afterCount - b.afterCount);
    let next = story;
    placed.forEach(({ afterCount, fields }, alreadyAdded) => {
        const { plot_threads: names, pov_character: pov, ...plan } = fields;
        const inserted = insertSceneAt(next, seqIdx, afterCount + alreadyAdded);
        const threadIds = threads
            .filter((t) => text(t.name) && names.toLowerCase().includes(text(t.name).toLowerCase()))
            .map((t) => text(t.id));
        next = applySceneBlueprintUpdate(
            inserted.story,
            seqIdx,
            inserted.insertIdx,
            { ...plan, ...(pov ? { pov_character: pov } : {}), active_thread_ids: threadIds },
            { markStale: false }
        ).story;
        // The one inserted is Autopilot's, not the author's.
        scenesOf(next as Rec, seqIdx)[inserted.insertIdx].user_edited = false;
    });
    return {
        story: next,
        added: placed.length,
        movedTo: Array.from(
            { length: had },
            (_, idx) => idx + placed.filter((scene) => scene.afterCount <= idx).length
        )
    };
}

/**
 * A freshly planned sequence, with any scenes the author added to it while it was being planned
 * put after the plan and numbered on from it.
 */
export function withScenesAddedMeanwhile(
    planned: unknown[],
    added: unknown,
    seqNumber: number
): unknown[] {
    const own = list(added);
    if (own.length === 0) return planned;
    return [...(planned as Rec[]), ...own].map((scene, idx) => ({
        ...scene,
        id: `${seqNumber}.${idx + 1}`,
        number: `${seqNumber}.${idx + 1}`
    }));
}
