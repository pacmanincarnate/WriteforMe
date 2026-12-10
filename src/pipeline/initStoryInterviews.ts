/**
 * @module pipeline/initStoryInterviews
 * TIER 0.2: Staggered Character Development Interviews — builds voice profiles,
 * deep psychological transcripts, and personalized TTS reference texts.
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
import { formatReturningInterviewBlock } from '@/domain/series';
import {
    applyCascadingNameReplacements as domainApplyCascadingNameReplacements,
    auditEntityNamesAndPlaces as domainAuditEntityNamesAndPlaces,
    extractCandidatePlaceNames as domainExtractCandidatePlaceNames
} from '@/domain/slop';
import { buildGenreToneBlocks, formatLoreForPrompt } from '@/domain/story';
import { PROMPTS } from '@/prompts';
import { isLocalProvider, type CastMember, type LoreItem, type SlopConfig, type Story } from '@/types';
import { decodeXmlEntities, extractTag } from '@/utils';
import {
    asArray,
    asNumber,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { repairBannedEntitiesWithAI } from './continuityPipeline';

/** Runs Tier 0.2 character interviews (sequential on local endpoints, staggered elsewhere). */
export async function runTier02Interviews(args: {
    ctx: PipelineRuntimeContext;
    activeStoryId: string;
    initialStoryState: PipelineStory;
    baselineStory: PipelineStory;
    startingCast: Array<CastMember & Record<string, unknown>>;
    indexedUploadedChunks: Array<Record<string, unknown>>;
    primer: string | null;
    conceptToUse: string;
    heartOfTheDilemma: string;
    statusQuo: string;
    genre: string;
    toneAtmosphere: string;
    slopConfig: SlopConfig | null;
}): Promise<PipelineStory> {
    const {
        ctx,
        activeStoryId,
        baselineStory,
        startingCast,
        indexedUploadedChunks,
        primer,
        conceptToUse,
        heartOfTheDilemma,
        statusQuo,
        genre,
        toneAtmosphere,
        slopConfig
    } = args;
    let initialStoryState = args.initialStoryState;
    const auditFn = ctx.auditEntityNamesAndPlaces || domainAuditEntityNamesAndPlaces;
    const extractPlacesFn = ctx.extractCandidatePlaceNames || domainExtractCandidatePlaceNames;
    const replaceFn = ctx.applyCascadingNameReplacements || domainApplyCascadingNameReplacements;
    ctx.setLoadingStep(
        `Character Development (Tier 0.2: 0/${startingCast.length} complete)...`
    );
    const proseConfig = ctx.getEffectiveModelConfig('prose');
    const isLocalProseEndpoint = isLocalProvider(proseConfig?.provider);

    let completedInterviews = 0;
    const executeInterviewForChar = async (
        char: CastMember & Record<string, unknown>,
        i: number,
        total: number
    ) => {
        console.log(
            `[initStory] Dispatching character interview [${i + 1}/${total}]: ${char.name}`
        );
        ctx.setActivePipelineWork?.({
            mode: 'novel',
            phase: 2,
            elementType: 'character',
            characterName: char.name,
            title: char.name,
            itemIndex: completedInterviews + 1,
            itemTotal: startingCast.length,
            subStep: 'Deep Character Interview (Tier 0.2)',
            startedAt: Date.now()
        });
        ctx.setLoadingStep(
            `Interviewing starting cast: ${char.name} (${completedInterviews}/${total} done)...`
        );

        const charLoreDocs = await ctx.retrieveContext(
            `Character: ${char.name} (${char.role})`,
            0.6,
            null,
            indexedUploadedChunks as unknown as LoreItem[]
        );
        const charLoreBlocks = formatLoreForPrompt(primer, charLoreDocs);

        const interviewPrompt = `<user_concept>${conceptToUse}</user_concept>
${heartOfTheDilemma ? `<heart_of_the_dilemma>\n${heartOfTheDilemma}\n</heart_of_the_dilemma>\n` : ''}${charLoreBlocks ? `${charLoreBlocks}\n` : ''}<status_quo>${statusQuo}</status_quo>
<cast_list>
${startingCast.map((c) => `- ${c.name} (${c.role}${c.corner_role ? ` [${asString(c.corner_role)}]` : ''})`).join('\n')}
</cast_list>
<character_briefs>
<char_id>${asString(char.id)}</char_id>
<char_name>${char.name}</char_name>
<brief_role>${char.role}</brief_role>
${char.summary ? `<brief_summary>${asString(char.summary)}</brief_summary>
` : ''}${char.corner_role ? `<corner_role>${asString(char.corner_role)}</corner_role>\n` : ''}<core_flaw>${asString(char.core_flaw)}</core_flaw>
${char.why_it_makes_sense ? `<why_it_makes_sense>${asString(char.why_it_makes_sense)}</why_it_makes_sense>\n` : ''}${char.what_it_costs_them ? `<what_it_costs_them>${asString(char.what_it_costs_them)}</what_it_costs_them>\n` : ''}${char.way_of_living ? `<way_of_living>${asString(char.way_of_living)}</way_of_living>\n` : ''}${char.why_it_is_appealing ? `<why_it_is_appealing>${asString(char.why_it_is_appealing)}</why_it_is_appealing>\n` : ''}${char.shared_outlook ? `<shared_outlook>${asString(char.shared_outlook)}</shared_outlook>\n` : ''}${char.the_hidden_trap ? `<the_hidden_trap>${asString(char.the_hidden_trap)}</the_hidden_trap>\n` : ''}${char.how_they_ended_up ? `<how_they_ended_up>${asString(char.how_they_ended_up)}</how_they_ended_up>\n` : ''}${char.the_wake_up_call ? `<the_wake_up_call>${asString(char.the_wake_up_call)}</the_wake_up_call>\n` : ''}<core_desire>${asString(char.core_desire)}</core_desire>
<vocal_cadence>${asString(char.vocal_cadence)}</vocal_cadence>
</character_briefs>
${buildGenreToneBlocks({ genre_raw: genre, tone_raw: toneAtmosphere })}

${formatReturningInterviewBlock(char, asNumber(asRecord(baselineStory.series).book_number, 1))}<instruction>Conduct the dramatized character interview for ${char.name}. Ground the character in the established world rules, factions, culture, and lore provided in <world_primer> and <relevant_lore>. Prioritize established lore names, factions, and settings over inventing new ones. Using their unique voice, write out their full responses to every interview question in present tense prose format.</instruction>

<output_format_description>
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
            interviewPrompt,
            PROMPTS.characterDevelopment,
            false,
            `Character Developer (${char.name})`,
            'prose'
        );
        let interviewText = sanitizeInterviewTranscript(
            decodeXmlEntities(extractTag(interviewOutput, 'first_person_interview') || interviewOutput)
        );

        if (
            interviewText &&
            slopConfig?.enableSlopAudit !== false &&
            slopConfig?.enableUpstreamNameAudit !== false
        ) {
            try {
                const intCandidates = extractPlacesFn(interviewText, startingCast);
                const singlePropChars = intCandidates
                    .filter((p) => p.indexOf(' ') === -1)
                    .map((p) => ({ name: p }) as CastMember);
                const intAudit = auditFn({
                    characters: singlePropChars,
                    places: intCandidates,
                    existingCast: startingCast,
                    slopConfig,
                    story: initialStoryState as Partial<Story>
                });
                if (!intAudit.valid && intAudit.violations.length > 0) {
                    const { renameMap } = await repairBannedEntitiesWithAI(ctx, {
                        violations: intAudit.violations,
                        existingNames: startingCast.map((c) => c.name).concat(intCandidates),
                        storyContext: `${conceptToUse || ''}\nCharacter: ${char.name}`,
                        story: initialStoryState
                    });
                    if (Object.keys(renameMap).length > 0) {
                        interviewText = replaceFn(interviewText, renameMap);
                    }
                }
            } catch (intAuditErr) {
                console.warn(
                    `[initStory Tier 0.2] Interview entity audit warning for ${char.name}:`,
                    intAuditErr
                );
            }
        }

        completedInterviews++;
        ctx.setLoadingStep(
            `Interviewing starting cast (${completedInterviews}/${total} done)...`
        );

        char.voice_sample = spokenSample(interviewText);
        const parsedYearning = extractTag(interviewOutput, 'core_yearning');
        if (parsedYearning && parsedYearning.trim()) {
            char.core_desire = decodeXmlEntities(parsedYearning.trim());
        }
        char.details = {
            history: '',
            story_events: 'Identified in conceptual worldbuilding',
            deep_profile: interviewText
        };
        const extractedTier02Cadence = cleanCharacterNameFromVoiceProfile(
            decodeXmlEntities(extractTag(interviewOutput, 'vocal_cadence') || ''),
            [char.name]
        );
        if (char.returning_from_book && asString(char.vocal_cadence).trim()) {
            // Returning characters keep the voice the series already gave them.
        } else if (isValidVoiceDesignProfile(extractedTier02Cadence)) {
            char.vocal_cadence = extractedTier02Cadence;
        } else if (!isValidVoiceDesignProfile(asString(char.vocal_cadence))) {
            char.vocal_cadence = synthesizeVoiceDesignProfile(
                char as VoiceCastMember,
                char.name,
                { genre, tone: toneAtmosphere, concept: conceptToUse, cast: startingCast } as AudioStoryLike
            );
        } else {
            char.vocal_cadence = cleanCharacterNameFromVoiceProfile(
                asString(char.vocal_cadence),
                [char.name]
            );
        }
        if (typeof char.voice_seed !== 'number' || !Number.isFinite(char.voice_seed)) {
            char.voice_seed = getDeterministicVoiceSeed(char, null);
        }
        if (!isCastFieldLocked(initialStoryState, char, 'reference_text') && interviewText) {
            const personalizedRef = extractPersonalizedReferenceTextFromInterview(interviewText);
            if (personalizedRef) {
                char.reference_text = personalizedRef;
            }
        }

        await ctx.updateStoryById(activeStoryId, (prev) => {
            const updatedCast = asArray<CastMember & Record<string, unknown>>(prev.cast).map(
                (c) => (c.id === char.id || c.name === char.name ? { ...c, ...char } : c)
            );
            return {
                ...prev,
                cast: updatedCast
            };
        });

        return char;
    };

    if (isLocalProseEndpoint) {
        for (let i = 0; i < startingCast.length; i++) {
            await executeInterviewForChar(startingCast[i], i, startingCast.length);
        }
    } else {
        const interviewPromises = startingCast.map(async (char, i) => {
            const startDelayMs = i * 2000;
            if (startDelayMs > 0) {
                ctx.logPipelineDelay?.(
                    `Character Developer (${char.name})`,
                    startDelayMs,
                    'Staggered interview rate-limit spacing'
                );
                await new Promise((resolve) => setTimeout(resolve, startDelayMs));
            }
            return await executeInterviewForChar(char, i, startingCast.length);
        });
        await Promise.all(interviewPromises);
    }

    ctx.logPipelineValidation(
        'Character Development Gate (Tier 0.2)',
        startingCast.every((c) => Boolean(c.voice_sample)),
        `Completed deep first-person voice interviews for all ${startingCast.length} cast members.`,
        null,
        {
            tierName: 'Character Developer',
            type: 'structural_gate',
            actionTaken: 'Proceeding to Tier 1.1 Story Arc Planner'
        }
    );

    initialStoryState =
        (await ctx.updateStoryById(activeStoryId, (prev) => ({
            ...prev,
            cast: startingCast
        }))) || initialStoryState;
    return initialStoryState;
}
