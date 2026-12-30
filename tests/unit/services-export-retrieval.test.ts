import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureJSZip } from '@/services/documents';
import {
    buildAudioDramaTxtScript,
    buildStoryEpubBlob,
    formatExportDateStamp,
    parseStoryImportFile,
    persistImportedStory
} from '@/services/export';
import { computeSceneProseHash } from '@/domain/audio';
import { hybridSearchCanon, searchLoreLexical } from '@/services/rag';
import {
    imageStore,
    storyStore,
    type AudioStore,
    type SceneAudioRecord,
    type SequenceAudioRecord
} from '@/services/storage';

const SAMPLE_TINY_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

describe('Phase 5A: domain templates/stats, image API, export/import, and RAG retrieval', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('builds Audio Drama TXT scripts with dramatis personae and fallback prose scan', () => {
        const stamp = formatExportDateStamp(new Date());
        const emptyResult = buildAudioDramaTxtScript({ title: 'Empty Script', acts: [], sequences: [] });
        expect(emptyResult.sceneCount).toBe(0);
        expect(emptyResult.filename).toBe(`ELP_Empty_Script_${stamp}_01.txt`);

        const built = buildAudioDramaTxtScript({
            title: 'Harbor Signal',
            concept: 'A lighthouse keeper intercepts a coded broadcast.',
            style: { genre: 'Mystery', mood: 'Tense' },
            cast: [{ name: 'Mara Vance', role: 'Protagonist' }],
            acts: [{ number: 1, title: 'The Signal' }],
            sequences: [{ number: 1, parent_act: 1, title: 'Midnight Watch' }],
            scenes: { '0': [{ number: '1.1', title: 'Static on Band Nine' }] },
            prose: { '0-0': { final: 'Mara Vance: Did you hear that clicking?' } }
        });

        expect(built.sceneCount).toBe(1);
        expect(built.filename).toBe(`ELP_Harbor_Signal_${stamp}_01.txt`);
        expect(built.content).toContain('HARBOR SIGNAL - AUDIO DRAMA SCRIPT');
        expect(built.content).toContain('Mara Vance (Protagonist)');
        expect(built.content).toContain('Mara Vance: Did you hear that clicking?');
    });

    it('round-trips EPUB export (cover, portrait, scene art, MP3 audio, Appendix links) and import copy-on-collision', async () => {
        // Ensure disk vault probe resolves quickly offline in unit tests
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response(JSON.stringify({ available: false }), { status: 404 }))
        );

        const storyId = `story_epub_${Date.now()}`;
        const story = {
            id: storyId,
            title: 'Glass Meridian',
            concept: 'Navigators chart a vanished sea.',
            cast: [{ id: 'c_elen', name: 'Elen Ward', role: 'Cartographer' }],
            continuity_ledger: [
                {
                    key: 'Astrolabe Key',
                    value: 'Unlocks the brass chart cabinet.',
                    category: 'Object'
                }
            ],
            acts: [{ number: 1, title: 'Departure' }],
            sequences: [{ number: 1, parent_act: 1, title: 'Pier Seven' }],
            scenes: {
                '0': [{ number: '1.1', title: 'Salt and Brass', scene_type: 'Proactive' }]
            },
            beats: { '0-0': [] },
            prose: {
                '0-0': {
                    final: 'Elen Ward placed the Astrolabe Key beside the compass.'
                }
            }
        };

        const audioRecords = new Map<string, SceneAudioRecord>();
        type SequenceClip = Parameters<AudioStore['saveSequenceAudio']>[0];
        const sequenceClips: SequenceClip[] = [
            {
                storyId,
                seqIdx: 0,
                blob: new Blob([new Uint8Array([0xff, 0xfb, 0x01, 0x02, 0x03])], { type: 'audio/mpeg' }),
                mimeType: 'audio/mpeg',
                durationSec: 40,
                includedSceneIndices: [0],
                totalScenesInStructure: 1,
                sceneHashes: { '0': computeSceneProseHash(story.prose['0-0'].final) }
            }
        ];
        const mockAudioStore = {
            getAllStorySequenceAudioRecords: async (id: string) =>
                sequenceClips
                    .filter((clip) => clip.storyId === id)
                    .map((clip) => clip as unknown as SequenceAudioRecord),
            saveSequenceAudio: async (cfg: SequenceClip) => {
                sequenceClips.push(cfg);
                return null;
            },
            getAllStoryAudioRecords: async (id: string) =>
                Array.from(audioRecords.values()).filter((r) => r.storyId === id),
            saveSceneAudio: async (cfg: {
                storyId: string;
                seqIdx: number;
                sceneIdx: number;
                blob: Blob;
                mimeType?: string;
                durationSec?: number;
                textHash?: string;
                cueCount?: number;
                cueTimeline?: unknown[] | null;
            }) => {
                const rec: SceneAudioRecord = {
                    id: `${cfg.storyId}:${cfg.seqIdx}:${cfg.sceneIdx}`,
                    storyId: cfg.storyId,
                    seqIdx: cfg.seqIdx,
                    sceneIdx: cfg.sceneIdx,
                    blob: cfg.blob,
                    mimeType: cfg.mimeType || 'audio/mpeg',
                    durationSec: cfg.durationSec || 0,
                    textHash: cfg.textHash || '',
                    voiceSigHash: '',
                    cueCount: cfg.cueCount || 0,
                    cueTimeline: cfg.cueTimeline || null,
                    sizeBytes: cfg.blob.size,
                    updatedAt: Date.now()
                };
                audioRecords.set(rec.id, rec);
                return rec;
            },
            getSceneAudio: async (id: string, seqIdx: number, sceneIdx: number) =>
                audioRecords.get(`${id}:${seqIdx}:${sceneIdx}`) || null,
            deleteStoryAudio: async (id: string) => {
                for (const [k, v] of audioRecords.entries()) {
                    if (v.storyId === id) audioRecords.delete(k);
                }
            }
        };

        await imageStore.saveImage(`cover_${storyId}`, SAMPLE_TINY_PNG_DATA_URL);
        await imageStore.saveImage(`portrait_${storyId}_c_elen`, SAMPLE_TINY_PNG_DATA_URL);
        await imageStore.saveImage(`scene_${storyId}_0-0`, SAMPLE_TINY_PNG_DATA_URL);
        await mockAudioStore.saveSceneAudio({
            storyId,
            seqIdx: 0,
            sceneIdx: 0,
            blob: new Blob([new Uint8Array([0xff, 0xfb, 0x90, 0x64])], { type: 'audio/mpeg' }),
            mimeType: 'audio/mpeg',
            durationSec: 12,
            textHash: 'abc123'
        });

        const epubResult = await buildStoryEpubBlob(story, {
            imageStore,
            audioStore: mockAudioStore,
            appendix: true
        });
        expect(epubResult.audioCount).toBe(1);
        expect(epubResult.filename).toMatch(/^ELP_Glass_Meridian_Cast_and_Lore_\d{6}_01\.epub$/);

        const JSZip = await ensureJSZip();
        const epubBytes = await epubResult.blob.arrayBuffer();
        const loadedZip = await new JSZip().loadAsync(epubBytes);
        expect(await loadedZip.file('mimetype')?.async('text')).toBe('application/epub+zip');
        expect(loadedZip.file('OEBPS/content.opf')).not.toBeNull();
        expect(loadedZip.file('OEBPS/toc.ncx')).not.toBeNull();
        expect(loadedZip.file('OEBPS/Audio/scene_0_0.mp3')).not.toBeNull();
        const embeddedMp3Bytes = new Uint8Array(
            (await loadedZip.file('OEBPS/Audio/scene_0_0.mp3')?.async('arraybuffer')) || new ArrayBuffer(0)
        );
        expect(Array.from(embeddedMp3Bytes)).toEqual([0xff, 0xfb, 0x90, 0x64]);

        const chapHtml = await loadedZip.file('OEBPS/Text/Chapter_1.xhtml')?.async('text');
        expect(chapHtml).toContain('appendix-ref');
        expect(chapHtml).toContain('Appendix.xhtml#char_c_elen');

        const appendixHtml = await loadedZip.file('OEBPS/Text/Appendix.xhtml')?.async('text');
        expect(appendixHtml).toContain('Elen Ward');
        expect(appendixHtml).toContain('Astrolabe Key');

        // Seed existing story ID so import collision asks to copy instead of overwrite
        await storyStore.saveStory(storyId, story as Record<string, unknown>);
        const epubFile = new File([epubBytes], epubResult.filename, {
            type: 'application/epub+zip'
        });
        const parsedPayload = await parseStoryImportFile(epubFile);
        const imported = await persistImportedStory(parsedPayload, {
            confirmOverwrite: async () => 'copy',
            storyStore,
            imageStore,
            audioStore: mockAudioStore
        });

        if (!imported) throw new Error('The copy was not imported');
        expect(imported.storyId).not.toBe(storyId);
        expect(String(imported.story.title)).toContain('(Imported ');
        expect(imported.importedAudioCount).toBe(1);
        expect(imported.totalDraftedScenes).toBe(1);
        expect(imported.coverUrl).toBe(SAMPLE_TINY_PNG_DATA_URL);

        const restoredAudio = await mockAudioStore.getSceneAudio(imported.storyId, 0, 0);
        expect(restoredAudio?.blob.size).toBe(4);

        // The sequence MP3 travels in the EPUB too, and comes back under the imported story.
        expect(loadedZip.file('OEBPS/Audio/sequence_0.mp3')).not.toBeNull();
        const restoredSequence = sequenceClips.find((clip) => clip.storyId === imported.storyId);
        expect(restoredSequence).toMatchObject({
            seqIdx: 0,
            durationSec: 40,
            includedSceneIndices: [0],
            sceneHashes: { '0': computeSceneProseHash(story.prose['0-0'].final) }
        });
        expect(restoredSequence?.blob.size).toBe(5);

        // Replacing the story here keeps the text it had in History, and gives up its audio.
        const addPoint = vi.fn(async () => null);
        const before = await storyStore.loadStory(storyId);
        const replaced = await persistImportedStory(
            { ...parsedPayload, zipInstance: null },
            {
                confirmOverwrite: async () => 'replace',
                storyStore,
                imageStore,
                audioStore: mockAudioStore,
                restorePointStore: { add: addPoint }
            }
        );
        expect(replaced?.storyId).toBe(storyId);
        expect(addPoint).toHaveBeenCalledWith(storyId, before, 'before', 'Before replacing it with an import');
        expect(await mockAudioStore.getSceneAudio(storyId, 0, 0)).toBeNull();
    });

    it('ranks lore via BM25 lexical search and falls back cleanly in hybridSearchCanon when embeddings fail', async () => {
        const lore = [
            {
                id: 'l1',
                topic: 'Sunken Lantern',
                detail: 'A brass beacon beneath the breakwater that reveals shoals.',
                related_to: ['Tide Guild'],
                valid_from_act: 1
            },
            {
                id: 'l2',
                topic: 'Tide Guild',
                detail: 'Harbor pilots who maintain the breakwater beacons.',
                valid_from_act: 1
            },
            {
                id: 'l3',
                topic: 'Future Vault',
                detail: 'Restricted Act 3 archive.',
                valid_from_act: 3
            }
        ];

        const filtered = searchLoreLexical('brass beacon Sunken Lantern', lore, {
            filterFn: (meta) => Number(meta.valid_from_act || 1) <= 1,
            limit: 2,
            threshold: 0.05
        });
        expect(filtered[0]?.metadata.topic).toBe('Sunken Lantern');
        expect(filtered.every((item) => item.metadata.topic !== 'Future Vault')).toBe(true);

        const retrieved = await hybridSearchCanon({
            storyId: 's1',
            query: 'Sunken Lantern breakwater beacon',
            entries: lore.map((l) => ({
                id: l.id,
                topic: l.topic,
                statement: l.detail,
                entity_ids: ['world_main'],
                category: 'general',
                scope: 'global',
                authority: 'user_canon',
                salience: 0.8,
                created_coord: '0.0',
                status: 'active'
            })),
            embedder: {
                isConfigured: () => true,
                getProviderLabel: () => 'test',
                getEmbedding: async () => {
                    throw new Error('embedding offline');
                }
            },
            vectorStore: {
                add: async () => {},
                getByStory: async () => [],
                deleteById: async () => {},
                search: async () => [],
                checkRedundancy: async () => null
            },
            limit: 3
        });

        const topics = retrieved.hits.map((r) => r.entry.topic);
        expect(topics).toContain('Sunken Lantern');
    });
});
