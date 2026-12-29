/**
 * @module pipeline/initStory
 * Setup-to-Story entity creation, Tier 0.1 Conceptual Development,
 * Tier 0.2 Staggered Character Interviews, and Tier 1.1 Story Arc seeding.
 */

import { buildUploadLoreChunks } from '@/domain/lore';
import { mergeCarriedCharacterStates, mergeCarriedRelationships } from '@/domain/series';
import {
    computePacingRanges,
    LENGTH_CONTROL,
    parseStructuredGenre,
    parseStructuredStyle,
    parseStructuredTone,
    readRememberedNarration
} from '@/domain/story';
import { stripXmlTags } from '@/utils';
import { asArray, asRecord, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { completeCreation, readFirstFacts, whileCreating } from './completeCreation';
import {
    auditTier01Entities,
    parseConceptRelationships,
    sanitizeDuplicateNeighborAddress
} from './initStoryConceptAudit';
import { parseConceptFoundation } from './initStoryConceptCastParser';
import {
    recoverTier01CharacterBriefs,
    recoverTier01StatusQuo,
    runTier01ConceptCall
} from './initStoryConceptPrompt';
import {
    activateCreatedStory,
    createStoryEntityFromSetup,
    isSequelStory,
    resolveInitBaseline,
    type CreatedStoryResult,
    type CreateStoryFromSetupOptions,
    type InitStoryOptions
} from './storySetupBuilder';

export {
    activateCreatedStory,
    createStoryEntityFromSetup,
    type CreatedStoryResult,
    type CreateStoryFromSetupOptions,
    type InitStoryOptions
};

/** End-to-end story bible initialization: World Primer, Tier 0.1, Tier 0.2, and Tier 1.1 Arc. */
export async function initStory(
    ctx: PipelineRuntimeContext,
    isAutopilotOrEvent: boolean | unknown = false,
    options: InitStoryOptions = {}
): Promise<PipelineStory | undefined> {
    if (ctx.getImportingLore?.()) return undefined;
    const isAutopilot = typeof isAutopilotOrEvent === 'boolean' ? isAutopilotOrEvent : false;
    const opts = options && typeof options === 'object' ? options : {};

    const baseline = await resolveInitBaseline(ctx, isAutopilot, opts);
    if (!baseline) return undefined;
    const {
        newStoryId,
        baselineStory,
        loreTextToUse,
        conceptToUse,
        titleToUse,
        authorNoteToUse,
        writingModeToUse,
        bookTypeToUse,
        customWordsToUse
    } = baseline;

    console.log(
        `[initStory] Starting story bible initialization... Title: "${titleToUse}" | ID: ${newStoryId} | Autopilot: ${isAutopilot}`
    );
    const hasInitialLore = Boolean(loreTextToUse && loreTextToUse.trim().length > 0);
    return whileCreating(ctx, newStoryId, isAutopilot, async () => {
        ctx.setActivePipelineWork?.(
            hasInitialLore
                ? {
                      mode: 'novel',
                      phase: 1,
                      elementType: 'lore',
                      title: 'World Lore Primer',
                      startedAt: Date.now()
                  }
                : {
                      mode: 'novel',
                      phase: 1,
                      elementType: 'story',
                      title: titleToUse,
                      startedAt: Date.now()
                  }
        );
        ctx.setLoadingStep(hasInitialLore ? 'Reading the world notes' : 'Creating the cast and world');

        const { conceptOutput, primer, indexedUploadedChunks, seriesReturningCast } =
            await runTier01ConceptCall({
                ctx,
                newStoryId,
                baselineStory,
                titleToUse,
                conceptToUse,
                authorNoteToUse,
                loreTextToUse
            });

        const parsedFoundation = parseConceptFoundation({
            ctx,
            conceptOutput,
            conceptToUse,
            seriesReturningCast,
            allowPlaceholderFallback: false
        });
        const {
            genre,
            styleDesc,
            toneAtmosphere,
            premisePillars,
            heartOfTheDilemma,
            authorialPersona,
            genreRules,
            strictAntiPatterns,
            narratorCadence
        } = parsedFoundation;

        let statusQuo = parsedFoundation.statusQuo;
        let startingCast = parsedFoundation.startingCast;
        let relationshipSourceOutput = conceptOutput;

        if (parsedFoundation.parsedCastCount < 2 && seriesReturningCast.length < 2) {
            ctx.setLoadingStep('Creating the cast');
            ctx.logPipelineValidation(
                'Conceptual Development Cast',
                false,
                parsedFoundation.parsedCastCount === 1
                    ? 'Only one character came back.'
                    : 'No characters came back.',
                null,
                { tierName: 'Conceptual Development', actionTaken: 'The cast was asked for again.' }
            );
            const recoveryOutput = await recoverTier01CharacterBriefs({
                ctx,
                conceptToUse,
                authorNote: authorNoteToUse,
                heartOfTheDilemma,
                statusQuo,
                genre,
                toneAtmosphere,
                seriesReturningCast
            });
            const recovered = parseConceptFoundation({
                ctx,
                conceptOutput: `${conceptOutput}\n${recoveryOutput}`,
                conceptToUse,
                seriesReturningCast,
                allowPlaceholderFallback: false
            });
            if (recovered.startingCast.length > startingCast.length) {
                startingCast = recovered.startingCast;
            }
            if (recoveryOutput && recoveryOutput.includes('<relationship_matrix')) {
                relationshipSourceOutput = recoveryOutput;
            }
        }

        if (startingCast.length === 0) {
            throw new Error('The model sent no characters, not even when asked again. Start it once more.');
        }

        if (!statusQuo || statusQuo.trim().length < 10) {
            ctx.setLoadingStep('Grounding the opening status quo');
            ctx.logPipelineValidation(
                'Conceptual Development Status Quo',
                false,
                'The opening status quo was missing or incomplete.',
                null,
                { tierName: 'Conceptual Development', actionTaken: 'Asked for the status quo again.' }
            );
            const castSummary = startingCast
                .map((c) => `- ${c.name} (${c.role || 'Character'}): ${c.summary || c.core_flaw || ''}`)
                .join('\n');
            const sqRecovery = await recoverTier01StatusQuo({
                ctx,
                conceptToUse,
                authorNote: authorNoteToUse,
                heartOfTheDilemma,
                genre,
                toneAtmosphere,
                castSummary
            });
            const recoveredSq = parseConceptFoundation({
                ctx,
                conceptOutput: sqRecovery,
                conceptToUse,
                seriesReturningCast: [],
                allowPlaceholderFallback: false
            }).statusQuo;
            if (recoveredSq && recoveredSq.trim().length >= 10) {
                statusQuo = recoveredSq.trim();
            } else if (sqRecovery && sqRecovery.trim().length >= 10) {
                statusQuo = stripXmlTags(sqRecovery).trim();
            }
        }

        const parsedRelationships = parseConceptRelationships(relationshipSourceOutput, startingCast);
        startingCast = startingCast.map((c) => ({ ...c, is_initial_cast: true, tier01_cast: true }));
        const uploadedLoreChunks =
            loreTextToUse && loreTextToUse.trim().length > 0
                ? indexedUploadedChunks.length > 0
                    ? indexedUploadedChunks
                    : buildUploadLoreChunks(loreTextToUse)
                : [];

        const auditRes = await auditTier01Entities({
            ctx,
            conceptToUse,
            authorNoteToUse,
            primer,
            uploadedLoreChunks,
            statusQuo,
            startingCast,
            relationships: parsedRelationships,
            extraTexts: {
                styleDesc,
                toneAtmosphere,
                heartOfTheDilemma,
                premisePillars,
                authorialPersona,
                genreRules,
                strictAntiPatterns
            }
        });
        startingCast = auditRes.startingCast;
        const { auditedStatusQuo, relationships, auditedExtraTexts } = auditRes;
        const auditedStyleDesc = auditedExtraTexts.styleDesc ?? styleDesc;
        const auditedToneAtmosphere = auditedExtraTexts.toneAtmosphere ?? toneAtmosphere;
        const auditedHeartOfTheDilemma = auditedExtraTexts.heartOfTheDilemma ?? heartOfTheDilemma;
        const auditedPremisePillars = auditedExtraTexts.premisePillars ?? premisePillars;
        const auditedAuthorialPersona = auditedExtraTexts.authorialPersona ?? authorialPersona;
        const auditedGenreRules = auditedExtraTexts.genreRules ?? genreRules;
        const auditedStrictAntiPatterns = auditedExtraTexts.strictAntiPatterns ?? strictAntiPatterns;

        const parsedGenreObj = parseStructuredGenre(genre);
        const parsedToneObj = parseStructuredTone(auditedToneAtmosphere);
        const parsedStyleObj = parseStructuredStyle(auditedStyleDesc);
        const cleanedStrictAntiPatterns = sanitizeDuplicateNeighborAddress(
            auditedStrictAntiPatterns,
            auditedStatusQuo,
            parsedGenreObj.boundaries
        );

        const initialCharacterStates: Record<string, Record<string, unknown>> = {};
        startingCast.forEach((c) => {
            initialCharacterStates[c.name] = {
                name: c.name,
                role: c.role || '',
                physical_state: 'Baseline active condition',
                emotional_state: c.core_flaw || 'Baseline tension',
                location: 'Starting status quo',
                unresolved_tension: c.core_flaw || ''
            };
        });

        const bookTypesMap = LENGTH_CONTROL.BOOK_TYPES as Record<string, { words?: number } | undefined>;
        const resolvedTargetWords =
            bookTypeToUse === 'custom'
                ? parseInt(String(customWordsToUse || ''), 10) || 80000
                : bookTypesMap[bookTypeToUse]?.words || 80000;
        const resolvedBookType = bookTypeToUse || 'popular';
        const baselineRanges = computePacingRanges(resolvedTargetWords, 0);
        const baselineSeqRanges = asRecord(baselineRanges.scenes_per_sequence);
        const parsedStyleRec = asRecord(parsedStyleObj);

        const baseStyle = asRecord(baselineStory.style);
        const explicitPov = asString(baseStyle.pov).trim();
        const explicitTense = asString(baseStyle.tense).trim();
        const explicitPovNote = asString(baseStyle.pov_note).trim();
        const explicitAuthors = asString(baseStyle.authorial_triangulation).trim();
        const resolvedAuthors = explicitAuthors || parsedToneObj.authorialTriangulation;
        const resolvedToneRaw = explicitAuthors
            ? auditedToneAtmosphere
                ? /<authorial_triangulation>[\s\S]*?<\/authorial_triangulation>/i.test(auditedToneAtmosphere)
                    ? auditedToneAtmosphere.replace(
                          /<authorial_triangulation>[\s\S]*?<\/authorial_triangulation>/i,
                          `<authorial_triangulation>${explicitAuthors}</authorial_triangulation>`
                      )
                    : `<authorial_triangulation>${explicitAuthors}</authorial_triangulation>\n${auditedToneAtmosphere}`
                : `<authorial_triangulation>${explicitAuthors}</authorial_triangulation>`
            : auditedToneAtmosphere;

        const tier01Style = {
            // The point of view and tense last picked on any story; an explicit seed on this story wins.
            ...readRememberedNarration(),
            ...(explicitPov ? { pov: explicitPov } : {}),
            ...(explicitTense ? { tense: explicitTense } : {}),
            ...(explicitPovNote ? { pov_note: explicitPovNote } : {}),
            genre: parsedGenreObj.primaryEngine || (genre ? stripXmlTags(genre) : 'Fiction'),
            genre_raw: genre,
            primary_engine: parsedGenreObj.primaryEngine,
            tropes_played_straight: parsedGenreObj.playedStraight,
            tropes_subverted: parsedGenreObj.ruthlesslySubverted,
            boundaries: parsedGenreObj.boundaries,
            mood:
                resolvedAuthors ||
                (auditedToneAtmosphere ? stripXmlTags(auditedToneAtmosphere) : 'Dramatic'),
            tone_raw: resolvedToneRaw,
            authorial_triangulation: resolvedAuthors,
            sensory_directive: parsedToneObj.sensoryDirective,
            writing_guide:
                asString(parsedStyleRec.thematicLexicon) ||
                (auditedStyleDesc ? stripXmlTags(auditedStyleDesc) : 'Standard'),
            style_raw: auditedStyleDesc,
            focalizer_bias: parsedStyleObj.focalizerBias,
            thematic_lexicon: parsedStyleObj.thematicLexicon || asString(parsedStyleRec.thematicLexicon),
            syntactic_rhythm: parsedStyleObj.syntacticRhythm,
            anti_patterns: parsedStyleObj.antiPatterns
        };

        const tier01Lore = [
            {
                topic: 'Status Quo Setting',
                detail: auditedStatusQuo,
                valid_from_act: 1,
                valid_from_scene: 1
            },
            ...uploadedLoreChunks
        ];

        // A sequel starts from where the last book left its returning characters.
        const seriesCarryover = isSequelStory(baselineStory)
            ? asRecord(asRecord(baselineStory.series).carryover)
            : null;
        const startingCharacterStates = seriesCarryover
            ? mergeCarriedCharacterStates(
                  initialCharacterStates,
                  seriesCarryover.character_states as Record<string, Record<string, unknown>> | undefined
              )
            : initialCharacterStates;
        const startingRelationships = seriesCarryover
            ? mergeCarriedRelationships(
                  relationships as unknown as Record<string, Record<string, unknown>>,
                  seriesCarryover.relationships as Record<string, Record<string, unknown>> | undefined,
                  startingCast.map((c) => c.name)
              )
            : relationships;
        const carriedSeriesLore = seriesCarryover ? asArray<Record<string, unknown>>(baselineStory.lore) : [];

        const activeStoryId = newStoryId;
        const initialStoryState =
            (await ctx.updateStoryById(activeStoryId, (prev) => ({
                ...prev,
                id: activeStoryId,
                title: prev.title || titleToUse || 'My New Story',
                world_primer: primer || prev.world_primer || null,
                writing_mode: prev.writing_mode || writingModeToUse || 'novel',
                concept: prev.concept || conceptToUse,
                premise_pillars: auditedPremisePillars || prev.premise_pillars || '',
                heart_of_the_dilemma: auditedHeartOfTheDilemma,
                author_note: prev.author_note !== undefined ? prev.author_note : authorNoteToUse,
                book_type: prev.book_type || resolvedBookType,
                target_word_count: prev.target_word_count || resolvedTargetWords,
                status_quo: auditedStatusQuo || '',
                narrator_vocal_cadence:
                    seriesCarryover && asString(prev.narrator_vocal_cadence).trim()
                        ? prev.narrator_vocal_cadence
                        : narratorCadence,
                narrator_voice_seed: prev.narrator_voice_seed || 718281,
                synthesized_authorial_persona: auditedAuthorialPersona,
                genre_pacing_and_dialogue_rules: auditedGenreRules,
                strict_anti_patterns: cleanedStrictAntiPatterns,
                character_states: startingCharacterStates,
                style: tier01Style,
                cast: startingCast,
                lore: seriesCarryover ? [...tier01Lore, ...carriedSeriesLore] : tier01Lore,
                relationships: startingRelationships,
                unfinished_creation: readFirstFacts(conceptOutput),
                generation_ranges: prev.generation_ranges || {
                    scenes_per_sequence: {
                        min: baselineSeqRanges.min,
                        max: baselineSeqRanges.max,
                        justification: baselineSeqRanges.justification
                    }
                }
            }))) || baselineStory;

        return completeCreation(ctx, initialStoryState, isAutopilot, {
            baselineStory,
            startingCast,
            indexedUploadedChunks,
            uploadedLoreChunks,
            carriedSeriesLore,
            relationships
        });
    });
}
