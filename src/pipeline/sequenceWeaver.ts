/**
 * @module pipeline/sequenceWeaver
 * TIER 3.1 & 3.2: the 8-Sequence Weaver — standalone re-weave of sequences
 * onto existing acts, plus the shared sequence-generator prompt body.
 */

import { isModelStop } from '@/services/llm';
import {
    buildSequencePromptContext,
    createEmptyStoryMemory,
    type ContinuityStoryState
} from '@/domain/continuity';
import {
    normalizeSequences,
    parseSequencesXML,
    sequencePlannerBookendsBlock,
    storyBookends,
    type NormalizedSequence
} from '@/domain/story';
import { formatSeriesSequenceHints } from '@/domain/series';
import { PROMPTS } from '@/prompts';
import { storyStore } from '@/services/storage';
import type { LoreItem, Story } from '@/types';
import {
    asArray,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { bookendsWanted, clearBookends, planDestination, planSpine } from './bookendPipeline';
import { runAgentWithEscalation } from './escalation';
import { auditTextAgainstContract } from './seriesPipeline';

/** The shared Tier 3.1 sequence-generator prompt body: identical for the in-arc planner and the standalone weaver. */
export function buildSequenceGeneratorPrompt(sequenceContext: string, bookendsBlock: string): string {
    return `
${sequenceContext}

${bookendsBlock}<output_format_description>
FORMATTING DIRECTIVE: Return your sequences strictly as XML tags. Do not use YAML or markdown blocks.
CRITICAL XML RULE: Enclose the entire response in <response>...</response>.

MANDATORY ARCHITECTURE DIRECTIVE: You MUST generate EXACTLY 8 SEQUENCES across all 3 Acts:
- Act 1: Sequence 1 (Status Quo & Setup), Sequence 2 (Inciting Incident & Lock-In)
- Act 2: Sequence 3 (First Obstacles & New World), Sequence 4 (Escalation & Midpoint Reversal), Sequence 5 (Midpoint Fallout & Counter-Strategies), Sequence 6 (Tightening Net & Dark Night)
- Act 3: Sequence 7 (Climax & Decisive Confrontation), Sequence 8 (Resolution & New Equilibrium)

DO NOT stop after Sequence 1 or 2. You MUST include all 8 <sequence> blocks in your response.

COMPLETENESS & CONCISENESS DIRECTIVE: You MUST complete all 8 sequences across Acts 1, 2, and 3 in this single response without truncation. To fit all 8 sequences comfortably within output token limits, maintain high narrative density: write 1 to 2 focused, punchy sentences for EACH of the 5 required headings in <description>. Do not write multi-paragraph essays per heading. Ensure every sequence has all 5 bold headings populated concisely so all 8 sequences are generated completely.

Output Schema:
<response>
  <sequences>
    <sequence>
      <number>1</number>
      <parent_act>1</parent_act> <!-- 1, 2, or 3 -->
      <title>Sequence 1 Title</title>
      <sequence_function>Status Quo & Setup</sequence_function> <!-- From the 8-sequence framework -->
      <dramatic_question>The localized dramatic question driving this sequence.</dramatic_question>
      <starting_state>Exact starting physical location(s), characters present, and causal pickup from the previous sequence's ending_hook (or status quo baseline for Sequence 1).</starting_state>
      <description>
        - **THEMATIC & STRUCTURAL FUNCTION:** Deep thematic and emotional exploration of this sequence. Explain its role in the global value shift.
        - **DRAMATIC ARC & PACING CURVES:** Map the sequence-level narrative movement. Detail the starting state, rising action, and dramatic climax.
        - **THREAD PROGRESSION & CONVERGENCE:** Describe how active plot threads evolve and intersect within this sequence.
        - **CHARACTER & PSYCHOLOGICAL JOURNEY:** Focus on internal struggles, character tests, and shifting motivations. (ACT 2 MANDATE: At least one sequence in Act 2 must explicitly incorporate a strong counterpoint to the protagonist's core lie that challenges their worldview and adds psychological complexity).
        - **ANTICIPATED ISSUES & CRITICAL CONSTRAINTS:** Identify potential structural problems for downstream scene planners to navigate.
      </description>
      <sequence_objective>The single most important narrative goal this sequence accomplishes.</sequence_objective>
      <threads_advanced>
        <thread>T1</thread>
      </threads_advanced>
      <thread_storylines>
        <thread_storyline>
          <thread_id>T1</thread_id>
          <storyline_advancement>Detailed description of what develops, complicates, or changes for this thread during this sequence.</storyline_advancement>
          <weaving_interaction>How this thread weaves into, clashes with, or impacts the main plot or other active threads in this sequence.</weaving_interaction>
        </thread_storyline>
      </thread_storylines>
      <characters_in_focus>
        <character>Character Name</character>
      </characters_in_focus>
      <four_corner_movement>How this sequence's events test the Main Character's Safety Habit via Challenger friction, Comforter temptation, or Warning mirror</four_corner_movement>
      <sequence_climax>The specific moment of resolution or reversal for this sequence's dramatic question.</sequence_climax>
      <ending_hook>How the sequence ends — including the exact terminal location and state that propel characters directly into the next sequence's starting_state.</ending_hook>
      <next_sequence_boundary_guard>Explicitly name what upcoming plot turns, location arrivals, or first-time primary character introductions belong strictly to Sequence N+1 and MUST NOT be preempted in this sequence (or state final sequence resolution for Sequence 8).</next_sequence_boundary_guard>
    </sequence>
    <!-- Include ALL 8 <sequence> blocks (number 1 through 8) with their respective parent_act (Act 1: 1-2, Act 2: 3-6, Act 3: 7-8) -->
  </sequences>
</response>
</output_format_description>

BEGIN DEVELOPING STORY SEQUENCES
`;
}

/** The last two `<sequence>` blocks of a sequence plan: the part an ending contract governs. */
export function finalSequenceBlocks(genOutput: string): string {
    const blocks = genOutput.match(/<sequence(?:\s+[^>]*)?>[\s\S]*?<\/sequence>/gi) || [];
    return blocks.slice(-2).join('\n');
}

/** TIER 3.1 & 3.2 Standalone Sequence Weaver (re-weaves sequences onto existing Acts). */
export async function generateSequences(
    ctx: PipelineRuntimeContext,
    currentStory?: PipelineStory | null,
    isAutopilot = false
): Promise<PipelineStory | undefined> {
    const storyToUse = currentStory || ctx.getStory();
    if (asArray(storyToUse.acts).length === 0) {
        ctx.showToast('Structure the acts before weaving sequences', 'warning', {
            goTo: 'structure'
        });
        return undefined;
    }

    ctx.setLoading(true);
    ctx.setActivePipelineWork?.({
        mode: 'novel',
        phase: 3,
        elementType: 'sequence',
        title: '8-Sequence Framework',
        subStep: 'Weaving Sequences (Tier 3.1 & 3.2)',
        startedAt: Date.now()
    });
    ctx.setLoadingStep('Weaving Sequences across the novel (Tier 3.1 & 3.2)...');

    try {
        // Bookends: keep the fixed points the acts were built on, and anchor the sequences again.
        if (!bookendsWanted()) await clearBookends(ctx);
        else if (storyBookends(ctx.getStory()) || (await planDestination(ctx))) await planSpine(ctx);
        ctx.setLoadingStep('Weaving Sequences across the novel (Tier 3.1 & 3.2)...');

        const seqLoreDocs = await ctx.retrieveContext(
            `Sequence Architecture Objectives: ${asString(storyToUse.concept)} ${asString(storyToUse.core_thematic_argument)}`,
            0.6,
            null,
            asArray<LoreItem>(storyToUse.lore)
        );
        const getSequenceContext = () => {
            const liveStory = ctx.getStory() || storyToUse;
            const seriesHints = formatSeriesSequenceHints(liveStory);
            return `${buildSequencePromptContext(
                liveStory as Partial<Story> & ContinuityStoryState,
                null,
                null,
                1,
                seqLoreDocs
            )}${seriesHints ? `\n\n${seriesHints}` : ''}`;
        };

        const seqResult = await runAgentWithEscalation<{ sequences: NormalizedSequence[] }>(ctx, {
            tierName: 'Sequence Agent',
            isAutopilot,
            context: storyToUse,
            generatorPromptFn: () =>
                buildSequenceGeneratorPrompt(getSequenceContext(), sequencePlannerBookendsBlock(ctx.getStory())),
            systemPrompt: PROMPTS.sequenceAgent,
            reviewerSystemPrompt: PROMPTS.sequenceReview,
            reviewerPromptFn: (genOutput) =>
                `${getSequenceContext()}\n\n${sequencePlannerBookendsBlock(ctx.getStory())}<output_format_description>\nFORMATTING DIRECTIVE: Return your evaluation strictly as XML tags. Do not use YAML or markdown blocks.\nCRITICAL XML RULE: Enclose the entire response in <response>...</response>.\n\nOutput Schema:\n<response>\n  <critique_analysis>Analyze each sequence's dramatic question, dramatic purpose, pacing contribution, causal linkage, spatial/state alignment between Sequence N's ending_hook and Sequence N+1's starting_state, and anti-preemption boundaries (no duplicate character introductions or encroaching events). VERIFY that EXACTLY 8 sequences (Sequences 1 through 8) are present.</critique_analysis>\n  <status>PASS</status> <!-- or FAIL -->\n  <deviation_reasons>\n    <reason>Explain the exact issue and how to fix it. If fewer than 8 sequences are generated, FAIL and explicitly demand all 8 sequences.</reason>\n  </deviation_reasons>\n</response>\n</output_format_description>\n\nMANDATORY CRITERION: Count the <sequence> tags. If fewer than 8 sequences are present (e.g. only 1 or 2 sequences generated), status MUST be FAIL with deviation reason "Incomplete structure: exactly 8 sequences across Acts 1, 2, and 3 are required."\n\n<generated_sequences>\n${genOutput}\n</generated_sequences>\n\nBEGIN SEQUENCE CRITIQUE REVIEW`,
            parserFn: (text) => ({ sequences: parseSequencesXML(text) }),
            // Series only: the plan for the last sequences must respect the ending contract.
            gateFn: (genOutput) =>
                auditTextAgainstContract(ctx, ctx.getStory(), finalSequenceBlocks(genOutput), 'plan'),
            modelSize: 'dev',
            spawningContext: 'Novel Sequence Architecture',
            parentTierFailFn: async (reasons) => {
                ctx.setFeedbackLedger((prev) => ({
                    ...prev,
                    'Act Agent': reasons
                }));
            }
        });

        const nextStory = ctx.setStory((prev) => ({
            ...prev,
            sequences: normalizeSequences(seqResult.parsedData.sequences),
            scenes: {},
            beats: {},
            prose: {},
            story_so_far:
                prev.story_so_far && prev.story_so_far !== storyToUse.story_so_far
                    ? prev.story_so_far
                    : '',
            story_memory:
                prev.story_so_far && prev.story_so_far !== storyToUse.story_so_far
                    ? prev.story_memory || createEmptyStoryMemory()
                    : createEmptyStoryMemory()
        }));

        const nextId = asString(nextStory.id);
        if (nextId) {
            await storyStore.saveStory(nextId, nextStory);
        }
        ctx.showToast('All sequences woven successfully!', 'success');
        return nextStory;
    } catch (e) {
        // A Stop press is not a failure: leave quietly.
        if (isModelStop(e)) throw e;
        const msg = extractErrorMessage(e);
        console.error('Sequence generation failed:', e);
        ctx.showToast(`Sequence generation failed: ${msg}`, 'error');
        if (!isAutopilot) {
            if (ctx.notifyAlert) ctx.notifyAlert(`Sequence generation failed: ${msg}`);
            else if (typeof window !== 'undefined' && typeof window.alert === 'function') {
                window.alert(`Sequence generation failed: ${msg}`);
            }
        }
        throw e;
    } finally {
        if (!isAutopilot) ctx.setLoading(false);
    }
}
