/**
 * @module services/export/epubAppendixBuilder
 * EPUB appendix generation: Dramatis Personæ with portraits and psychological profiles,
 * plus the categorized Continuity Ledger, with first-use citation backlinks.
 */

import { escapeXml, slugify } from '@/utils';
import type { ExportLedgerFact, StoryExportInput } from './audioDramaTxtExport';
import { dataUrlToBlob, ensureXhtmlVoidTags, getMimeAndExt } from './epubXmlHelpers';
import type {
    EpubBuildContext,
    EpubCastEntity,
    FirstUseCitation,
    LinkableItem
} from './epubExportTypes';

export function buildAppendix(
    ctx: EpubBuildContext,
    story: StoryExportInput,
    imagesMap: Record<string, string>,
    castList: EpubCastEntity[],
    ledgerList: ExportLedgerFact[],
    linkableItems: LinkableItem[],
    firstUseCitations: Record<string, FirstUseCitation>
): void {
    const charPortraits: Record<string, string> = {};
    // 4.1 Appendix (Dramatis Personæ & Continuity Ledger)
    if (castList.length > 0 || ledgerList.length > 0) {
        castList.forEach((c, cIdx) => {
            if (!c || !c.id) return;
            const portKey = `portrait_${story.id}_${c.id}`;
            const portData = imagesMap[portKey];
            if (portData && typeof portData === 'string' && portData.includes(',')) {
                try {
                    const { mime: portMime, ext: portExt } = getMimeAndExt(portData);
                    const safeCharId = slugify(c.id || c.name || `char_${cIdx}`);
                    const portFilename = `portrait_${safeCharId}.${portExt}`;
                    const portImgId = `port_${safeCharId}`;
                    const portBlob = dataUrlToBlob(portData);
                    ctx.imagesFolder.file(portFilename, portBlob);
                    ctx.manifestItems.push(
                        `<item id="${portImgId}" href="Images/${portFilename}" media-type="${portMime}"/>`
                    );
                    charPortraits[c.id] = `../Images/${portFilename}`;
                } catch (e) {
                    console.warn('Failed to attach character portrait to EPUB:', e);
                }
            }
        });

        let appendixHtml = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<title>Appendix: Dramatis Personæ &amp; Continuity Ledger</title>
<style>
body { font-family: sans-serif; line-height: 1.6; padding: 1.5em; max-width: 800px; margin: 0 auto; color: #222; }
h1 { text-align: center; font-size: 1.8em; margin-bottom: 0.5em; border-bottom: 2px solid #ddd; padding-bottom: 0.5em; font-family: serif; }
h2 { font-size: 1.4em; margin-top: 2em; margin-bottom: 0.8em; border-bottom: 1px solid #ccc; padding-bottom: 0.3em; font-family: serif; color: #333; }
h3 { font-size: 1.15em; margin-top: 1.5em; margin-bottom: 0.5em; font-family: serif; color: #444; }
h4 { font-size: 1.05em; margin: 0; font-family: serif; color: #111; }
.appendix-entry { margin-bottom: 1.8em; padding: 1.2em; background: #fdfdfd; border: 1px solid #e2e2e2; border-radius: 8px; }
.appendix-entry-header { display: flex; align-items: baseline; gap: 0.5em; margin-bottom: 0.5em; flex-wrap: wrap; }
.badge { display: inline-block; font-size: 0.75em; text-transform: uppercase; font-family: monospace; font-weight: bold; background: #eaeaea; color: #555; padding: 2px 7px; border-radius: 4px; border: 1px solid #d0d0d0; }
.badge-appearance { background: #f5eef8; color: #6c3483; border-color: #d7bde2; }
.badge-object { background: #fef5e7; color: #b9770e; border-color: #f8c471; }
.badge-place { background: #eafaf1; color: #1e8449; border-color: #a9dfbf; }
.badge-lore { background: #ebf5fb; color: #2874a6; border-color: #aed6f1; }
.badge-agreement { background: #f4ecf7; color: #7d3c98; border-color: #d2b4de; }
.portrait-img { float: right; max-width: 110px; max-height: 150px; border-radius: 6px; border: 1px solid #ccc; margin: 0 0 1em 1em; object-fit: cover; }
.backlink { display: inline-block; margin-top: 0.6em; font-size: 0.85em; color: #8a6d3b; text-decoration: none; font-style: italic; }
.backlink:hover { text-decoration: underline; }
.entry-detail { margin: 0.3em 0; font-size: 0.95em; }
.voice-sample { font-style: italic; background: #fffdf5; padding: 0.6em 0.8em; border-left: 3px solid #d4af37; margin: 0.6em 0; font-size: 0.9em; }
.nav-pills { text-align: center; margin-bottom: 2em; font-size: 0.9em; }
.nav-pills a { margin: 0 0.8em; color: #8a6d3b; text-decoration: none; font-weight: bold; }
.nav-pills a:hover { text-decoration: underline; }
.clear { clear: both; }
</style>
</head>
<body>
<h1>Appendix</h1>
<p style="text-align: center; font-style: italic; color: #666; margin-bottom: 1.5em;">A companion reference containing Dramatis Personæ and the Canon Continuity Ledger.</p>
`;

        if (castList.length > 0 && ledgerList.length > 0) {
            appendixHtml += `<div class="nav-pills"><a href="#dramatis-personae">Dramatis Personæ</a> &bull; <a href="#continuity-ledger">Continuity Ledger</a></div>\n`;
        }

        if (castList.length > 0) {
            appendixHtml += `<section id="dramatis-personae">\n<h2>Dramatis Personæ</h2>\n`;
            castList.forEach((c, cIdx) => {
                const item = linkableItems.find((li) => li.type === 'character' && li.entity === c);
                const targetAnchor = item
                    ? item.targetAnchor
                    : `char_${slugify(c.id || c.name || `char_${cIdx}`)}`;
                const cite = item ? firstUseCitations[item.id] : null;
                const portSrc = c.id ? charPortraits[c.id] : undefined;

                appendixHtml += `<div id="${targetAnchor}" class="appendix-entry">\n`;
                if (portSrc) {
                    appendixHtml += `  <img src="${portSrc}" alt="${escapeXml(c.name)}" class="portrait-img" />\n`;
                }
                appendixHtml += `  <div class="appendix-entry-header">\n`;
                appendixHtml += `    <h4>${escapeXml(c.name)}</h4>\n`;
                if (c.role) {
                    appendixHtml += `    <span class="badge">${escapeXml(c.role)}</span>\n`;
                }
                appendixHtml += `  </div>\n`;

                if (c.archetype) {
                    appendixHtml += `  <p class="entry-detail"><strong>Archetype:</strong> ${escapeXml(c.archetype)}</p>\n`;
                }
                if (c.core_flaw || c.core_desire) {
                    appendixHtml += `  <p class="entry-detail">`;
                    if (c.core_desire) {
                        appendixHtml += `<strong>Desire:</strong> ${escapeXml(c.core_desire)} `;
                    }
                    if (c.core_flaw) appendixHtml += `<strong>Flaw:</strong> ${escapeXml(c.core_flaw)}`;
                    appendixHtml += `</p>\n`;
                }
                if (c.psychological_profile) {
                    const pp = c.psychological_profile;
                    if (pp.lie_believed || pp.truth_needed) {
                        appendixHtml += `  <p class="entry-detail"><strong>Psychological Arc:</strong> `;
                        if (pp.lie_believed) {
                            appendixHtml += `Believes "${escapeXml(pp.lie_believed)}"; `;
                        }
                        if (pp.truth_needed) {
                            appendixHtml += `Truth Needed: "${escapeXml(pp.truth_needed)}"`;
                        }
                        appendixHtml += `</p>\n`;
                    }
                }
                if (c.details?.history) {
                    appendixHtml += `  <p class="entry-detail"><strong>Backstory:</strong> ${escapeXml(c.details.history)}</p>\n`;
                }
                if (c.voice_sample || c.vocal_cadence) {
                    appendixHtml += `  <div class="voice-sample"><strong>Voice:</strong> ${escapeXml(c.voice_sample || c.vocal_cadence)}</div>\n`;
                }
                if (cite) {
                    appendixHtml += `  <p><a href="${cite.file}#${cite.anchor}" class="backlink">&#x21a9; Return to first mention (${escapeXml(cite.title)})</a></p>\n`;
                }
                appendixHtml += `  <div class="clear"></div>\n</div>\n`;
            });
            appendixHtml += `</section>\n`;
        }

        if (ledgerList.length > 0) {
            appendixHtml += `<section id="continuity-ledger">\n<h2>Continuity Ledger &amp; World Lore</h2>\n`;
            const categoryGroups: Record<string, Array<{ fact: ExportLedgerFact; fIdx: number }>> = {};
            ledgerList.forEach((fact, fIdx) => {
                if (!fact || !fact.key) return;
                const cat = (fact.category || 'Fact').trim();
                if (!categoryGroups[cat]) categoryGroups[cat] = [];
                categoryGroups[cat].push({ fact, fIdx });
            });

            const catOrder = [
                'place',
                'object',
                'lore',
                'agreement',
                'appearance',
                'state change',
                'fact'
            ];
            const sortedCategories = Object.keys(categoryGroups).sort((a, b) => {
                const idxA = catOrder.indexOf(a.toLowerCase());
                const idxB = catOrder.indexOf(b.toLowerCase());
                const weightA = idxA === -1 ? 99 : idxA;
                const weightB = idxB === -1 ? 99 : idxB;
                return weightA - weightB || a.localeCompare(b);
            });

            sortedCategories.forEach((catName) => {
                const items = categoryGroups[catName];
                const catLower = catName.toLowerCase();
                let badgeClass = 'badge';
                if (catLower.includes('place')) badgeClass = 'badge badge-place';
                else if (catLower.includes('object')) badgeClass = 'badge badge-object';
                else if (catLower.includes('lore')) badgeClass = 'badge badge-lore';
                else if (catLower.includes('agreement')) badgeClass = 'badge badge-agreement';
                else if (catLower.includes('appearance')) badgeClass = 'badge badge-appearance';

                appendixHtml += `<h3>${escapeXml(catName)}</h3>\n`;
                items.forEach(({ fact }) => {
                    const item = linkableItems.find((li) => li.type === 'ledger' && li.entity === fact);
                    const targetAnchor = item
                        ? item.targetAnchor
                        : `ledger_${slugify(String(fact.key || ''))}`;
                    const cite = item ? firstUseCitations[item.id] : null;

                    appendixHtml += `<div id="${targetAnchor}" class="appendix-entry">\n`;
                    appendixHtml += `  <div class="appendix-entry-header">\n`;
                    appendixHtml += `    <h4>${escapeXml(fact.key)}</h4>\n`;
                    appendixHtml += `    <span class="${badgeClass}">${escapeXml(fact.category || 'Fact')}</span>\n`;
                    if (fact.source_scene) {
                        appendixHtml += `    <span style="font-size: 0.8em; color: #888; font-family: monospace;">(${escapeXml(fact.source_scene)})</span>\n`;
                    }
                    appendixHtml += `  </div>\n`;
                    if (fact.value) {
                        appendixHtml += `  <p class="entry-detail">${escapeXml(fact.value)}</p>\n`;
                    }
                    if (cite) {
                        appendixHtml += `  <p><a href="${cite.file}#${cite.anchor}" class="backlink">&#x21a9; Return to first mention (${escapeXml(cite.title)})</a></p>\n`;
                    }
                    appendixHtml += `</div>\n`;
                });
            });
            appendixHtml += `</section>\n`;
        }

        appendixHtml += `</body>\n</html>`;
        appendixHtml = ensureXhtmlVoidTags(appendixHtml);

        ctx.textFolder.file('Appendix.xhtml', appendixHtml);
        ctx.manifestItems.push(
            `<item id="appendix" href="Text/Appendix.xhtml" media-type="application/xhtml+xml"/>`
        );
        ctx.spineItems.push(`<itemref idref="appendix"/>`);
        ctx.navItems.push({
            href: 'Text/Appendix.xhtml',
            heading: 'Appendix: Dramatis Personæ & Continuity Ledger',
            level: 1
        });
        ctx.tocPoints.push(
            `<navPoint id="navPoint-${ctx.playOrder}" ctx.playOrder="${ctx.playOrder}"><navLabel><text>Appendix: Dramatis Personæ &amp; Continuity Ledger</text></navLabel><content src="Text/Appendix.xhtml"/></navPoint>`
        );
        ctx.playOrder++;
    }
}
