/**
 * @module pipeline/storyArcGenerator
 * TIER 1.1: Story Arc Planner & Reviewer orchestrator.
 */

import { isModelStop } from '@/services/llm';
import { formOf, formatLoreForPrompt, parseStoryArcXml } from '@/domain/story';
import {
    extractArcCharacterNameCandidates,
    mergeDiscoveredCastAliases,
    type CastMemberWithAliases
} from '@/domain/cast';
import { isSeriesStory, keepSeriesVaultEntries } from '@/domain/series';
import { PROMPTS } from '@/prompts';
import { storyStore } from '@/services/storage';
import type { CastMember, Story } from '@/types';
import {
    asArray,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { runAgentWithEscalation } from './escalation';
import { retrievePlannerCanon } from './sceneMemoryAssembly';
import { applySeriesAfterArc } from './seriesPipeline';
import { buildStoryArcGeneratorPrompt, buildStoryArcReviewerPrompt } from './storyArcPromptsBuilder';

/** TIER 1.1: Story Arc Planner & Reviewer orchestrator. */
export async function generateStoryArc(
    ctx: PipelineRuntimeContext,
    currentStory?: PipelineStory | null,
    isAutopilot = false
): Promise<PipelineStory | undefined> {
    const storyToUse = currentStory || ctx.getStory();
    if (!asString(storyToUse.concept)) {
        ctx.showToast('Please initialize or enter a concept first.', 'warning');
        return undefined;
    }

    ctx.setLoading(true);
    ctx.setActivePipelineWork?.({
        mode: 'novel',
        phase: 1,
        elementType: 'arc',
        title: 'Story Arc & Thematic Thesis',
        subStep: 'Story Arc Planner (Tier 1.1)',
        startedAt: Date.now()
    });
    ctx.setLoadingStep('Story Arc Planner (Tier 1.1)...');

    try {
        const conceptToUse = asString(storyToUse.concept);
        const statusQuo = asString(storyToUse.status_quo);
        const heartOfTheDilemma = asString(storyToUse.heart_of_the_dilemma);
        const castList = asArray<CastMember & Record<string, unknown>>(storyToUse.cast);

        const persona = asString(storyToUse.synthesized_authorial_persona);
        const genreRules = asString(storyToUse.genre_pacing_and_dialogue_rules);
        const antiPatterns = asString(storyToUse.strict_anti_patterns);
        const pillarsBlock = `${persona ? `<synthesized_authorial_persona>\n${persona}\n</synthesized_authorial_persona>\n\n` : ''}${genreRules ? `<genre_pacing_and_dialogue_rules>\n${genreRules}\n</genre_pacing_and_dialogue_rules>\n\n` : ''}${antiPatterns ? `<strict_anti_patterns>\n${antiPatterns}\n</strict_anti_patterns>\n\n` : ''}`;

        const arcLoreDocs = await retrievePlannerCanon(
            ctx,
            storyToUse,
            `Story Arc Conflict Themes: ${conceptToUse}`,
            { excludeGlobalStatusQuo: true }
        );
        const arcLoreBlocks = formatLoreForPrompt(
            asString(storyToUse.world_primer) || null,
            arcLoreDocs
        );
        const storyStyle = asRecord(storyToUse.style);

        console.log('[generateStoryArc] Running Tier 1.1 Story Arc Planner...');
        let attemptNameCandidates: string[] = [];
        const arcResult = await runAgentWithEscalation(ctx, {
            tierName: 'Story Arc Agent',
            isAutopilot,
            context: storyToUse,
            generatorPromptFn: () => {
                attemptNameCandidates = [];
                return buildStoryArcGeneratorPrompt({
                    concept: conceptToUse,
                    heartOfTheDilemma,
                    arcLoreBlocks,
                    pillarsBlock,
                    style: storyStyle,
                    statusQuo,
                    castList,
                    authorNoteStory: storyToUse as Partial<Story> & Record<string, unknown>
                });
            },
            systemPrompt: PROMPTS.storyArc,
            reviewerSystemPrompt: PROMPTS.arcReview,
            reviewerPromptFn: (genOutput) =>
                buildStoryArcReviewerPrompt({
                    concept: conceptToUse,
                    heartOfTheDilemma,
                    arcLoreBlocks,
                    pillarsBlock,
                    style: storyStyle,
                    statusQuo,
                    castList,
                    authorNoteStory: storyToUse as Partial<Story> & Record<string, unknown>,
                    genOutput
                }),
            parserFn: (text) => {
                const rawCandidates = extractArcCharacterNameCandidates(text);
                if (rawCandidates.length > 0) {
                    attemptNameCandidates.push(...rawCandidates);
                }
                return parseStoryArcXml(text, formOf(storyToUse), castList) as unknown as Record<
                    string,
                    unknown
                >;
            },
            modelSize: 'dev',
            spawningContext: 'Story Arc planning'
        });

        const parsedArc = asRecord(arcResult.parsedData);
        const parsedCharArcs = asArray(parsedArc.character_arcs);
        const parsedVault = asArray(parsedArc.secret_vault);
        const parsedThreads = asArray(parsedArc.threads);

        const updatedStory = ctx.setStory((prev) => {
            const aliasMerge = mergeDiscoveredCastAliases(
                asArray<CastMemberWithAliases>(prev.cast),
                attemptNameCandidates
            );
            return applySeriesAfterArc({
                ...prev,
                ...(aliasMerge.added.length > 0 ? { cast: aliasMerge.cast } : {}),
            starting_value_state:
                prev.starting_value_state && prev.starting_value_state !== storyToUse.starting_value_state
                    ? prev.starting_value_state
                    : asString(parsedArc.starting_value_state) || asString(prev.starting_value_state),
            ending_value_state:
                prev.ending_value_state && prev.ending_value_state !== storyToUse.ending_value_state
                    ? prev.ending_value_state
                    : asString(parsedArc.ending_value_state) || asString(prev.ending_value_state),
            core_thematic_argument:
                prev.core_thematic_argument &&
                prev.core_thematic_argument !== storyToUse.core_thematic_argument
                    ? prev.core_thematic_argument
                    : asString(parsedArc.core_thematic_argument) ||
                      asString(prev.core_thematic_argument),
            major_surprises_and_twists:
                prev.major_surprises_and_twists &&
                prev.major_surprises_and_twists !== storyToUse.major_surprises_and_twists
                    ? prev.major_surprises_and_twists
                    : asString(parsedArc.major_surprises_and_twists) ||
                      asString(prev.major_surprises_and_twists),
            character_arcs: parsedCharArcs.length > 0 ? parsedCharArcs : asArray(prev.character_arcs),
            inciting_incident:
                prev.inciting_incident && prev.inciting_incident !== storyToUse.inciting_incident
                    ? prev.inciting_incident
                    : asString(parsedArc.inciting_incident) || asString(prev.inciting_incident),
            ...(asString(parsedArc.counterforce_engine) || asString(prev.counterforce_engine)
                ? {
                      counterforce_engine:
                          prev.counterforce_engine &&
                          prev.counterforce_engine !== storyToUse.counterforce_engine
                              ? prev.counterforce_engine
                              : asString(parsedArc.counterforce_engine) ||
                                asString(prev.counterforce_engine)
                  }
                : {}),
            ...(asString(parsedArc.foundational_payoffs) || asString(prev.foundational_payoffs)
                ? {
                      foundational_payoffs:
                          prev.foundational_payoffs &&
                          prev.foundational_payoffs !== storyToUse.foundational_payoffs
                              ? prev.foundational_payoffs
                              : asString(parsedArc.foundational_payoffs) ||
                                asString(prev.foundational_payoffs)
                  }
                : {}),
            secret_vault:
                parsedVault.length > 0
                    ? isSeriesStory(prev)
                        ? keepSeriesVaultEntries(prev.secret_vault, parsedVault)
                        : parsedVault
                    : asArray(prev.secret_vault),
            threads: parsedThreads.length > 0 ? parsedThreads : prev.threads,
            // A new arc has a new ending: the old fixed points no longer belong to it.
            bookends: null
            });
        });

        const updatedId = asString(updatedStory.id);
        if (updatedId) {
            await storyStore.saveStory(updatedId, updatedStory);
        }
        ctx.showToast('Story Arc (Tier 1.1) generated successfully!', 'success');
        return updatedStory;
    } catch (e) {
        // A Stop press is not a failure: leave quietly.
        if (isModelStop(e)) throw e;
        const msg = extractErrorMessage(e);
        console.error('[generateStoryArc] Story Arc generation failed:', e);
        ctx.showToast(`Story Arc generation failed: ${msg}`, 'error');
        if (!isAutopilot) {
            if (ctx.notifyAlert) ctx.notifyAlert(`Story Arc generation failed: ${msg}`);
            else if (typeof window !== 'undefined' && typeof window.alert === 'function') {
                window.alert(`Story Arc generation failed: ${msg}`);
            }
        }
        throw e;
    } finally {
        if (!isAutopilot) ctx.setLoading(false);
    }
}
