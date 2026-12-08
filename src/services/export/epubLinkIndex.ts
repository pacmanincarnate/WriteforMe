/**
 * @module services/export/epubLinkIndex
 * First-use Appendix hyperlinking: builds the cast/ledger linkable index with search
 * terms, then rewrites prose so each term links to its first mention's Appendix anchor.
 */

import { slugify } from '@/utils';
import type { ExportLedgerFact } from './audioDramaTxtExport';
import type {
    EpubCastEntity,
    FirstUseCitation,
    LinkableItem,
    SearchTermEntry
} from './epubExportTypes';

export function buildLinkableIndex(
    castList: EpubCastEntity[],
    ledgerList: ExportLedgerFact[]
): { linkableItems: LinkableItem[]; searchTerms: SearchTermEntry[] } {
    const linkableItems: LinkableItem[] = [];

    const characterFirstNamesCount: Record<string, number> = {};
    castList.forEach((c) => {
        if (!c || !c.name) return;
        const parts = c.name.trim().split(/\s+/);
        if (parts.length > 0) {
            const fn = parts[0].toLowerCase();
            characterFirstNamesCount[fn] = (characterFirstNamesCount[fn] || 0) + 1;
        }
    });

    castList.forEach((c, cIdx) => {
        if (!c || !c.name) return;
        const charSlug = slugify(c.id || c.name || `char_${cIdx}`);
        const targetAnchor = `char_${charSlug}`;
        const terms: string[] = [];

        const fullName = c.name.trim();
        if (fullName.length >= 2) terms.push(fullName);

        const aliases = Array.isArray(c.aliases)
            ? c.aliases
            : Array.isArray(c.details?.aliases)
              ? c.details.aliases
              : [];
        aliases.forEach((a) => {
            const aTrim = String(a || '').trim();
            if (aTrim.length >= 2 && !terms.some((t) => t.toLowerCase() === aTrim.toLowerCase())) {
                terms.push(aTrim);
            }
        });

        const parts = fullName.split(/\s+/);
        if (parts.length > 1) {
            const fn = parts[0];
            if (fn.length >= 3 && characterFirstNamesCount[fn.toLowerCase()] === 1) {
                if (!terms.some((t) => t.toLowerCase() === fn.toLowerCase())) {
                    terms.push(fn);
                }
            }
        }

        linkableItems.push({
            id: `char_${c.id || cIdx}`,
            targetAnchor,
            type: 'character',
            entity: c,
            terms
        });
    });

    const seenLedgerKeys = new Set<string>();
    ledgerList.forEach((fact, fIdx) => {
        if (!fact || !fact.key) return;
        const rawKey = String(fact.key).trim();
        if (/\[.*?\]/.test(rawKey)) return;
        if (rawKey.length < 4) return;
        if (castList.some((c) => c && c.name && c.name.toLowerCase() === rawKey.toLowerCase())) {
            return;
        }

        const lowerKey = rawKey.toLowerCase();
        if (seenLedgerKeys.has(lowerKey)) return;
        seenLedgerKeys.add(lowerKey);

        const factSlug = slugify(fact.tracking_tag || rawKey);
        const targetAnchor = `ledger_${factSlug}`;
        linkableItems.push({
            id: `ledger_${fIdx}`,
            targetAnchor,
            type: 'ledger',
            entity: fact,
            terms: [rawKey]
        });
    });

    const searchTerms: SearchTermEntry[] = [];
    linkableItems.forEach((item) => {
        item.terms.forEach((term) => {
            const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const prefix = /^\w/.test(term) ? '\\b' : '';
            const suffix = /\w$/.test(term) ? '\\b' : '';
            searchTerms.push({
                term,
                regex: new RegExp(`${prefix}${escaped}${suffix}`, 'i'),
                itemId: item.id,
                targetAnchor: item.targetAnchor
            });
        });
    });
    searchTerms.sort((a, b) => b.term.length - a.term.length);
    return { linkableItems, searchTerms };
}

export function createFirstUseLinker(searchTerms: SearchTermEntry[]): {
    linkFirstUsesInHtml: (htmlContent: string, chapFilename: string, chapHeading: string) => string;
    firstUseCitations: Record<string, FirstUseCitation>;
} {
    const linkedItemIds = new Set<string>();
    const firstUseCitations: Record<string, FirstUseCitation> = {};
    const linkFirstUsesInHtml = (
        htmlContent: string,
        chapFilename: string,
        chapHeading: string
    ): string => {
        if (!htmlContent || searchTerms.length === 0) return htmlContent;
        const activeTerms = searchTerms.filter((st) => !linkedItemIds.has(st.itemId));
        if (activeTerms.length === 0) return htmlContent;

        try {
            const parser = new DOMParser();
            const doc = parser.parseFromString(`<body>${htmlContent}</body>`, 'text/html');
            const body = doc.body;

            const processNode = (node: ChildNode): void => {
                if (!node) return;
                if (node.nodeType === 1) {
                    const el = node as Element;
                    const tag = el.tagName.toLowerCase();
                    if (
                        tag === 'a' ||
                        tag === 'script' ||
                        tag === 'style' ||
                        tag === 'h1' ||
                        tag === 'h2' ||
                        tag === 'h3'
                    ) {
                        return;
                    }
                    const children = Array.from(el.childNodes);
                    for (let i = 0; i < children.length; i++) {
                        processNode(children[i]);
                    }
                    return;
                }

                if (node.nodeType === 3) {
                    const text = node.nodeValue;
                    if (!text || text.trim().length === 0) return;

                    let bestMatch: RegExpExecArray | null = null;
                    let bestTerm: SearchTermEntry | null = null;

                    for (let i = 0; i < activeTerms.length; i++) {
                        const st = activeTerms[i];
                        if (linkedItemIds.has(st.itemId)) continue;
                        st.regex.lastIndex = 0;
                        const match = st.regex.exec(text);
                        if (match) {
                            if (
                                !bestMatch ||
                                !bestTerm ||
                                match.index < bestMatch.index ||
                                (match.index === bestMatch.index && st.term.length > bestTerm.term.length)
                            ) {
                                bestMatch = match;
                                bestTerm = st;
                            }
                        }
                    }

                    if (bestMatch && bestTerm) {
                        const matchIdx = bestMatch.index;
                        const matchStr = bestMatch[0];
                        const citeId = `cite_${bestTerm.targetAnchor}_${Math.random().toString(36).substring(2, 8)}`;

                        linkedItemIds.add(bestTerm.itemId);
                        firstUseCitations[bestTerm.itemId] = {
                            file: chapFilename,
                            title: chapHeading,
                            anchor: citeId
                        };

                        const beforeText = text.substring(0, matchIdx);
                        const afterText = text.substring(matchIdx + matchStr.length);

                        const anchorEl = doc.createElement('a');
                        anchorEl.setAttribute('href', `Appendix.xhtml#${bestTerm.targetAnchor}`);
                        anchorEl.setAttribute('class', 'appendix-ref');
                        anchorEl.setAttribute('id', citeId);
                        anchorEl.textContent = matchStr;

                        const parent = node.parentNode;
                        if (parent) {
                            if (beforeText) {
                                parent.insertBefore(doc.createTextNode(beforeText), node);
                            }
                            parent.insertBefore(anchorEl, node);
                            const afterNode = doc.createTextNode(afterText);
                            parent.insertBefore(afterNode, node);
                            parent.removeChild(node);

                            if (afterText.trim().length > 0) {
                                processNode(afterNode);
                            }
                        }
                    }
                }
            };

            processNode(body);
            return body.innerHTML;
        } catch (err) {
            console.warn('Error during first-use prose linking:', err);
            return htmlContent;
        }
    };
    return { linkFirstUsesInHtml, firstUseCitations };
}
