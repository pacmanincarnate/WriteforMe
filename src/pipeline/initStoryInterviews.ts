/**
 * @module pipeline/initStoryInterviews
 * TIER 0.2: Staggered Character Development Interviews — builds voice profiles,
 * deep psychological transcripts, and personalized TTS reference texts.
 */

import { nameAuditMode } from '@/domain/checks/checkMode';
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
    auditInterviewQuality,
    extractCandidatePlaceNames as domainExtractCandidatePlaceNames
} from '@/domain/slop';
import {
    buildGenreToneBlocks,
    buildInterviewNarrationGuidance,
    creationKey,
    describeTrustLevel,
    formatAudioDramaPlanningBlock,
    formatLoreForPrompt,
    formatMacroContentLimitsXml,
    formOf,
    humanizeCornerRoleLabel
} from '@/domain/story';
import { PROMPTS } from '@/prompts';
import { isLocalProvider, type CastMember, type SlopConfig, type Story, type UnfinishedCreation } from '@/types';
import { decodeXmlEntities, extractTag } from '@/utils';
import { sleepUnlessStopped } from '@/services/llm';
import {
    asArray,
    asNumber,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { repairBannedEntitiesWithAI } from './continuityPipeline';
import { retrievePlannerCanon } from './sceneMemoryAssembly';

/** Runs Tier 0.2 character interviews (sequential on local endpoints, staggered elsewhere). */
export async function runTier02Interviews(args: {
    ctx: PipelineRuntimeContext;
    activeStoryId: string;
    initialStoryState: PipelineStory;
    baselineStory: PipelineStory;
    startingCast: Array<CastMember & Record<string, unknown>>;
    /** `creationKey` of who had an interview before the creation was stopped. */
    alreadyInterviewed?: readonly string[];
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
        alreadyInterviewed = [],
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
    ctx.setLoadingStep('Interviewing the cast');
    const proseConfig = ctx.getEffectiveModelConfig('prose');
    const isLocalProseEndpoint = isLocalProvider(proseConfig?.provider);

    const waiting = startingCast.filter((c) => !alreadyInterviewed.includes(creationKey(c)));
    let completedInterviews = startingCast.length - waiting.length;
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
            // Several run at once on a hosted model, so no single name would be right.
            characterName: isLocalProseEndpoint || waiting.length === 1 ? char.name : undefined,
            title: char.name,
            itemIndex: completedInterviews + 1,
            itemTotal: startingCast.length,
            startedAt: Date.now()
        });
        ctx.setLoadingStep(`${completedInterviews} of ${total} done`);

        const charLoreDocs = await retrievePlannerCanon(
            ctx,
            { ...initialStoryState, lore: indexedUploadedChunks },
            `Character: ${char.name} (${char.role})`,
            { limit: 6 }
        );
        const charLoreBlocks = formatLoreForPrompt(primer, charLoreDocs);

        const interviewGuidance = buildInterviewNarrationGuidance(initialStoryState.style || baselineStory.style);
        const authorNote = asString(initialStoryState.author_note || baselineStory.author_note).trim();
        const macroLimits = formatMacroContentLimitsXml(
            initialStoryState.content_dial ?? baselineStory.content_dial
        );
        const dirParts = [
            authorNote ? `<author_note>\n${authorNote}\n</author_note>` : '',
            macroLimits
        ].filter(Boolean);
        const authorDirectionBlock = dirParts.length
            ? `<author_direction>\n${dirParts.join('\n')}\n</author_direction>\n`
            : '';

        const formNote = asString(formOf(initialStoryState).planner_note).trim();
        const formNoteBlock = formNote ? `<story_form_note>\n${formNote}\n</story_form_note>\n` : '';
        const audioDramaBlock = formatAudioDramaPlanningBlock(initialStoryState, 'interview');
        const loreInstruction = charLoreBlocks
            ? 'Ground the character in the established world rules, factions, culture, and lore provided in <world_primer> and <relevant_lore>. Prioritize established lore names, factions, and settings over inventing new ones.'
            : 'Ground the character in the established world rules, places, and social pressures in <status_quo>.';

        const rawRels = asRecord(initialStoryState.relationships);
        const charNameLower = char.name.trim().toLowerCase();
        const charIdLower = asString(char.id).trim().toLowerCase();
        const relLines = Object.entries(rawRels)
            .filter(([key]) => {
                const [from, to] = key.split('->').map((s) => s.trim().toLowerCase());
                return (
                    from === charNameLower ||
                    to === charNameLower ||
                    (charIdLower && (from === charIdLower || to === charIdLower))
                );
            })
            .map(([key, val]) => {
                const r = asRecord(val);
                const cur = asString(r.current || r.feeling);
                const hidden = asString(r.hidden_tension);
                const trust = describeTrustLevel(r.trust_level);
                return `- ${key}: ${cur || 'Complex tie'} (Trust: ${trust}${hidden ? `; Unspoken tension: ${hidden}` : ''})`;
            });
        const relsBlock =
            relLines.length > 0
                ? `<character_relationships>\n${relLines.join('\n')}\n</character_relationships>\n`
                : '';

        const interviewPrompt = `<user_concept>${conceptToUse}</user_concept>
${authorDirectionBlock}${heartOfTheDilemma ? `<heart_of_the_dilemma>\n${heartOfTheDilemma}\n</heart_of_the_dilemma>\n` : ''}${formNoteBlock}${charLoreBlocks ? `${charLoreBlocks}\n` : ''}<status_quo>${statusQuo}</status_quo>
<cast_list>
${startingCast
    .map((c) => {
        const oneLineSummary = asString(c.summary).replace(/\s+/g, ' ').trim();
        const rolePart = `${c.role}${c.corner_role ? ` [${humanizeCornerRoleLabel(c.corner_role)}]` : ''}`;
        return `- ${c.name} (${rolePart})${oneLineSummary ? `: ${oneLineSummary}` : ''}`;
    })
    .join('\n')}
</cast_list>
${relsBlock}<character_briefs>
<char_id>${asString(char.id)}</char_id>
<char_name>${char.name}</char_name>
<brief_role>${char.role}</brief_role>
${char.summary ? `<brief_summary>${asString(char.summary)}</brief_summary>
` : ''}${char.corner_role ? `<corner_role>${asString(char.corner_role)}</corner_role>\n` : ''}<core_flaw>${asString(char.core_flaw)}</core_flaw>
${char.why_it_makes_sense ? `<why_it_makes_sense>${asString(char.why_it_makes_sense)}</why_it_makes_sense>\n` : ''}${char.what_it_costs_them ? `<what_it_costs_them>${asString(char.what_it_costs_them)}</what_it_costs_them>\n` : ''}${char.way_of_living ? `<way_of_living>${asString(char.way_of_living)}</way_of_living>\n` : ''}${char.why_it_is_appealing ? `<why_it_is_appealing>${asString(char.why_it_is_appealing)}</why_it_is_appealing>\n` : ''}${char.shared_outlook ? `<shared_outlook>${asString(char.shared_outlook)}</shared_outlook>\n` : ''}${char.why_they_are_tempting ? `<why_they_are_tempting>${asString(char.why_they_are_tempting)}</why_they_are_tempting>\n` : ''}${char.the_hidden_trap ? `<the_hidden_trap>${asString(char.the_hidden_trap)}</the_hidden_trap>\n` : ''}${char.how_they_ended_up ? `<how_they_ended_up>${asString(char.how_they_ended_up)}</how_they_ended_up>\n` : ''}${char.human_sympathy ? `<human_sympathy>${asString(char.human_sympathy)}</human_sympathy>\n` : ''}${char.the_wake_up_call ? `<the_wake_up_call>${asString(char.the_wake_up_call)}</the_wake_up_call>\n` : ''}<core_desire>${asString(char.core_desire)}</core_desire>
</character_briefs>
${buildGenreToneBlocks({ genre_raw: genre, tone_raw: toneAtmosphere })}
${interviewGuidance.xmlBlock}

${formatReturningInterviewBlock(char, asNumber(asRecord(baselineStory.series).book_number, 1))}${audioDramaBlock ? `${audioDramaBlock}\n\n` : ''}<instruction>Conduct the dramatized character interview for ${char.name} at the pre-Scene 1.1 <status_quo> baseline (before any inciting plot events, trips, or calls from <user_concept> occur). Aim for roughly 800–1,000 words of rich, voice-driven spoken answers. ${loreInstruction} ${interviewGuidance.instructionLine}</instruction>

<output_format_description>
FORMATTING DIRECTIVE: Return your response strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

Output Schema:
<response>
  <character_registry>
    <id>${asString(char.id) || 'C1'}</id>
    <name>${char.name}</name>
    <first_person_interview>${interviewGuidance.schemaLine}</first_person_interview>
    <canonical_facts>3-5 crisp factual bullets established in this interview (daily occupation/routine, formative past event, meaningful place or object, and concrete tie or unspoken debt to another cast member) to keep downstream plotting consistent.</canonical_facts>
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

        // Triggered creation-time hygiene pass: replace ONLY flagged stock slop or internal phrase
        // loops while strictly preserving the full 800–1,000 word interview length and voice.
        if (interviewText && interviewText.length >= 200) {
            const qualityAudit = auditInterviewQuality(
                interviewText,
                startingCast.map((c) => c.name)
            );
            if (!qualityAudit.clean) {
                try {
                    const issueBullets = [
                        qualityAudit.repeatedPhrases.length > 0
                            ? `- Over-repeated phrases inside the interview: ${qualityAudit.repeatedPhrases.map((p) => `"${p}"`).join(', ')}`
                            : '',
                        qualityAudit.hardSlopHits.length > 0
                            ? `- Stock AI-slop phrases to replace with fresh, in-character wording: ${qualityAudit.hardSlopHits.map((p) => `"${p}"`).join(', ')}`
                            : ''
                    ]
                        .filter(Boolean)
                        .join('\n');
                    const cleanupPrompt = `<character_name>${char.name}</character_name>
<flagged_issues>
${issueBullets}
</flagged_issues>
<original_interview>
${interviewText}
</original_interview>

Revise ONLY the flagged repetitive or stock phrases in <original_interview> using fresh, grounded wording natural to ${char.name}'s voice. Preserve the FULL length (roughly the same word count — NEVER summarize or condense), every canonical fact, and every spoken rhythm. Return ONLY <first_person_interview>...</first_person_interview>.`;
                    const cleanedRaw = await ctx.callAI(
                        cleanupPrompt,
                        'You are a careful literary copy editor polishing a character interview transcript. Preserve full length, voice, and every canonical fact; replace only flagged repetitive or cliché phrasing.',
                        false,
                        `Interview Hygiene (${char.name})`,
                        'prose'
                    );
                    const cleanedCandidate = sanitizeInterviewTranscript(
                        decodeXmlEntities(extractTag(cleanedRaw, 'first_person_interview') || '')
                    );
                    if (cleanedCandidate.length >= Math.floor(interviewText.length * 0.75)) {
                        interviewText = cleanedCandidate;
                    }
                } catch (hygieneErr) {
                    console.warn(
                        `[initStory Tier 0.2] Interview hygiene pass warning for ${char.name}:`,
                        hygieneErr
                    );
                }
            }
        }

        if (
            interviewText &&
            nameAuditMode(slopConfig) !== 'off'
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
        ctx.setLoadingStep(`${completedInterviews} of ${total} done`);

        char.voice_sample = spokenSample(interviewText);
        const parsedYearning = extractTag(interviewOutput, 'core_yearning');
        const isDesireLocked = isCastFieldLocked(initialStoryState, char, 'core_desire');
        if (parsedYearning && parsedYearning.trim() && !isDesireLocked) {
            const decodedYearning = decodeXmlEntities(parsedYearning.trim());
            char.core_desire = decodedYearning;
            char.initial_core_desire = decodedYearning;
        } else if (char.initial_core_desire === undefined && typeof char.core_desire === 'string') {
            char.initial_core_desire = char.core_desire;
        }
        const parsedCanonicalFacts = decodeXmlEntities(
            extractTag(interviewOutput, 'canonical_facts') || ''
        ).trim();
        char.details = {
            history: parsedCanonicalFacts,
            story_events: 'Identified in conceptual worldbuilding',
            deep_profile: interviewText
        };
        const extractedTier02Cadence = cleanCharacterNameFromVoiceProfile(
            decodeXmlEntities(extractTag(interviewOutput, 'vocal_cadence') || ''),
            [char.name]
        );
        if (char.returning_from_book && asString(char.vocal_cadence).trim()) {
            // Returning characters keep the voice the series already gave them.
        } else if (isCastFieldLocked(initialStoryState, char, 'vocal_cadence') && asString(char.vocal_cadence).trim()) {
            // Locked voice profile stays unchanged.
        } else if (isValidVoiceDesignProfile(extractedTier02Cadence)) {
            char.vocal_cadence = extractedTier02Cadence;
        } else {
            char.vocal_cadence = synthesizeVoiceDesignProfile(
                char as VoiceCastMember,
                char.name,
                { genre, tone: toneAtmosphere, concept: conceptToUse, cast: startingCast } as AudioStoryLike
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
            const facts = prev.unfinished_creation as UnfinishedCreation | undefined;
            return {
                ...prev,
                cast: updatedCast,
                ...(facts
                    ? { unfinished_creation: { ...facts, interviewed: [...facts.interviewed, creationKey(char)] } }
                    : {})
            };
        });

        return char;
    };

    if (isLocalProseEndpoint) {
        for (let i = 0; i < waiting.length; i++) {
            await executeInterviewForChar(waiting[i], i, startingCast.length);
        }
    } else {
        const interviewPromises = waiting.map(async (char, i) => {
            const startDelayMs = i * 2000;
            if (startDelayMs > 0) {
                ctx.logPipelineDelay?.(
                    `Character Developer (${char.name})`,
                    startDelayMs,
                    'so the interviews do not all start at once'
                );
                await sleepUnlessStopped(startDelayMs);
            }
            return await executeInterviewForChar(char, i, startingCast.length);
        });
        // One that fails must not end the step while the others still write to the story.
        const outcomes = await Promise.allSettled(interviewPromises);
        const failed = outcomes.find((o): o is PromiseRejectedResult => o.status === 'rejected');
        if (failed) throw failed.reason;
    }

    ctx.logPipelineValidation(
        'Character Development Result',
        startingCast.every((c) => Boolean(c.voice_sample)),
        startingCast.map((c) => `${c.name}: ${c.voice_sample ? 'interviewed' : 'no sample of how they speak'}`),
        null,
        { tierName: 'Character Developer', actionTaken: 'The story went on without the missing samples.' }
    );

    initialStoryState =
        (await ctx.updateStoryById(activeStoryId, (prev) => ({
            ...prev,
            cast: startingCast
        }))) || initialStoryState;
    return initialStoryState;
}
