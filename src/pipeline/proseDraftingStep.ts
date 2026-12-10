/**
 * @module pipeline/proseDraftingStep
 * Executes the agentic scene-drafting loop, Writing Agent escalation + review gate,
 * and scratchpad / CoT / audio-drama normalization on the accepted draft.
 */

import { DEFAULT_SERVICE_URLS, DEFAULT_TOKEN_LIMITS } from '@/config';
import { isAudioDramaScriptText, normalizeAudioDramaScript } from '@/domain/audio';
import { isSeriesStory } from '@/domain/series';
import { type SceneWordTarget } from '@/domain/story';
import { parseWritingOutput, validateStructuralOutput } from '@/domain/validation';
import { AUDIO_DRAMA_SYNTAX_CONTRACT_CARD, PROMPTS, stripNarrativeLensSchemaLine } from '@/prompts';
import { callAgenticLoop, resolveRole } from '@/services/llm';
import { CLI_BRIDGE_DEFAULT_URLS, isLocalProvider, type SlopConfig, type Story } from '@/types';
import { extractTag, safeJsonStringify } from '@/utils';
import { asArray, asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { DIRECTIVE_REVIEW_OUTPUT_FORMAT_SCHEMA } from './directiveReview';
import { runAgentWithEscalation } from './escalation';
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
    lengthMandateBlock: string;
    finalWritingSystemPrompt: string;
    rollingDialogueStats: Array<{ id: string; wordCount: number; dialogueWords: number; density: number }>;
    targetPacingMode: string | null;
    getProseContext: () => string;
}): Promise<{
    finalProseText: string;
    rawDraft: string;
    characterStateUpdates: Array<Record<string, unknown>>;
    sceneExitHook: string;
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
        lengthMandateBlock,
        finalWritingSystemPrompt,
        rollingDialogueStats,
        targetPacingMode,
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
    } else if (targetProvider === 'codex') {
        effectiveBaseUrl = creds.codexUrl || CLI_BRIDGE_DEFAULT_URLS.codex;
    } else if (targetProvider === 'claude') {
        effectiveBaseUrl = creds.claudeUrl || CLI_BRIDGE_DEFAULT_URLS.claude;
    }

    const toolContext = {
        story: storyToUse as Partial<Story> & Record<string, unknown>,
        writing_mode: asString(storyToUse.writing_mode),
        currentScene: scene,
        previousScene: previousScene || undefined,
        previousSceneProseText: previousSceneProseText || undefined,
        activeCast,
        currentSceneProseText: forceFullRewrite ? '' : existingProseText,
        currentSceneCritique: forceFullRewrite ? '' : existingCritique,
        sequenceData,
        sceneNumber: s + 1,
        currentCoord: `${Number(sequenceData?.number || seq + 1)}.${s + 1}`,
        forceFullRewrite,
        slopConfig,
        bannedPhrases
    };

    let initialAgenticOutput = '';
    let characterStateUpdates: Array<Record<string, unknown>> = [];
    let sceneExitHook = '';
    let finalProseText: string;
    let rawDraft = '';

    try {
        ctx.setLoadingStep(`Agentic Writer: Crafting scene prose via ${targetProvider}...`);
        const agenticResult = await callAgenticLoop({
            provider: targetProvider,
            model: modelToUse,
            apiKey: effectiveApiKey,
            baseUrl: effectiveBaseUrl,
            prompt: `${getProseContext()}

<output_format_description>
${
    isAudioDramaStory
        ? `ACOUSTIC SCRIPT CADENCE RULE: Write spoken clauses in breath-unit syntax (8–15 words per clause, with 1–4+ sentences per character turn as dramatic stakes require) to fulfill the full TARGET LENGTH following the formatting contract below.\n${AUDIO_DRAMA_SYNTAX_CONTRACT_CARD}`
        : 'SYNTACTIC CADENCE RULE: Write in flowing, varied, and musical sentences. Blend actions, sensory observations, and dialogue into rhythmic compound sentences, avoiding staccato fragment chains.'
}
${lengthMandateBlock}
AGENTIC TOOLS: Inspect character states, query world lore, query the historical archivist (query_archivist), roll the narrative oracle for lateral micro-frictions (roll_narrative_oracle), or verify previous scene exit state as needed. When satisfied with the scene draft, evaluate it against anti-patterns and call commit_scene_prose with final_prose, character_state_updates, and scene_exit_hook (or enclose output inside <prose_text>...</prose_text>).
</output_format_description>

${isAudioDramaStory ? 'Begin writing current scene audio drama script.' : 'Begin writing current scene prose.'}
`,
            systemPrompt: finalWritingSystemPrompt,
            context: toolContext,
            maxTurns: 5,
            options: {
                isWritingAgent: true,
                agentType: 'writing',
                isAudioDrama: isAudioDramaStory,
                writing_mode: asString(storyToUse.writing_mode),
                logName: 'Writing Agent (Agentic Loop)',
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
            characterStateUpdates = (agenticResult.characterStateUpdates || []) as Array<
                Record<string, unknown>
            >;
            sceneExitHook = agenticResult.sceneExitHook || '';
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
            targetPacingMode,
            writing_mode: storyToUse.writing_mode,
            existingProseText: forceFullRewrite ? '' : existingProseText,
            existingCritique: forceFullRewrite ? '' : existingCritique,
            forceFullRewrite,
            story: storyToUse,
            slopConfig,
            bannedPhrases
        },
        generatorPromptFn: () => `${getProseContext()}

<output_format_description>
${
    isAudioDramaStory
        ? `ACOUSTIC SCRIPT CADENCE RULE: Write spoken clauses in breath-unit syntax (8–15 words per clause, with 1–4+ sentences per character turn as dramatic stakes require) to fulfill the full TARGET LENGTH following the formatting contract below.\n${AUDIO_DRAMA_SYNTAX_CONTRACT_CARD}`
        : 'SYNTACTIC CADENCE RULE: Write in flowing, varied, and musical sentences. Blend actions, sensory observations, and dialogue into rhythmic compound sentences, avoiding staccato fragment chains.'
}
${lengthMandateBlock}

FORMATTING DIRECTIVE: Output the final ${isAudioDramaStory ? 'formatted audio drama script' : 'narrative prose'} enclosed strictly within <prose_text> and </prose_text> tags. Output only the ${isAudioDramaStory ? 'script lines' : 'story paragraphs'} within the tags. End your response immediately after the final </prose_text> tag.
</output_format_description>

${isAudioDramaStory ? 'Begin writing current scene audio drama script.' : 'Begin writing current scene prose.'}
`,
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
                targetPacingMode: targetPacingMode || undefined,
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

            return `${getProseContext()}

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

        let startIdx = 0;
        const lines = finalProseText.split('\n');
        while (startIdx < lines.length) {
            const trimmedLine = lines[startIdx].trim();
            if (trimmedLine.startsWith('#') || trimmedLine === '') startIdx++;
            else break;
        }
        finalProseText = lines.slice(startIdx).join('\n').replace(/^---\s*/, '').trim();

        if (isAudioDramaStory || isAudioDramaScriptText(finalProseText)) {
            finalProseText = normalizeAudioDramaScript(finalProseText);
        }
        if (rawDraft && (isAudioDramaStory || isAudioDramaScriptText(rawDraft))) {
            rawDraft = normalizeAudioDramaScript(rawDraft);
        }
    }
    return { finalProseText, rawDraft, characterStateUpdates, sceneExitHook };
}
