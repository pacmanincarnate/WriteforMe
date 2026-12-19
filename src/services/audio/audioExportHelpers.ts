/**
 * @module services/audio/audioExportHelpers
 * Environment probes shared by the MP3 exporters: AudioContext constructor lookup,
 * window-overridable studio render job resolution, and smart backend fallback mapping.
 */

import { runStudioRenderJob } from './studioPipeline';
export const getAudioContextCtor = (): typeof AudioContext => {
    const win =
        typeof window !== 'undefined'
            ? (window as unknown as {
                  AudioContext?: typeof AudioContext;
                  webkitAudioContext?: typeof AudioContext;
              })
            : undefined;
    const Ctor = win?.AudioContext || win?.webkitAudioContext;
    if (!Ctor) {
        throw new Error('Web Audio API (AudioContext) is not available in this environment.');
    }
    return Ctor;
};
export const getWindowStudioRenderJob = (): typeof runStudioRenderJob => {
    if (typeof window !== 'undefined') {
        const win = window as unknown as {
            StudioPipeline?: { runStudioRenderJob?: typeof runStudioRenderJob };
        };
        if (typeof win.StudioPipeline?.runStudioRenderJob === 'function') {
            return win.StudioPipeline.runStudioRenderJob;
        }
    }
    return runStudioRenderJob;
};
export const getExportFallbackBackend = (backend: string): string | undefined => {
    const map: Record<string, string> = {
        hybrid: 'breeze',
        audiocpp: 'breeze',
        drama3_lines: 'breeze',
        breeze: 'kokoro'
    };
    return map[backend];
};
