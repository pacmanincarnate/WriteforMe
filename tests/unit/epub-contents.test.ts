import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureJSZip } from '@/services/documents';
import { buildStoryEpubBlob, type StoryExportInput } from '@/services/export';

const PNG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

const story = {
    id: 'salt',
    title: 'Salt & Ink',
    concept: 'A clerk hides the ledger that would hang her brother.',
    cast: [{ id: 'c1', name: 'Mara Quill', role: 'Clerk', core_flaw: 'She lies to keep the peace.' }],
    acts: [
        { number: 1, title: 'Act I: Salt' },
        { number: 2, title: 'Act II' },
        { number: 3, title: 'Ink' }
    ],
    sequences: [
        { number: 1, parent_act: 1, title: 'Sequence 1: The Ledger' },
        { number: 2, parent_act: 1, title: 'High Water' },
        { number: 3, parent_act: 2, title: 'Two Boats Out' },
        { number: 4, parent_act: 3, title: 'The Hanging Tide' }
    ],
    scenes: {
        '0': [
            { number: '1.1', title: 'The Washing Pole', scene_type: 'Proactive' },
            { number: '1.2', title: 'Low Lamp', scene_type: 'Proactive' }
        ],
        '1': [{ number: '2.1', title: 'Not Yet', scene_type: 'Proactive' }],
        '2': [{ number: '3.1', title: 'Out Past the Bar', scene_type: 'Proactive' }],
        '3': [{ number: '4.1', title: 'Also Not Yet', scene_type: 'Proactive' }]
    },
    beats: {},
    prose: {
        '0-0': { final: 'Mara Quill hung the ledger with the washing.\n\n* * *\n\nNobody looked up.' },
        '0-1': { final: 'The lamp smoked.' },
        '2-0': { draft: '"Two boats," she said, "and one of them is ours."' }
    }
} as unknown as StoryExportInput;

const stores = {
    imageStore: { getImage: async (key: string) => (key === 'cover_salt' ? PNG : null) },
    audioStore: { getAllStoryAudioRecords: async () => [] }
};

async function open(deps: { appendix?: boolean } = {}) {
    const { blob } = await buildStoryEpubBlob(story, { ...stores, ...deps });
    const JSZip = await ensureJSZip();
    const zip = await new JSZip().loadAsync(await blob.arrayBuffer());
    const read = async (path: string): Promise<string> => {
        const file = zip.file(path);
        if (!file) throw new Error(`Missing ${path}`);
        return file.async('text');
    };
    return { zip, read };
}

const all = (text: string, pattern: RegExp): string[] => Array.from(text.matchAll(pattern), (match) => match[1]);

describe('the pages and contents of an exported EPUB', () => {
    beforeEach(() => localStorage.clear());
    afterEach(() => vi.restoreAllMocks());

    it('links every contents entry to a page that is in the file', async () => {
        const { read } = await open({ appendix: true });
        const nav = all(await read('OEBPS/Text/nav.xhtml'), /<a href="([^"]+)"/g);
        const ncx = all(await read('OEBPS/toc.ncx'), /<content src="([^"]+)"/g);
        expect(nav.length).toBeGreaterThan(5);
        for (const link of [...nav.map((href) => `Text/${href}`), ...ncx]) {
            const [page, place] = link.split('#');
            const text = await read(`OEBPS/${page}`);
            if (place) expect(text, link).toContain(`id="${place}"`);
        }
    });

    it('gives older readers contents in the order of the book', async () => {
        const { read } = await open();
        const order = all(await read('OEBPS/toc.ncx'), / playOrder="(\d+)"/g).map(Number);
        expect(order).toEqual(order.map((_, index) => index + 1));
        const doc = new DOMParser().parseFromString(await read('OEBPS/toc.ncx'), 'application/xml');
        expect(doc.querySelector('parsererror')).toBeNull();
    });

    it('shows the cover', async () => {
        const { zip, read } = await open();
        const [src] = all(await read('OEBPS/Text/Cover.xhtml'), /<img src="\.\.\/([^"]+)"/g);
        expect(zip.file(`OEBPS/${src}`)).not.toBeNull();
    });

    it('names chapters as the Reading Room does, and leaves out what is not written', async () => {
        const { read } = await open();
        expect(all(await read('OEBPS/Text/nav.xhtml'), /<a href="[^"]+">([^<]+)</g)).toEqual([
            'Act 1: Salt',
            'Chapter 1: The Ledger',
            'The Washing Pole',
            'Low Lamp',
            'Act 2',
            'Chapter 3: Two Boats Out'
        ]);
    });

    it('keeps the plan out of the reading copy: no concept, no cast sheet, no links in the text', async () => {
        const { zip, read } = await open();
        expect(zip.file('OEBPS/Text/Appendix.xhtml')).toBeNull();
        expect(await read('OEBPS/Text/Title.xhtml')).not.toContain('hang her brother');
        expect(await read('OEBPS/Text/Chapter_1.xhtml')).not.toContain('<a ');
        // The file still holds the whole story, so that Import can restore it.
        const stored = JSON.parse(await read('META-INF/story.json')) as { story: StoryExportInput };
        expect(stored.story.cast).toEqual(story.cast);
    });

    it('names its author only when the story has one', async () => {
        const { read } = await open();
        expect(await read('OEBPS/content.opf')).not.toContain('dc:creator');
    });

    it('gives the copy with cast and lore a name of its own', async () => {
        const plain = await buildStoryEpubBlob(story, stores);
        const full = await buildStoryEpubBlob(story, { ...stores, appendix: true });
        expect(plain.filename).not.toContain('Cast_and_Lore');
        expect(full.filename).toContain('Cast_and_Lore');
    });

    it('adds the cast and lore when asked, linked from the first mention', async () => {
        const { read } = await open({ appendix: true });
        expect(await read('OEBPS/Text/Appendix.xhtml')).toContain('She lies to keep the peace.');
        expect(await read('OEBPS/Text/Chapter_1.xhtml')).toContain('Appendix.xhtml#char_c1');
    });
});
