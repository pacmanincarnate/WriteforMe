import { describe, expect, it } from 'vitest';
import {
    analyzeAudioPcmData,
    applyHighPass75Hz,
    applyRaisedCosineFades,
    bisectChunk,
    checkBoundaryTruncation,
    chunkAudioDramaTurns,
    computeRmsDb,
    computeWordErrorRate,
    detectMetaWordLeakage,
    encodeFloat32PcmToWavBlob,
    estimateReferenceTextSeconds,
    extractPersonalizedReferenceTextFromInterview,
    generatePinkNoiseRoomTone,
    getVoiceDescriptionForCharacter,
    getVoiceReferenceTextForCharacter,
    hasGenderRegisterContradiction,
    levelSamplesToLufs,
    measureIntegratedLufs,
    normalizeDirectionKey,
    studioTargetF0Band,
    synthesizeVoiceDesignProfile,
    verifyChunkQuality
} from '@/domain/audio';

describe('Audio Domain: DSP & WAV encoding', () => {
    it('detects pitch, clipping, LUFS leveling, ASR WER/truncation/leaks, chunk bisection, and RIFF WAV headers', async () => {
        expect(studioTargetF0Band('deep baritone adult male').label).toBe('baritone_adult_male');
        expect(normalizeDirectionKey('[Softly, Calm voice]')).toBe('calm_softly_voice');
        expect(computeRmsDb(new Float32Array(0))).toBe(-100);

        const sr = 16000;
        const n = 4096;
        const sine200 = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            sine200[i] = 0.25 * Math.sin((2 * Math.PI * 200 * i) / sr);
        }
        const analyzed = analyzeAudioPcmData(sine200, sr);
        expect(analyzed.medianF0).toBeGreaterThan(190);
        expect(analyzed.medianF0).toBeLessThan(210);
        expect(analyzed.isClipping).toBe(false);

        const clipped = new Float32Array([0.5, 1.0, -0.5]);
        expect(analyzeAudioPcmData(clipped, sr).isClipping).toBe(true);

        expect(computeWordErrorRate('the quick brown fox', 'the quick red fox')).toBe(0.25);
        expect(
            checkBoundaryTruncation(
                'one two three four five six seven eight',
                'one two three four five six seven eight'
            )
        ).toBe(true);
        expect(detectMetaWordLeakage('hello world', 'hello sigh world')).toEqual(['sigh']);

        const quality = verifyChunkQuality({
            expectedText: 'one two three four five six',
            transcriptText: 'one two three four five six',
            durationSec: 2.3,
            wordCount: 6,
            rmsDb: -18,
            speechRatio: 0.9
        });
        expect(quality.valid).toBe(true);

        const bisected = bisectChunk({
            id: 'c1',
            turns: [{ text: 'A' }, { text: 'B' }, { text: 'C' }]
        });
        expect(bisected).not.toBeNull();
        expect(bisected?.[0].turns).toHaveLength(1);
        expect(bisected?.[1].turns).toHaveLength(2);

        const pink = generatePinkNoiseRoomTone(512, -55);
        expect(pink).toHaveLength(512);
        applyHighPass75Hz(sine200, sr);
        applyRaisedCosineFades(sine200, sr, 10);
        levelSamplesToLufs(sine200, sr, -18.0, -1.5);
        expect(measureIntegratedLufs(sine200, sr)).toBeGreaterThan(-30);

        const wavSamples = new Float32Array([0, 0.5, -0.5, 0.25]);
        const blob = encodeFloat32PcmToWavBlob(wavSamples, 24000);
        expect(blob.type).toBe('audio/wav');
        expect(blob.size).toBe(44 + wavSamples.length * 2);

        const buf = await blob.arrayBuffer();
        const view = new DataView(buf);
        const tag = (off: number) =>
            String.fromCharCode(
                view.getUint8(off),
                view.getUint8(off + 1),
                view.getUint8(off + 2),
                view.getUint8(off + 3)
            );
        expect(tag(0)).toBe('RIFF');
        expect(view.getUint32(4, true)).toBe(36 + wavSamples.length * 2);
        expect(tag(8)).toBe('WAVE');
        expect(tag(12)).toBe('fmt ');
        expect(view.getUint16(20, true)).toBe(1);
        expect(view.getUint16(22, true)).toBe(1);
        expect(view.getUint32(24, true)).toBe(24000);
        expect(view.getUint16(34, true)).toBe(16);
        expect(tag(36)).toBe('data');
        expect(view.getUint32(40, true)).toBe(wavSamples.length * 2);
    });

    it('prevents and heals gender/age register contradictions and extracts quoted interview speech cleanly', () => {
        expect(
            hasGenderRegisterContradiction('A young adult female voice, late twenties, deep baritone.')
        ).toBe(true);
        expect(
            hasGenderRegisterContradiction('A young adult male voice, late twenties, warm soprano.')
        ).toBe(true);
        expect(
            hasGenderRegisterContradiction('A child around eight years old male voice, deep baritone.')
        ).toBe(true);
        expect(
            hasGenderRegisterContradiction('A young adult female voice, late twenties, rich contralto pitch.')
        ).toBe(false);
        expect(
            hasGenderRegisterContradiction('A middle-aged male voice, deep baritone.')
        ).toBe(false);

        const femaleProfile = synthesizeVoiceDesignProfile(
            {
                id: 'f1',
                name: 'Marisol',
                gender: 'female',
                age: '27',
                bio: 'She sings beneath the viaduct while ignoring the deep baritone roar of freight trains.'
            },
            'Marisol',
            { genre: 'literary fiction' }
        );
        expect(hasGenderRegisterContradiction(femaleProfile)).toBe(false);
        expect(femaleProfile).not.toMatch(/\b(baritone|bass)\b/i);

        const childProfile = synthesizeVoiceDesignProfile(
            {
                id: 'c_kid',
                name: 'Pip',
                gender: 'male',
                age: '8',
                bio: 'A small child who imitates a deep baritone radio announcer.'
            },
            'Pip',
            {}
        );
        expect(hasGenderRegisterContradiction(childProfile)).toBe(false);

        const healedDesc = getVoiceDescriptionForCharacter('Marisol', {
            cast: [
                {
                    id: 'f1',
                    name: 'Marisol',
                    gender: 'female',
                    age: '27',
                    vocal_cadence:
                        'A young adult female voice, late twenties, deep baritone and measured pace.'
                },
                {
                    id: 'f2',
                    name: 'Clara',
                    gender: 'female',
                    age: '30',
                    vocal_cadence: 'Custom edited deep contralto cadence.',
                    user_edited_cadence: true
                }
            ]
        });
        expect(hasGenderRegisterContradiction(healedDesc)).toBe(false);
        expect(healedDesc).not.toMatch(/\bbaritone\b/i);
        expect(
            getVoiceDescriptionForCharacter('Clara', {
                cast: [
                    {
                        id: 'f2',
                        name: 'Clara',
                        gender: 'female',
                        age: '30',
                        vocal_cadence: 'Custom edited deep contralto cadence.',
                        user_edited_cadence: true
                    }
                ]
            })
        ).toBe('Custom edited deep contralto cadence.');

        const mixedInterview = [
            '<first_person_interview>',
            'Tico shifts his weight against the doorframe and watches the interviewer across the table.',
            '"I do not chase glory anymore," Tico says softly.',
            '"If the tide rises past the pilings tonight, we haul every crate up the seawall before midnight and nobody leaves an oar behind."',
            'He glances out the salt-streaked window.',
            '"Ask Don Arturo where the harbor ledger went," he adds, "before the magistrate signs the dockyard seal and locks every gate in town."',
            '</first_person_interview>'
        ].join(' ');
        const extractedQuotes = extractPersonalizedReferenceTextFromInterview(mixedInterview, {
            characterName: 'Tico'
        });
        expect(extractedQuotes).toContain('I do not chase glory anymore.');
        expect(extractedQuotes).toContain('Ask Don Arturo where the harbor ledger went, before the magistrate');
        expect(extractedQuotes).not.toContain('shifts his weight');
        expect(extractedQuotes).not.toContain('interviewer');
        expect(extractedQuotes).not.toContain('Tico says softly');
        expect(estimateReferenceTextSeconds(extractedQuotes)).toBeGreaterThanOrEqual(15);

        const unquotedWithStageIntro = [
            'Elena watches the interviewer from the corner chair.',
            'I grew up near the docks where the foghorns never stopped singing before dawn.',
            'Every morning my father checked the brass barometer and counted the outgoing trawlers by hull color.',
            'When the harbor froze in ninety-two, we burned crate timber in an iron stove.'
        ].join(' ');
        const extractedUnquoted = extractPersonalizedReferenceTextFromInterview(unquotedWithStageIntro, {
            characterName: 'Elena'
        });
        expect(extractedUnquoted).not.toContain('interviewer');
        expect(extractedUnquoted).toContain('I grew up near the docks');

        const storyWithStaleAndCustomRef = {
            cast: [
                {
                    id: 'c_tico',
                    name: 'Tico',
                    reference_text:
                        'Tico shifts his weight against the doorframe and watches the interviewer quietly for a long moment before speaking.',
                    details: { deep_profile: mixedInterview }
                },
                {
                    id: 'c_custom',
                    name: 'Nori',
                    reference_text: 'User custom spoken anchor line kept verbatim.',
                    user_edited_reference_text: true,
                    details: { deep_profile: mixedInterview }
                }
            ]
        };
        const upgradedTicoRef = getVoiceReferenceTextForCharacter('Tico', storyWithStaleAndCustomRef);
        expect(upgradedTicoRef).not.toContain('shifts his weight');
        expect(upgradedTicoRef).toContain('I do not chase glory anymore.');
        expect(getVoiceReferenceTextForCharacter('Nori', storyWithStaleAndCustomRef)).toBe(
            'User custom spoken anchor line kept verbatim.'
        );
    });

    it('caps Drama-3 chunks at 4 speakers by default without changing chunk duration windows', () => {
        const sixSpeakerTurns = ['Narrator', 'Alice', 'Bob', 'Cara', 'Dan', 'Eve'].map((speaker) => ({
            speaker,
            spokenText: `${speaker} speaks a brief line at the harbor.`
        }));
        const chunks = chunkAudioDramaTurns(sixSpeakerTurns);
        expect(chunks.length).toBeGreaterThanOrEqual(2);
        for (const c of chunks) {
            expect(c.speakers.length).toBeLessThanOrEqual(4);
        }
    });
});
