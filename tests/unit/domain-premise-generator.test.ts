import { describe, expect, it } from 'vitest';
import {
    PREMISE_AUTHOR_GENRE_CODES,
    PREMISE_AUTHORS,
    PREMISE_COMEDIC_DARK_SUBGENRES,
    PREMISE_CROSS_GENRE_BLOCKED_SUBGENRES,
    PREMISE_EXTREME_SUBGENRES,
    PREMISE_GENRES,
    PREMISE_GUIDE,
    PREMISE_HEAVY_THEMES,
    PREMISE_HOOKS,
    PREMISE_MODERN_TECH_THEMES,
    PREMISE_MOODS,
    PREMISE_MUNDANE_LIGHT_THEMES,
    PREMISE_PRE_INDUSTRIAL_SUBGENRES,
    PREMISE_SUBGENRE_LENS_RULES,
    PREMISE_THEME_CONFLICT_PAIRS,
    PREMISE_THEMES,
    PREMISE_YOUNG_CAST_SUBGENRES,
    PREMISE_YOUTH_HOOK_MOTIFS,
    PREMISE_YOUTH_THEMES
} from '@/config';
import {
    authorFitsMood,
    authorsCompatible,
    availablePremiseGenres,
    buildConceptText,
    buildPremiseTitle,
    dealStoryPremises,
    formatGenrePhrase,
    formatMoodDescriptor,
    formatThemePhrase,
    hookFitsSubGenre,
    isSexualPremise,
    moodFitsSubGenre
} from '@/domain/story';
import fitTable from '@/config/premiseFit.json';

const HOOK_GENRE_MAP = new Map(
    PREMISE_HOOKS.map(([text, genres, groups, anchor, motif]) => [
        text,
        { genres, groups, anchor, motif }
    ])
);
const THEME_GROUP_MAP = new Map(
    PREMISE_THEMES.flatMap(([group, raw]) => raw.split('|').map((name) => [name, group] as const))
);
const MOOD_SHADES_MAP = new Map(
    PREMISE_MOODS.map(([name, raw]) => [name, new Set(raw.split('|'))])
);

const FORBIDDEN_AUTHOR_DIRECTIVES =
    /\b(first-person|second-person|third-person|omniscient|present-tense|past-tense|present tense|past tense|multi-?pov|dual-?pov|rotating pov|multiple pov|multiple perspectives?|multiple narrators?|stream-of-consciousness|epistolary|footnote|diar(y|ies)|letters?|clippings?|catalog|yearbook|blog|lists?|oral history|short chapters?|dual timeline|multiple timelines?|frame narrative|nested|nonlinear|serialized|inverted myster|locked-room|puzzle-box|unreliable narrator|unreliable memory|cliffhanger|short fiction|short stor|novella|interlinked|typographically|quotation marks?|victorian|regency|edwardian|tudor|elizabethan|stuart|georgian|medieval|ancient|renaissance|boston|london|new york|texas|florida|california|los angeles|edinburgh|baltimore|chicago|harlem|ireland|irish|quebec|vermont|wessex|oslo|swedish|norwegian|nordic|tartan|appalachia|mexican|argentine|japanese|chinese|korean|russian|slavic|british|english|welsh|african|indigenous|jewish|barrio|pacific northwest|small[- ]town|suburb|castle|mansion|manor|academy|school|university|campus|post-apocalyptic|cyberpunk|space opera|fairy[- ]tale|heroine|hero|antihero|protagonist|detective|sleuth|vampire|dragon|wizard|sorcerer|necromancer|robot|android|ai|killer|murder|heist|billionaire|millionaire|fae|witch|pirate|cowboy|gunfighter|gunslinger|soldier|spy|spies|cop|widow|retiree|bounty hunter|marriage|fake engagement|grumpy-sunshine|bdsm|kink|slasher|time[- ]travel|rebellion|revolution|apocalypse|ghost|haunted|body horror|quest|expedition|war college|empire|dynasty|documentary|biblical)\b/i;

const seededRng = (seed: number) => {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 0x100000000;
    };
};

describe('premiseGenerator', () => {
    it('deals 6 distinct ideas for every primary genre with valid hooks, titles, and plot-free authors', () => {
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
                expect(idea.title).not.toMatch(/^(Beneath|Beyond|Across|Mostly|After|Behind|In)\s+/i);
                expect(idea.authors).toHaveLength(2);
                expect(idea.authors[0].name).not.toBe(idea.authors[1].name);
                expect(idea.conceptText).toMatch(/^[A-Z].+\.$/);
                expect(idea.conceptText).not.toMatch(/\s{2,}/);
                expect(idea.conceptText).not.toMatch(/\b(\w+)\s+\1\b/i);
                expect(idea.conceptText.toLowerCase()).toContain(idea.hook.toLowerCase());
                expect(idea.conceptText).not.toMatch(/sensory & lush/i);
                expect(idea.conceptText).not.toMatch(/\bdread\s+(horror|thriller|mystery|fantasy)/i);

                expect(idea.authorNoteText).not.toContain('Tone & Mood:');
                expect(idea.authorNoteText).not.toContain('Narrative Lens:');
                expect(idea.authorNoteText).toContain(
                    `Authorial Voice: Voice inspired by ${idea.authors[0].name}, edged with ${idea.authors[1].name}.`
                );
                expect(idea.authorNoteText).toContain(idea.authors[0].craft);
                expect(idea.authorNoteText).toContain(idea.authors[1].craft);
                expect(idea.craftHint).toBe(idea.authors[0].craft.match(/^[^.!?]+[.!?]/)![0]);
                expect(idea.voiceSummary).toBe(`${idea.authors[0].name} meets ${idea.authors[1].name}`);

                const hookMeta = HOOK_GENRE_MAP.get(idea.hook);
                expect(hookMeta).toBeDefined();
                // Filtered deals keep hooks anchored to the selected primary genre (unless pool was empty).
                expect(hookMeta!.genres.includes(genre)).toBe(true);
                expect(
                    idea.title.includes(hookMeta!.anchor) || idea.title.includes(hookMeta!.motif)
                ).toBe(true);
            }
        }
    });

    it('keeps every author entry strictly 2 sentences of plot-free craft with clean genre routing', () => {
        expect(PREMISE_AUTHORS.length).toBeGreaterThanOrEqual(260);
        const byName = new Map(PREMISE_AUTHORS.map((entry) => [entry[0], entry]));

        for (const [name, codes, tone, density, stance, craft] of PREMISE_AUTHORS) {
            expect(['light', 'balanced', 'dark']).toContain(tone);
            expect(['spare', 'balanced', 'ornate']).toContain(density);
            expect(['earnest', 'balanced', 'wry']).toContain(stance);
            const sentences = craft.trim().split(/(?<=[.!?])\s+/);
            expect(sentences, `${name} should have exactly 2 craft sentences`).toHaveLength(2);
            expect(craft, `${name} matched forbidden directive`).not.toMatch(FORBIDDEN_AUTHOR_DIRECTIVES);
            const primaryGenres = codes
                .split('|')
                .map((code) => PREMISE_AUTHOR_GENRE_CODES[code])
                .filter(Boolean);
            expect(primaryGenres.length, `${name} needs a primary genre`).toBeGreaterThan(0);
        }

        const charlaine = byName.get('Charlaine Harris')!;
        expect(
            charlaine[1].split('|').map((c) => PREMISE_AUTHOR_GENRE_CODES[c]).filter(Boolean)
        ).not.toContain('Horror');
        const lawrence = byName.get('Mark Lawrence')!;
        expect(
            lawrence[1].split('|').map((c) => PREMISE_AUTHOR_GENRE_CODES[c]).filter(Boolean)
        ).not.toContain('Science Fiction');
        const duMaurier = byName.get('Daphne du Maurier')!;
        expect(
            duMaurier[1].split('|').map((c) => PREMISE_AUTHOR_GENRE_CODES[c]).filter(Boolean)
        ).not.toContain('Horror');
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

    it('enforces mood-shade purity, hard guide.x exclusions, theme rules, cross-genre gates, and author register compatibility', () => {
        const rng = seededRng(20261227);
        const ideas = Array.from({ length: 30 }, () => [
            ...dealStoryPremises(6, { rng }),
            ...PREMISE_GENRES.flatMap(([genre]) => dealStoryPremises(4, { genre, rng }))
        ]).flat();

        const lightMoods = new Set(['Cozy', 'Whimsical', 'Serene']);
        const darkIntenseMoods = new Set(['Dread', 'Visceral', 'Dark', 'Gritty', 'Paranoid', 'Tragic']);

        for (const idea of ideas) {
            // No mood-shade cross-bleed.
            expect(MOOD_SHADES_MAP.get(idea.primaryMood)?.has(idea.moodShade)).toBe(true);
            // guide.x moods are hard-excluded.
            expect(PREMISE_GUIDE[idea.genre].x.includes(idea.primaryMood)).toBe(false);
            // Cross-genre picks avoid blocked sub-genres.
            if (idea.isCrossGenre) {
                expect(PREMISE_CROSS_GENRE_BLOCKED_SUBGENRES.has(idea.subGenre)).toBe(false);
            }
            // Author register matches mood and pairs harmoniously.
            expect(authorFitsMood(idea.authors[0], idea.primaryMood, idea.subGenre)).toBe(true);
            expect(authorFitsMood(idea.authors[1], idea.primaryMood, idea.subGenre)).toBe(true);
            expect(authorsCompatible(idea.authors[0], idea.authors[1])).toBe(true);
            // Theme compatibility.
            if (idea.themes.length === 2) {
                for (const [a, b] of PREMISE_THEME_CONFLICT_PAIRS) {
                    const hasBoth = idea.themes.includes(a) && idea.themes.includes(b);
                    expect(hasBoth, `Conflicting themes ${a} + ${b}`).toBe(false);
                }
            }
            if (lightMoods.has(idea.primaryMood) || /\bcozy\b/i.test(idea.subGenre)) {
                expect(idea.themes.some((t) => PREMISE_HEAVY_THEMES.has(t))).toBe(false);
            }
            if (
                darkIntenseMoods.has(idea.primaryMood) &&
                !PREMISE_COMEDIC_DARK_SUBGENRES.has(idea.subGenre)
            ) {
                expect(idea.themes.some((t) => PREMISE_MUNDANE_LIGHT_THEMES.has(t))).toBe(false);
            }
            if (PREMISE_PRE_INDUSTRIAL_SUBGENRES.has(idea.subGenre)) {
                expect(idea.themes.some((t) => PREMISE_MODERN_TECH_THEMES.has(t))).toBe(false);
            }
        }
    });

    it('constrains POV and tense on format-specific sub-genres', () => {
        const formatEntries = Object.entries(PREMISE_SUBGENRE_LENS_RULES);
        expect(formatEntries.length).toBeGreaterThanOrEqual(8);
        const bySubGenre = new Map(
            PREMISE_GENRES.flatMap(([genre, raw]) =>
                raw.split('|').map((name) => [name, genre] as const)
            )
        );
        const rng = seededRng(99);
        for (const [subGenre, rule] of formatEntries) {
            const genre = bySubGenre.get(subGenre)!;
            const deals = Array.from({ length: 40 }, () => dealStoryPremises(6, { genre, rng }))
                .flat()
                .filter((idea) => idea.subGenre === subGenre);
            for (const idea of deals) {
                if (rule.pov && idea.pov) expect(rule.pov).toContain(idea.pov);
                if (rule.tense && idea.tense) expect(rule.tense).toContain(idea.tense);
            }
        }
    });

    it('never joins children, teenagers or pupils with a sexual idea', () => {
        const subGenres = new Set(PREMISE_GENRES.flatMap(([, raw]) => raw.split('|')));
        for (const name of PREMISE_YOUNG_CAST_SUBGENRES) expect(subGenres).toContain(name);
        for (const name of PREMISE_YOUTH_THEMES) expect([...THEME_GROUP_MAP.keys()]).toContain(name);
        const motifs = PREMISE_HOOKS.map(([, , , , motif]) => motif);
        for (const motif of PREMISE_YOUTH_HOOK_MOTIFS) expect(motifs).toContain(motif);

        const ideas = Array.from({ length: 150 }, () => [
            ...dealStoryPremises(6, { contentPreset: 'unflinching' }),
            ...PREMISE_GENRES.flatMap(([genre]) =>
                dealStoryPremises(2, { genre, contentPreset: 'unflinching' })
            )
        ]).flat();
        for (const idea of ideas.filter(isSexualPremise)) {
            expect(PREMISE_YOUNG_CAST_SUBGENRES.has(idea.subGenre)).toBe(false);
            expect(idea.themes.some((theme) => PREMISE_YOUTH_THEMES.has(theme))).toBe(false);
            expect(PREMISE_YOUTH_HOOK_MOTIFS.has(HOOK_GENRE_MAP.get(idea.hook)!.motif)).toBe(false);
        }
    }, 20000);

    it('has judged every sub-genre, hook and mood and has unique hook anchors', () => {
        const subGenres = PREMISE_GENRES.flatMap(([, raw]) => raw.split('|'));
        const motifs = PREMISE_HOOKS.map(([, , , , motif]) => motif);
        const anchors = PREMISE_HOOKS.map(([, , , anchor]) => anchor);
        expect(new Set(motifs).size).toBe(motifs.length);
        expect(new Set(anchors).size).toBe(anchors.length);
        expect(motifs.filter((motif) => !fitTable.hooks.includes(motif))).toEqual([]);
        expect(PREMISE_MOODS.filter(([name]) => !fitTable.moods.includes(name))).toEqual([]);
        expect(subGenres.filter((name) => !(name in fitTable.misfits))).toEqual([]);
    });

    it('reads the table: a clash is refused, a match and anything unjudged is allowed', () => {
        expect(hookFitsSubGenre('Remembered Grief', 'Serial Killer Thriller')).toBe(false);
        expect(hookFitsSubGenre('Vanishing Clues', 'Serial Killer Thriller')).toBe(true);
        expect(moodFitsSubGenre('Cozy', 'Slasher')).toBe(false);
        expect(moodFitsSubGenre('Dread', 'Slasher')).toBe(true);
        expect(hookFitsSubGenre('Not Judged Yet', 'Slasher')).toBe(true);
        expect(moodFitsSubGenre('Cozy', 'Not Judged Yet')).toBe(true);
    });

    it('deals no mood that clashes and almost no hook that does', () => {
        const ideas = Array.from({ length: 100 }, () => [
            ...dealStoryPremises(6),
            ...PREMISE_GENRES.flatMap(([genre]) => dealStoryPremises(6, { genre }))
        ]).flat();
        const loose = ideas.filter(
            (idea) => !hookFitsSubGenre(HOOK_GENRE_MAP.get(idea.hook)!.motif, idea.subGenre)
        );
        expect(ideas.every((idea) => moodFitsSubGenre(idea.primaryMood, idea.subGenre))).toBe(true);
        expect(loose.length / ideas.length).toBeLessThan(0.01);
    }, 20000);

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
        expect(themeMatched).toBeGreaterThan(total * 0.75);
    });

    it('phrases all 828 sub-genres, all 303 themes, non-adjective moods, and all 109 hook titles cleanly', () => {
        expect(formatMoodDescriptor('Sensory & lush', 'honeyed', 'Fantasy').noteLabel).toBe(
            'Honeyed, lush and sensory'
        );
        expect(formatMoodDescriptor('Dread', 'creeping', 'Quiet Horror').inline).toBe(
            'creeping, dread-soaked'
        );
        expect(formatMoodDescriptor('Cozy', 'warm', 'Cozy Mystery').inline).toBe('warm');
        expect(formatThemePhrase('Who Am I Without My Work')).toBe('who am I without my work');
        expect(formatThemePhrase('Coming of Age')).toBe('coming of age');

        for (const [, raw] of PREMISE_THEMES) {
            for (const theme of raw.split('|')) {
                const phrased = formatThemePhrase(theme);
                expect(phrased.length).toBeGreaterThan(0);
                expect(phrased).not.toMatch(/\b(Of|And|The|With|Without|Vs|Am|My)\b/);
            }
        }

        for (const [genre, raw] of PREMISE_GENRES) {
            for (const subGenre of raw.split('|')) {
                const phrase = formatGenrePhrase(subGenre, genre);
                expect(phrase).not.toMatch(/fantasy fantasy|horror horror|comedy comedy|mystery mystery/i);
                expect(phrase).not.toMatch(/(mockumentary comedy comedy|plague years historical$|1980s historical$)/i);
                const text = buildConceptText({
                    primaryMood: 'Mysterious',
                    moodShade: 'enigmatic',
                    subGenre,
                    genre,
                    themes: ['Inheritance & Legacy', 'Guilt & Atonement'],
                    hook: 'a buried secret surfaces',
                    rng: () => 0.1
                });
                expect(text).not.toMatch(/&/);
                expect(text).not.toMatch(/\s{2,}/);
            }
        }

        const rng = seededRng(12345);
        for (const [genre] of PREMISE_GENRES) {
            for (const [, , , anchor, motif] of PREMISE_HOOKS) {
                const title = buildPremiseTitle({
                    genre,
                    moodShade: 'sweaty',
                    anchor,
                    motif,
                    usedTitles: new Set(),
                    rng
                });
                expect(title).not.toMatch(/^(Beneath|Beyond|Across|Mostly|After|Behind|In)\s+/i);
                expect(title).not.toMatch(/\bSweaty\b/i);
                expect(title).not.toMatch(/\b(\w+)\s+\1\b/i);
                expect(title.includes(anchor) || title.includes(motif)).toBe(true);
            }
        }
    });
});
