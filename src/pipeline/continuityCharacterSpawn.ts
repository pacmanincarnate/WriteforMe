/**
 * @module pipeline/continuityCharacterSpawn
 * TIER 0.2 on-demand character interview / psychological profile generator and
 * spawned-character voice-seed computation.
 */

import {
    cleanCharacterNameFromVoiceProfile,
    extractPersonalizedReferenceTextFromInterview,
    getDeterministicVoiceSeed,
    isValidVoiceDesignProfile,
    spokenSample,
    synthesizeVoiceDesignProfile,
    type AudioStoryLike,
    type VoiceCastMember
} from '@/domain/audio';
import { isCastFieldLocked, sanitizeInterviewTranscript } from '@/domain/cast';
import { characterSheetBlock } from '@/domain/imports';
import {
    buildGenreToneBlocks,
    buildRelationshipFrictionBlock,
    formatLoreForPrompt
} from '@/domain/story';
import { PROMPTS } from '@/prompts';
import type { CastMember, LoreItem } from '@/types';
import { decodeXmlEntities, extractTag } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';

export interface CharacterProfileResult {
    deep_profile: string;
    vocal_cadence: string;
    core_yearning: string;
}

/** TIER 0.2: On-demand character interview / psychological profile generator. */
export async function generateCharacterProfile(
    ctx: PipelineRuntimeContext,
    charOrName: string | Record<string, unknown>,
    charRoleOrStoryContext?: string | Record<string, unknown>,
    contextOrFlaw?: string | Record<string, unknown>,
    storyContextOrDesire?: string | Record<string, unknown>,
    optionalVocalCadence?: string
): Promise<CharacterProfileResult> {
    let charName: string;
    let charRole: string;
    let flaw: string;
    let desire: string;
    let cadence: string;
    let storyCtx: Record<string, unknown>;
    const charObj =
        typeof charOrName === 'object' && charOrName !== null ? charOrName : null;

    if (charObj) {
        charName = asString(charObj.name, 'Character');
        charRole = asString(charObj.role, 'Supporting');
        flaw = asString(charObj.core_flaw) || 'Unspecified flaw';
        desire = asString(charObj.core_desire) || 'Unspecified desire';
        cadence = asString(charObj.vocal_cadence, 'Distinct speech cadence');
        storyCtx =
            typeof charRoleOrStoryContext === 'object' && charRoleOrStoryContext !== null
                ? charRoleOrStoryContext
                : {};
    } else {
        charName = String(charOrName || 'Character');
        charRole = String(charRoleOrStoryContext || 'Supporting');
        if (typeof contextOrFlaw === 'object' && contextOrFlaw !== null) {
            flaw =
                asString(contextOrFlaw.core_flaw) ||
                asString(contextOrFlaw.flaw) ||
                'Unspecified flaw';
            desire =
                asString(contextOrFlaw.core_desire) ||
                asString(contextOrFlaw.desire) ||
                'Unspecified desire';
            cadence =
                asString(contextOrFlaw.vocal_cadence) ||
                asString(contextOrFlaw.cadence) ||
                'Distinct speech cadence';
            storyCtx =
                typeof storyContextOrDesire === 'object' && storyContextOrDesire !== null
                    ? storyContextOrDesire
                    : {};
        } else {
            flaw = String(contextOrFlaw || 'Unspecified flaw');
            desire =
                typeof storyContextOrDesire === 'string'
                    ? storyContextOrDesire || flaw
                    : flaw;
            cadence = String(optionalVocalCadence || 'Distinct speech cadence');
            storyCtx =
                typeof storyContextOrDesire === 'object' && storyContextOrDesire !== null
                    ? storyContextOrDesire
                    : {};
        }
    }

    const castList = Array.isArray(storyCtx.cast) ? asArray<Record<string, unknown>>(storyCtx.cast) : [];
    const castListBlock =
        castList.length > 0
            ? `<cast_list>\n${castList.map((c) => `- ${asString(c.name)} (${asString(c.role)})`).join('\n')}\n</cast_list>\n`
            : '';

    const currentStory = ctx.getStory();
    const activePrimer =
        asString(storyCtx.world_primer) || asString(currentStory.world_primer) || null;
    const fallbackLore = asArray<LoreItem>(storyCtx.lore || currentStory.lore);
    const charLoreDocs = await ctx.retrieveContext(
        `Character: ${charName} (${charRole})`,
        0.6,
        null,
        fallbackLore
    );
    const charLoreBlocks = formatLoreForPrompt(activePrimer, charLoreDocs);

    const statusQuoText =
        asString(storyCtx.status_quo) ||
        asString(storyCtx.world_bible) ||
        asString(storyCtx.concept);
    const relationshipsText = asString(storyCtx.relationships) || 'None defined.';
    const contextBlock = `<user_concept>${asString(storyCtx.concept)}</user_concept>
${storyCtx.heart_of_the_dilemma ? `<heart_of_the_dilemma>\n${asString(storyCtx.heart_of_the_dilemma)}\n</heart_of_the_dilemma>\n` : ''}${charLoreBlocks ? `${charLoreBlocks}\n` : ''}<status_quo>${statusQuoText}</status_quo>
${castListBlock}<character_briefs>
<char_id>C_${charName.replace(/\s+/g, '_')}</char_id>
<char_name>${charName}</char_name>
<brief_role>${charRole}</brief_role>
${charObj?.corner_role ? `<corner_role>${asString(charObj.corner_role)}</corner_role>\n` : ''}<core_flaw>${flaw}</core_flaw>
${charObj?.why_it_makes_sense ? `<why_it_makes_sense>${asString(charObj.why_it_makes_sense)}</why_it_makes_sense>\n` : ''}${charObj?.what_it_costs_them ? `<what_it_costs_them>${asString(charObj.what_it_costs_them)}</what_it_costs_them>\n` : ''}${charObj?.way_of_living ? `<way_of_living>${asString(charObj.way_of_living)}</way_of_living>\n` : ''}${charObj?.the_wake_up_call ? `<the_wake_up_call>${asString(charObj.the_wake_up_call)}</the_wake_up_call>\n` : ''}<core_desire>${desire}</core_desire>
<vocal_cadence>${cadence}</vocal_cadence>
</character_briefs>
${characterSheetBlock(charObj)}
<relationship_matrix>${relationshipsText}</relationship_matrix>
${buildGenreToneBlocks(asRecord(storyCtx.style))}`;

    const prompt = `${contextBlock}\n\n<instruction>Conduct the dramatized character interview for ${charName}. ${characterSheetBlock(charObj) ? 'The <character_sheet> is the author\'s own and is canon: keep every fact, trait, relationship and speech habit in it, and invent nothing that contradicts it. ' : ''}Ground the character in the established world rules, factions, culture, and lore provided in <world_primer> and <relevant_lore>. Prioritize established lore names, factions, and settings over inventing new ones. Using their unique voice, write out their full responses to every interview question in present tense prose format.</instruction>\n\n<output_format_description>
FORMATTING DIRECTIVE: Return your response strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

Output Schema:
<response>
  <character_registry>
    <id>C1</id>
    <name>Character Name</name>
    <first_person_interview>The complete dramatized interview: present tense prose responses to all interview questions, written in the character's unmistakable voice with behavioral subtext and self-rationalization throughout.</first_person_interview>
    <vocal_cadence>Bespoke 7-Component Voice Design profile specific to this character (Gender: male/female/neutral + Age: child/teenager/young adult/middle-aged/elderly with specific age or sub-range + Pitch: high/medium/low/high-pitched with resonance/deep baritone + Pace: fast/moderate/slow/deliberate with pauses/rapid-fire + Emotion: cheerful/calm/serious/gentle/lively/soothing/intense + Characteristics: magnetic/crisp/hoarse/raspy/breathy/mellow/sweet/rich/gravelly + Use case: narration/news broadcast/ad voice-over/audiobook). 15-40 words in 2-3 natural sentences (e.g., "A young female voice, mid-twenties, warm and smooth with a slight breathiness. Moderate pace, calm and reassuring delivery. Suitable for guided meditation or audiobook narration."). Must reflect this specific character and differ from the rest of the cast; NEVER include character or celebrity names.</vocal_cadence>
    <core_yearning>A rich, poetic 1-2 sentence distillation of what truly drives this character: blending their outward striving with their tender internal longing and the emotional stakes that make them human.</core_yearning>
  </character_registry>
</response>
</output_format_description>

BEGIN DEVELOPING CHARACTER PROFILES`;

    const interviewOutput = await ctx.callAI(
        prompt,
        PROMPTS.characterDevelopment,
        false,
        'Character Developer (Tier 0.2)',
        'prose'
    );
    const interviewText = extractTag(interviewOutput, 'first_person_interview') || interviewOutput;
    const parsedCadence = extractTag(interviewOutput, 'vocal_cadence');
    const parsedYearning = extractTag(interviewOutput, 'core_yearning');
    return {
        deep_profile: sanitizeInterviewTranscript(decodeXmlEntities(interviewText)),
        vocal_cadence: parsedCadence ? decodeXmlEntities(parsedCadence).trim() : cadence,
        core_yearning: parsedYearning ? decodeXmlEntities(parsedYearning).trim() : ''
    };
}

/** Fetches or interviews a character profile in-place inside `mutableCastList`. */
export async function getCharacterDetails(
    ctx: PipelineRuntimeContext,
    charName: string,
    mutableCastList: Array<CastMember & Record<string, unknown>>
): Promise<string> {
    const charIdx = mutableCastList.findIndex((c) => c.name === charName);
    if (charIdx === -1) {
        console.log(`Character ${charName} not found in cast.`);
        return 'Character details unavailable.';
    }
    const char = mutableCastList[charIdx];
    const charDetails = asOptionalRecord(char.details);
    if (charDetails && asString(charDetails.deep_profile)) {
        return asString(charDetails.deep_profile);
    }

    ctx.setLoadingStep(`Interviewing ${char.name}...`);
    const currentStory = ctx.getStory();
    const castArr = asArray<CastMember>(currentStory.cast);
    const rels = asRecord(currentStory.relationships) as Record<string, Record<string, unknown>>;
    const frictionCast = [char, ...castArr.filter((c) => c.name !== char.name).slice(0, 2)];

    const storyContext = {
        concept: currentStory.concept,
        status_quo: currentStory.status_quo || currentStory.concept,
        cast: castArr,
        themes: currentStory.themes,
        style: currentStory.style,
        relationships: buildRelationshipFrictionBlock(frictionCast, rels)
    };

    const profileResult = await generateCharacterProfile(ctx, char, storyContext);
    const deepProfileText = profileResult.deep_profile || '';
    const parsedCadence = profileResult.vocal_cadence || '';
    const parsedYearning = profileResult.core_yearning || '';

    const target = mutableCastList[charIdx];
    const targetDetails = asRecord(target.details);
    targetDetails.deep_profile = deepProfileText;
    if (!target.voice_sample && deepProfileText) {
        target.voice_sample = spokenSample(deepProfileText);
    }
    const cleanedInterviewCadence = cleanCharacterNameFromVoiceProfile(parsedCadence, [char.name]);
    if (!isCastFieldLocked(currentStory, target, 'vocal_cadence')) {
        if (isValidVoiceDesignProfile(cleanedInterviewCadence)) {
            target.vocal_cadence = cleanedInterviewCadence;
        } else if (!isValidVoiceDesignProfile(asString(target.vocal_cadence))) {
            target.vocal_cadence = synthesizeVoiceDesignProfile(
                target as VoiceCastMember,
                char.name,
                { ...currentStory, cast: mutableCastList } as AudioStoryLike
            );
        }
    }
    if (parsedYearning && parsedYearning.trim() && !isCastFieldLocked(currentStory, target, 'core_desire')) {
        target.core_desire = parsedYearning.trim();
    }
    target.details = targetDetails;
    if (!isCastFieldLocked(currentStory, target, 'reference_text') && deepProfileText) {
        const personalizedRef = extractPersonalizedReferenceTextFromInterview(deepProfileText);
        if (personalizedRef) {
            target.reference_text = personalizedRef;
        }
    }
    return deepProfileText;
}

export function computeSpawnedCharacterVoiceSeed(
    briefName: string,
    story: PipelineStory
): number {
    return getDeterministicVoiceSeed({ name: briefName }, story as AudioStoryLike);
}
