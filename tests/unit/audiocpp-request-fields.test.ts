// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * audio.cpp answers 400 "instruct and instructions cannot both be set" when a speech request
 * carries more than one spelling of the style instruction (seen on v0.9.6). `instruct` is the
 * server's own name for it; the others must not come back.
 */
describe('audio.cpp speech requests', () => {
    const dir = path.resolve(__dirname, '../../src/services/audio');
    const sources = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.ts'))
        .map((f) => ({ file: f, text: fs.readFileSync(path.join(dir, f), 'utf8') }));

    it('send the style instruction under one name only', () => {
        const offenders = sources
            .filter(({ text }) => /^\s*(instructions|instruction):/m.test(text))
            .map(({ file }) => file);
        expect(offenders).toEqual([]);
    });

    it('still send it as instruct', () => {
        const senders = sources.filter(({ text }) => /^\s*instruct:/m.test(text)).map(({ file }) => file);
        expect(senders.sort()).toEqual([
            'audioCppTtsBackend.ts',
            'drama3BreezeFallback.ts',
            'masterVoiceSynthesizer.ts',
            'studioChunkSynthesis.ts'
        ]);
    });
});
