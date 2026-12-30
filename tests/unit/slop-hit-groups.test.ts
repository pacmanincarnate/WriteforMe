import { describe, expect, it } from 'vitest';
import { formatSlopAuditForPrompt, groupSlopHits, reportOfGroup, scanTextForSlop } from '@/domain/slop';

const names = (text: string): string[] =>
    scanTextForSlop(text)
        .allHits.filter((hit) => hit.categoryId.startsWith('surnames'))
        .map((hit) => hit.match);

describe('names that are also ordinary words', () => {
    it.each([
        'She turned into Cross Street before the bell.',
        'They met at Stone Bridge, as agreed.',
        'He laid his palm on the Stone and waited.',
        'It was a Knight, the last of the chess set.',
        'The tram stopped at Vale Road.'
    ])('leaves the place or the thing alone: %s', (text) => expect(names(text)).toEqual([]));

    it.each([
        ['She asked Cross for the keys.', 'Cross'],
        ['When Stone laughed, nobody else did.', 'Stone'],
        ['He owed Mister Knight a debt.', 'Knight'],
        ['Nobody believed Elias Thorne, Street or no street.', 'Thorne']
    ])('still finds the person: %s', (text, name) => expect(names(text)).toEqual([name]));
});

describe('hits that count and smaller notes', () => {
    const audit = scanTextForSlop(
        'She asked Cross for the keys. Elias Thorne let out a breath. For the first time in years, all that mattered now was home.'
    );
    const { main, minor } = groupSlopHits(audit);

    it('puts the hard hits and the closing line first, and the rest under smaller notes', () => {
        // Not "Thorne" as well: it is the same words.
        expect(main.map((hit) => hit.match).filter((match) => match.includes('Thorne'))).toEqual(['Elias Thorne']);
        expect(main.some((hit) => hit.severity === 'high_closer')).toBe(true);
        expect(minor.map((hit) => hit.match)).toContain('Cross');
        expect(minor.map((hit) => hit.match)).not.toContain('Elias');
        expect(groupSlopHits(null)).toEqual({ main: [], minor: [] });
    });

    it('sends only the chosen group to be rewritten', () => {
        const text = (group: 'main' | 'minor') => formatSlopAuditForPrompt(reportOfGroup(audit, group));
        expect(text('main')).toContain('"Elias Thorne"');
        expect(text('main')).not.toContain('"Cross"');
        expect(text('minor')).toContain('"Cross"');
        expect(text('minor')).not.toContain('Elias"');
    });
});
