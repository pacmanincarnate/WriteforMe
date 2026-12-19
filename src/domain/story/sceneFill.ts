/**
 * @module domain/story/sceneFill
 * Filling in scenes that were started on the Story Board with a title and nothing else: which
 * scenes those are, what the model is told about one sequence, and how its reply is read back
 * onto the scenes. The author's title, place in the sequence, narrator and thread are kept.
 * Pure; the call itself is `pipeline/sceneFill`. See `docs/STORY_BOARD.md`.
 */
import { decodeXmlEntities, escapeXml, extractTag } from '@/utils';
import { formatMacroContentLimitsXml } from './actPromptContext';
import { formatAudioDramaPlanningBlock } from './audioDramaPlanning';
import { isSceneUnplanned } from './board';
import { formOf, formSequences } from './form';
import { formatScenePlannerCraftXml } from './formPrompt';
import { applySceneBlueprintUpdate } from './sceneEditing';
import type { SceneEditableStory } from './beatEditing';
import { buildGenreToneBlocks, getAuthorNoteXml } from './storyStyleBlocks';

type Rec = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const list = (value: unknown): Rec[] =>
    Array.isArray(value) ? (value.filter((v) => v && typeof v === 'object') as Rec[]) : [];
const scenesOf = (story: Rec, seqIdx: number): Rec[] =>
    list(((story.scenes || {}) as Rec)[String(seqIdx)]);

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

/** What the model is told to fill the title-only scenes of one sequence. */
export function buildSceneFillPrompt(story: object, seqIdx: number): string {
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

FILL IN THE SCENES MARKED fill="true"`;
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

/** The reply, read into fields per scene number ("2.3"). Scenes with no events are dropped. */
export function parseSceneFill(reply: string): Map<string, Record<string, string>> {
    const fills = new Map<string, Record<string, string>>();
    const blocks = String(reply || '').matchAll(
        /<scene\s+[^>]*number\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/scene>/gi
    );
    for (const [, number, body] of blocks) {
        const fields: Record<string, string> = {};
        for (const field of SCENE_FILL_FIELDS) {
            const tagsToTry = SCENE_FILL_TAG_ALIASES[field] || [field];
            let value = '';
            for (const t of tagsToTry) {
                value = fieldOf(body, t);
                if (value) break;
            }
            if (value) fields[field] = value;
        }
        if (fields.scene_events) fills.set(number.trim(), fields);
    }
    return fills;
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
