/**
 * @module pipeline/proseDraftingStep
 * Executes the agentic scene-drafting loop, Writing Agent escalation + review gate,
 * and scratchpad / CoT / audio-drama normalization on the accepted draft.
 */

import { DEFAULT_SERVICE_URLS, DEFAULT_TOKEN_LIMITS } from '@/config';
import { isAudioDramaScriptText, normalizeAudioDramaScript } from '@/domain/audio';
import { buildUpcomingBoundaryGuardInfo } from '@/domain/continuity';
import { projectStoryBeforeCoord } from '@/domain/lifecycle/temporalProjection';
import { isSeriesStory } from '@/domain/series';
import { storyNarration, type SceneWordTarget } from '@/domain/story';
import { parseWritingOutput, stripLeadingSceneHeader, validateStructuralOutput } from '@/domain/validation';
import { AUDIO_DRAMA_SYNTAX_CONTRACT_CARD, PROMPTS, stripNarrativeLensSchemaLine } from '@/prompts';
import { callAgenticLoop, resolveRole, WRITING_PROGRESS } from '@/services/llm';
import { CLI_BRIDGE_DEFAULT_URLS, isLocalProvider, type SlopConfig, type Story } from '@/types';
import { extractTag, safeJsonStringify } from '@/utils';
import { asArray, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { DIRECTIVE_REVIEW_OUTPUT_FORMAT_SCHEMA } from './directiveReview';
import { runAgentWithEscalation } from './escalation';
import { searchCanonForTool } from './sceneMemoryAssembly';
import { auditTextAgainstContract } from './seriesPipeline';

export async function runSceneDraftingStep(args: {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    scene: Record<string, unknown>;
    sequenceData: Record<string, unknown>;
    seq: number;
    s: number;
    autoP: boolean;
    previousScene: Record<string, unknown> | null;
    previousSceneProseText: string | null;
    activeCast: Array<Record<string, unknown>>;
    existingProseText: string;
    existingCritique: string;
    forceFullRewrite: boolean;
    slopConfig: SlopConfig;
    bannedPhrases: string[];
    enableNarrativeLenses: boolean;
    isAudioDramaStory: boolean;
    sceneTarget: SceneWordTarget;
    finalWritingSystemPrompt: string;
    rollingDialogueStats: Array<{ id: string; wordCount: number; dialogueWords: number; density: number }>;
    nextScene?: Record<string, unknown> | null;
    recentSceneTexts?: string[];
    customBannedPhrases?: string[];
    ignoreWords?: string[];
    dialogueProfile?: import('./proseDialoguePacing').SceneDialogueProfile;
    verifyViaToolHints?: string[];
    getProseContext: (overrides?: {
        suppressPriorDraftContext?: boolean;
        recentReviewNotes?: string;
    }) => string;
}): Promise<{
    finalProseText: string;
    rawDraft: string;
    /** What the checks still object to in a text that Autopilot kept. Empty when there is nothing. */
    openCritique: string;
}> {
    const {
        ctx,
        storyToUse,
        scene,
        sequenceData,
        seq,
        s,
        autoP,
        previousScene,
        previousSceneProseText,
        activeCast,
        existingProseText,
        existingCritique,
        forceFullRewrite,
        slopConfig,
        bannedPhrases,
        enableNarrativeLenses,
        isAudioDramaStory,
        sceneTarget,
        finalWritingSystemPrompt,
        rollingDialogueStats,
        nextScene = null,
        recentSceneTexts = [],
        customBannedPhrases = [],
        ignoreWords = [],
        dialogueProfile,
        verifyViaToolHints = [],
        getProseContext
    } = args;
    const activeRole = resolveRole('prose', 'Writing Agent');
    const effectiveConfig = ctx.getEffectiveModelConfig(activeRole);
    const targetProvider = effectiveConfig.provider;
    const modelToUse = effectiveConfig.model;

    const creds = ctx.getApiCredentials?.() || {};
    let effectiveApiKey = '';
    let effectiveBaseUrl = '';
    if (targetProvider === 'gemini') effectiveApiKey = creds.apiKey || '';
    else if (targetProvider === 'openrouter') effectiveApiKey = creds.openRouterKey || '';
    else if (targetProvider === 'nanogpt') effectiveApiKey = creds.nanoGptKey || '';
    else if (targetProvider === 'anthropic') effectiveApiKey = creds.anthropicKey || '';
    else if (targetProvider === 'koboldcpp') {
        effectiveBaseUrl = creds.koboldUrl || DEFAULT_SERVICE_URLS.koboldcpp;
    } else if (targetProvider === 'basalt') {
        effectiveBaseUrl = creds.basaltUrl || DEFAULT_SERVICE_URLS.basalt;
    } else if (targetProvider === 'codex') {
        effectiveBaseUrl = creds.codexUrl || CLI_BRIDGE_DEFAULT_URLS.codex;
    } else if (targetProvider === 'claude') {
        effectiveBaseUrl = creds.claudeUrl || CLI_BRIDGE_DEFAULT_URLS.claude;
    }

    const { pov } = storyNarration(storyToUse.style);
    const povMode: 'first' | 'close_third' | 'omniscient' = /\bfirst\b/i.test(pov)
        ? 'first'
        : /omniscient/i.test(pov)
          ? 'omniscient'
          : 'close_third';
    const povName = asString(scene.pov_character) || asString(activeCast[0]?.name);

    const currentCoord = `${Number(sequenceData?.number || seq + 1)}.${s + 1}`;
    const projectedToolStory = projectStoryBeforeCoord(
        storyToUse as Record<string, unknown>,
        currentCoord,
        { mode: 'prose' }
    ) as PipelineStory;

    const toolContext = {
        story: projectedToolStory as Partial<Story> & Record<string, unknown>,
        writing_mode: asString(storyToUse.writing_mode),
        currentScene: scene,
        nextScene: nextScene || undefined,
        previousScene: previousScene || undefined,
        previousSceneProseText: previousSceneProseText || undefined,
        activeCast,
        currentSceneProseText: forceFullRewrite ? '' : existingProseText,
        currentSceneCritique: forceFullRewrite ? '' : existingCritique,
        sequenceData,
        sceneNumber: s + 1,
        currentCoord,
        forceFullRewrite,
        povMode,
        povName,
        recentSceneTexts,
        targetWordCount: sceneTarget.targetWords,
        dialogueProfile,
        slopConfig,
        bannedPhrases,
        customBannedPhrases,
        ignoreWords,
        verifyViaToolHints,
        semanticLoreSearch: async (query: string, topK = 4) => {
            const hits = await searchCanonForTool(ctx, projectedToolStory, query, topK, {
                targetCoord: currentCoord,
                strictBefore: true
            });
            return hits.map((h) => ({
                title: h.topic || 'World Note',
                content: h.detail,
                category: h.authority
            }));
        }
    };

    let initialAgenticOutput = '';
    let finalProseText: string;
    let rawDraft = '';

    try {
        ctx.setLoadingStep(WRITING_PROGRESS);
        const agenticResult = await callAgenticLoop({
            provider: targetProvider,
            model: modelToUse,
            apiKey: effectiveApiKey,
            baseUrl: effectiveBaseUrl,
            prompt: `${getProseContext()}
${
    isAudioDramaStory
        ? `${AUDIO_DRAMA_SYNTAX_CONTRACT_CARD}\n\nWrite the audio drama script now inside <draft_prose>...</draft_prose> (for an automatic craft check) or directly inside <prose_text>...</prose_text>.`
        : 'Write the scene now inside <draft_prose>...</draft_prose> (for an automatic craft check) or directly inside <prose_text>...</prose_text>.'
}`,
            systemPrompt: finalWritingSystemPrompt,
            context: toolContext,
            maxTurns: 6,
            options: {
                isWritingAgent: true,
                agentType: 'writing',
                isAudioDrama: isAudioDramaStory,
                writing_mode: asString(storyToUse.writing_mode),
                logName: 'Writing Agent',
                modelRole: activeRole,
                onPromptLog: ctx.setPromptLog as
                    | ((updater: (prev: Record<string, unknown>[]) => Record<string, unknown>[]) => void)
                    | undefined,
                max_tokens:
                    targetProvider === 'openrouter'
                        ? creds.openRouterMaxTokens || DEFAULT_TOKEN_LIMITS.openRouterMaxTokens
                        : isLocalProvider(targetProvider)
                          ? 32768
                          : 16384,
                temperature:
                    targetProvider === 'gemini' ? 0.8 : targetProvider === 'openrouter' ? 0.85 : 0.75
            },
            onProgress: (msg) => ctx.setLoadingStep(msg)
        });

        if (agenticResult && agenticResult.prose && agenticResult.prose.length > 100) {
            rawDraft = agenticResult.prose;
            initialAgenticOutput = `<prose_text>\n${agenticResult.prose}\n</prose_text>`;
        }
    } catch (agenticErr) {
        console.warn(
            '[writeSceneProse] callAgenticLoop issue, falling back to direct runAgentWithEscalation:',
            agenticErr
        );
    }

    const proseResult = await runAgentWithEscalation<{ prose?: unknown }>(ctx, {
        tierName: 'Writing Agent',
        isAutopilot: autoP,
        initialGenOutput: initialAgenticOutput,
        surgicalContextFn: () => getProseContext(),
        // Series only: prose in the final sequences must respect the ending contract.
        gateFn:
            isSeriesStory(storyToUse) &&
            seq >= asArray(storyToUse.sequences).length - 2
                ? (genOutput) =>
                      auditTextAgainstContract(
                          ctx,
                          ctx.getStory() || storyToUse,
                          extractTag(genOutput, 'prose_text') || genOutput,
                          'prose'
                      )
                : null,
        context: {
            ...scene,
            rollingDialogueStats,
            writing_mode: storyToUse.writing_mode,
            existingProseText: forceFullRewrite ? '' : existingProseText,
            existingCritique: forceFullRewrite ? '' : existingCritique,
            forceFullRewrite,
            story: storyToUse,
            slopConfig,
            bannedPhrases
        },
        generatorPromptFn: () => `${getProseContext()}
${
    isAudioDramaStory
        ? `${AUDIO_DRAMA_SYNTAX_CONTRACT_CARD}\n\nOutput the final audio drama script strictly inside <prose_text> and </prose_text> tags and end immediately after </prose_text>.`
        : 'Output the final scene prose strictly inside <prose_text> and </prose_text> tags and end immediately after </prose_text>.'
}`,
        systemPrompt: finalWritingSystemPrompt,
        reviewerSystemPrompt: isAudioDramaStory
            ? PROMPTS.audioDramaWritingReview
            : enableNarrativeLenses
              ? PROMPTS.writingReview
              : stripNarrativeLensSchemaLine(PROMPTS.writingReview),
        reviewerPromptFn: (genOutput) => {
            const parsedOutput = parseWritingOutput(genOutput);
            const structuralVal = validateStructuralOutput('Writing Agent', parsedOutput, {
                ...scene,
                rollingDialogueStats,
                writing_mode: asString(storyToUse.writing_mode),
                story: storyToUse as Partial<Story>,
                slopConfig,
                bannedPhrases
            });
            const advisoryWarningsBlock =
                structuralVal.warnings && structuralVal.warnings.length > 0
                    ? `
<advisory_stylistic_observations>
The automated structural analyzer noted the following stylistic observations:
${structuralVal.warnings.map((w) => `- ${w}`).join('\n')}
Evaluate whether the scene's dramatic velocity, tension, or isolation justifies these choices, or if they should be flagged as issues for surgical revision.
</advisory_stylistic_observations>
`
                    : '';
            const pacingNotice = `
<scene_pacing_context>
Target Length: approximately ${sceneTarget.targetWords.toLocaleString()} words (range: ${sceneTarget.minWords.toLocaleString()}–${sceneTarget.maxWords.toLocaleString()} words).
Pacing Register: ${sceneTarget.register.name} — ${sceneTarget.register.directive}
Reviewer Directive: Evaluate narrative pacing relative to this target and register. Do NOT penalize a scene for being concise if the register is TIGHT or LEAN, nor for being expansive if the register is RICH or EXPANSIVE.
</scene_pacing_context>`;

            const boundaryInfo = buildUpcomingBoundaryGuardInfo({
                storyToUse: storyToUse as Record<string, unknown>,
                seq,
                s,
                scene,
                sequenceData
            });
            const nextSceneBoundaryBlock = boundaryInfo.auditSummary
                ? `<next_scene_boundary>\n${boundaryInfo.auditSummary}\n</next_scene_boundary>`
                : '';

            return `${getProseContext()}

${nextSceneBoundaryBlock}

${DIRECTIVE_REVIEW_OUTPUT_FORMAT_SCHEMA}

${pacingNotice}

${advisoryWarningsBlock}

<generated_prose>
${genOutput}
</generated_prose>

BEGIN PROSE CRITIQUE REVIEW`;
        },
        parserFn: (text) => parseWritingOutput(text) as unknown as { prose?: unknown },
        modelSize: 'prose',
        spawningContext: `Sequence ${seq + 1} Scene ${s + 1} Full Scene Prose Writing`,
        activeActNum: Number(sequenceData.parent_act || 1),
        activeChapNum: seq,
        activeSceneNum: s + 1
    });

    const parsedRawProse = proseResult.parsedData?.prose || proseResult.genOutput;
    const parsedProseOut = parseWritingOutput(
        typeof parsedRawProse === 'string' ? parsedRawProse : safeJsonStringify(parsedRawProse)
    );
    finalProseText = parsedProseOut.prose || '';
    if (!rawDraft) {
        rawDraft = typeof parsedRawProse === 'string' ? parsedRawProse : safeJsonStringify(parsedRawProse);
    }

    if (finalProseText) {
        const isDramaProseCleanup = isAudioDramaStory || isAudioDramaScriptText(finalProseText);
        finalProseText = finalProseText
            .replace(/<｜.*?｜>/g, '')
            .replace(/<\|.*?\|>/g, '')
            .replace(
                isDramaProseCleanup
                    ? /<(?!\/?(?:whisper|emphasis|stress|soft|fast|slow|forceful)\b)\/?[a-z0-9_-]+>/gi
                    : /<\/?[a-z0-9_-]+>/gi,
                ''
            )
            .replace(/▁|｜/g, '')
            .trim();

        const rawLines = finalProseText.split('\n');
        const cleanLines: string[] = [];
        let insideScratchpad = false;
        for (const line of rawLines) {
            const tr = line.trim();
            if (
                tr.startsWith('The user wants') ||
                tr.includes('wants me to revise') ||
                tr.startsWith('The current beat choreography:') ||
                tr.startsWith('Choreography:') ||
                tr.startsWith('Choreography details:') ||
                tr.startsWith('Previous beat summary:') ||
                tr.startsWith('So I need to') ||
                tr.startsWith('Let me draft') ||
                tr.startsWith('The draft is') ||
                tr.startsWith('Let me revise') ||
                tr.startsWith('Given the genre') ||
                tr.startsWith('Actually wait') ||
                tr.startsWith('I need to check') ||
                tr.includes('Let me examine') ||
                tr.includes('Let me think') ||
                tr.includes('Let me parse') ||
                tr.includes('Actually in the choreography') ||
                tr.startsWith('Key requirements:') ||
                tr.startsWith('Posture continuity:') ||
                tr.startsWith('Vocal cadence:') ||
                tr.includes('Avoid banned patterns') ||
                tr.includes('Let me write') ||
                /\*\*(?:Start|Pivot|End):\*\*/i.test(tr) ||
                /^(?:Start|Pivot|End|Tactic|Action|Reaction|Senses|Length|Careful about|Present tense|Need at least|Avoid|Also continuity|So sequence):/i.test(
                    tr
                )
            ) {
                insideScratchpad = true;
                continue;
            }
            if (insideScratchpad) {
                if (tr === '---') {
                    insideScratchpad = false;
                    continue;
                }
                if (
                    tr.startsWith('-') ||
                    tr.startsWith('*') ||
                    /^(?:\d+\.)/.test(tr) ||
                    tr.includes(':') ||
                    tr.startsWith('Present tense') ||
                    tr.startsWith('Avoid') ||
                    tr.length === 0
                ) {
                    continue;
                }
                insideScratchpad = false;
            }
            cleanLines.push(line);
        }
        finalProseText = cleanLines.join('\n').trim();

        const coTMatch = finalProseText.search(
            /\n\s*---\s*\n\s*(?:Wait|Let me|I need to|Actually|Overall|Note:)/i
        );
        if (coTMatch !== -1) {
            finalProseText = finalProseText.substring(0, coTMatch).trim();
        }

        if (isAudioDramaStory || isAudioDramaScriptText(finalProseText)) {
            finalProseText = normalizeAudioDramaScript(finalProseText);
        } else {
            finalProseText = stripLeadingSceneHeader(finalProseText, asString(scene.title));
        }
        if (rawDraft && (isAudioDramaStory || isAudioDramaScriptText(rawDraft))) {
            rawDraft = normalizeAudioDramaScript(rawDraft);
        }
    }
    return { finalProseText, rawDraft, openCritique: proseResult.failed ? proseResult.critique || '' : '' };
}
