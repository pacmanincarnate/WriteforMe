/**
 * @module pipeline/characterLinesPipeline
 * Asks each main character in a scene, one call each, what they want from it and what they would
 * say, and returns the block the writer is given. Each prompt is built from that character's own
 * knowledge as it stood when the scene opens: they know their own secrets, and nothing of anyone
 * else's. Lines that would tell an unrevealed secret are dropped before the writer sees them. A
 * failed call only means that character has no lines; it never stops the scene from being written.
 */

import {
    characterBrief,
    characterLinesBlock,
    parseCharacterLines,
    speakingCast,
    wantsCharacterLines,
    type CharacterLines
} from '@/domain/cast';
import { characterKnowledgeAt, formatStoryRegisterLines, textTellsSecret, type ContinuityStoryState } from '@/domain/continuity';
import { projectStoryBeforeCoord } from '@/domain/lifecycle/temporalProjection';
import { SAFEGUARD_PROMPTS } from '@/prompts';
import { isModelStop } from '@/services/llm';
import { getFeatureOptions } from '@/stores';
import type { CastMember } from '@/types';
import { asString, type PipelineRuntimeContext } from './context';
import {
    mergeProjectedActiveCast,
    PRIVATE_MOTIVATION_PLACEHOLDER,
    sanitizeActiveCast,
    unrevealedSecretsAt,
    type ProseContextCastMember,
    type ProseContextStoryInput
} from './proseContext';

export interface CharacterLinesRequest {
    story: ProseContextStoryInput;
    scene: Record<string, unknown>;
    seq: number;
    s: number;
    scenesInSequence: number;
    sequenceNumber: number;
    activeCast: ProseContextCastMember[];
}

/** Scene plan fields a character may be shown. */
const SCENE_FIELDS = [
    'setting',
    'environment',
    'entrance_conditions',
    'surface_activity',
    'pov_character',
    'main_character_heart',
    'other_character_heart'
] as const;

/** One character's prompt, with every secret they do not know taken out of it. */
function briefFor(
    story: ProseContextStoryInput,
    scene: Record<string, unknown>,
    member: ProseContextCastMember,
    cast: ProseContextCastMember[],
    coord: string
): string {
    const others = cast.filter((other) => other !== member);
    const { knowledge, unknownSecrets, withoutUnknown } = characterKnowledgeAt(
        story as ContinuityStoryState,
        member,
        others,
        coord
    );
    const self = sanitizeActiveCast(cast, unknownSecrets as ReturnType<typeof unrevealedSecretsAt>)[cast.indexOf(member)];
    const registerLines = formatStoryRegisterLines(story as Record<string, unknown>, { includeAuthorNote: false })
        .map((line) => withoutUnknown(line))
        .filter(Boolean);
    return characterBrief({
        member: self,
        scene: Object.fromEntries(SCENE_FIELDS.map((field) => [field, withoutUnknown(asString(scene[field]))])),
        others: others.map((other) => String(other.name)),
        knowledge,
        authorNote: withoutUnknown(asString(story.author_note)),
        storyRegister: registerLines.join('\n'),
        story: story as { user_edited?: Record<string, boolean | undefined> }
    }).replaceAll(PRIVATE_MOTIVATION_PLACEHOLDER, '');
}

/** The `<character_lines>` block for this scene, or '' when the setting is off or no one answered. */
export async function gatherCharacterLines(ctx: PipelineRuntimeContext, request: CharacterLinesRequest): Promise<string> {
    const mode = getFeatureOptions().characterLines;
    if (!wantsCharacterLines(mode, request.s, request.scenesInSequence)) return '';

    const coord = `${request.sequenceNumber}.${request.s + 1}`;
    const story = projectStoryBeforeCoord(request.story, coord, { mode: 'prose' });
    const cast = mergeProjectedActiveCast(request.activeCast, story.cast as CastMember[] | undefined).filter(
        (member) => member && member.name
    );
    const speakers = speakingCast(cast);
    if (speakers.length === 0) return '';

    const castNames = cast.map((member) => String(member.name));
    const secretTruths = unrevealedSecretsAt(story, request.sequenceNumber, coord)
        .map((sec) => asString(sec?.truth))
        .filter((t) => t.length > 5);
    const leaksSecret = (line: string): boolean =>
        secretTruths.some((truth) => textTellsSecret(line, truth, castNames));

    ctx.setLoadingStep('Asking the characters for their lines');
    const entries: CharacterLines[] = [];
    for (const member of speakers) {
        const name = String(member.name);
        const brief = briefFor(story, request.scene, member, cast, coord);
        try {
            const answer = await ctx.callAI(
                brief,
                SAFEGUARD_PROMPTS.characterLines,
                false,
                `Character Lines: ${name} (Scene ${request.seq + 1}.${request.s + 1})`,
                'prose'
            );
            const read = parseCharacterLines(asString(answer), name);
            if (read) {
                const filteredLines = secretTruths.length > 0 ? read.lines.filter((line) => !leaksSecret(line)) : read.lines;
                const filteredWants = secretTruths.length > 0 && read.wants && leaksSecret(read.wants) ? '' : read.wants;
                if (filteredLines.length > 0 || filteredWants) {
                    entries.push({ ...read, lines: filteredLines, wants: filteredWants });
                }
            }
        } catch (err) {
            if (isModelStop(err)) throw err;
            console.warn(`[Character Lines] ${name} gave no lines:`, err);
        }
    }
    return characterLinesBlock(entries);
}
