/**
 * @module hooks/mp3Download
 * The last part of every MP3 the author downloads: join the clips, put the music under them when it
 * is on, hand over the file, and say so once.
 */

import type { AudioDramaSettings } from '@/config';
import { stitchExportMp3 } from '@/services/audio';
import { downloadBlob } from '@/services/browser';
import { buildStoryExportFilename } from '@/services/export';
import type { AudioJobHandle } from './audioJob';
import type { UseAudioProductionParams } from './audioProductionTypes';
import type { AudioStoryRecord } from './useVoiceManagement';

export interface Mp3Clip {
    blob: Blob;
    label: string;
    seqIdx: number;
    sceneIdx?: number;
    pauseAfterMs?: number | null;
}

export interface Mp3DownloadParams {
    story: AudioStoryRecord | null | undefined;
    clips: Mp3Clip[];
    /** What the closing notice calls it, such as "Scene 1.2". */
    name: string;
    /** What is not in it and was not asked about, such as "scene 1.3". */
    leftOut?: string;
    /** That other voices than the chosen ones recorded part of it (`otherVoicesNotice`). */
    othersRead?: string;
    /** The kind of file, and the part of the story it holds, for the file name. */
    format: string;
    scopeTag?: string;
    settings: AudioDramaSettings;
    job: AudioJobHandle;
    showToast: UseAudioProductionParams['showToast'];
}

/** Hands back the file it downloaded. */
export async function downloadMp3(params: Mp3DownloadParams): Promise<Blob> {
    const { story, clips, name, leftOut, othersRead, format, scopeTag, settings, job, showToast } = params;
    let noMusic = '';
    const say = settings.backgroundMusic ? 'Adding the music' : clips.length > 1 ? 'Joining the scenes' : '';
    if (say) job.say(say);
    const file = await stitchExportMp3(story, clips, {
        settings,
        signal: job.signal,
        onUnavailable: (reason) => {
            noMusic = reason;
        },
        onProgress: ({ current, total }) => {
            if (say && total > 1) job.say(`${say}, ${current} of ${total}`);
        }
    });
    job.signal.throwIfAborted();
    downloadBlob(
        file,
        buildStoryExportFilename(story, {
            format,
            scopeTag,
            ext: file.type.includes('wav') ? 'wav' : 'mp3',
            increment: true
        })
    );
    const missing = [leftOut, noMusic && `music: ${noMusic}`].filter(Boolean).join(' and without ');
    const others = othersRead ? `. ${othersRead}` : '';
    if (missing || others) {
        const without = missing && ` without ${missing}`;
        showToast(`${name} is downloaded${without}${others}`, 'warning', { durationMs: 0 });
    } else showToast(`${name} is downloaded`, 'success');
    return file;
}
