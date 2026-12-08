/**
 * @module services/audio/kokoroTtsBackend
 * In-browser Kokoro neural TTS backend: lazily initializes the TTS Web Worker and
 * resolves each line from its chunk_audio/error messages with sanitization fallback.
 */

import { mapCharacterToKokoroVoice } from '@/domain/audio';
import { sanitizeAudioBlob } from './codec';
import type { TtsChunkInput } from './synthesizerTypes';
interface KokoroWindowHooks {
    StudioPipeline?: unknown;
    _ellipsisGetOrCreateTtsWorker?: () => Worker;
    _ellipsisInitTtsEngine?: () => void;
    _ellipsisKokoroModelReady?: boolean;
    _ellipsisKokoroInitializing?: boolean;
}

const getKokoroHooks = (): KokoroWindowHooks | undefined =>
    typeof window !== 'undefined' ? (window as unknown as KokoroWindowHooks) : undefined;

interface KokoroBackendParams {
    chunk: TtsChunkInput;
    kokoroWorkerRef: { current: Worker | null } | null;
    voiceDescription: string;
    speakerLabel: string;
    spokenTextOnly: string;
    spokenWordCount: number;
    signal: AbortSignal | null;
}

export async function synthesizeViaKokoroBackend({
    chunk,
    kokoroWorkerRef,
    voiceDescription,
    speakerLabel,
    spokenTextOnly,
    spokenWordCount,
    signal
}: KokoroBackendParams): Promise<string> {
    const mappedVoice = mapCharacterToKokoroVoice(
        voiceDescription,
        chunk.speaker || speakerLabel
    );
    const hooks = getKokoroHooks();
    if (!kokoroWorkerRef || !kokoroWorkerRef.current) {
        if (hooks?._ellipsisGetOrCreateTtsWorker) {
            try {
                const w = hooks._ellipsisGetOrCreateTtsWorker();
                if (kokoroWorkerRef) kokoroWorkerRef.current = w;
                if (hooks._ellipsisInitTtsEngine) hooks._ellipsisInitTtsEngine();
            } catch {
                // Checked immediately below
            }
        }
    } else if (
        hooks &&
        !hooks._ellipsisKokoroModelReady &&
        !hooks._ellipsisKokoroInitializing &&
        hooks._ellipsisInitTtsEngine
    ) {
        try {
            hooks._ellipsisInitTtsEngine();
        } catch {
            // Non-fatal init trigger guard
        }
    }
    if (!kokoroWorkerRef || !kokoroWorkerRef.current) {
        throw new Error('Kokoro Neural Web Worker is not initialized.');
    }

    const worker = kokoroWorkerRef.current;
    return new Promise<string>((resolve, reject) => {
        const reqId = `ad_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const waitMs = hooks?._ellipsisKokoroModelReady ? 45000 : 120000;
        const timeout = setTimeout(() => {
            worker.removeEventListener('message', handleWorkerMessage);
            reject(
                new Error(
                    `Kokoro synthesis timed out on line: "${spokenTextOnly.substring(0, 30)}..."`
                )
            );
        }, waitMs);

        const handleWorkerMessage = (
            e: MessageEvent<{
                id?: string;
                type?: string;
                payload?: { wavBuffer?: ArrayBuffer };
                audioData?: ArrayBuffer;
                wavBuffer?: ArrayBuffer;
                audioUrl?: string;
                error?: string;
            }>
        ): void => {
            const msg = e.data;
            if (!msg || msg.id !== reqId) return;

            if (msg.type === 'chunk_audio' || msg.type === 'chunk' || msg.type === 'audio') {
                clearTimeout(timeout);
                worker.removeEventListener('message', handleWorkerMessage);
                const wavBuf = msg.payload?.wavBuffer || msg.audioData || msg.wavBuffer;
                if (wavBuf) {
                    const wavBlob = new Blob([wavBuf], { type: 'audio/wav' });
                    sanitizeAudioBlob(wavBlob, spokenWordCount)
                        .then((res) => {
                            resolve(URL.createObjectURL(res.blob));
                        })
                        .catch(() => {
                            resolve(URL.createObjectURL(wavBlob));
                        });
                } else if (msg.audioUrl) {
                    resolve(msg.audioUrl);
                } else {
                    reject(new Error('Worker returned audio message without data.'));
                }
            } else if (msg.type === 'error') {
                clearTimeout(timeout);
                worker.removeEventListener('message', handleWorkerMessage);
                reject(new Error(msg.error || 'Kokoro Worker synthesis failed.'));
            }
        };

        if (signal) {
            signal.addEventListener(
                'abort',
                () => {
                    clearTimeout(timeout);
                    worker.removeEventListener('message', handleWorkerMessage);
                    const abortErr = new Error('Aborted');
                    abortErr.name = 'AbortError';
                    reject(abortErr);
                },
                { once: true }
            );
        }

        worker.addEventListener('message', handleWorkerMessage);
        worker.postMessage({
            type: 'generate',
            id: reqId,
            payload: {
                text: spokenTextOnly,
                voice: mappedVoice,
                speed: 1.0
            },
            text: spokenTextOnly,
            voice: mappedVoice,
            speed: 1.0
        });
    });
}
