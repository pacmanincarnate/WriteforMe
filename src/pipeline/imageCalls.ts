/**
 * @module pipeline/imageCalls
 * Generates one image and puts the call in the log beside the model calls: how long it took,
 * the tokens the provider reported and what it cost. ComfyUI runs on this machine, so its
 * images are logged with no tokens and no cost.
 */

import { generateImage, type ImageGenerationConfig, type ImageUsage } from '@/services/images';
import { costLogFields } from '@/services/llm';
import { usePipelineStore } from '@/stores';

/** The log name of every image call, and so its row in the usage summary. */
export const IMAGE_CALL_NAME = 'Image Generation';

/** The model a ComfyUI image ran on: the checkpoint's file name without its folder or extension. */
function comfyModelName(config: ImageGenerationConfig): string {
    const file = String(config.comfy?.unet || '').split(/[\\/]/).pop() || '';
    return file.replace(/\.(safetensors|gguf|ckpt|pt)$/i, '') || 'ComfyUI';
}

/** `generateImage`, with the call added to the log when it ends. */
export async function generateLoggedImage(
    prompt: string,
    aspectRatio: string,
    config: ImageGenerationConfig
): Promise<string> {
    const startedAt = performance.now();
    const provider = String(config.provider || '');
    let usage: ImageUsage | null = null;

    const log = (error: unknown): void => {
        const failed = error !== null;
        const message = error instanceof Error ? error.message : String(error || '');
        const model =
            usage?.model || (provider === 'comfyui' ? comfyModelName(config) : String(config.model || '').trim());
        const promptTokens = usage?.promptTokens ?? null;
        const responseTokens = usage?.responseTokens ?? null;
        const cost = failed
            ? { costUsd: null, costExact: false }
            : costLogFields({ provider, model, promptTokens, responseTokens, reportedCost: usage?.reportedCost });
        usePipelineStore.getState().appendPromptLog({
            id: Date.now() + Math.random(),
            timestamp: new Date().toLocaleTimeString(),
            isoTimestamp: new Date().toISOString(),
            function: IMAGE_CALL_NAME,
            isImage: true,
            category: 'image',
            status: failed ? 'error' : 'success',
            ...(failed ? { isError: true, error: message, errors: [message] } : {}),
            provider,
            modelUsed: model,
            parameters: {
                aspectRatio,
                ...(config.references?.length
                    ? { referenceImages: config.references.map((reference) => reference.name) }
                    : {})
            },
            prompt,
            durationSec: ((performance.now() - startedAt) / 1000).toFixed(2),
            promptTokens,
            responseTokens,
            tokensUsed: promptTokens === null && responseTokens === null ? null : (promptTokens || 0) + (responseTokens || 0),
            ...cost,
            validationSummary: failed ? `Image failed: ${message}` : `Image generated (${aspectRatio}).`
        });
    };

    try {
        const dataUrl = await generateImage(prompt, aspectRatio, {
            ...config,
            onUsage: (reported) => {
                usage = reported;
            }
        });
        log(null);
        return dataUrl;
    } catch (error) {
        log(error);
        throw error;
    }
}
