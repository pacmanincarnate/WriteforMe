import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WRITING_MODE_LABELS, WRITING_MODE_ORDER, writingModeId, writingModeLabel } from '@/config';

describe('writing mode labels', () => {
    it('names a story by the same words the writer picks', () => {
        expect(writingModeLabel('novel')).toBe(WRITING_MODE_LABELS.novel);
        expect(writingModeLabel(undefined)).toBe(WRITING_MODE_LABELS.novel);
        expect(writingModeLabel('audio_drama')).toBe(WRITING_MODE_LABELS.audio_drama);
        expect(writingModeLabel('full_cast')).toBe(WRITING_MODE_LABELS.full_cast);
    });

    it('offers every mode once and treats an unknown mode as a novel', () => {
        expect([...WRITING_MODE_ORDER].sort()).toEqual(Object.keys(WRITING_MODE_LABELS).sort());
        expect(writingModeId('screenplay')).toBe('novel');
    });

    it('is rendered from the constant, not retyped, where the mode is chosen', () => {
        for (const file of [
            'src/views/dashboard/DashboardStorySoFar.tsx',
            'src/views/setup/SetupMoreOptions.tsx'
        ]) {
            const source = readFileSync(file, 'utf8');
            expect(source).toContain('WRITING_MODE_LABELS[mode]');
            expect(source).toContain('WRITING_MODE_ORDER.map');
            expect(source).not.toMatch(/>\s*(Standard Novel|Novel|Full-Cast Novel|Audio Drama)\s*</);
            expect(source).not.toContain("'Prose'");
        }
    });
});
