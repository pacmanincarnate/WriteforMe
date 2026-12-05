/**
 * @module services/images/openai
 * OpenAI GPT Image generation (`POST /v1/images/generations`, or `/v1/images/edits` when
 * character portraits go along as references).
 */

import { CLOUD_API_URLS, DEFAULT_IMAGE_MODELS } from '@/config';
import { fetchWithTimeout } from '@/services/http';
import { referenceBlob, withReferenceNote, type ImageReference } from './references';

/** GPT Image can take a couple of minutes at high quality. */
const OPENAI_IMAGE_TIMEOUT_MS = 180000;

interface OpenAiImageResponse {
    data?: Array<{ b64_json?: string | null }>;
    output_format?: string;
    usage?: { input_tokens?: number; output_tokens?: number };
}

/** Maps an app aspect ratio ("3:4", "16:9") onto the three sizes every GPT Image model accepts. */
export function openAiImageSize(aspectRatio: string): string {
    const [w, h] = (aspectRatio || '').split(':').map(Number);
    if (!w || !h || w === h) return '1024x1024';
    return w > h ? '1536x1024' : '1024x1536';
}

function openAiErrorMessage(status: number, errText: string): string {
    try {
        const parsed = JSON.parse(errText) as { error?: { message?: string } };
        if (parsed.error?.message) return `OpenAI Image API failed: ${parsed.error.message}`;
    } catch {
        // Keep the raw text when the body is not JSON
    }
    return `OpenAI Image API failed: ${status} - ${errText}`;
}

/** The edits request: the same picture asked for, with the portraits attached as files. */
function referenceRequest(
    prompt: string,
    size: string,
    model: string,
    apiKey: string,
    references: ReadonlyArray<ImageReference>
): RequestInit | null {
    const form = new FormData();
    let attached = 0;
    references.forEach((reference) => {
        const blob = referenceBlob(reference.dataUrl);
        if (!blob) return;
        attached += 1;
        form.append('image[]', blob, `reference-${attached}.${blob.type.split('/')[1]}`);
    });
    if (attached === 0) return null;
    form.append('model', model);
    form.append('prompt', withReferenceNote(prompt, references));
    form.append('n', '1');
    form.append('size', size);
    form.append('output_format', 'jpeg');
    // No Content-Type: the browser writes the multipart boundary itself.
    return { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form };
}

/**
 * Generates one image with a GPT Image model and returns it as a data URL. With references it
 * asks the edits endpoint first; a model that will not take them gets the plain request.
 */
export async function generateOpenAiImage(
    prompt: string,
    aspectRatio: string,
    model: string | undefined,
    apiKey: string,
    onUsage?: (usage: { model: string; promptTokens?: number; responseTokens?: number }) => void,
    references: ReadonlyArray<ImageReference> = []
): Promise<string> {
    const usedModel = (model || '').trim() || DEFAULT_IMAGE_MODELS.openai;
    const size = openAiImageSize(aspectRatio);
    const withReferences = referenceRequest(prompt, size, usedModel, apiKey, references);
    let response = withReferences
        ? await fetchWithTimeout(CLOUD_API_URLS.openAiImageEdits, withReferences, OPENAI_IMAGE_TIMEOUT_MS)
        : null;
    if (response && (response.status === 400 || response.status === 404)) {
        console.warn(`OpenAI would not take reference images: ${await response.text()}`);
        response = null;
    }
    response ??= await fetchWithTimeout(
        CLOUD_API_URLS.openAiImages,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
            body: JSON.stringify({
                model: usedModel,
                prompt,
                n: 1,
                size,
                // JPEG keeps stored covers and scene art a fraction of the default PNG size.
                output_format: 'jpeg'
            })
        },
        OPENAI_IMAGE_TIMEOUT_MS
    );

    if (!response.ok) {
        throw new Error(openAiErrorMessage(response.status, await response.text()));
    }

    const data = (await response.json()) as OpenAiImageResponse;
    onUsage?.({
        model: usedModel,
        promptTokens: data.usage?.input_tokens,
        responseTokens: data.usage?.output_tokens
    });
    const b64 = (data.data?.[0]?.b64_json || '').trim();
    if (!b64) {
        throw new Error(`No image returned from OpenAI. Response: ${JSON.stringify(data)}`);
    }
    return `data:image/${data.output_format || 'jpeg'};base64,${b64}`;
}
