import { describe, expect, it } from 'vitest';
import {
    PREMISE_AUTHORS,
    PREMISE_EXTREME_SUBGENRES,
    PREMISE_GENRES,
    PREMISE_HOOKS,
    PREMISE_THEMES
} from '@/config';
import { availablePremiseGenres, dealStoryPremises } from '@/domain/story';

const HOOK_GENRE_MAP = new Map(
    PREMISE_HOOKS.map(([text, genres, groups, anchor, motif]) => [
        text,
        { genres, groups, anchor, motif }
    ])
);
const THEME_GROUP_MAP = new Map(
    PREMISE_THEMES.flatMap(([group, raw]) => raw.split('|').map((name) => [name, group] as const))
);

describe('premiseGenerator', () => {
    it('deals 6 distinct ideas for every primary genre with valid hooks and authors', () => {
        for (const [genre] of PREMISE_GENRES) {
            const ideas = dealStoryPremises(6, { genre });
            expect(ideas).toHaveLength(6);
            expect(new Set(ideas.map((i) => i.subGenre)).size).toBe(6);
            expect(new Set(ideas.map((i) => i.hook)).size).toBe(6);
            expect(new Set(ideas.map((i) => i.authors[0]?.name)).size).toBe(6);
            expect(new Set(ideas.map((i) => i.title)).size).toBe(6);

            for (const idea of ideas) {
                expect(idea.genre).toBe(genre);
                expect(idea.title.length).toBeGreaterThan(2);
                expect(idea.title).not.toMatch(/\b(\w+)\s+\1\b/i);
                expect(idea.authors).toHaveLength(2);
                expect(idea.authors[0].name).not.toBe(idea.authors[1].name);
                expect(idea.conceptText).toMatch(/^(A|An) .+, .+ exploring .+, where .+\.$/);
                expect(idea.authorNoteText).toContain('Tone & Mood:');
                expect(idea.authorNoteText).toContain('Narrative Lens:');
                expect(idea.authorNoteText).toContain('Authorial Voice:');

                const hookMeta = HOOK_GENRE_MAP.get(idea.hook);
                expect(hookMeta).toBeDefined();
                const validGenres = new Set([idea.genre, idea.subGenreParent]);
                expect(hookMeta!.genres.some((g) => validGenres.has(g))).toBe(true);
                expect(
                    idea.title.includes(hookMeta!.anchor) || idea.title.includes(hookMeta!.motif)
                ).toBe(true);
            }
        }
    });

    it('never duplicates primary genre in an unfiltered 6-card deal and excludes adult/extreme defaults', () => {
        for (let run = 0; run < 20; run++) {
            const ideas = dealStoryPremises(6);
            expect(new Set(ideas.map((i) => i.genre)).size).toBe(6);
            for (const idea of ideas) {
                expect(idea.genre).not.toBe('Erotica');
                expect(idea.subGenreParent).not.toBe('Erotica');
                expect(PREMISE_EXTREME_SUBGENRES.has(idea.subGenre)).toBe(false);
            }
        }
        // Romance lists Erotica as a related genre, but default rolls must not cross-blend into it.
        const romanceIdeas = Array.from({ length: 40 }, () =>
            dealStoryPremises(6, { genre: 'Romance' })
        ).flat();
        for (const idea of romanceIdeas) {
            expect(idea.subGenreParent).not.toBe('Erotica');
        }
    });

    it('respects restrained and unflinching content presets', () => {
        expect(availablePremiseGenres('restrained')).not.toContain('Erotica');
        expect(availablePremiseGenres()).toContain('Erotica');

        for (let run = 0; run < 20; run++) {
            const restrained = dealStoryPremises(6, { contentPreset: 'restrained' });
            for (const idea of restrained) {
                expect(idea.genre).not.toBe('Erotica');
                expect(idea.primaryMood).not.toBe('Steamy');
            }
        }
    });

    it('omits prose POV and tense in audio_drama mode', () => {
        const ideas = dealStoryPremises(6, { writingMode: 'audio_drama' });
        for (const idea of ideas) {
            expect(idea.pov).toBeNull();
            expect(idea.tense).toBeNull();
            expect(idea.authorNoteText).not.toContain('Narrative Lens:');
        }
    });

    it('weights hooks toward rolled theme groups', () => {
        let themeMatched = 0;
        const total = 180;
        const ideas = Array.from({ length: 30 }, () => dealStoryPremises(6)).flat();
        for (const idea of ideas) {
            const hookGroups = HOOK_GENRE_MAP.get(idea.hook)?.groups ?? [];
            const rolledGroups = idea.themes
                .map((t) => THEME_GROUP_MAP.get(t))
                .filter((g): g is NonNullable<typeof g> => Boolean(g));
            if (rolledGroups.some((g) => hookGroups.includes(g))) themeMatched += 1;
        }
        expect(themeMatched).toBeGreaterThan(total * 0.55);
    });

    it('avoids doubling genre words when sub-genre already includes the genre', () => {
        const ideas = dealStoryPremises(6, { genre: 'Fantasy' });
        for (const idea of ideas) {
            expect(idea.conceptText).not.toMatch(/Fantasy fantasy/i);
        }
        expect(PREMISE_AUTHORS.length).toBeGreaterThanOrEqual(260);
    });
});
