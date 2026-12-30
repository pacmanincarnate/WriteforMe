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
    isVoiceOutdated,
    spokenSample,
    synthesizeVoiceDesignProfile,
    type AudioStoryLike,
    type VoiceCastMember
} from '@/domain/audio';
import { isCastFieldLocked, sanitizeInterviewTranscript } from '@/domain/cast';
import { findCastMember } from '@/domain/continuity/castMemberMatching';
import { characterSheetBlock } from '@/domain/imports';
import {
    buildGenreToneBlocks,
    buildInterviewNarrationGuidance,
    buildRelationshipFrictionBlock,
    describeTrustLevel,
    formatAudioDramaPlanningBlock,
    formatLoreForPrompt,
    formatMacroContentLimitsXml,
    formOf,
    humanizeCornerRoleLabel
} from '@/domain/story';
import { PROMPTS } from '@/prompts';
import type { CastMember } from '@/types';
import { decodeXmlEntities, extractTag, listLines } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { isStatusQuoTopic } from '@/domain/memory';
import { getStoryMemoryForRead, retrievePlannerCanon } from './sceneMemoryAssembly';

export interface CharacterProfileResult {
    deep_profile: string;
    vocal_cadence: string;
    core_yearning: string;
    canonical_facts?: string;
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
            ? `<cast_list>\n${castList
                  .map((c) => {
                      const oneLineSummary = asString(c.summary).replace(/\s+/g, ' ').trim();
                      const rolePart = `${asString(c.role)}${c.corner_role ? ` [${humanizeCornerRoleLabel(c.corner_role)}]` : ''}`;
                      return `- ${asString(c.name)} (${rolePart})${oneLineSummary ? `: ${oneLineSummary}` : ''}`;
                  })
                  .join('\n')}\n</cast_list>\n`
            : '';

    const currentStory = ctx.getStory();
    const activePrimer =
        asString(storyCtx.world_primer) || asString(currentStory.world_primer) || null;
    const readStory =
        storyCtx.memory || storyCtx.lore ? storyCtx : currentStory;
    const readMem = getStoryMemoryForRead(readStory);
    const retrievedLoreDocs = await retrievePlannerCanon(
        ctx,
        readStory,
        `Character: ${charName} (${charRole})`,
        { limit: 6, excludeGlobalStatusQuo: true }
    );
    const seenIds = new Set(retrievedLoreDocs.map((d) => d.id));
    const nameNeedle = charName.trim().toLowerCase();
    const nameMatchedLore = nameNeedle
        ? readMem.canon_entries
              .filter((item) => {
                  if (item.status !== 'active' || seenIds.has(item.id) || isStatusQuoTopic(item.topic)) return false;
                  const hay = `${item.topic || ''} ${item.statement}`.toLowerCase();
                  return hay.includes(nameNeedle);
              })
              .map((item) => ({
                  id: item.id,
                  title: item.topic || item.category,
                  topic: item.topic || item.category,
                  content: item.statement,
                  detail: item.statement,
                  score: 0.85
              }))
        : [];
    const charLoreDocs = [...retrievedLoreDocs, ...nameMatchedLore].slice(0, 8);
    const charLoreBlocks = formatLoreForPrompt(activePrimer, charLoreDocs);

    const statusQuoText =
        asString(storyCtx.status_quo) ||
        asString(storyCtx.world_bible) ||
        asString(storyCtx.concept);
    const rawRelsStr = asString(storyCtx.relationships);
    const humanizedRels = rawRelsStr
        ? rawRelsStr.replace(
              /<trust_level>([^<]+)\/10<\/trust_level>/g,
              (_m, n) => `<trust_level>${describeTrustLevel(n)}</trust_level>`
          )
        : '';
    const relsBlock = humanizedRels
        ? `<character_relationships>\n${humanizedRels}\n</character_relationships>\n`
        : '';
    const authorNote = asString(storyCtx.author_note || currentStory.author_note).trim();
    const macroLimits = formatMacroContentLimitsXml(storyCtx.content_dial ?? currentStory.content_dial);
    const dirParts = [
        authorNote ? `<author_note>\n${authorNote}\n</author_note>` : '',
        macroLimits
    ].filter(Boolean);
    const authorDirectionBlock = dirParts.length
        ? `<author_direction>\n${dirParts.join('\n')}\n</author_direction>\n`
        : '';
    const formNote = asString(
        formOf((storyCtx.form ? storyCtx : currentStory) as Parameters<typeof formOf>[0]).planner_note
    ).trim();
    const formNoteBlock = formNote ? `<story_form_note>\n${formNote}\n</story_form_note>\n` : '';
    const audioDramaBlock = formatAudioDramaPlanningBlock(
        { writing_mode: storyCtx.writing_mode ?? currentStory.writing_mode },
        'interview'
    );
    const loreInstruction = charLoreBlocks
        ? 'Ground the character in the established world rules, factions, culture, and lore provided in <world_primer> and <relevant_lore>. Prioritize established lore names, factions, and settings over inventing new ones.'
        : 'Ground the character in the established world rules, places, and social pressures in <status_quo>.';

    const interviewGuidance = buildInterviewNarrationGuidance(storyCtx.style || currentStory.style);
    const contextBlock = `<user_concept>${asString(storyCtx.concept)}</user_concept>
${authorDirectionBlock}${storyCtx.heart_of_the_dilemma ? `<heart_of_the_dilemma>\n${asString(storyCtx.heart_of_the_dilemma)}\n</heart_of_the_dilemma>\n` : ''}${formNoteBlock}${charLoreBlocks ? `${charLoreBlocks}\n` : ''}<status_quo>${statusQuoText}</status_quo>
${castListBlock}${relsBlock}<character_briefs>
<char_id>C_${charName.replace(/\s+/g, '_')}</char_id>
<char_name>${charName}</char_name>
<brief_role>${charRole}</brief_role>
${charObj?.corner_role ? `<corner_role>${asString(charObj.corner_role)}</corner_role>\n` : ''}<core_flaw>${flaw}</core_flaw>
${charObj?.why_it_makes_sense ? `<why_it_makes_sense>${asString(charObj.why_it_makes_sense)}</why_it_makes_sense>\n` : ''}${charObj?.what_it_costs_them ? `<what_it_costs_them>${asString(charObj.what_it_costs_them)}</what_it_costs_them>\n` : ''}${charObj?.way_of_living ? `<way_of_living>${asString(charObj.way_of_living)}</way_of_living>\n` : ''}${charObj?.why_it_is_appealing ? `<why_it_is_appealing>${asString(charObj.why_it_is_appealing)}</why_it_is_appealing>\n` : ''}${charObj?.shared_outlook ? `<shared_outlook>${asString(charObj.shared_outlook)}</shared_outlook>\n` : ''}${charObj?.why_they_are_tempting ? `<why_they_are_tempting>${asString(charObj.why_they_are_tempting)}</why_they_are_tempting>\n` : ''}${charObj?.the_hidden_trap ? `<the_hidden_trap>${asString(charObj.the_hidden_trap)}</the_hidden_trap>\n` : ''}${charObj?.how_they_ended_up ? `<how_they_ended_up>${asString(charObj.how_they_ended_up)}</how_they_ended_up>\n` : ''}${charObj?.human_sympathy ? `<human_sympathy>${asString(charObj.human_sympathy)}</human_sympathy>\n` : ''}${charObj?.the_wake_up_call ? `<the_wake_up_call>${asString(charObj.the_wake_up_call)}</the_wake_up_call>\n` : ''}<core_desire>${desire}</core_desire>
</character_briefs>
${characterSheetBlock(charObj)}
${buildGenreToneBlocks(asRecord(storyCtx.style))}
${interviewGuidance.xmlBlock}`;

    const prompt = `${contextBlock}\n\n${audioDramaBlock ? `${audioDramaBlock}\n\n` : ''}<instruction>Conduct the dramatized character interview for ${charName}, anchored strictly to their established history and <status_quo> baseline (never foreshadowing unrevealed secrets or future plot turns). Aim for roughly 800–1,000 words of rich, voice-driven spoken answers. ${characterSheetBlock(charObj) ? 'The <character_sheet> is the author\'s own and is canon: keep every fact, trait, relationship and speech habit in it, and invent nothing that contradicts it. ' : ''}${loreInstruction} ${interviewGuidance.instructionLine}</instruction>\n\n<output_format_description>
FORMATTING DIRECTIVE: Return your response strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

Output Schema:
<response>
  <character_registry>
    <id>C1</id>
    <name>${charName}</name>
    <first_person_interview>${interviewGuidance.schemaLine}</first_person_interview>
    <canonical_facts>3-5 crisp factual bullets established in this interview (daily occupation/routine, formative past event, meaningful place or object, and concrete tie or unspoken debt to another cast member) to keep downstream plotting consistent.</canonical_facts>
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
    const parsedCanonicalFacts = extractTag(interviewOutput, 'canonical_facts');
    const decodedFacts = parsedCanonicalFacts ? decodeXmlEntities(parsedCanonicalFacts).trim() : '';
    const factLines = decodedFacts ? listLines(decodedFacts) : [];
    const normalizedFacts =
        factLines.length > 0
            ? factLines.map((line) => `- ${line}`).join('\n')
            : decodedFacts;
    return {
        deep_profile: sanitizeInterviewTranscript(decodeXmlEntities(interviewText)),
        vocal_cadence: parsedCadence ? decodeXmlEntities(parsedCadence).trim() : cadence,
        core_yearning: parsedYearning ? decodeXmlEntities(parsedYearning).trim() : '',
        ...(normalizedFacts ? { canonical_facts: normalizedFacts } : {})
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

    ctx.setLoadingStep(`Interviewing ${char.name}`);
    const currentStory = ctx.getStory();
    const castArr = asArray<CastMember>(currentStory.cast);
    const rels = asRecord(currentStory.relationships) as Record<string, Record<string, unknown>>;
    const frictionCast = [char, ...castArr.filter((c) => c.name !== char.name).slice(0, 2)];

    const matchedArc = asArray<Record<string, unknown>>(currentStory.character_arcs).find((arc) => {
        const arcCharId = asString(arc?.char_id || arc?.id || arc?.character_name);
        if (!arcCharId) return false;
        return Boolean(findCastMember(arcCharId, [char]));
    });
    const isPlaceholder = (v: unknown, prefix: string): boolean => {
        const s = asString(v).trim();
        return !s || new RegExp(`^${prefix}\\b`, 'i').test(s);
    };
    const charForProfile: Record<string, unknown> = { ...char };
    if (matchedArc) {
        const arcFlaw = asString(matchedArc.lie_believed).trim();
        const arcDesire = asString(matchedArc.truth_needed || matchedArc.description).trim();
        if (isPlaceholder(charForProfile.core_flaw, 'unspecified') && arcFlaw) {
            charForProfile.core_flaw = arcFlaw;
        }
        if (isPlaceholder(charForProfile.core_desire, 'unspecified') && arcDesire) {
            charForProfile.core_desire = arcDesire;
        }
    }

    const storyContext = {
        concept: currentStory.concept,
        heart_of_the_dilemma: currentStory.heart_of_the_dilemma,
        author_note: currentStory.author_note,
        content_dial: currentStory.content_dial,
        writing_mode: currentStory.writing_mode,
        form: currentStory.form,
        status_quo: currentStory.status_quo || currentStory.concept,
        cast: castArr,
        themes: currentStory.themes,
        style: currentStory.style,
        relationships: buildRelationshipFrictionBlock(frictionCast, rels),
        ...(currentStory.memory ? { memory: currentStory.memory } : {}),
        ...(currentStory.lore ? { lore: currentStory.lore } : {})
    };

    const profileResult = await generateCharacterProfile(ctx, charForProfile, storyContext);
    const deepProfileText = profileResult.deep_profile || '';
    const parsedCadence = profileResult.vocal_cadence || '';
    const parsedYearning = profileResult.core_yearning || '';

    const target = mutableCastList[charIdx];
    const targetDetails = asRecord(target.details);
    targetDetails.deep_profile = deepProfileText;
    if (profileResult.canonical_facts && !asString(targetDetails.history)) {
        targetDetails.history = profileResult.canonical_facts;
    }
    if (
        matchedArc &&
        isPlaceholder(target.core_flaw, 'unspecified') &&
        asString(charForProfile.core_flaw) &&
        !isCastFieldLocked(currentStory, target, 'core_flaw')
    ) {
        target.core_flaw = asString(charForProfile.core_flaw);
    }
    if (
        matchedArc &&
        isPlaceholder(target.core_desire, 'unspecified') &&
        asString(charForProfile.core_desire) &&
        !isCastFieldLocked(currentStory, target, 'core_desire')
    ) {
        target.core_desire = asString(charForProfile.core_desire);
    }
    if (!target.voice_sample && deepProfileText) {
        target.voice_sample = spokenSample(deepProfileText);
    }
    if (parsedYearning && parsedYearning.trim() && !isCastFieldLocked(currentStory, target, 'core_desire')) {
        target.core_desire = parsedYearning.trim();
    }
    target.details = targetDetails;
    const cleanedInterviewCadence = cleanCharacterNameFromVoiceProfile(parsedCadence, [char.name]);
    if (!isCastFieldLocked(currentStory, target, 'vocal_cadence')) {
        if (isValidVoiceDesignProfile(cleanedInterviewCadence)) {
            target.vocal_cadence = cleanedInterviewCadence;
        } else if (isVoiceOutdated(target as VoiceCastMember, char.name)) {
            target.vocal_cadence = synthesizeVoiceDesignProfile(
                target as VoiceCastMember,
                char.name,
                { ...currentStory, cast: mutableCastList } as AudioStoryLike
            );
        }
    }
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
