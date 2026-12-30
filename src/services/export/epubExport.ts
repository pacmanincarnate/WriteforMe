/**
 * @module services/export/epubExport
 * Full EPUB 3.0 builder & downloader embedding cover, scene illustrations, beat art,
 * MP3 audio drama tracks, an optional appendix of cast and lore, and `META-INF/story.json`, which
 * holds the whole story so that Import can restore it.
 */

import { outOfDateRecordings, type AudioStoryLike } from '@/domain/audio';
import { scenePictureKey } from '@/domain/story';
import { ensureJSZip } from '@/services/documents';
import {
    audioStore as defaultAudioStore,
    imageStore as defaultImageStore,
    type SceneAudioRecord
} from '@/services/storage';
import { escapeXml } from '@/utils';
import type { StoryExportInput } from './audioDramaTxtExport';
import { buildStoryExportFilename } from './exportFilename';
import { buildActChapters } from './epubChapterBuilder';
import { buildAppendix } from './epubAppendixBuilder';
import { appendixSubjects, buildLinkableIndex, createFirstUseLinker } from './epubLinkIndex';
import {
    embedSequenceAudio,
    writeNavigationDocument,
    writeNcx,
    writeOpfPackage,
    writeStoryJson
} from './epubPackageBuilder';
import { dataUrlToBlob, getMimeAndExt, openNavPoint, requireFolder, XHTML_OPEN } from './epubXmlHelpers';
import type {
    EpubAudioManifestItem,
    EpubBuildContext,
    EpubCastEntity,
    EpubExportDependencies,
    EpubExportResult,
    EpubSequenceAudioManifestItem
} from './epubExportTypes';

/** Builds a self-contained EPUB 3.0 archive Blob for the given story and its stored media assets. */
export async function buildStoryEpubBlob(
    story: StoryExportInput,
    deps: EpubExportDependencies = {}
): Promise<EpubExportResult> {
    const JSZip = await ensureJSZip();
    const targetImageStore = deps.imageStore ?? defaultImageStore;
    const targetAudioStore = deps.audioStore ?? defaultAudioStore;

    const zip = new JSZip();

    // Fetch all image keys for this story from IndexedDB / Disk Vault
    const imagesMap: Record<string, string> = {};
    if (story.id) {
        const coverData = await targetImageStore.getImage(`cover_${story.id}`);
        if (coverData) {
            imagesMap.cover = coverData;
        }

        const imagePromises: Array<Promise<void>> = [];
        const allBeatKeys = Object.keys(story.beats || {});
        allBeatKeys.forEach((beatKey) => {
            const beats = story.beats?.[beatKey] || [];
            beats.forEach((_, bi) => {
                const imgKey = `beat_${story.id}_${beatKey}_${bi}`;
                imagePromises.push(
                    targetImageStore.getImage(imgKey).then((dataUrl) => {
                        if (dataUrl) imagesMap[imgKey] = dataUrl;
                    })
                );
            });
        });

        ((story.cast || []) as EpubCastEntity[]).forEach((char) => {
            if (!char || !char.id) return;
            const portKey = `portrait_${story.id}_${char.id}`;
            imagePromises.push(
                targetImageStore.getImage(portKey).then((dataUrl) => {
                    if (dataUrl) imagesMap[portKey] = dataUrl;
                })
            );
        });

        const sceneKeysSet = new Set(Object.keys(story.prose || {}));
        (story.sequences || []).forEach((seq, qi) => {
            (seq.scenes || []).forEach((_, si) => {
                sceneKeysSet.add(`${qi}-${si}`);
            });
        });
        sceneKeysSet.forEach((sId) => {
            const [sequence, scene] = sId.split('-').map(Number);
            const own = scenePictureKey(story, sequence, scene);
            if (!own) return;
            const sceneImgKey = `scene_${story.id}_${own}`;
            imagePromises.push(
                targetImageStore.getImage(sceneImgKey).then((dataUrl) => {
                    if (dataUrl) imagesMap[sceneImgKey] = dataUrl;
                })
            );
        });

        await Promise.all(imagePromises);
    }

    // Fetch all audio records for this story from AudioStore
    const audioMap: Record<string, { rec: SceneAudioRecord; buffer: ArrayBuffer }> = {};
    let oldRecordings: string[] = [];
    if (story.id) {
        try {
            const recordings = await targetAudioStore.getAllStoryAudioRecords(story.id);
            oldRecordings = outOfDateRecordings(recordings, story as AudioStoryLike);
            for (const rec of recordings) {
                if (rec && rec.blob) {
                    const buffer =
                        typeof rec.blob.arrayBuffer === 'function'
                            ? await rec.blob.arrayBuffer()
                            : new Uint8Array(await new Response(rec.blob).arrayBuffer()).buffer;
                    audioMap[`${rec.seqIdx}-${rec.sceneIdx}`] = { rec, buffer };
                }
            }
        } catch (audioFetchErr) {
            console.warn('Could not fetch story audio for EPUB export:', audioFetchErr);
        }
    }
    const audioManifest: Record<string, EpubAudioManifestItem> = {};
    const sequenceAudioManifest: Record<string, EpubSequenceAudioManifestItem> = {};

    // 1. Mimetype (must be first, no compression)
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

    // 2. Container
    const metaInfFolder = requireFolder(zip, 'META-INF');
    metaInfFolder.file(
        'container.xml',
        `<?xml version="1.0" ?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
   <rootfiles>
      <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
   </rootfiles>
</container>`
    );

    const oebps = requireFolder(zip, 'OEBPS');
    const textFolder = requireFolder(oebps, 'Text');
    const imagesFolder = requireFolder(oebps, 'Images');
    const audioFolder = requireFolder(oebps, 'Audio');

    const manifestItems: string[] = [];
    const spineItems: string[] = [];
    const tocPoints: string[] = [];
    const navItems: EpubBuildContext['navItems'] = [];
    const ctx: EpubBuildContext = {
        textFolder,
        imagesFolder,
        audioFolder,
        oebps,
        metaInfFolder,
        manifestItems,
        spineItems,
        tocPoints,
        navItems,
        playOrder: 1
    };

    // 2.1 Cover image (if exists)
    if (imagesMap.cover) {
        const { mime: coverMime, ext } = getMimeAndExt(imagesMap.cover);
        const coverImgFilename = `cover.${ext}`;
        const coverBlob = dataUrlToBlob(imagesMap.cover);
        ctx.imagesFolder.file(coverImgFilename, coverBlob);

        ctx.manifestItems.push(
            `<item id="cover-image" href="Images/${coverImgFilename}" media-type="${coverMime}"/>`
        );

        const coverFilename = 'Cover.xhtml';
        const coverHtml = `${XHTML_OPEN}
<head>
<title>Cover</title>
<style>
  body { margin: 0; padding: 0; text-align: center; background-color: #000000; }
  div { margin: 0; padding: 0; height: 100%; display: flex; align-items: center; justify-content: center; }
  img { max-width: 100%; max-height: 100%; object-fit: contain; }
</style>
</head>
<body>
<div>
  <img src="../Images/${coverImgFilename}" alt="Cover" />
</div>
</body>
</html>`;
        ctx.textFolder.file(coverFilename, coverHtml);
        ctx.manifestItems.push(
            `<item id="coverpage" href="Text/${coverFilename}" media-type="application/xhtml+xml"/>`
        );
        ctx.spineItems.push(`<itemref idref="coverpage"/>`);
        ctx.tocPoints.push(`${openNavPoint(ctx, 'Cover', coverFilename)}</navPoint>`);
    }

    // 3. Title Page
    const titleFilename = 'Title.xhtml';
    const titleHtml = `${XHTML_OPEN}
<head><title>Title Page</title>
<style>body { text-align: center; margin-top: 30%; }</style></head>
<body>
<h1>${escapeXml(story.title || 'Untitled Story')}</h1>
${story.author ? `<p>${escapeXml(story.author)}</p>\n` : ''}<p>Written with EllipsisProse</p>
</body>
</html>`;
    ctx.textFolder.file(titleFilename, titleHtml);
    ctx.manifestItems.push(
        `<item id="titlepage" href="Text/${titleFilename}" media-type="application/xhtml+xml"/>`
    );
    ctx.spineItems.push(`<itemref idref="titlepage"/>`);
    ctx.tocPoints.push(`${openNavPoint(ctx, 'Title Page', titleFilename)}</navPoint>`);

    if (deps.appendix) {
        const { castList, ledgerList } = appendixSubjects(story);
        const { linkableItems, searchTerms } = buildLinkableIndex(castList, ledgerList);
        const { linkFirstUsesInHtml, firstUseCitations } = createFirstUseLinker(searchTerms);
        buildActChapters(ctx, story, imagesMap, audioMap, audioManifest, linkFirstUsesInHtml);
        buildAppendix(ctx, story, imagesMap, castList, ledgerList, linkableItems, firstUseCitations);
    } else {
        buildActChapters(ctx, story, imagesMap, audioMap, audioManifest);
    }
    writeNavigationDocument(ctx);
    await embedSequenceAudio(ctx, story, targetAudioStore, sequenceAudioManifest);
    writeNcx(ctx, story);
    writeOpfPackage(ctx, story, imagesMap, deps.date ?? new Date());
    writeStoryJson(ctx, story, imagesMap, audioManifest, sequenceAudioManifest);

    // 7. Generate
    const content = await zip.generateAsync({ type: 'blob' });
    const filename = buildStoryExportFilename(story, {
        format: 'epub',
        ext: 'epub',
        scopeTag: deps.appendix ? 'Cast_and_Lore' : undefined,
        date: deps.date,
        increment: deps.increment ?? false
    });
    return {
        blob: content,
        filename,
        audioCount: Object.keys(audioManifest).length,
        oldAudioCount: oldRecordings.filter((place) => audioManifest[place]).length
    };
}

/** Builds an EPUB 3.0 archive and triggers browser download. */
export async function exportStoryEpub(
    story: StoryExportInput,
    deps: EpubExportDependencies = {}
): Promise<EpubExportResult> {
    const result = await buildStoryEpubBlob(story, {
        ...deps,
        increment: deps.increment ?? true
    });
    const url = URL.createObjectURL(result.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = result.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return result;
}

export type { EpubExportDependencies, EpubExportResult } from './epubExportTypes';
