/**
 * @module services/images/imageProviders
 * Multi-provider image generation dispatcher (ComfyUI, Gemini Imagen / generateContent, OpenRouter, OpenAI).
 */

import { APP_HTTP_HEADERS, CLOUD_API_URLS, DEFAULT_IMAGE_MODELS } from '@/config';
import { fetchWithTimeout } from '@/services/http';
import { withCloudActivity } from '@/services/vram';
import { generateComfyImage, type ComfyGenerationOptions } from './comfyui';
import { generateOpenAiImage } from './openai';
import { referenceParts, withReferenceNote, type ImageReference } from './references';

export type ImageProviderName = 'comfyui' | 'gemini' | 'openrouter' | 'openai' | string;

export interface ImageGenerationConfig {
    provider: ImageProviderName;
    model?: string;
    apiKey?: string;
    fallbackGeminiKey?: string;
    fallbackOpenRouterKey?: string;
    onModelMigrated?: (nextModel: string) => void;
    comfy?: ComfyGenerationOptions;
    /** Character portraits to keep faces consistent. Sent only where the provider takes pictures. */
    references?: ReadonlyArray<ImageReference>;
    /** Told what the provider says the image used, when it says. Not called for ComfyUI. */
    onUsage?: (usage: ImageUsage) => void;
}

/** What a cloud provider reported for one generated image. */
export interface ImageUsage {
    /** The model the request went to, after defaults and migrations. */
    model: string;
    promptTokens?: number | null;
    responseTokens?: number | null;
    /** Dollars the provider says it charged (OpenRouter). */
    reportedCost?: number | null;
}

interface GeminiImageApiResponse {
    predictions?: Array<{
        bytesBase64Encoded?: string;
        imageBytes?: string;
        mimeType?: string;
        image?: { imageBytes?: string; mimeType?: string };
    }>;
    generatedImages?: Array<{
        image?: { imageBytes?: string; mimeType?: string };
    }>;
    candidates?: Array<{
        content?: {
            parts?: Array<{
                inlineData?: { data?: string; mimeType?: string };
            }>;
        };
    }>;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

interface OpenRouterImageDataItem {
    b64_json?: string | null;
    url?: string | null;
    media_type?: string | null;
    mime_type?: string | null;
}

interface OpenRouterImageResponse {
    data?: OpenRouterImageDataItem[];
    choices?: Array<{
        message?: {
            images?: Array<{
                image_url?: { url?: string };
                url?: string;
            }>;
        };
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number | null };
}

function detectBase64ImageMimeType(b64: string): string {
    const trimmed = b64.trim();
    if (trimmed.startsWith('/9j/')) return 'image/jpeg';
    if (trimmed.startsWith('iVBORw0KGgo')) return 'image/png';
    if (trimmed.startsWith('UklGR')) return 'image/webp';
    if (trimmed.startsWith('R0lGOD')) return 'image/gif';
    if (trimmed.startsWith('PHN2Zy') || trimmed.startsWith('PD94bW')) return 'image/svg+xml';
    return 'image/png';
}

async function fetchImageUrlAsDataUrl(imgUrl: string): Promise<string> {
    if (imgUrl.startsWith('data:')) {
        return imgUrl;
    }

    const imgResponse = await fetchWithTimeout(imgUrl, {}, 30000);
    if (!imgResponse.ok) {
        throw new Error(
            `Failed to fetch image from URL returned by OpenRouter: ${imgResponse.statusText}`
        );
    }
    const blob = await imgResponse.blob();
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
            if (typeof reader.result === 'string') {
                resolve(reader.result);
            } else {
                reject(new Error('OpenRouter: failed to convert image blob to data URL'));
            }
        };
        reader.onerror = () => reject(reader.error || new Error('OpenRouter: FileReader error'));
        reader.readAsDataURL(blob);
    });
}

async function extractOpenRouterImageDataUrl(
    data: OpenRouterImageResponse,
    model: string,
    onUsage: ImageGenerationConfig['onUsage']
): Promise<string> {
    onUsage?.({
        model,
        promptTokens: data.usage?.prompt_tokens,
        responseTokens: data.usage?.completion_tokens,
        reportedCost: data.usage?.cost
    });
    const item = data.data?.[0];
    if (item) {
        const b64 = typeof item.b64_json === 'string' ? item.b64_json.trim() : '';
        if (b64) {
            if (b64.startsWith('data:')) {
                return b64;
            }
            const mimeType =
                (item.media_type || item.mime_type || '').trim() || detectBase64ImageMimeType(b64);
            return `data:${mimeType};base64,${b64}`;
        }
        const itemUrl = typeof item.url === 'string' ? item.url.trim() : '';
        if (itemUrl) {
            return fetchImageUrlAsDataUrl(itemUrl);
        }
    }

    const imgObj = data.choices?.[0]?.message?.images?.[0];
    const imgUrl = imgObj?.image_url?.url || imgObj?.url;
    if (imgUrl) {
        return fetchImageUrlAsDataUrl(imgUrl);
    }

    throw new Error(`No image returned from OpenRouter. Response: ${JSON.stringify(data)}`);
}

function extractGeminiErrorMessage(status: number, errText: string): string {
    let errMsg = `Gemini Image API failed: ${status} - ${errText}`;
    try {
        const parsed = JSON.parse(errText) as { error?: { message?: string } };
        if (parsed.error?.message) errMsg = `Gemini Image API failed: ${parsed.error.message}`;
    } catch {
        // Retain raw error text when response body is not JSON
    }
    return errMsg;
}

/** The text-provider key an image provider may borrow. OpenAI has no text provider here, so it borrows none. */
function fallbackKeyFor(prov: ImageProviderName, config: ImageGenerationConfig): string | undefined {
    if (prov === 'gemini') return config.fallbackGeminiKey;
    if (prov === 'openrouter') return config.fallbackOpenRouterKey;
    return undefined;
}

/** Dispatches an image generation prompt to the configured provider and returns a data URL. */
export async function generateImage(
    prompt: string,
    aspectRatio = '1:1',
    config: ImageGenerationConfig
): Promise<string> {
    const prov = config.provider;
    const model = config.model;
    const key = config.apiKey || fallbackKeyFor(prov, config);
    const references = (config.references || []).filter((reference) => referenceParts(reference.dataUrl));

    if (prov === 'comfyui') {
        const comfyOpts: ComfyGenerationOptions = config.comfy || { unet: '', clip: '', vae: '' };
        return generateComfyImage(prompt, aspectRatio, comfyOpts);
    }

    if (prov === 'openai') {
        if (!key) {
            throw new Error('OpenAI image generation needs an OpenAI API key. Add one in Settings.');
        }
        return withCloudActivity(() => generateOpenAiImage(prompt, aspectRatio, model, key, config.onUsage, references));
    }

    if (!key) {
        throw new Error(`API key for provider "${prov}" is not configured. Please check your settings.`);
    }

    if (prov === 'gemini') {
        return withCloudActivity(async () => {
        let cleanModel = (model || DEFAULT_IMAGE_MODELS.gemini)
            .trim()
            .replace(/:(predict|generateImages|generateContent)$/, '');
        if (cleanModel === 'imagen-3.0-generate-002') {
            cleanModel = DEFAULT_IMAGE_MODELS.gemini;
            config.onModelMigrated?.(DEFAULT_IMAGE_MODELS.gemini);
        }
        const isLegacyImagen = cleanModel.startsWith('imagen-');

        if (isLegacyImagen) {
            const url = `${CLOUD_API_URLS.geminiModels}/${cleanModel}:predict?key=${encodeURIComponent(key)}`;
            const payload = {
                instances: [{ prompt }],
                parameters: { sampleCount: 1, aspectRatio, outputMimeType: 'image/jpeg' }
            };
            const response = await fetchWithTimeout(
                url,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
                    body: JSON.stringify(payload)
                },
                60000
            );

            if (!response.ok) {
                const errText = await response.text();
                throw new Error(extractGeminiErrorMessage(response.status, errText));
            }

            const data = (await response.json()) as GeminiImageApiResponse;
            // Imagen bills per image and reports no usage.
            config.onUsage?.({ model: cleanModel });
            const b64 =
                data.predictions?.[0]?.bytesBase64Encoded ||
                data.predictions?.[0]?.image?.imageBytes ||
                data.predictions?.[0]?.imageBytes ||
                data.generatedImages?.[0]?.image?.imageBytes;
            if (!b64) {
                throw new Error(`No image returned from Gemini API. Response: ${JSON.stringify(data)}`);
            }
            const mimeType =
                data.predictions?.[0]?.mimeType ||
                data.generatedImages?.[0]?.image?.mimeType ||
                'image/jpeg';
            return `data:${mimeType};base64,${b64}`;
        }

        const url = `${CLOUD_API_URLS.geminiModels}/${cleanModel}:generateContent?key=${encodeURIComponent(key)}`;
        const promptWithAspect =
            aspectRatio && !prompt.toLowerCase().includes('aspect ratio')
                ? `${prompt} (Aspect ratio: ${aspectRatio})`
                : prompt;
        const payload = {
            contents: [
                {
                    parts: [
                        { text: withReferenceNote(promptWithAspect, references) },
                        ...references.map((reference) => {
                            const parts = referenceParts(reference.dataUrl)!;
                            return { inlineData: { mimeType: parts.mimeType, data: parts.base64 } };
                        })
                    ]
                }
            ],
            generationConfig: { responseModalities: ['IMAGE'] }
        };

        const response = await fetchWithTimeout(
            url,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
                body: JSON.stringify(payload)
            },
            60000
        );

        if (!response.ok) {
            const errText = await response.text();
            throw new Error(extractGeminiErrorMessage(response.status, errText));
        }

        const data = (await response.json()) as GeminiImageApiResponse;
        config.onUsage?.({
            model: cleanModel,
            promptTokens: data.usageMetadata?.promptTokenCount,
            responseTokens: data.usageMetadata?.candidatesTokenCount
        });
        const imagePart = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        if (imagePart?.inlineData?.data) {
            const mimeType = imagePart.inlineData.mimeType || 'image/jpeg';
            return `data:${mimeType};base64,${imagePart.inlineData.data}`;
        }

        const b64 =
            data.predictions?.[0]?.bytesBase64Encoded ||
            data.predictions?.[0]?.image?.imageBytes ||
            data.generatedImages?.[0]?.image?.imageBytes;
        if (b64) {
            const mimeType = data.predictions?.[0]?.mimeType || 'image/jpeg';
            return `data:${mimeType};base64,${b64}`;
        }
        throw new Error(`No image returned from Gemini API. Response: ${JSON.stringify(data)}`);
        });
    }

    if (prov === 'openrouter') {
        return withCloudActivity(async () => {
        const cleanModel = (model || DEFAULT_IMAGE_MODELS.openrouter).trim();
        const cleanAspectRatio = (aspectRatio || '').trim();
        const referer =
            typeof window !== 'undefined' && window.location ? window.location.href : '';
        const headers = {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`,
            'HTTP-Referer': referer,
            'X-Title': APP_HTTP_HEADERS.title
        };

        // Pictures go in through chat. A model that will not take them gets the plain request below.
        if (references.length > 0) {
            const referenceResponse = await fetchWithTimeout(
                CLOUD_API_URLS.openRouterChat,
                {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({
                        model: cleanModel,
                        messages: [
                            {
                                role: 'user',
                                content: [
                                    { type: 'text', text: withReferenceNote(prompt, references) },
                                    ...references.map((reference) => ({
                                        type: 'image_url',
                                        image_url: { url: reference.dataUrl }
                                    }))
                                ]
                            }
                        ],
                        modalities: ['image', 'text'],
                        ...(cleanAspectRatio ? { image_config: { aspect_ratio: cleanAspectRatio } } : {})
                    })
                },
                120000
            );
            if (referenceResponse.ok) {
                const referenceData = (await referenceResponse.json()) as OpenRouterImageResponse;
                const hasImage =
                    Boolean(referenceData.data?.[0]) || Boolean(referenceData.choices?.[0]?.message?.images?.[0]);
                if (hasImage) return extractOpenRouterImageDataUrl(referenceData, cleanModel, config.onUsage);
                console.warn('OpenRouter returned no image for the request with reference images.');
            } else {
                console.warn(`OpenRouter would not take reference images: ${await referenceResponse.text()}`);
            }
        }

        const payload: Record<string, unknown> = {
            model: cleanModel,
            prompt,
            response_format: 'b64_json'
        };
        if (cleanAspectRatio) {
            payload.aspect_ratio = cleanAspectRatio;
        }

        const response = await fetchWithTimeout(
            CLOUD_API_URLS.openRouterImages,
            {
                method: 'POST',
                headers,
                body: JSON.stringify(payload)
            },
            60000
        );

        if (response.ok) {
            const data = (await response.json()) as OpenRouterImageResponse;
            return extractOpenRouterImageDataUrl(data, cleanModel, config.onUsage);
        }

        const errText = await response.text();

        if (response.status === 400 && cleanAspectRatio && /aspect_ratio/i.test(errText)) {
            const retryResponse = await fetchWithTimeout(
                CLOUD_API_URLS.openRouterImages,
                {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({
                        model: cleanModel,
                        prompt,
                        response_format: 'b64_json'
                    })
                },
                60000
            );
            if (retryResponse.ok) {
                const retryData = (await retryResponse.json()) as OpenRouterImageResponse;
                return extractOpenRouterImageDataUrl(retryData, cleanModel, config.onUsage);
            }
            const retryErrText = await retryResponse.text();
            throw new Error(`OpenRouter Image API failed: ${retryResponse.status} - ${retryErrText}`);
        }

        if ((response.status === 404 || response.status === 405) && /chat\/completions/i.test(errText)) {
            const chatResponse = await fetchWithTimeout(
                CLOUD_API_URLS.openRouterChat,
                {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({
                        model: cleanModel,
                        messages: [{ role: 'user', content: prompt }],
                        modalities: ['image']
                    })
                },
                60000
            );
            if (chatResponse.ok) {
                const chatData = (await chatResponse.json()) as OpenRouterImageResponse;
                return extractOpenRouterImageDataUrl(chatData, cleanModel, config.onUsage);
            }
            const chatErrText = await chatResponse.text();
            throw new Error(`OpenRouter Image API failed: ${chatResponse.status} - ${chatErrText}`);
        }

        throw new Error(`OpenRouter Image API failed: ${response.status} - ${errText}`);
        });
    }

    throw new Error(`Unsupported Image Provider: ${prov}`);
}
