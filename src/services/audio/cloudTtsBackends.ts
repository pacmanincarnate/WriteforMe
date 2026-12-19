/**
 * @module services/audio/cloudTtsBackends
 * Cloud TTS backends: OpenRouter (ElevenLabs v4 with inline tag & voice auto-mapping)
 * and Gemini (Google Flash TTS Interactions endpoint with base64 audio extraction).
 */

import {
    APP_HTTP_HEADERS,
    CLOUD_API_URLS,
    DEFAULT_TTS_MODELS,
    type AudioDramaSettings
} from '@/config';
import { mapCharacterToElevenLabsVoice, mapCharacterToGeminiVoice } from '@/domain/audio';
import { fetchWithTimeout } from '@/services/http';
import { withCloudActivity } from '@/services/vram';
import { base64AudioToBlob, sanitizeAudioBlob } from './codec';
import type { TtsChunkInput } from './synthesizerTypes';

interface OpenRouterBackendParams {
    chunk: TtsChunkInput;
    signal: AbortSignal | null;
    mainOpenRouterKey: string;
    voiceDescription: string;
    speakerLabel: string;
    spokenTextOnly: string;
    spokenWordCount: number;
    effSettingsRec: Partial<AudioDramaSettings> & Record<string, unknown>;
}

interface GeminiBackendParams {
    chunk: TtsChunkInput;
    signal: AbortSignal | null;
    mainApiKey: string;
    voiceDescription: string;
    speakerLabel: string;
    spokenTextOnly: string;
    spokenWordCount: number;
    effSettingsRec: Partial<AudioDramaSettings> & Record<string, unknown>;
}

export async function synthesizeViaOpenRouterBackend({
    chunk,
    signal,
    mainOpenRouterKey,
    voiceDescription,
    speakerLabel,
    spokenTextOnly,
    spokenWordCount,
    effSettingsRec
}: OpenRouterBackendParams): Promise<string> {
    const effectiveKey = String(
        effSettingsRec.openRouterApiKey || mainOpenRouterKey || ''
    ).trim();
    if (!effectiveKey) {
        throw new Error(
            'OpenRouter API Key is missing. Please configure it in Settings under Audio Drama or Model Options.'
        );
    }

    const modelId = String(effSettingsRec.openRouterModel || 'elevenlabs/eleven-v4');
    const mappedVoice = mapCharacterToElevenLabsVoice(
        voiceDescription,
        chunk.speaker || speakerLabel
    );

    let formattedInput = spokenTextOnly;
    if (chunk.emotion) {
        const cleanEmo = chunk.emotion.trim().replace(/^[[(*]+|[\])*]+$/g, '');
        if (
            /^(whispering|whisper|sighs|sigh|laughs|laughing|gasp|gasps|shouting|crying|sobbing)$/i.test(
                cleanEmo
            )
        ) {
            formattedInput = `[${cleanEmo.toLowerCase()}] ${spokenTextOnly}`;
        }
    }

    const payload = {
        model: modelId,
        input: formattedInput,
        voice: mappedVoice,
        response_format: 'mp3'
    };

    let res: Response;
    try {
        res = await withCloudActivity(() =>
            fetchWithTimeout(
                CLOUD_API_URLS.openRouterAudioSpeech,
                {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${effectiveKey}`,
                        'Content-Type': 'application/json',
                        'HTTP-Referer': APP_HTTP_HEADERS.referer,
                        'X-Title': APP_HTTP_HEADERS.audioDramaTitle
                    },
                    body: JSON.stringify(payload),
                    ...(signal ? { signal } : {})
                },
                45000
            )
        );
    } catch (netErr) {
        if (signal?.aborted || (netErr instanceof Error && netErr.name === 'AbortError')) {
            throw netErr;
        }
        throw new Error(
            `OpenRouter network error: ${netErr instanceof Error ? netErr.message : String(netErr)}`,
            { cause: netErr }
        );
    }

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`OpenRouter TTS error (${res.status}): ${errText || res.statusText}`);
    }

    const blob = await res.blob();
    const cleanBlob = (await sanitizeAudioBlob(blob, spokenWordCount)).blob;
    return URL.createObjectURL(cleanBlob);
}

export async function synthesizeViaGeminiBackend({
    chunk,
    signal,
    mainApiKey,
    voiceDescription,
    speakerLabel,
    spokenTextOnly,
    spokenWordCount,
    effSettingsRec
}: GeminiBackendParams): Promise<string> {
    const effectiveKey = String(effSettingsRec.geminiApiKey || mainApiKey || '').trim();
    if (!effectiveKey) {
        throw new Error(
            'Gemini API Key is missing. Please configure it in Settings under Audio Drama or Model Options.'
        );
    }

    const modelId = String(effSettingsRec.geminiModel || DEFAULT_TTS_MODELS.geminiTts);
    const mappedVoice = mapCharacterToGeminiVoice(
        voiceDescription,
        chunk.speaker || speakerLabel
    );

    const payload = {
        model: modelId,
        input: [
            {
                type: 'user_input',
                content: [
                    {
                        type: 'text',
                        text: spokenTextOnly,
                        annotations: chunk.emotion
                            ? [
                                  {
                                      type: 'speech_metadata',
                                      style: chunk.emotion
                                  }
                              ]
                            : []
                    }
                ]
            }
        ],
        response_format: { type: 'audio' },
        generation_config: {
            speech_config: [{ voice: mappedVoice }]
        }
    };

    let res: Response;
    try {
        res = await withCloudActivity(() =>
            fetchWithTimeout(
                CLOUD_API_URLS.geminiInteractions,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-goog-api-key': effectiveKey
                    },
                    body: JSON.stringify(payload),
                    ...(signal ? { signal } : {})
                },
                45000
            )
        );
    } catch (netErr) {
        if (signal?.aborted || (netErr instanceof Error && netErr.name === 'AbortError')) {
            throw netErr;
        }
        throw new Error(
            `Gemini network error: ${netErr instanceof Error ? netErr.message : String(netErr)}`,
            { cause: netErr }
        );
    }

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`Gemini TTS API error (${res.status}): ${errText || res.statusText}`);
    }

    const json = (await res.json()) as {
        output_audio?: { data?: string };
        steps?: Array<{ content?: Array<{ type?: string; data?: string }> }>;
        candidates?: Array<{
            content?: { parts?: Array<{ inlineData?: { data?: string } }> };
        }>;
    };
    let b64Audio: string | null = null;

    if (json.output_audio && json.output_audio.data) {
        b64Audio = json.output_audio.data;
    } else if (Array.isArray(json.steps)) {
        for (const step of json.steps) {
            if (Array.isArray(step.content)) {
                for (const c of step.content) {
                    if (c.type === 'audio' && c.data) {
                        b64Audio = c.data;
                        break;
                    }
                }
            }
            if (b64Audio) break;
        }
    } else if (Array.isArray(json.candidates) && json.candidates[0]?.content?.parts) {
        for (const part of json.candidates[0].content.parts) {
            if (part.inlineData && part.inlineData.data) {
                b64Audio = part.inlineData.data;
                break;
            }
        }
    }

    if (!b64Audio) {
        throw new Error('Gemini TTS response did not contain expected audio payload.');
    }

    const blob = base64AudioToBlob(b64Audio, 'audio/wav');
    const cleanBlob = (await sanitizeAudioBlob(blob, spokenWordCount)).blob;
    return URL.createObjectURL(cleanBlob);
}
