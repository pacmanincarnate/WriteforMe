/**
 * @module domain/lore/loreTitleUtils
 * Semantic topic derivation, markdown heading extraction, and lore title migration helpers.
 */

import { RAG_LIMITS } from '@/config';
import type { LoreItem } from '@/types';

/** Derives a concise title from the leading sentence of a lore text passage. */
export function deriveLoreTitle(text: unknown, max: number = RAG_LIMITS.loreTitleMaxChars): string {
    let title = String(text || '')
        .trim()
        .replace(/\s+/g, ' ')
        .split(/[.!?](?:\s|$)/)[0];
    if (title.length > max) {
        const clipped = title.slice(0, max);
        title = /\s/.test(title[max] || '')
            ? clipped
            : clipped.slice(0, Math.max(0, clipped.lastIndexOf(' ')));
    }
    return title.replace(/[\p{P}\s]+$/gu, '').trim() || 'Fact';
}

/** Repairs legacy lore entries whose topic ended with an ellipsis (`...`). */
export function migrateLoreTitles<T extends Partial<LoreItem>>(lore: T[]): T[] {
    if (!Array.isArray(lore)) return lore;
    let count = 0;
    const migrated = lore.map((entry) => {
        if (!entry || typeof entry.topic !== 'string' || !entry.topic.endsWith('...')) return entry;
        const prefix = entry.topic.match(/^([^:]+:)\s*/);
        count++;
        return {
            ...entry,
            topic: `${prefix ? prefix[1] + ' ' : ''}${deriveLoreTitle(entry.detail)}`
        };
    });
    if (count > 0) console.info(`Repaired ${count} truncated lore title(s).`);
    return count > 0 ? migrated : lore;
}

/** Extracts a leading markdown heading (`#`..`####`) without inline formatting characters. */
export function extractLeadingHeading(text: unknown): string {
    if (!text || typeof text !== 'string') return '';
    const m = text.match(/^#{1,4}\s+([^\n]+)/);
    return m ? m[1].replace(/[*_`]/g, '').trim() : '';
}

/** Derives a semantic topic title from chunk text, heading, document name, and part numbering. */
export function deriveSemanticChunkTopic(
    chunkText: string,
    explicitHeading = '',
    docContext = '',
    partIndex = 1,
    totalParts = 1
): string {
    let topic = explicitHeading
        ? explicitHeading.replace(/^#+\s*/, '').replace(/[*_`]/g, '').trim()
        : '';

    if (!topic) {
        const headingMatch = chunkText.match(/^(?:[\r\n\s]*)(?:#{1,4})\s+([^\r\n]+)/m);
        if (headingMatch) {
            topic = headingMatch[1].replace(/[*_`]/g, '').trim();
        }
    }

    if (!topic) {
        topic = deriveLoreTitle(chunkText, 60);
    }

    if (!topic || topic === 'Fact') {
        topic = docContext ? `${docContext} Section` : 'World Lore';
    }

    if (totalParts > 1) {
        topic = `${topic} (Part ${partIndex})`;
    }

    if (docContext && !topic.toLowerCase().includes(docContext.toLowerCase())) {
        topic = `${docContext}: ${topic}`;
    }

    return topic;
}

/** Derives a human-readable section title from markdown headers or leading sentence. */
export function deriveSectionTitle(sectionText: unknown, fallbackIndex = 1): string {
    if (!sectionText || typeof sectionText !== 'string') return `Section ${fallbackIndex}`;
    const sourceMatch = sectionText.match(/##\s*Source:\s*([^\n\r]+)/i);
    if (sourceMatch) return sourceMatch[1].trim();

    const headingMatch = sectionText.match(/^(?:[\r\n\s]*)(?:#{1,3})\s+([^\r\n]+)/m);
    if (headingMatch) {
        return headingMatch[1].replace(/[*_`]/g, '').trim();
    }

    const firstSentence = sectionText.trim().split(/[.!?](?:\s|$)/)[0];
    if (firstSentence && firstSentence.length > 5) {
        return firstSentence.substring(0, 50).trim();
    }
    return `Section ${fallbackIndex}`;
}
