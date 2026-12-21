/**
 * @module pipeline/initStory
 * Setup-to-Story entity creation, Tier 0.1 Conceptual Development,
 * Tier 0.2 Staggered Character Interviews, and Tier 1.1 Story Arc seeding.
 */

import { isModelStop } from '@/services/llm';
import { buildUploadLoreChunks } from '@/domain/lore';
import {
    isSeriesStory,
    mergeCarriedCharacterStates,
    mergeCarriedRelationships
} from '@/domain/series';
import {
    computePacingRanges,
    LENGTH_CONTROL,
    parseStructuredGenre,
    parseStructuredStyle,
    parseStructuredTone,
    readRememberedNarration
} from '@/domain/story';
import { extractTag, stripXmlTags } from '@/utils';
import {
    asArray,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import {
    auditTier01Entities,
    parseConceptRelationships,
    sanitizeDuplicateNeighborAddress
} from './initStoryConceptAudit';
import { parseConceptFoundation } from './initStoryConceptCastParser';
import { recoverTier01CharacterBriefs, runTier01ConceptCall } from './initStoryConceptPrompt';
import { runTier02Interviews } from './initStoryInterviews';
import { finalizeInitStoryWorld, runInitStoryArc } from './initStoryWorldAndMemory';
import { chooseStoryForm } from './storyFormChoice';
import { runSeriesArchitect } from './seriesPipeline';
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
    ctx.setLoading(true);
    const initStoryRef = ctx.getInitializingStoryIdRef?.();
    if (initStoryRef) initStoryRef.current = newStoryId;
    ctx.setInitializingStoryId?.(newStoryId);

    const hasInitialLore = Boolean(loreTextToUse && loreTextToUse.trim().length > 0);
    ctx.setActivePipelineWork?.(
        hasInitialLore
            ? {
                  mode: 'novel',
                  phase: 1,
                  elementType: 'lore',
                  title: 'World Lore Primer',
                  subStep: 'Synthesizing World Lore',
                  startedAt: Date.now()
              }
            : {
                  mode: 'novel',
                  phase: 1,
                  elementType: 'story',
                  title: titleToUse,
                  subStep: 'Conceptual Development (Tier 0.1)',
                  startedAt: Date.now()
              }
    );
    ctx.setLoadingStep(
        hasInitialLore ? 'Synthesizing World Lore...' : 'Conceptual Development (Tier 0.1)...'
    );

    try {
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
            statusQuo,
            heartOfTheDilemma,
            authorialPersona,
            genreRules,
            strictAntiPatterns,
            narratorCadence
        } = parsedFoundation;

        let startingCast = parsedFoundation.startingCast;
        let relationshipSourceOutput = conceptOutput;

        if (parsedFoundation.parsedCastCount < 2 && seriesReturningCast.length < 2) {
            ctx.showToast('Tier 0.1 omitted character briefs — running focused cast recovery...', 'info');
            ctx.logPipelineValidation(
                'Conceptual Development Cast Recovery (Tier 0.1)',
                false,
                `Parsed ${parsedFoundation.parsedCastCount} character brief(s); requesting focused <character_briefs> recovery.`,
                null,
                { tierName: 'Conceptual Development', type: 'structural_gate', actionTaken: 'Running cast recovery' }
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
            ctx.showToast('Conceptual Development returned no character briefs. Please retry Story Setup.', 'error');
            throw new Error(
                'Conceptual Development returned no character briefs after recovery. Please retry Story Setup.'
            );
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
            relationships: parsedRelationships
        });
        startingCast = auditRes.startingCast;
        const { auditedStatusQuo, relationships, slopConfig } = auditRes;

        const parsedGenreObj = parseStructuredGenre(genre);
        const parsedToneObj = parseStructuredTone(toneAtmosphere);
        const parsedStyleObj = parseStructuredStyle(styleDesc);
        const cleanedStrictAntiPatterns = sanitizeDuplicateNeighborAddress(
            strictAntiPatterns,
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

        const bookTypesMap = LENGTH_CONTROL.BOOK_TYPES as Record<
            string,
            { words?: number } | undefined
        >;
        const resolvedTargetWords =
            bookTypeToUse === 'custom'
                ? parseInt(String(customWordsToUse || ''), 10) || 80000
                : bookTypesMap[bookTypeToUse]?.words || 80000;
        const resolvedBookType = bookTypeToUse || 'popular';
        const baselineRanges = computePacingRanges(resolvedTargetWords, 0);
        const baselineSeqRanges = asRecord(baselineRanges.scenes_per_sequence);
        const parsedStyleRec = asRecord(parsedStyleObj);

        const tier01Style = {
            // The point of view and tense last picked on any story; nothing stored means the fallback.
            ...readRememberedNarration(),
            genre: parsedGenreObj.primaryEngine || (genre ? stripXmlTags(genre) : 'Fiction'),
            genre_raw: genre,
            primary_engine: parsedGenreObj.primaryEngine,
            tropes_played_straight: parsedGenreObj.playedStraight,
            tropes_subverted: parsedGenreObj.ruthlesslySubverted,
            boundaries: parsedGenreObj.boundaries,
            mood:
                parsedToneObj.authorialTriangulation ||
                (toneAtmosphere ? stripXmlTags(toneAtmosphere) : 'Dramatic'),
            tone_raw: toneAtmosphere,
            authorial_triangulation: parsedToneObj.authorialTriangulation,
            sensory_directive: parsedToneObj.sensoryDirective,
            writing_guide:
                asString(parsedStyleRec.thematicLexicon) ||
                (styleDesc ? stripXmlTags(styleDesc) : 'Standard'),
            style_raw: styleDesc,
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
        let initialStoryState =
            (await ctx.updateStoryById(activeStoryId, (prev) => ({
                ...prev,
                id: activeStoryId,
                title: prev.title || titleToUse || 'My New Story',
                world_primer: primer || prev.world_primer || null,
                writing_mode: prev.writing_mode || writingModeToUse || 'novel',
                concept: prev.concept || conceptToUse,
                heart_of_the_dilemma: heartOfTheDilemma,
                author_note: prev.author_note !== undefined ? prev.author_note : authorNoteToUse,
                book_type: prev.book_type || resolvedBookType,
                target_word_count: prev.target_word_count || resolvedTargetWords,
                status_quo: auditedStatusQuo || '',
                narrator_vocal_cadence:
                    seriesCarryover && asString(prev.narrator_vocal_cadence).trim()
                        ? prev.narrator_vocal_cadence
                        : narratorCadence,
                narrator_voice_seed: prev.narrator_voice_seed || 718281,
                synthesized_authorial_persona: authorialPersona,
                genre_pacing_and_dialogue_rules: genreRules,
                strict_anti_patterns: cleanedStrictAntiPatterns,
                character_states: startingCharacterStates,
                style: tier01Style,
                cast: startingCast,
                lore: seriesCarryover ? [...tier01Lore, ...carriedSeriesLore] : tier01Lore,
                relationships: startingRelationships,
                generation_ranges: prev.generation_ranges || {
                    scenes_per_sequence: {
                        min: baselineSeqRanges.min,
                        max: baselineSeqRanges.max,
                        justification: baselineSeqRanges.justification
                    }
                }
            }))) || baselineStory;

        const chosenForm = await chooseStoryForm(ctx, {
            storyId: activeStoryId,
            story: initialStoryState
        });
        if (chosenForm) {
            initialStoryState = { ...initialStoryState, form: chosenForm };
        }

        initialStoryState = await runTier02Interviews({
            ctx,
            activeStoryId,
            initialStoryState,
            baselineStory,
            startingCast,
            indexedUploadedChunks,
            primer,
            conceptToUse,
            heartOfTheDilemma,
            statusQuo: auditedStatusQuo,
            genre,
            toneAtmosphere,
            slopConfig
        });

        // SERIES ARCHITECT (series only): plans this book's place in the series before the arc.
        if (isSeriesStory(initialStoryState)) {
            initialStoryState = await runSeriesArchitect(ctx, activeStoryId, initialStoryState);
        }

        const arcRes = await runInitStoryArc({
            ctx,
            activeStoryId,
            initialStoryState,
            isAutopilot,
            conceptToUse,
            heartOfTheDilemma,
            statusQuo: auditedStatusQuo,
            authorialPersona,
            genreRules,
            strictAntiPatterns: cleanedStrictAntiPatterns,
            primer,
            indexedUploadedChunks,
            startingCast
        });
        initialStoryState = arcRes.storyState;

        const rawTrackingSlots = extractTag(conceptOutput, 'tracking_slots');
        const trackingSlots = rawTrackingSlots
            ? rawTrackingSlots
                  .split(/[,;\s\n]+/)
                  .map((s) => s.trim().toLowerCase())
                  .filter(Boolean)
            : undefined;
        const initialSeason = extractTag(conceptOutput, 'initial_season')?.trim() || undefined;
        const rawInitialPlaces = extractTag(conceptOutput, 'initial_places');
        const initialPlaces = rawInitialPlaces
            ? Array.from(
                  new Set(
                      rawInitialPlaces
                          .split(/[;\n]+/)
                          .map((p) => p.replace(/^[-*]\s*/, '').trim())
                          .filter(Boolean)
                  )
              ).slice(0, 6)
            : undefined;

        return await finalizeInitStoryWorld({
            ctx,
            activeStoryId,
            initialStoryState,
            isAutopilot,
            storyArcGenerated: arcRes.storyArcGenerated,
            statusQuo: auditedStatusQuo,
            primer,
            uploadedLoreChunks,
            carriedSeriesLore,
            startingCast,
            relationships,
            trackingSlots,
            initialSeason,
            initialPlaces
        });
    } catch (e) {
        // A Stop press is not a failure: leave quietly.
        if (isModelStop(e)) throw e;
        const msg = extractErrorMessage(e);
        console.error('[initStory] FAILURE: Initialization failed with error:', e);
        if (!isAutopilot) {
            if (ctx.notifyAlert) ctx.notifyAlert(`Initialization failed: ${msg}`);
            else if (typeof window !== 'undefined' && typeof window.alert === 'function') {
                window.alert(`Initialization failed: ${msg}`);
            }
        } else {
            ctx.showToast(`Initialization failed: ${msg}`, 'error');
        }
        return undefined;
    } finally {
        if (initStoryRef && initStoryRef.current === newStoryId) {
            initStoryRef.current = null;
            ctx.setInitializingStoryId?.(null);
        }
        if (!isAutopilot) {
            ctx.setLoading(false);
            ctx.setLoadingStep('');
        }
    }
}
