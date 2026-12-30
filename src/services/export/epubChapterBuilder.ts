/**
 * @module services/export/epubChapterBuilder
 * EPUB body generation: a page per act and per chapter (a sequence), with beat art,
 * scene illustrations, and EPUB 3.0 scene audio drama MP3 embedding.
 */

import {
    actForSequence,
    actHeading,
    chapterHeading,
    formOf,
    parseActNumber,
    scenePictureKey,
    sequenceTitle
} from '@/domain/story';
import type { SceneAudioRecord } from '@/services/storage';
import type { Sequence } from '@/types';
import { escapeXml, parseMarkdown } from '@/utils';
import type { StoryExportInput } from './audioDramaTxtExport';
import {
    dataUrlToBlob,
    getChaptersForAct,
    getMimeAndExt,
    openNavPoint,
    toXhtml,
    XHTML_OPEN
} from './epubXmlHelpers';
import type { EpubAudioManifestItem, EpubBuildContext, EpubValidSceneItem } from './epubExportTypes';

/** The scenes of a sequence that have text, in order. */
function writtenScenes(story: StoryExportInput, actIdx: number, seqIdx: number): EpubValidSceneItem[] {
    const rawSeqScenes =
        story.scenes?.[`${seqIdx}`] || story.scenes?.[`${actIdx}-${seqIdx}`] || story.scenes?.['0-0'] || [];
    const written: EpubValidSceneItem[] = [];
    rawSeqScenes.forEach((scene, sceneIdx) => {
        const sId = `${seqIdx}-${sceneIdx}`;
        const beats = story.beats?.[sId] || story.beats?.[`${sId}-0`] || [];
        const prose = story.prose?.[sId] || story.prose?.[`${sId}-0`];
        const proseText = typeof prose === 'string' ? prose : String(prose?.final || prose?.draft || '');
        if (proseText.trim()) written.push({ scene, sceneIdx, sId, beats, prose, proseText });
    });
    return written;
}

const sceneName = ({ scene, sceneIdx }: EpubValidSceneItem): string =>
    scene?.title?.trim() || `Scene ${sceneIdx + 1}`;
const sceneAnchor = ({ sceneIdx }: EpubValidSceneItem): string => `scene-${sceneIdx + 1}`;

export function buildActChapters(
    ctx: EpubBuildContext,
    story: StoryExportInput,
    imagesMap: Record<string, string>,
    audioMap: Record<string, { rec: SceneAudioRecord; buffer: ArrayBuffer }>,
    audioManifest: Record<string, EpubAudioManifestItem>,
    linkFirstUsesInHtml?: (htmlContent: string, chapFilename: string, chapHeading: string) => string
): void {
    (story.acts || []).forEach((act, actIdx) => {
        const actNum = parseActNumber(act.number, actIdx + 1);
        const heading = actHeading(actNum, act.title);

        const actChapters = getChaptersForAct(story.chapters, actIdx);
        const seqList: Array<Partial<Sequence> & { origIdx: number }> =
            story.sequences && story.sequences.length > 0
                ? story.sequences.map((seq, sIdx) => ({ ...seq, origIdx: sIdx }))
                : actChapters.map((ch, cIdx) => ({
                      number: ch.number || cIdx + 1,
                      title: ch.title || `Sequence ${cIdx + 1}`,
                      parent_act: actNum,
                      origIdx: cIdx
                  }));

        const chapters = seqList
            .filter(
                (seq) =>
                    parseActNumber(
                        seq.parent_act,
                        actForSequence(Number(seq.number) || seq.origIdx + 1, formOf(story))
                    ) === actNum
            )
            .map((sequence) => ({ sequence, validScenes: writtenScenes(story, actIdx, sequence.origIdx) }))
            .filter(({ validScenes }) => validScenes.length > 0);
        if (chapters.length === 0) return;

        const actFilename = `Act_${actNum}.xhtml`;
        const actHtml = `${XHTML_OPEN}
<head><title>${escapeXml(heading)}</title>
<style>body { text-align: center; margin-top: 30%; font-family: sans-serif; }</style></head>
<body>
<h1>${escapeXml(heading)}</h1>
</body>
</html>`;
        ctx.textFolder.file(actFilename, actHtml);
        const actId = `act_${actNum}`;
        ctx.manifestItems.push(
            `<item id="${actId}" href="Text/${actFilename}" media-type="application/xhtml+xml"/>`
        );
        ctx.spineItems.push(`<itemref idref="${actId}"/>`);
        ctx.navItems.push({ file: actFilename, heading, level: 1 });

        let actNavPoint = openNavPoint(ctx, heading, actFilename);

        chapters.forEach(({ sequence, validScenes }) => {
            // A chapter is a sequence with the number it has there, as in the Reading Room.
            const seqIdx = sequence.origIdx;
            const chapNum = Number(sequence.number) || seqIdx + 1;
            const chapHeading = chapterHeading(chapNum, sequenceTitle(sequence.title));
            // Two sequences can carry the same number, so the file goes by the place.
            const chapFilename = `Chapter_${seqIdx + 1}.xhtml`;

            let chapterBody = '';
            validScenes.forEach((item, itemIdx) => {
                if (itemIdx > 0) {
                    chapterBody += `\n<hr class="scene-divider" style="border: 0; border-top: 1px solid #ccc; margin: 2em auto; width: 50%;" />\n`;
                }

                // Scene Illustration
                const sceneImgKey = `scene_${story.id}_${scenePictureKey(story, seqIdx, item.sceneIdx)}`;
                const sceneImgData =
                    imagesMap[sceneImgKey] ||
                    imagesMap[`scene_${story.id}_${actIdx}-${seqIdx}-${item.sceneIdx}`];
                let sceneIllustrationHtml = '';
                if (sceneImgData && typeof sceneImgData === 'string' && sceneImgData.includes(',')) {
                    try {
                        const { mime: sMime, ext: sExt } = getMimeAndExt(sceneImgData);
                        const sFilename = `scene_${seqIdx}_${item.sceneIdx}.${sExt}`;
                        const sImgId = `img_scene_${seqIdx}_${item.sceneIdx}`;
                        const sBlob = dataUrlToBlob(sceneImgData);
                        ctx.imagesFolder.file(sFilename, sBlob);
                        ctx.manifestItems.push(
                            `<item id="${sImgId}" href="Images/${sFilename}" media-type="${sMime}"/>`
                        );
                        const sTitle = sceneName(item);
                        sceneIllustrationHtml = `\n<div class="scene-illustration" style="text-align: center; margin: 2em 0 1.5em 0;"><img src="../Images/${sFilename}" style="max-width: 100%; height: auto; border-radius: 6px;" alt="${escapeXml(sTitle)}" /></div>\n`;
                    } catch (e) {
                        console.warn('Failed to attach scene illustration to EPUB:', e);
                    }
                }

                let sceneProseHtml = parseMarkdown(item.proseText);

                item.beats.forEach((_, bi) => {
                    const imgKey = `beat_${story.id}_${item.sId}_${bi}`;
                    const imgData =
                        imagesMap[imgKey] ||
                        imagesMap[`beat_${story.id}_${actIdx}-${seqIdx}-${item.sceneIdx}_${bi}`] ||
                        imagesMap[`beat_${story.id}_0-0-0_${bi}`];
                    if (imgData && typeof imgData === 'string' && imgData.includes(',')) {
                        try {
                            const { mime: imgMime, ext: imgExt } = getMimeAndExt(imgData);
                            const imgFilename = `beat_${seqIdx}_${item.sceneIdx}_${bi}.${imgExt}`;
                            const imgId = `img_${seqIdx}_${item.sceneIdx}_${bi}`;

                            const imgBlob = dataUrlToBlob(imgData);
                            ctx.imagesFolder.file(imgFilename, imgBlob);

                            ctx.manifestItems.push(
                                `<item id="${imgId}" href="Images/${imgFilename}" media-type="${imgMime}"/>`
                            );
                            sceneProseHtml += `\n<div style="text-align: center; margin: 1.5em 0;"><img src="../Images/${imgFilename}" style="max-width: 100%; height: auto; border-radius: 4px;" alt="Beat Image" /></div>\n`;
                        } catch (e) {
                            console.warn('Failed to attach beat image to EPUB:', e);
                        }
                    }
                });

                // Scene Audio Drama MP3 Embed (EPUB 3.0)
                let sceneAudioPlayerHtml = '';
                const audioEntry = audioMap[item.sId];
                if (audioEntry && audioEntry.rec && audioEntry.buffer) {
                    const audioRec = audioEntry.rec;
                    try {
                        const audioFilename = `scene_${seqIdx}_${item.sceneIdx}.mp3`;
                        const audioItemId = `audio_scene_${seqIdx}_${item.sceneIdx}`;
                        ctx.audioFolder.file(audioFilename, audioEntry.buffer, { compression: 'STORE' });
                        ctx.manifestItems.push(
                            `<item id="${audioItemId}" href="Audio/${audioFilename}" media-type="audio/mpeg"/>`
                        );
                        audioManifest[item.sId] = {
                            href: `Audio/${audioFilename}`,
                            durationSec: audioRec.durationSec || 0,
                            textHash: audioRec.textHash || '',
                            voiceSigHash: audioRec.voiceSigHash || '',
                            updatedAt: audioRec.updatedAt || 0,
                            cueCount: audioRec.cueCount || 0,
                            cueTimeline: Array.isArray(audioRec.cueTimeline) ? audioRec.cueTimeline : null
                        };
                        const durSec = Math.round(audioRec.durationSec || 0);
                        const length = durSec > 0 ? ` (${Math.floor(durSec / 60)}m ${durSec % 60}s)` : '';
                        sceneAudioPlayerHtml = `\n<div class="scene-audio-player" style="margin: 1.5em 0; padding: 12px 16px; background: #faf7f2; border: 1px solid #e7dfd4; border-radius: 10px; display: flex; flex-direction: column; gap: 6px;">\n  <div style="font-size: 0.85em; font-family: sans-serif; font-weight: bold; color: #8a6d3b;">${escapeXml(sceneName(item))}${length}</div>\n  <audio controls="controls" preload="metadata" style="width: 100%;">\n    <source src="../Audio/${audioFilename}" type="audio/mpeg" />\n    Your EPUB reader does not support audio playback.\n  </audio>\n</div>\n`;
                    } catch (aErr) {
                        console.warn('Failed to attach scene audio to EPUB:', aErr);
                    }
                }

                chapterBody += `<div id="${sceneAnchor(item)}">${sceneAudioPlayerHtml}${sceneIllustrationHtml}${sceneProseHtml}\n</div>`;
            });

            if (linkFirstUsesInHtml) {
                chapterBody = linkFirstUsesInHtml(chapterBody, chapFilename, chapHeading);
            }
            chapterBody = toXhtml(chapterBody);

            const chapterHtml = `${XHTML_OPEN}
<head>
<title>${escapeXml(chapHeading)}</title>
<style>
body { font-family: sans-serif; line-height: 1.6; padding: 1em; }
p { margin-bottom: 1em; text-indent: 0; }
.beat p { text-indent: 1.5em; }
h1 { text-align: center; margin-bottom: 2em; }
.scene-divider { text-align: center; margin: 2em auto; border: 0; border-top: 1px solid #ccc; width: 50%; }
.scene-illustration { text-align: center; margin: 2em auto; max-width: 100%; }
.scene-illustration img { max-width: 100%; height: auto; border-radius: 6px; }
a.appendix-ref { color: inherit; text-decoration: underline dotted #888; text-underline-offset: 2px; }
a.appendix-ref:hover { text-decoration: underline; color: #8a6d3b; }
</style>
</head>
<body>
<h1>${escapeXml(chapHeading)}</h1>
${chapterBody}
</body>
</html>`;
            ctx.textFolder.file(chapFilename, chapterHtml);
            const chapFileId = `chapter_${seqIdx + 1}`;
            ctx.manifestItems.push(
                `<item id="${chapFileId}" href="Text/${chapFilename}" media-type="application/xhtml+xml"/>`
            );
            ctx.spineItems.push(`<itemref idref="${chapFileId}"/>`);
            ctx.navItems.push({ file: chapFilename, heading: chapHeading, level: 2 });
            actNavPoint += `\n${openNavPoint(ctx, chapHeading, chapFilename)}`;
            // One scene is the chapter itself.
            (validScenes.length > 1 ? validScenes : []).forEach((item) => {
                const file = `${chapFilename}#${sceneAnchor(item)}`;
                const heading = sceneName(item);
                ctx.navItems.push({ file, heading, level: 3 });
                actNavPoint += `\n${openNavPoint(ctx, heading, file)}</navPoint>`;
            });
            actNavPoint += `</navPoint>`;
        });

        actNavPoint += `</navPoint>`;
        ctx.tocPoints.push(actNavPoint);
    });
}
