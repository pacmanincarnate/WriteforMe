/**
 * @module services/export/epubChapterBuilder
 * EPUB body generation: act/sequence/chapter XHTML pages from scenes, with beat art,
 * scene illustrations, and EPUB 3.0 scene audio drama MP3 embedding.
 */

import { actForSequence, formOf, parseActNumber } from '@/domain/story';
import type { SceneAudioRecord } from '@/services/storage';
import type { Sequence } from '@/types';
import { escapeXml, parseMarkdown } from '@/utils';
import type { StoryExportInput } from './audioDramaTxtExport';
import {
    dataUrlToBlob,
    ensureXhtmlVoidTags,
    getChaptersForAct,
    getMimeAndExt,
    isActionScene
} from './epubXmlHelpers';
import type {
    EpubAudioManifestItem,
    EpubBuildContext,
    EpubValidSceneItem
} from './epubExportTypes';

export function buildActChapters(
    ctx: EpubBuildContext,
    story: StoryExportInput,
    imagesMap: Record<string, string>,
    audioMap: Record<string, { rec: SceneAudioRecord; buffer: ArrayBuffer }>,
    audioManifest: Record<string, EpubAudioManifestItem>,
    linkFirstUsesInHtml: (htmlContent: string, chapFilename: string, chapHeading: string) => string
): void {
    (story.acts || []).forEach((act, actIdx) => {
        const actNum = parseActNumber(act.number, actIdx + 1);
        const actTitle = act.title ? act.title.trim() : '';
        const actHeading = actTitle ? `Act ${actNum} - ${actTitle}` : `Act ${actNum}`;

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

        const actSequences = seqList.filter(
            (seq) =>
                parseActNumber(
                    seq.parent_act,
                    actForSequence(Number(seq.number) || seq.origIdx + 1, formOf(story))
                ) === actNum
        );
        if (actSequences.length === 0) return;

        const actFilename = `Act_${actNum}.xhtml`;
        const actHtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>${escapeXml(actHeading)}</title>
<style>body { text-align: center; margin-top: 30%; font-family: sans-serif; }</style></head>
<body>
<h1>${escapeXml(actHeading)}</h1>
</body>
</html>`;
        ctx.textFolder.file(actFilename, actHtml);
        const actId = `act_${actNum}`;
        ctx.manifestItems.push(
            `<item id="${actId}" href="Text/${actFilename}" media-type="application/xhtml+xml"/>`
        );
        ctx.spineItems.push(`<itemref idref="${actId}"/>`);
        ctx.navItems.push({ href: `Text/${actFilename}`, heading: actHeading, level: 1 });

        let actNavPoint = `<navPoint id="navPoint-${ctx.playOrder}" ctx.playOrder="${ctx.playOrder}">
<navLabel><text>${escapeXml(actHeading)}</text></navLabel>
<content src="Text/${actFilename}"/>`;
        ctx.playOrder++;

        actSequences.forEach((sequence, seqInActIdx) => {
            const seqIdx = sequence.origIdx;
            const partNum = seqInActIdx + 1;
            const seqTitle = sequence.title ? sequence.title.trim() : '';
            const partHeading = seqTitle ? `Part ${partNum} - ${seqTitle}` : `Part ${partNum}`;

            const rawSeqScenes =
                story.scenes?.[`${seqIdx}`] ||
                story.scenes?.[`${actIdx}-${seqIdx}`] ||
                story.scenes?.['0-0'] ||
                [];
            if (rawSeqScenes.length === 0) return;

            const validScenes: EpubValidSceneItem[] = [];
            rawSeqScenes.forEach((scene, sceneIdx) => {
                const sId = `${seqIdx}-${sceneIdx}`;
                const beats = story.beats?.[sId] || story.beats?.[`${sId}-0`] || [];
                const prose = story.prose?.[sId] || story.prose?.[`${sId}-0`];
                const proseText =
                    typeof prose === 'string'
                        ? prose
                        : String(prose?.final || prose?.draft || '');
                if (proseText && proseText.trim()) {
                    validScenes.push({
                        scene,
                        sceneIdx,
                        sId,
                        beats,
                        prose,
                        proseText
                    });
                }
            });

            if (validScenes.length === 0) return;

            const seqFilename = `Act_${actNum}_Part_${partNum}.xhtml`;
            const seqHtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>${escapeXml(partHeading)}</title>
<style>body { text-align: center; margin-top: 30%; font-family: sans-serif; }</style></head>
<body>
<h1>${escapeXml(partHeading)}</h1>
</body>
</html>`;
            ctx.textFolder.file(seqFilename, seqHtml);
            const seqFileId = `part_${actNum}_${partNum}`;
            ctx.manifestItems.push(
                `<item id="${seqFileId}" href="Text/${seqFilename}" media-type="application/xhtml+xml"/>`
            );
            ctx.spineItems.push(`<itemref idref="${seqFileId}"/>`);
            ctx.navItems.push({ href: `Text/${seqFilename}`, heading: partHeading, level: 2 });

            actNavPoint += `
<navPoint id="navPoint-${ctx.playOrder}" ctx.playOrder="${ctx.playOrder}">
<navLabel><text>${escapeXml(partHeading)}</text></navLabel>
<content src="Text/${seqFilename}"/>`;
            ctx.playOrder++;

            const chapters: Array<{ chapNum: number; title: string; items: EpubValidSceneItem[] }> = [];
            let currentChapter: { chapNum: number; title: string; items: EpubValidSceneItem[] } | null =
                null;

            validScenes.forEach((item) => {
                const isAction = isActionScene(item.scene, item.sceneIdx);
                if (isAction || !currentChapter) {
                    currentChapter = {
                        chapNum: chapters.length + 1,
                        title: item.scene && item.scene.title ? item.scene.title.trim() : '',
                        items: [item]
                    };
                    chapters.push(currentChapter);
                } else {
                    currentChapter.items.push(item);
                }
            });

            chapters.forEach((chap) => {
                const chapTitle = chap.title;
                const chapHeading = chapTitle
                    ? `Chapter ${chap.chapNum} - ${chapTitle}`
                    : `Chapter ${chap.chapNum}`;
                const chapFilename = `Act_${actNum}_Part_${partNum}_Chap_${chap.chapNum}.xhtml`;

                let chapterBody = '';
                chap.items.forEach((item, itemIdx) => {
                    if (itemIdx > 0) {
                        chapterBody += `\n<hr class="scene-divider" style="border: 0; border-top: 1px solid #ccc; margin: 2em auto; width: 50%;" />\n`;
                    }

                    // Scene Illustration
                    const sceneImgKey = `scene_${story.id}_${item.sId}`;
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
                            const sTitle =
                                item.scene && item.scene.title
                                    ? item.scene.title.trim()
                                    : `Scene ${item.sceneIdx + 1}`;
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
                                cueCount: audioRec.cueCount || 0,
                                cueTimeline: Array.isArray(audioRec.cueTimeline)
                                    ? audioRec.cueTimeline
                                    : null
                            };
                            const sTitle =
                                item.scene && item.scene.title
                                    ? item.scene.title.trim()
                                    : `Scene ${item.sceneIdx + 1}`;
                            const durSec = Math.round(audioRec.durationSec || 0);
                            const durLabel =
                                durSec > 0 ? `${Math.floor(durSec / 60)}m ${durSec % 60}s` : 'Performance';
                            sceneAudioPlayerHtml = `\n<div class="scene-audio-player" style="margin: 1.5em 0; padding: 12px 16px; background: #faf7f2; border: 1px solid #e7dfd4; border-radius: 10px; display: flex; flex-direction: column; gap: 6px;">\n  <div style="font-size: 0.75em; text-transform: uppercase; letter-spacing: 0.05em; font-family: sans-serif; font-weight: bold; color: #8a6d3b;">Scene Audio Drama &bull; ${escapeXml(sTitle)} (${durLabel})</div>\n  <audio controls="controls" preload="metadata" style="width: 100%;">\n    <source src="../Audio/${audioFilename}" type="audio/mpeg" />\n    Your EPUB reader does not support audio playback.\n  </audio>\n</div>\n`;
                        } catch (aErr) {
                            console.warn('Failed to attach scene audio to EPUB:', aErr);
                        }
                    }

                    chapterBody += sceneAudioPlayerHtml + sceneIllustrationHtml + sceneProseHtml;
                });

                chapterBody = linkFirstUsesInHtml(chapterBody, chapFilename, chapHeading);
                chapterBody = ensureXhtmlVoidTags(chapterBody);

                const chapterHtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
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
                const chapFileId = `chap_${actNum}_${partNum}_${chap.chapNum}`;
                ctx.manifestItems.push(
                    `<item id="${chapFileId}" href="Text/${chapFilename}" media-type="application/xhtml+xml"/>`
                );
                ctx.spineItems.push(`<itemref idref="${chapFileId}"/>`);
                ctx.navItems.push({ href: `Text/${chapFilename}`, heading: chapHeading, level: 3 });

                actNavPoint += `
<navPoint id="navPoint-${ctx.playOrder}" ctx.playOrder="${ctx.playOrder}">
<navLabel><text>${escapeXml(chapHeading)}</text></navLabel>
<content src="Text/${chapFilename}"/>
</navPoint>`;
                ctx.playOrder++;
            });

            actNavPoint += `</navPoint>`;
        });

        actNavPoint += `</navPoint>`;
        ctx.tocPoints.push(actNavPoint);
    });
}
