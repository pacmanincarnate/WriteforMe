/**
 * @module services/export/epubPackageBuilder
 * EPUB package assembly: EPUB 3 navigation document, sequence MP3 embedding, NCX table
 * of contents, OPF package document, and the META-INF/story.json database export.
 */

import { isJoinedAudioCurrent, type AudioStoryLike } from '@/domain/audio';
import { escapeXml } from '@/utils';
import type {
    EpubAudioManifestItem,
    EpubBuildContext,
    EpubExportDependencies,
    EpubSequenceAudioManifestItem
} from './epubExportTypes';
import type { StoryExportInput } from './audioDramaTxtExport';

export function writeNavigationDocument(ctx: EpubBuildContext): void {
    // nav.xhtml sits in Text/ beside the pages, so its links are bare file names.
    const navListItems = ctx.navItems
        .map(
            (item) => `    <li class="level-${item.level}"><a href="${item.file}">${escapeXml(item.heading)}</a></li>`
        )
        .join('\n');
    const navHtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
<title>Contents</title>
<style>
body { font-family: sans-serif; line-height: 1.6; padding: 1em; }
nav ol { list-style-type: none; padding-left: 0; }
li.level-1 { font-weight: bold; margin-top: 1em; font-size: 1.1em; }
li.level-2 { margin-left: 1.2em; font-weight: 600; font-size: 1em; }
li.level-3 { margin-left: 2.4em; font-weight: normal; font-size: 0.95em; }
a { color: #8a6d3b; text-decoration: none; }
a:hover { text-decoration: underline; }
</style>
</head>
<body>
<nav epub:type="toc" id="toc">
  <h1>Contents</h1>
  <ol>
${navListItems}
  </ol>
</nav>
</body>
</html>`;
    ctx.textFolder.file('nav.xhtml', navHtml);
    ctx.manifestItems.push(
        `<item id="nav" href="Text/nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`
    );
}

export async function embedSequenceAudio(
    ctx: EpubBuildContext,
    story: StoryExportInput,
    targetAudioStore: NonNullable<EpubExportDependencies['audioStore']>,
    sequenceAudioManifest: Record<string, EpubSequenceAudioManifestItem>
): Promise<void> {
    // 5. NCX (TOC)
    // Sequence MP3s are stored apart from scene audio. They are not shown in the book, but they
    // travel with it so the EPUB holds everything the story has.
    if (story.id && typeof targetAudioStore.getAllStorySequenceAudioRecords === 'function') {
        try {
            const sequenceRecords = await targetAudioStore.getAllStorySequenceAudioRecords(story.id);
            for (const rec of sequenceRecords || []) {
                if (!rec || !rec.blob) continue;
                const seqIdx = Number(rec.seqIdx);
                if (!isJoinedAudioCurrent(story as AudioStoryLike, seqIdx, rec.sceneHashes)) continue;
                const audioFilename = `sequence_${seqIdx}.mp3`;
                ctx.audioFolder.file(audioFilename, await rec.blob.arrayBuffer(), {
                    compression: 'STORE'
                });
                ctx.manifestItems.push(
                    `<item id="audio_sequence_${seqIdx}" href="Audio/${audioFilename}" media-type="audio/mpeg"/>`
                );
                sequenceAudioManifest[String(seqIdx)] = {
                    href: `Audio/${audioFilename}`,
                    durationSec: rec.durationSec || 0,
                    includedSceneIndices: rec.includedSceneIndices || [],
                    totalScenesInStructure: rec.totalScenesInStructure || 0,
                    sceneHashes: rec.sceneHashes || {}
                };
            }
        } catch (sequenceAudioErr) {
            console.warn('Could not fetch sequence audio for EPUB export:', sequenceAudioErr);
        }
    }
}

export function writeNcx(ctx: EpubBuildContext, story: StoryExportInput): void {
    const ncx = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE ncx PUBLIC "-//NISO//DTD ncx 2005-1//EN" "http://www.daisy.org/z3986/2005/ncx-2005-1.dtd">
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
   <head>
      <meta name="dtb:uid" content="urn:ellipsisprose:${escapeXml(story.id || 'untitled')}"/>
      <meta name="dtb:depth" content="3"/>
      <meta name="dtb:totalPageCount" content="0"/>
      <meta name="dtb:maxPageNumber" content="0"/>
   </head>
   <docTitle><text>${escapeXml(story.title || 'Untitled Story')}</text></docTitle>
   <navMap>
      ${ctx.tocPoints.join('\n')}
   </navMap>
</ncx>`;
    ctx.oebps.file('toc.ncx', ncx);
}

export function writeOpfPackage(
    ctx: EpubBuildContext,
    story: StoryExportInput,
    imagesMap: Record<string, string>,
    modified: Date
): void {
    // 6. OPF
    let opfMetadata = `
      <dc:title>${escapeXml(story.title || 'Untitled Story')}</dc:title>
      <dc:language>en</dc:language>
      <meta property="dcterms:modified">${modified.toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
      <dc:identifier id="BookId">urn:ellipsisprose:${escapeXml(story.id || 'untitled')}</dc:identifier>
`;
    if (story.author) opfMetadata += `      <dc:creator>${escapeXml(story.author)}</dc:creator>\n`;
    if (imagesMap.cover) {
        opfMetadata += `      <meta name="cover" content="cover-image"/>\n`;
    }

    const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="BookId" version="3.0">
   <metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
      ${opfMetadata}
   </metadata>
   <manifest>
      <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
      ${ctx.manifestItems.join('\n      ')}
   </manifest>
   <spine toc="ncx">
      ${ctx.spineItems.join('\n      ')}
   </spine>
</package>`;
    ctx.oebps.file('content.opf', opf);
}

export function writeStoryJson(
    ctx: EpubBuildContext,
    story: StoryExportInput,
    imagesMap: Record<string, string>,
    audioManifest: Record<string, EpubAudioManifestItem>,
    sequenceAudioManifest: Record<string, EpubSequenceAudioManifestItem>
): void {
    // Embed Database JSON info in META-INF/story.json
    const dbExport: {
        story: StoryExportInput;
        images: Record<string, string>;
        audioManifest: Record<string, EpubAudioManifestItem>;
        sequenceAudioManifest: Record<string, EpubSequenceAudioManifestItem>;
    } = {
        story,
        images: {},
        audioManifest,
        sequenceAudioManifest
    };
    if (imagesMap.cover && story.id) {
        dbExport.images[`cover_${story.id}`] = imagesMap.cover;
    }
    Object.keys(imagesMap).forEach((key) => {
        if (key !== 'cover') {
            dbExport.images[key] = imagesMap[key];
        }
    });
    ctx.metaInfFolder.file('story.json', JSON.stringify(dbExport));
}
