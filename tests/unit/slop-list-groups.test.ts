import { describe, expect, it } from 'vitest';
import { DEFAULT_SLOP_CONFIG, buildEffectiveSlopData, ownSlopList, slopListGroups } from '@/domain/slop';

const data = buildEffectiveSlopData(DEFAULT_SLOP_CONFIG, ['gossamer']);
const titles = (search: string) =>
    slopListGroups(data, search).flatMap((group) => group.lists.map((list) => list.title));

describe('the slop lists in Settings', () => {
    it('are phrases, names and patterns; the own words and em dashes stand alone', () => {
        expect(slopListGroups(data).map((group) => group.title)).toEqual(['Phrases', 'Names and places', 'Patterns']);
        expect(titles('')).not.toContain('Your own words');
        expect(titles('')).not.toContain('Em dash');
        expect(ownSlopList(data)).toMatchObject({ title: 'Your own words' });
        expect(ownSlopList(data)?.items).toContain('gossamer');
    });

    it('have a name of their own each, without its source or code words', () => {
        const all = titles('');
        expect(new Set(all).size).toBe(all.length);
        expect(all.filter((title) => /wikipedia|ellipsisprose|rule|cap\b|"|\.\.\./i.test(title))).toEqual([]);
    });

    it('show the words of the author first, the newest at the top', () => {
        const id = data.categories.find(({ group }) => group === 'prose_style')!.id;
        const added = { [id]: ['zephyr first', 'zephyr second'] };
        const withAdded = buildEffectiveSlopData({ ...DEFAULT_SLOP_CONFIG, customItemsByCategory: added });
        const [list] = slopListGroups(withAdded, '', added)[0].lists;
        expect(list.id).toBe(id);
        expect(list.items?.slice(0, 2)).toEqual(['zephyr second', 'zephyr first']);
        expect(new Set(list.items).size).toBe(list.items?.length);
    });

    it('offer no Auto-fix where a rule counts over many lines', () => {
        const id = data.density[0].id;
        const strict = buildEffectiveSlopData({ ...DEFAULT_SLOP_CONFIG, categorySeverities: { [id]: 'hard' } });
        const patterns = slopListGroups(strict)[2].lists;
        expect(patterns.filter((list) => !list.canFix).map((list) => list.id)).toEqual(data.density.map((d) => d.id));
        expect(patterns.find((list) => list.id === id)?.severity).toBe('flag');
    });

    it('are found by title, whole, and by a word in them, with the words that match', () => {
        const names = slopListGroups(data, 'names and places');
        expect(names).toEqual([]);
        const [byTitle] = slopListGroups(data, 'surnames')[0].lists;
        expect(byTitle.items?.length).toBeGreaterThan(5);
        const byWord = slopListGroups(data, ' ELARA ');
        expect(byWord.map((group) => group.id)).toEqual(['names']);
        for (const list of byWord[0].lists) {
            expect(list.items?.every((item) => item.toLowerCase().includes('elara'))).toBe(true);
        }
        expect(slopListGroups(data, 'no such word at all')).toEqual([]);
    });
});
