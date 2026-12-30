/**
 * @module domain/story/progressFormatters
 * Audio duration and stage formatters.
 */

/** Formats seconds cleanly as `0s`, `45s`, `3m 05s`, or `1h 04m`. */
export function formatAudioDuration(seconds: number | string | null | undefined): string {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    if (total <= 0) return '0s';
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
    if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
    return `${secs}s`;
}

/** Which of the five stages of a recording a message of the audio service belongs to. */
export function mapAudioStageToCanonical(rawStage = '', rawMessage = ''): string {
    const st = String(rawStage || '').toLowerCase();
    const msg = String(rawMessage || '').toLowerCase();
    if (st === 'done') return 'done';
    if (
        st === 'saving' ||
        st === 'archiving' ||
        msg.includes('offline store') ||
        msg.includes('offline audio library') ||
        msg.includes('indexeddb')
    ) {
        return 'archiving';
    }
    if (
        st === 'encoding' ||
        st === 'audiomastering' ||
        st === 'audio_mastering' ||
        msg.includes('mastering') ||
        msg.includes('encoding') ||
        msg.includes('128kbps') ||
        msg.includes('lufs')
    ) {
        return 'mastering';
    }
    if (st === 'synthesizing' || st === 'chunk_synthesis' || msg.includes('synthesizing') || msg.includes('chunk')) {
        return 'synthesis';
    }
    if (
        st === 'voice_tournaments' ||
        st === 'voice_alignment' ||
        msg.includes('voice') ||
        msg.includes('master voice') ||
        msg.includes('calibrat')
    ) {
        return 'casting';
    }
    if (st === 'parsing_turns' || st === 'rendering' || msg.includes('parsing') || msg.includes('script')) {
        return 'parsing';
    }
    return 'synthesis';
}
