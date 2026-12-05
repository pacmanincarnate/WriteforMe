import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '@/config';
import {
    buildStoryExportFilename,
    buildStoryExportStem,
    exportSceneAudioDramaTxt,
    exportStoryJson,
    formatExportDateStamp,
    formatSceneScopeTag,
    formatSequenceScopeTag,
    sanitizeExportSegment
} from '@/services/export';

describe('exportFilename', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        localStorage.clear();
    });

    it('formats series stories as ELP_[Series_Name]_[##]_[Story_Name]_[YYMMDD]_##', () => {
        const fixedDate = new Date(2026, 11, 3); // Dec 3, 2026
        const story = {
            id: 'story_1',
            title: 'The Tide & the Lamp',
            series: {
                id: 'series_glass',
                title: 'Glass Cycle',
                book_number: 2
            }
        };

        expect(
            buildStoryExportFilename(story, {
                format: 'epub',
                ext: 'epub',
                date: fixedDate
            })
        ).toBe('ELP_Glass_Cycle_02_The_Tide_the_Lamp_261203_01.epub');
    });

    it('zero-pads series sequence numbers and handles double-digit book numbers', () => {
        const fixedDate = new Date(2026, 0, 9);
        expect(
            buildStoryExportFilename(
                { id: 's1', title: 'First Light', series: { id: 'ser', title: 'Dawn', book_number: 1 } },
                { format: 'md', ext: 'md', date: fixedDate }
            )
        ).toBe('ELP_Dawn_01_First_Light_260109_01.md');

        expect(
            buildStoryExportFilename(
                { id: 's9', title: 'Ninth Gate', series: { id: 'ser', title: 'Dawn', book_number: 9 } },
                { format: 'md', ext: 'md', date: fixedDate }
            )
        ).toBe('ELP_Dawn_09_Ninth_Gate_260109_01.md');

        expect(
            buildStoryExportFilename(
                { id: 's12', title: 'Twelfth Star', series: { id: 'ser', title: 'Dawn', book_number: 12 } },
                { format: 'md', ext: 'md', date: fixedDate }
            )
        ).toBe('ELP_Dawn_12_Twelfth_Star_260109_01.md');
    });

    it('omits series segments for standalone stories', () => {
        const fixedDate = new Date(2026, 11, 3);
        const standalone = { id: 'story_2', title: 'Glass Meridian' };

        expect(
            buildStoryExportFilename(standalone, {
                format: 'epub',
                ext: 'epub',
                date: fixedDate
            })
        ).toBe('ELP_Glass_Meridian_261203_01.epub');

        expect(
            buildStoryExportFilename(
                { id: 'story_3', title: 'Empty Series Obj', series: { id: '', title: '   ' } },
                { format: 'json', ext: 'json', date: fixedDate }
            )
        ).toBe('ELP_Empty_Series_Obj_261203_01.json');
    });

    it('preserves casing, strips apostrophes, collapses punctuation, and uses fallbacks', () => {
        expect(sanitizeExportSegment("King's Watch: Part II", 'Untitled')).toBe('Kings_Watch_Part_II');
        expect(sanitizeExportSegment('Queen’s Gambit!!', 'Untitled')).toBe('Queens_Gambit');
        expect(sanitizeExportSegment('   ---   ', 'Untitled')).toBe('Untitled');

        const fixedDate = new Date(2026, 11, 3);
        expect(
            buildStoryExportFilename(
                { title: '   ', series: { id: 'ser_blank', title: '  ', book_number: 3 } },
                { format: 'json', ext: '.json', date: fixedDate }
            )
        ).toBe('ELP_Series_03_Untitled_261203_01.json');
    });

    it('increments daily counters per story and format without mutating on preview', () => {
        const day1 = new Date(2026, 11, 3);
        const day2 = new Date(2026, 11, 4);
        const storyA = { id: 'story_a', title: 'Harbor Signal' };
        const storyB = { id: 'story_b', title: 'Night Ferry' };

        // Preview calls do not increment storage
        expect(buildStoryExportStem(storyA, { format: 'epub', date: day1, increment: false })).toBe(
            'ELP_Harbor_Signal_261203_01'
        );
        expect(buildStoryExportStem(storyA, { format: 'epub', date: day1 })).toBe(
            'ELP_Harbor_Signal_261203_01'
        );

        // Incrementing advances per (story, format)
        expect(buildStoryExportStem(storyA, { format: 'epub', date: day1, increment: true })).toBe(
            'ELP_Harbor_Signal_261203_01'
        );
        expect(buildStoryExportStem(storyA, { format: 'epub', date: day1, increment: true })).toBe(
            'ELP_Harbor_Signal_261203_02'
        );
        expect(buildStoryExportStem(storyA, { format: 'epub', date: day1, increment: true })).toBe(
            'ELP_Harbor_Signal_261203_03'
        );

        // Separate format and separate story stay independent
        expect(buildStoryExportStem(storyA, { format: 'json', date: day1, increment: true })).toBe(
            'ELP_Harbor_Signal_261203_01'
        );
        expect(buildStoryExportStem(storyB, { format: 'epub', date: day1, increment: true })).toBe(
            'ELP_Night_Ferry_261203_01'
        );

        // Date rollover resets counter back to 01
        expect(buildStoryExportStem(storyA, { format: 'epub', date: day2, increment: true })).toBe(
            'ELP_Harbor_Signal_261204_01'
        );
    });

    it('degrades safely to _01 when storage is unavailable or corrupted', () => {
        const fixedDate = new Date(2026, 11, 3);
        const story = { id: 'story_x', title: 'Vault' };

        expect(
            buildStoryExportStem(story, {
                format: 'json',
                date: fixedDate,
                increment: true,
                storage: null
            })
        ).toBe('ELP_Vault_261203_01');

        localStorage.setItem(STORAGE_KEYS.exportCountersV1, '{broken json');
        expect(
            buildStoryExportStem(story, {
                format: 'json',
                date: fixedDate,
                increment: true
            })
        ).toBe('ELP_Vault_261203_01');
    });

    it('formats scope tags and integrates with exportStoryJson and exportSceneAudioDramaTxt', () => {
        expect(formatSequenceScopeTag(2)).toBe('Seq02');
        expect(formatSceneScopeTag(2, 5)).toBe('Seq02_Sc05');

        const downloads: string[] = [];
        const origCreateElement = document.createElement.bind(document);
        vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
            const el = origCreateElement(tagName);
            if (tagName.toLowerCase() === 'a') {
                vi.spyOn(el as HTMLAnchorElement, 'click').mockImplementation(() => {
                    downloads.push((el as HTMLAnchorElement).download);
                });
            }
            return el;
        }) as typeof document.createElement);
        URL.createObjectURL = vi.fn(() => 'blob:mock');
        URL.revokeObjectURL = vi.fn();

        const stamp = formatExportDateStamp(new Date());
        const story = {
            id: 'story_int',
            title: 'Crimson Harbor',
            series: { id: 'ser_1', title: 'Sea Chronicles', book_number: 4, previous_books: [] }
        };

        exportStoryJson(story);
        exportStoryJson(story);
        const sceneFile = exportSceneAudioDramaTxt(story, 1, 3, 'SCENE 1.3');

        expect(downloads).toEqual([
            `ELP_Sea_Chronicles_04_Crimson_Harbor_${stamp}_01.json`,
            `ELP_Sea_Chronicles_04_Crimson_Harbor_${stamp}_02.json`,
            `ELP_Sea_Chronicles_04_Crimson_Harbor_Seq01_Sc03_${stamp}_01.txt`
        ]);
        expect(sceneFile).toBe(`ELP_Sea_Chronicles_04_Crimson_Harbor_Seq01_Sc03_${stamp}_01.txt`);
    });
});
