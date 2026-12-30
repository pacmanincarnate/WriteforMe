import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordingProblem } from '@/domain/audio';
import { ensureSpeakerMasterVoice } from '@/services/audio/masterVoiceSynthesizer';

/** What Audio.cpp answers when it is asked for a voice, told as the author reads it. */
async function toldWhenAnswered(status: number, text: string): Promise<string> {
    vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(text, { status }))
    );
    const error = await ensureSpeakerMasterVoice('Maren Vance', { id: 's1' }).catch((err: unknown) => err);
    return recordingProblem(error, 'hybrid');
}

describe('A voice that Audio.cpp refuses to make', () => {
    beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => undefined));
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('says that the model is missing', async () => {
        expect(await toldWhenAnswered(404, 'Not Found')).toMatch(/^Audio\.cpp does not have this model/);
    });

    it('says that Audio.cpp has the fault', async () => {
        expect(await toldWhenAnswered(500, 'segfault')).toMatch(/^Audio\.cpp has a fault of its own/);
    });
});
